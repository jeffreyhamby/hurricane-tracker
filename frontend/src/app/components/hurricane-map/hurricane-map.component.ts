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
import { accentColorForStorm, colorForWindSpeed, styleForModel } from '../../core/model-style';

@Component({
  selector: 'app-hurricane-map',
  standalone: true,
  template: `<div class="map-host" #mapContainer></div>`,
  styleUrl: './hurricane-map.component.scss',
})
export class HurricaneMapComponent implements AfterViewInit, OnDestroy {
  /** Every storm currently checked in the sidebar - not just one. */
  readonly storms = input<StormDetail[]>([]);
  readonly visibleModelIds = input<ReadonlySet<string>>(new Set());

  private readonly mapContainer =
    viewChild.required<ElementRef<HTMLDivElement>>('mapContainer');

  private map?: L.Map;
  private trackLayer?: L.LayerGroup;

  constructor() {
    // Redraw whenever the selected storms or the set of visible models changes.
    effect(() => {
      const storms = this.storms();
      const visible = this.visibleModelIds();
      if (this.map) {
        this.render(storms, visible);
      }
    });
  }

  ngAfterViewInit(): void {
    this.map = L.map(this.mapContainer().nativeElement, {
      center: [25, -70],
      zoom: 4,
      worldCopyJump: true,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      className: 'chart-tiles',
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(this.map);

    this.trackLayer = L.layerGroup().addTo(this.map);
    this.render(this.storms(), this.visibleModelIds());
  }

  ngOnDestroy(): void {
    this.map?.remove();
  }

  private render(storms: StormDetail[], visible: ReadonlySet<string>): void {
    if (!this.map || !this.trackLayer) return;
    this.trackLayer.clearLayers();
    if (storms.length === 0) return;

    const bounds: L.LatLngExpression[] = [];
    // Only prefix track/marker tooltips with the storm name once more than
    // one storm is on screen - keeps the single-storm case exactly as
    // uncluttered as before.
    const multiple = storms.length > 1;

    for (const storm of storms) {
      const accent = accentColorForStorm(storm.atcfId);
      bounds.push(...this.renderStorm(storm, visible, accent, multiple));
    }

    if (bounds.length > 1) {
      this.map.fitBounds(L.latLngBounds(bounds), { padding: [48, 48], maxZoom: 8 });
    } else if (bounds.length === 1) {
      this.map.setView(bounds[0], 6);
    }
  }

  private renderStorm(
    storm: StormDetail,
    visible: ReadonlySet<string>,
    accent: string,
    multiple: boolean
  ): L.LatLngExpression[] {
    const bounds: L.LatLngExpression[] = [];

    // Recent observed track (best track), drawn as a plain dotted line in
    // this storm's accent color so it reads as "this storm's history" even
    // when several storms are on screen at once.
    if (storm.bestTrack.length > 1) {
      const latlngs = storm.bestTrack.map((p) => [p.lat, p.lon] as L.LatLngTuple);
      L.polyline(latlngs, {
        color: accent,
        weight: 2,
        opacity: 0.5,
        dashArray: '1 6',
      }).addTo(this.trackLayer!);
      bounds.push(...latlngs);
    }

    // Current position marker, colored by intensity, outlined in the
    // storm's accent color, with a permanent name label when more than one
    // storm is showing.
    const last = storm.bestTrack[storm.bestTrack.length - 1];
    if (last) {
      const marker = L.circleMarker([last.lat, last.lon], {
        radius: 7,
        color: accent,
        weight: 2.5,
        fillColor: colorForWindSpeed(last.maxWindKt),
        fillOpacity: 1,
      }).bindTooltip(`${storm.name} - current position`, { direction: 'top' });

      if (multiple) {
        marker.bindTooltip(storm.name, {
          permanent: true,
          direction: 'right',
          offset: [8, 0],
          className: 'storm-name-label',
        });
      }

      marker.addTo(this.trackLayer!);
      bounds.push([last.lat, last.lon]);
    }

    for (const track of storm.tracks) {
      if (!visible.has(track.modelId) || track.points.length === 0) continue;
      const style = styleForModel(track.modelId);
      const latlngs = track.points.map((p) => [p.lat, p.lon] as L.LatLngTuple);
      const labelPrefix = multiple ? `${storm.name} - ` : '';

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
          .bindTooltip(this.pointTooltip(labelPrefix + track.modelName, point), {
            direction: 'top',
          })
          .addTo(this.trackLayer!);
      });

      bounds.push(...latlngs);
    }

    return bounds;
  }

  private pointTooltip(modelName: string, p: TrackPoint): string {
    const wind = p.maxWindKt != null ? `${p.maxWindKt} kt` : 'n/a';
    const when = p.validTime ? new Date(p.validTime).toUTCString() : 'n/a';
    return `<strong>${modelName}</strong><br/>+${p.tau}h &middot; ${wind}<br/>${when}`;
  }
}
