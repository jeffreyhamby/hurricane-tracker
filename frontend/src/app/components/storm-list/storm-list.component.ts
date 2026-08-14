import { Component, computed, input, output } from '@angular/core';
import { StormCategory, StormSummary } from '../../core/storm.model';
import {
  accentColorForStorm,
  colorForWindSpeed,
  categoryForWindSpeed,
} from '../../core/model-style';

interface CategoryGroup {
  category: StormCategory;
  label: string;
  /** Shown once, under the group heading - not per storm - since it's a
   * property of the data source, not any individual storm. */
  note: string;
  storms: StormSummary[];
}

const GROUP_DEFS: { category: StormCategory; label: string; note: string }[] = [
  {
    category: 'hurricane',
    label: 'Hurricanes',
    note: 'Atlantic / E. & C. Pacific - NHC, updated continuously, full model guidance.',
  },
  {
    category: 'typhoon',
    label: 'Typhoons',
    note:
      'Western Pacific - NOAA IBTrACS, track history only (no public multi-model ' +
      'guidance exists for this basin), updated a few times a week.',
  },
  {
    category: 'cyclone',
    label: 'Cyclones',
    note:
      'Indian Ocean / Southern Hemisphere - NOAA IBTrACS, track history only, ' +
      'updated a few times a week.',
  },
];

@Component({
  selector: 'app-storm-list',
  standalone: true,
  templateUrl: './storm-list.component.html',
  styleUrl: './storm-list.component.scss',
})
export class StormListComponent {
  readonly storms = input<StormSummary[]>([]);
  readonly selectedIds = input<ReadonlySet<string>>(new Set());
  readonly loadingIds = input<ReadonlySet<string>>(new Set());
  readonly loading = input(false);
  readonly error = input<string | null>(null);

  readonly toggle = output<string>();

  colorForWindSpeed = colorForWindSpeed;
  categoryForWindSpeed = categoryForWindSpeed;
  accentColorForStorm = accentColorForStorm;

  readonly groups = computed<CategoryGroup[]>(() =>
    GROUP_DEFS.map((def) => ({
      ...def,
      storms: this.storms().filter((s) => s.category === def.category),
    })).filter((g) => g.storms.length > 0)
  );
}
