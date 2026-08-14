import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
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

  /** Which storms the user has checked on, and their loaded detail (tracks,
   * best track, etc). Multiple storms can be shown on the map at once. */
  readonly selectedIds = signal<ReadonlySet<string>>(new Set());
  private readonly stormDetails = signal<ReadonlyMap<string, StormDetail>>(new Map());
  readonly loadingIds = signal<ReadonlySet<string>>(new Set());
  private readonly errorsById = signal<ReadonlyMap<string, string>>(new Map());

  /** Loaded detail for every currently-selected storm, in the same order as
   * `storms`. A storm stays out of this list until its fetch resolves, so
   * consumers never see a partially-populated StormDetail. */
  readonly selectedStorms = computed<StormDetail[]>(() => {
    const ids = this.selectedIds();
    const details = this.stormDetails();
    return this.storms()
      .filter((s) => ids.has(s.atcfId))
      .map((s) => details.get(s.atcfId))
      .filter((d): d is StormDetail => !!d);
  });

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

  isSelected(atcfId: string): boolean {
    return this.selectedIds().has(atcfId);
  }

  isLoading(atcfId: string): boolean {
    return this.loadingIds().has(atcfId);
  }

  errorFor(atcfId: string): string | null {
    return this.errorsById().get(atcfId) ?? null;
  }

  /** Check/uncheck a storm. Checking fetches its tracks; unchecking just
   * drops it from the selection (cached detail is discarded, not reused, so
   * re-checking later always shows fresh data). */
  toggleStorm(atcfId: string): void {
    if (this.isSelected(atcfId)) {
      this.deselectStorm(atcfId);
    } else {
      this.selectStorm(atcfId);
    }
  }

  private selectStorm(atcfId: string): void {
    this.selectedIds.set(new Set([...this.selectedIds(), atcfId]));
    this.setLoading(atcfId, true);
    this.setError(atcfId, null);

    this.http
      .get<any>(`${this.baseUrl}/storms/${atcfId}`)
      .pipe(
        tap((raw) => {
          const detail = adaptStormDetail(raw);
          const next = new Map(this.stormDetails());
          next.set(atcfId, detail);
          this.stormDetails.set(next);
        }),
        catchError((err) => {
          this.setError(atcfId, this.describeError(err));
          return of(null);
        }),
        finalize(() => this.setLoading(atcfId, false))
      )
      .subscribe();
  }

  private deselectStorm(atcfId: string): void {
    const nextIds = new Set(this.selectedIds());
    nextIds.delete(atcfId);
    this.selectedIds.set(nextIds);

    const nextDetails = new Map(this.stormDetails());
    nextDetails.delete(atcfId);
    this.stormDetails.set(nextDetails);

    this.setError(atcfId, null);
  }

  clearSelection(): void {
    this.selectedIds.set(new Set());
    this.stormDetails.set(new Map());
    this.errorsById.set(new Map());
  }

  private setLoading(atcfId: string, loading: boolean): void {
    const next = new Set(this.loadingIds());
    loading ? next.add(atcfId) : next.delete(atcfId);
    this.loadingIds.set(next);
  }

  private setError(atcfId: string, message: string | null): void {
    const next = new Map(this.errorsById());
    if (message) {
      next.set(atcfId, message);
    } else {
      next.delete(atcfId);
    }
    this.errorsById.set(next);
  }

  private describeError(err: any): string {
    if (err?.status === 0) {
      return `Can't reach the API at ${this.baseUrl}. Is the backend running?`;
    }
    return err?.error?.detail ?? err?.message ?? 'Something went wrong.';
  }
}
