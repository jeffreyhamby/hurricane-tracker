import { Component, OnDestroy, computed, input, output, signal } from '@angular/core';
import { ModelTrack } from '../../core/storm.model';
import { MODEL_DESCRIPTIONS, styleForModel } from '../../core/model-style';

interface LegendRow {
  modelId: string;
  modelName: string;
  color: string;
  isOfficial: boolean;
  isConsensus: boolean;
  visible: boolean;
}

@Component({
  selector: 'app-model-legend',
  standalone: true,
  templateUrl: './model-legend.component.html',
  styleUrl: './model-legend.component.scss',
})
export class ModelLegendComponent implements OnDestroy {
  readonly tracks = input<ModelTrack[]>([]);
  readonly visibleModelIds = input<ReadonlySet<string>>(new Set());

  readonly toggleModel = output<string>();
  readonly showAll = output<void>();
  readonly hideAll = output<void>();

  protected readonly tooltipModelId = signal<string | null>(null);
  protected readonly tooltipPos = signal<{ x: number; y: number }>({ x: 0, y: 0 });
  private tooltipTimer?: ReturnType<typeof setTimeout>;

  protected readonly tooltipDescription = computed(() => {
    const id = this.tooltipModelId();
    return id ? (MODEL_DESCRIPTIONS[id] ?? null) : null;
  });

  readonly rows = computed<LegendRow[]>(() =>
    this.tracks().map((t) => ({
      modelId: t.modelId,
      modelName: t.modelName,
      color: styleForModel(t.modelId).color,
      isOfficial: t.isOfficial,
      isConsensus: t.isConsensus,
      visible: this.visibleModelIds().has(t.modelId),
    }))
  );

  onRowEnter(event: MouseEvent, modelId: string): void {
    clearTimeout(this.tooltipTimer);
    const li = event.currentTarget as HTMLElement;
    this.tooltipTimer = setTimeout(() => {
      const rect = li.getBoundingClientRect();
      this.tooltipPos.set({ x: rect.right + 8, y: rect.top + rect.height / 2 });
      this.tooltipModelId.set(modelId);
    }, 1500);
  }

  onRowLeave(): void {
    clearTimeout(this.tooltipTimer);
    this.tooltipModelId.set(null);
  }

  ngOnDestroy(): void {
    clearTimeout(this.tooltipTimer);
  }
}
