import { Component, input, output } from '@angular/core';
import { StormSummary } from '../../core/storm.model';
import { colorForWindSpeed, categoryForWindSpeed } from '../../core/model-style';

@Component({
  selector: 'app-storm-list',
  standalone: true,
  templateUrl: './storm-list.component.html',
  styleUrl: './storm-list.component.scss',
})
export class StormListComponent {
  readonly storms = input<StormSummary[]>([]);
  readonly selectedAtcfId = input<string | null>(null);
  readonly loading = input(false);
  readonly error = input<string | null>(null);

  readonly pick = output<string>();

  colorForWindSpeed = colorForWindSpeed;
  categoryForWindSpeed = categoryForWindSpeed;
}
