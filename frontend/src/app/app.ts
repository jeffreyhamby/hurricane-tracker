import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Subscription } from 'rxjs';
import { StormService } from './core/storm.service';
import { HurricaneMapComponent } from './components/hurricane-map/hurricane-map.component';
import { StormListComponent } from './components/storm-list/storm-list.component';
import { ModelLegendComponent } from './components/model-legend/model-legend.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [HurricaneMapComponent, StormListComponent, ModelLegendComponent, DatePipe],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit, OnDestroy {
  protected readonly stormService = inject(StormService);

  /** Which ATCF model ids are currently drawn on the map. Reset to "all"
   * every time a new storm's tracks arrive. */
  protected readonly visibleModelIds = signal<ReadonlySet<string>>(new Set());

  protected readonly selectedAtcfId = computed(
    () => this.stormService.selectedStorm()?.atcfId ?? null
  );

  /** Controls sidebar visibility on mobile. Always open on first load. */
  protected readonly sidebarOpen = signal(true);
  protected toggleSidebar(): void { this.sidebarOpen.update((v) => !v); }

  private pollSub?: Subscription;

  constructor() {
    // Whenever a (new) storm finishes loading, default to showing only the
    // preferred consensus/official models that are present in the data.
    const DEFAULT_MODELS = new Set(['PFCI', 'OFCL', 'AEMN', 'HCCA', 'TVCN']);
    effect(() => {
      const tracks = this.stormService.selectedStorm()?.tracks ?? [];
      const available = tracks.map((t) => t.modelId).filter((id) => DEFAULT_MODELS.has(id));
      this.visibleModelIds.set(new Set(available.length ? available : tracks.map((t) => t.modelId)));
    });
  }

  ngOnInit(): void {
    this.pollSub = this.stormService.startPollingStorms();
  }

  ngOnDestroy(): void {
    this.pollSub?.unsubscribe();
  }

  selectStorm(atcfId: string): void {
    this.stormService.selectStorm(atcfId);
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
    const tracks = this.stormService.selectedStorm()?.tracks ?? [];
    this.visibleModelIds.set(new Set(tracks.map((t) => t.modelId)));
  }

  hideAllModels(): void {
    this.visibleModelIds.set(new Set());
  }
}
