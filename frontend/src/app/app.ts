import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Subscription } from 'rxjs';
import { StormService } from './core/storm.service';
import { HurricaneMapComponent } from './components/hurricane-map/hurricane-map.component';
import { StormListComponent } from './components/storm-list/storm-list.component';
import { ModelLegendComponent } from './components/model-legend/model-legend.component';
import { ModelTrack } from './core/storm.model';

function setsEqual(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

/** Models shown by default when a storm is first checked: the NHC official
 * forecast (+ its interpolated form) plus the strongest consensus/ensemble
 * aids. Everything else is still available - just off - until toggled on
 * from the legend. */
const DEFAULT_VISIBLE_MODELS = new Set(['OFCL', 'OFCI', 'AEMN', 'HCCA', 'TVCN']);

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [HurricaneMapComponent, StormListComponent, ModelLegendComponent, DatePipe],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit, OnDestroy {
  protected readonly stormService = inject(StormService);

  /** Which ATCF model ids are currently drawn on the map. Model visibility
   * is shared across every selected storm - toggling "GFS" off hides GFS
   * for all of them - since that's how you'd actually compare storms by
   * model. Newly-appeared models default to visible only if they're in
   * `DEFAULT_VISIBLE_MODELS`; everything else starts off but can still be
   * toggled on from the legend. Models that disappear (you unchecked the
   * only storm that had them) are dropped so the set doesn't accumulate
   * stale ids. */
  protected readonly visibleModelIds = signal<ReadonlySet<string>>(new Set());
  private knownModelIds = new Set<string>();

  /** Union of every selected storm's model tracks, deduplicated by model
   * id, for the legend. */
  protected readonly allModelTracks = computed<ModelTrack[]>(() => {
    const byId = new Map<string, ModelTrack>();
    for (const storm of this.stormService.selectedStorms()) {
      for (const track of storm.tracks) {
        if (!byId.has(track.modelId)) byId.set(track.modelId, track);
      }
    }
    return [...byId.values()];
  });

  private pollSub?: Subscription;

  constructor() {
    effect(() => {
      const modelIds = new Set(this.allModelTracks().map((t) => t.modelId));
      const current = this.visibleModelIds();
      const next = new Set<string>();

      for (const id of modelIds) {
        // Keep it if the user already had an opinion on it, or default a
        // newly-appeared model to visible only if it's one of the
        // curated defaults.
        if (current.has(id) || (!this.knownModelIds.has(id) && DEFAULT_VISIBLE_MODELS.has(id))) {
          next.add(id);
        }
      }

      this.knownModelIds = modelIds;

      // Guard against a spurious re-run: this effect both reads and writes
      // `visibleModelIds`, so only actually write when the *contents*
      // changed - always creating a fresh Set (even with identical
      // contents) would change the reference every time and re-trigger
      // this effect forever.
      if (!setsEqual(current, next)) {
        this.visibleModelIds.set(next);
      }
    });
  }

  ngOnInit(): void {
    this.pollSub = this.stormService.startPollingStorms();
  }

  ngOnDestroy(): void {
    this.pollSub?.unsubscribe();
  }

  toggleStorm(atcfId: string): void {
    this.stormService.toggleStorm(atcfId);
  }

  toggleModel(modelId: string): void {
    const next = new Set(this.visibleModelIds());
    if (next.has(modelId)) {
      next.delete(modelId);
    } else {
      next.add(modelId);
    }
    this.visibleModelIds.set(next);
  }

  showAllModels(): void {
    this.visibleModelIds.set(new Set(this.allModelTracks().map((t) => t.modelId)));
  }

  hideAllModels(): void {
    this.visibleModelIds.set(new Set());
  }
}
