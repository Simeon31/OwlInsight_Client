import { computed, signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { AnalysisError } from '../Models/analysis-error';
import { historyDay } from './history-date';

export const HISTORY_PAGE_SIZE = 5;
/** Entries shown while the history is closed. */
const RECENT_COUNT = 3;

export interface HistoryDay<T> {
  day: string;
  items: T[];
}

export interface HistoryEntries<T> {
  /** The most recent entries, newest first. */
  items: T[];
  /** How many entries exist in all, when the service reports it. */
  total?: number;
}

export interface HistoryListOptions<T> {
  id: (item: T) => string;
  createdAt: (item: T) => string;
  /** The text the search box looks in. */
  searchText: (item: T) => string;
  /** Loads the `limit` most recent entries. */
  fetch: (limit: number) => Observable<HistoryEntries<T>>;
}

/**
 * State of a paged analysis history: loading, search, filter and the visible page.
 *
 * An older page is reached by asking for the N most recent entries with a larger N, so new analyses
 * never shift entries between pages. Search and filter work on the entries loaded so far.
 */
export class HistoryList<T> {
  readonly open = signal(false);
  readonly query = signal('');
  readonly loading = signal(false);
  readonly error = signal<AnalysisError | null>(null);
  readonly items = signal<T[]>([]);
  /** True when the service may have entries older than the loaded ones. */
  readonly mayHaveOlder = signal(false);

  private readonly total = signal<number | null>(null);
  private readonly filter = signal<((item: T) => boolean) | null>(null);
  private readonly requestedPage = signal(0);
  private limit = HISTORY_PAGE_SIZE;
  private request?: Subscription;

  constructor(private readonly options: HistoryListOptions<T>) {}

  readonly recent = computed(() => this.items().slice(0, RECENT_COUNT));
  readonly filtering = computed(() => this.filter() !== null || this.query().trim() !== '');

  readonly matches = computed(() => {
    const filter = this.filter();
    const query = this.query().trim().toLowerCase();
    return this.items().filter(
      (item) =>
        (!filter || filter(item)) && this.options.searchText(item).toLowerCase().includes(query)
    );
  });

  readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.matches().length / HISTORY_PAGE_SIZE))
  );
  /** Number of pages to show, or null while it is unknown (older entries may still match). */
  readonly knownPageCount = computed(() => {
    const total = this.total();
    if (!this.mayHaveOlder()) {
      return this.pageCount();
    }
    return total === null || this.filtering() ? null : Math.ceil(total / HISTORY_PAGE_SIZE);
  });
  readonly page = computed(() => Math.min(this.requestedPage(), this.pageCount() - 1));
  readonly hasNewer = computed(() => this.page() > 0);
  readonly hasOlder = computed(() => this.page() < this.pageCount() - 1 || this.mayHaveOlder());

  /** The visible page, grouped by day. */
  readonly days = computed(() => {
    const start = this.page() * HISTORY_PAGE_SIZE;
    const days: HistoryDay<T>[] = [];
    for (const item of this.matches().slice(start, start + HISTORY_PAGE_SIZE)) {
      const day = historyDay(this.options.createdAt(item));
      const last = days.at(-1);
      if (last?.day === day) {
        last.items.push(item);
      } else {
        days.push({ day, items: [item] });
      }
    }
    return days;
  });

  toggle(): void {
    this.open.update((isOpen) => !isOpen);
    if (this.open()) {
      this.requestedPage.set(0);
      this.load();
    }
  }

  search(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.requestedPage.set(0);
  }

  show(filter: ((item: T) => boolean) | null): void {
    this.filter.set(filter);
    this.requestedPage.set(0);
  }

  newer(): void {
    this.requestedPage.set(Math.max(0, this.page() - 1));
  }

  older(): void {
    const next = this.page() + 1;
    if (next < this.pageCount()) {
      this.requestedPage.set(next);
    } else if (this.mayHaveOlder()) {
      // A partly filled page (while filtering) fills up first; only a full one moves on.
      const pageIsFull = this.matches().length === next * HISTORY_PAGE_SIZE;
      this.load(this.limit + HISTORY_PAGE_SIZE, () => {
        if (pageIsFull && next < this.pageCount()) {
          this.requestedPage.set(next);
        }
      });
    }
  }

  /** Loads (or refreshes) the most recent entries. What is already loaded stays on failure. */
  load(limit = this.limit, loaded?: () => void): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.options.fetch(limit).subscribe({
      next: ({ items, total }) => {
        this.limit = limit;
        this.items.set(items);
        this.total.set(total ?? null);
        this.mayHaveOlder.set(total === undefined ? items.length >= limit : items.length < total);
        this.loading.set(false);
        loaded?.();
      },
      error: (error: unknown) => {
        console.error('Unable to load the analysis history', error);
        this.error.set(AnalysisError.from(error, AnalysisError.HISTORY_FAILED));
        this.loading.set(false);
      }
    });
  }

  /** Adds an entry at the top, or replaces the one with the same id. */
  put(item: T): void {
    const id = this.options.id(item);
    this.items.update((items) =>
      items.some((other) => this.options.id(other) === id)
        ? items.map((other) => (this.options.id(other) === id ? item : other))
        : [item, ...items]
    );
  }

  destroy(): void {
    this.request?.unsubscribe();
  }
}
