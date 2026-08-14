import { Component, computed, input, output } from '@angular/core';
import { ModelTrack } from '../../core/storm.model';
import { styleForModel } from '../../core/model-style';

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
export class ModelLegendComponent {
  readonly tracks = input<ModelTrack[]>([]);
  readonly visibleModelIds = input<ReadonlySet<string>>(new Set());
  /** True once at least one storm is checked, even if none of them have
   * model guidance - lets the empty-state message be accurate either way. */
  readonly hasSelection = input(false);

  readonly toggleModel = output<string>();
  readonly showAll = output<void>();
  readonly hideAll = output<void>();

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
}
