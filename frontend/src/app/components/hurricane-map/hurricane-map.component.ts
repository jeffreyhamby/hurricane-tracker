import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  input,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';
import { StormDetail, TrackPoint } from '../../core/storm.model';
import { colorForWindSpeed, styleForModel } from '../../core/model-style';

const PIN_COOKIE = 'hurricane_tracker_pin';

const FS_ENTER_SVG =
  '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor"' +
  ' stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<polyline points="0,3 0,0 3,0"/>' +
  '<polyline points="9,0 12,0 12,3"/>' +
  '<polyline points="12,9 12,12 9,12"/>' +
  '<polyline points="3,12 0,12 0,9"/>' +
  '</svg>';

const FS_EXIT_SVG =
  '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor"' +
  ' stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<polyline points="0,3 3,3 3,0"/>' +
  '<polyline points="9,0 9,3 12,3"/>' +
  '<polyline points="12,9 9,9 9,12"/>' +
  '<polyline points="3,12 3,9 0,9"/>' +
  '</svg>';

@Component({
  selector: 'app-hurricane-map',
  standalone: true,
  template: `<div class="map-host" #mapContainer></div>`,
  styleUrl: './hurricane-map.component.scss',
})
export class HurricaneMapComponent implements AfterViewInit, OnDestroy {
  readonly storm = input<StormDetail | null>(null);
  readonly visibleModelIds = input<ReadonlySet<string>>(new Set());

  private readonly mapContainer =
    viewChild.required<ElementRef<HTMLDivElement>>('mapContainer');

  private map?: L.Map;
  private trackLayer?: L.LayerGroup;
  private pinMarker?: L.Marker;

  private fullscreenBtn?: HTMLAnchorElement;
  private cssFullscreenActive = false;
  private readonly onFullscreenChange = () => {
    const inFs = !!document.fullscreenElement;
    this.cssFullscreenActive = inFs;
    this.syncFullscreenIcon(inFs);
    // Give the browser a tick to finish resizing before invalidating
    setTimeout(() => this.map?.invalidateSize(), 50);
  };

  constructor() {
    // Redraw whenever the selected storm or the set of visible models changes.
    effect(() => {
      const storm = this.storm();
      const visible = this.visibleModelIds();
      if (this.map) {
        this.render(storm, visible);
      }
    });
  }

  ngAfterViewInit(): void {
    this.map = L.map(this.mapContainer().nativeElement, {
      center: [25, -70],
      zoom: 4,
      worldCopyJump: true,
      zoomControl: false,
      attributionControl: true,
    });

    // Zoom control at bottom-right
    L.control.zoom({ position: 'bottomright' }).addTo(this.map);

    // Fullscreen button appended directly into the zoom control block
    this.addFullscreenControl();

    // Location search control at top-left
    this.addSearchControl();

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      className: 'chart-tiles',
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(this.map);

    this.trackLayer = L.layerGroup().addTo(this.map);

    // Restore saved pin from cookie before first render
    this.restorePinFromCookie();

    this.render(this.storm(), this.visibleModelIds());

    document.addEventListener('fullscreenchange', this.onFullscreenChange);
  }

  ngOnDestroy(): void {
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    this.map?.remove();
  }

  // ── Fullscreen ──────────────────────────────────────────────────────────────

  private addFullscreenControl(): void {
    // Append directly to the existing zoom control <div> so all three buttons
    // (zoom-in, zoom-out, fullscreen) render as one visual block.
    const mapEl = this.mapContainer().nativeElement;
    const zoomBar = mapEl.querySelector('.leaflet-control-zoom') as HTMLElement | null;
    if (!zoomBar) return;

    const a = document.createElement('a');
    a.href = '#';
    a.title = 'Toggle fullscreen';
    a.setAttribute('role', 'button');
    a.setAttribute('aria-label', 'Toggle fullscreen');
    a.className = 'leaflet-control-zoom-fullscreen';
    a.innerHTML = FS_ENTER_SVG;

    L.DomEvent.on(a as unknown as HTMLElement, 'click', (e: Event) => {
      L.DomEvent.preventDefault(e);
      L.DomEvent.stopPropagation(e);
      this.toggleFullscreen();
    });

    zoomBar.appendChild(a);
    this.fullscreenBtn = a;
  }

  private toggleFullscreen(): void {
    const mapEl = this.mapContainer().nativeElement;

    if (this.cssFullscreenActive) {
      // Exit — try native API first, fall back to CSS class removal
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else {
        mapEl.classList.remove('map-host--fullscreen');
        this.cssFullscreenActive = false;
        this.syncFullscreenIcon(false);
        setTimeout(() => this.map?.invalidateSize(), 50);
      }
    } else {
      // Enter — try native Fullscreen API, fall back to CSS for iOS Safari
      if (mapEl.requestFullscreen) {
        mapEl.requestFullscreen().catch(() => this.activateCssFullscreen(mapEl));
      } else {
        this.activateCssFullscreen(mapEl);
      }
    }
  }

  private activateCssFullscreen(mapEl: HTMLElement): void {
    mapEl.classList.add('map-host--fullscreen');
    this.cssFullscreenActive = true;
    this.syncFullscreenIcon(true);
    setTimeout(() => this.map?.invalidateSize(), 50);
  }

  private syncFullscreenIcon(inFullscreen: boolean): void {
    if (this.fullscreenBtn) {
      this.fullscreenBtn.innerHTML = inFullscreen ? FS_EXIT_SVG : FS_ENTER_SVG;
      this.fullscreenBtn.title = inFullscreen ? 'Exit fullscreen' : 'Toggle fullscreen';
    }
  }

  // ── Search ──────────────────────────────────────────────────────────────────

  private addSearchControl(): void {
    if (!this.map) return;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SearchControl = (L.Control as any).extend({
      options: { position: 'topleft' },
      onAdd: () => {
        const container = L.DomUtil.create('div', 'location-search-control');
        L.DomEvent.disableClickPropagation(container);
        L.DomEvent.disableScrollPropagation(container);

        const form = L.DomUtil.create('form', 'search-form', container) as HTMLFormElement;

        const input = L.DomUtil.create('input', 'search-input', form) as HTMLInputElement;
        input.type = 'text';
        input.placeholder = 'Search location…';
        input.autocomplete = 'off';

        const button = L.DomUtil.create('button', 'search-btn', form) as HTMLButtonElement;
        button.type = 'submit';
        button.innerHTML =
          '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">' +
          '<circle cx="5.5" cy="5.5" r="4" stroke="#dce8f2" stroke-width="1.5"/>' +
          '<line x1="8.5" y1="8.5" x2="13" y2="13" stroke="#dce8f2" stroke-width="1.5" stroke-linecap="round"/>' +
          '</svg>';

        L.DomEvent.on(form, 'submit', (e: Event) => {
          e.preventDefault();
          const query = input.value.trim();
          if (query) this.geocodeAndPin(query);
        });

        return container;
      },
    });

    new SearchControl().addTo(this.map);
  }

  private async geocodeAndPin(query: string): Promise<void> {
    if (!this.map) return;
    try {
      const url =
        'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' +
        encodeURIComponent(query);
      const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
      const results: Array<{ lat: string; lon: string; display_name: string }> =
        await res.json();
      if (!results.length) return;
      const { lat, lon, display_name } = results[0];
      this.placePin([parseFloat(lat), parseFloat(lon)], display_name);
    } catch {
      // Silently ignore network errors
    }
  }

  // ── Pin ─────────────────────────────────────────────────────────────────────

  private placePin(latlng: L.LatLngExpression, label?: string): void {
    if (!this.map) return;

    if (this.pinMarker) {
      this.pinMarker.remove();
      this.pinMarker = undefined;
    }

    const icon = L.divIcon({
      className: 'location-pin',
      html: '<div class="pin-head"></div><div class="pin-stem"></div>',
      iconSize: [20, 32],
      iconAnchor: [10, 32],
      popupAnchor: [0, -32],
    });

    this.pinMarker = L.marker(latlng, { icon });

    if (label) {
      this.pinMarker.bindTooltip(label, { direction: 'top' });
    }

    this.pinMarker.on('click', () => {
      this.pinMarker?.remove();
      this.pinMarker = undefined;
      this.clearPinCookie();
    });

    this.pinMarker.addTo(this.map);
    this.savePinCookie(latlng);
    this.map.panTo(latlng);
  }

  private savePinCookie(latlng: L.LatLngExpression): void {
    const ll = L.latLng(latlng);
    const expires = new Date();
    expires.setFullYear(expires.getFullYear() + 1);
    document.cookie =
      `${PIN_COOKIE}=${ll.lat},${ll.lng};` +
      `expires=${expires.toUTCString()};path=/;SameSite=Lax`;
  }

  private clearPinCookie(): void {
    document.cookie =
      `${PIN_COOKIE}=;expires=Thu, 01 Jan 1970 00:00:00 UTC;path=/;SameSite=Lax`;
  }

  private restorePinFromCookie(): void {
    const match = document.cookie
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${PIN_COOKIE}=`));
    if (!match) return;
    const value = match.slice(PIN_COOKIE.length + 1);
    const [rawLat, rawLng] = value.split(',');
    const lat = parseFloat(rawLat);
    const lng = parseFloat(rawLng);
    if (!isNaN(lat) && !isNaN(lng)) {
      this.placePin([lat, lng]);
    }
  }

  // ── Map rendering ────────────────────────────────────────────────────────────

  private render(storm: StormDetail | null, visible: ReadonlySet<string>): void {
    if (!this.map || !this.trackLayer) return;
    this.trackLayer.clearLayers();
    if (!storm) return;

    const bounds: L.LatLngExpression[] = [];

    // Recent observed track (best track), drawn as a plain dotted white line.
    if (storm.bestTrack.length > 1) {
      const latlngs = storm.bestTrack.map((p) => [p.lat, p.lon] as L.LatLngTuple);
      L.polyline(latlngs, {
        color: '#DCE8F2',
        weight: 2,
        opacity: 0.6,
        dashArray: '1 6',
      }).addTo(this.trackLayer);
      latlngs.forEach((ll) => bounds.push(ll));
    }

    // Current position marker, colored by intensity.
    const last = storm.bestTrack[storm.bestTrack.length - 1];
    if (last) {
      L.circleMarker([last.lat, last.lon], {
        radius: 7,
        color: '#0A1622',
        weight: 2,
        fillColor: colorForWindSpeed(last.maxWindKt),
        fillOpacity: 1,
      })
        .bindTooltip(`${storm.name} - current position`, { direction: 'top' })
        .addTo(this.trackLayer);
    }

    for (const track of storm.tracks) {
      if (!visible.has(track.modelId) || track.points.length === 0) continue;
      const style = styleForModel(track.modelId);
      const latlngs = track.points.map((p) => [p.lat, p.lon] as L.LatLngTuple);

      // Wind-radius circles — drawn first so they sit beneath the track line.
      // Opacity starts at 15% and fades by 15% for each successive forecast point.
      track.points.forEach((point: TrackPoint, idx: number) => {
        if (!point.radiusNm) return;
        L.circle([point.lat, point.lon], {
          radius: point.radiusNm * 1852, // nautical miles → metres
          stroke: false,
          fillColor: style.color,
          fillOpacity: 0.15 * Math.pow(0.85, idx),
          interactive: false,
        }).addTo(this.trackLayer!);
      });

      L.polyline(latlngs, {
        color: style.color,
        weight: style.weight,
        dashArray: style.dashArray,
        opacity: 0.9,
        lineJoin: 'round',
      }).addTo(this.trackLayer!);

      track.points.forEach((point: TrackPoint) => {
        L.circleMarker([point.lat, point.lon], {
          radius: track.isOfficial ? 4.5 : 3,
          color: style.color,
          weight: 1.5,
          fillColor: '#0A1622',
          fillOpacity: 0.85,
        })
          .bindTooltip(this.pointTooltip(track.modelName, point), { direction: 'top' })
          .addTo(this.trackLayer!);
      });

      latlngs.forEach((ll) => bounds.push(ll));
    }

    if (bounds.length > 1) {
      this.map.fitBounds(L.latLngBounds(bounds), { padding: [48, 48], maxZoom: 8 });
    } else if (bounds.length === 1) {
      this.map.setView(bounds[0], 6);
    }
  }

  private pointTooltip(modelName: string, p: TrackPoint): string {
    const wind = p.maxWindKt != null ? `${p.maxWindKt} kt` : 'n/a';
    const when = p.validTime ? new Date(p.validTime).toUTCString() : 'n/a';
    return `<strong>${modelName}</strong><br/>+${p.tau}h &middot; ${wind}<br/>${when}`;
  }
}
