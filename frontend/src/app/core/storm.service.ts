import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { catchError, finalize, of, tap, timer, switchMap } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  StormDetail,
  StormSummary,
  adaptStormDetail,
  adaptStormSummary,
} from './storm.model';

@Injectable({ providedIn: 'root' })
export class StormService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  /** All currently active storms, refreshed on a timer. */
  readonly storms = signal<StormSummary[]>([]);
  readonly stormsLoading = signal(false);
  readonly stormsError = signal<string | null>(null);

  /** The storm currently shown on the map, including every model track. */
  readonly selectedStorm = signal<StormDetail | null>(null);
  readonly selectedStormLoading = signal(false);
  readonly selectedStormError = signal<string | null>(null);

  /** Starts polling the active-storm list every `environment.refreshIntervalMs`.
   * Call once from the root component. */
  startPollingStorms() {
    return timer(0, environment.refreshIntervalMs)
      .pipe(switchMap(() => this.loadStorms()))
      .subscribe();
  }

  loadStorms() {
    this.stormsLoading.set(true);
    this.stormsError.set(null);
    return this.http.get<any[]>(`${this.baseUrl}/storms`).pipe(
      tap((raw) => this.storms.set(raw.map(adaptStormSummary))),
      catchError((err) => {
        this.stormsError.set(this.describeError(err));
        return of([]);
      }),
      finalize(() => this.stormsLoading.set(false))
    );
  }

  selectStorm(atcfId: string) {
    this.selectedStormLoading.set(true);
    this.selectedStormError.set(null);
    this.http
      .get<any>(`${this.baseUrl}/storms/${atcfId}`)
      .pipe(
        tap((raw) => this.selectedStorm.set(adaptStormDetail(raw))),
        catchError((err) => {
          this.selectedStormError.set(this.describeError(err));
          return of(null);
        }),
        finalize(() => this.selectedStormLoading.set(false))
      )
      .subscribe();
  }

  clearSelection() {
    this.selectedStorm.set(null);
    this.selectedStormError.set(null);
  }

  private describeError(err: any): string {
    if (err?.status === 0) {
      return `Can't reach the API at ${this.baseUrl}. Is the backend running?`;
    }
    return err?.error?.detail ?? err?.message ?? 'Something went wrong.';
  }
}
