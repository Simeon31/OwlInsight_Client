import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  exhaustMap,
  filter,
  forkJoin,
  map,
  Observable,
  of,
  retry,
  Subscription,
  switchMap,
  take,
  timeout,
  timer
} from 'rxjs';
import { SiteHeaderComponent } from './site-header.component';
import { AuthService } from '../auth/auth.service';
import { AnalysisError, AnalysisErrorContext } from '../Models/analysis-error';
import { isFinished } from '../Models/analysis-status';
import { HistoryEntries, HistoryList } from '../history/history-list';
import { historyTime, historyWhen } from '../history/history-date';
import {
  ENGLISH_ANALYSIS_MAX_LENGTH,
  ENGLISH_ANALYSIS_MAX_PAGE_SIZE,
  EnglishAnalysis,
  EnglishAnalysisPage,
  EnglishAnalysisRequest,
  IssueType,
  Suggestion,
  SuggestionAction,
  SuggestionDecisionRequest
} from '../Models/english-analysis.model';

const ANALYSES_URL = '/api/analyses';
const POLL_INTERVAL_MS = 2000;
/** For one request while polling. */
const POLL_TIMEOUT_MS = 15 * 1000;
/** For the whole wait: the service may need up to 180s per model call, plus time in its queue. */
const MAX_WAIT_MS = 6 * 60 * 1000;
/** A short connection problem should not end the wait for an analysis that is still running. */
const POLL_RETRIES = 3;

/** Status lines shown while the analysis runs, by elapsed seconds. */
const WAIT_STAGES: ReadonlyArray<{ from: number; message: string }> = [
  { from: 0, message: 'Reading your text…' },
  { from: 8, message: 'Checking spelling, punctuation and grammar…' },
  { from: 25, message: 'Comparing with the grammar book…' },
  { from: 50, message: 'Still working. Longer texts take more time…' },
  { from: 120, message: 'Almost there. This is taking longer than usual…' }
];

const ISSUE_LABELS: Record<IssueType, string> = {
  SPELLING: 'Spelling',
  PUNCTUATION: 'Punctuation',
  GRAMMAR: 'Grammar',
  SEMANTICS: 'Meaning',
  SYNTAX: 'Sentence structure'
};

/** Characters of a text shown in the history. */
const EXCERPT_LENGTH = 140;

/** A piece of a history excerpt; `issue` marks words with a suggestion still to review. */
export interface ExcerptPart {
  text: string;
  issue: boolean;
}

@Component({
  selector: 'app-human-analysis',
  imports: [SiteHeaderComponent],
  templateUrl: '../Pages/human-analysis.html'
})
export class HumanAnalysisComponent {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly errorContext: AnalysisErrorContext = {
    content: 'text',
    maxLength: ENGLISH_ANALYSIS_MAX_LENGTH
  };

  protected readonly maxLength = ENGLISH_ANALYSIS_MAX_LENGTH;
  protected readonly text = signal('');
  protected readonly status = signal('Ready');
  protected readonly busy = signal(false);
  protected readonly analysis = signal<EnglishAnalysis | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly elapsedSeconds = signal(0);
  protected readonly decidingId = signal<string | null>(null);
  /** The draft that was in the editor when a history entry replaced it. */
  protected readonly draft = signal<string | null>(null);
  protected readonly onlyToReview = signal(false);
  protected readonly historyTime = historyTime;
  protected readonly historyWhen = historyWhen;

  protected readonly history = new HistoryList<EnglishAnalysis>({
    id: (item) => item.analysisId,
    createdAt: (item) => item.createdAt,
    searchText: (item) => item.originalText,
    fetch: (limit) => this.fetchHistory(limit)
  });
  protected readonly historyErrorMessage = computed(
    () => this.history.error()?.message(this.errorContext) ?? null
  );
  protected readonly shortcutKey = /Mac|iPhone|iPad|iPod/.test(navigator.userAgent) ? '⌘' : 'Ctrl';

  protected readonly textLength = computed(() => this.text().length);
  protected readonly overLimit = computed(() => this.textLength() > this.maxLength);

  protected readonly waitMessage = computed(() => {
    const elapsed = this.elapsedSeconds();
    return WAIT_STAGES.filter((stage) => elapsed >= stage.from).at(-1)!.message;
  });

  protected readonly elapsedLabel = computed(() => {
    const seconds = this.elapsedSeconds();
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });

  protected readonly pendingCount = computed(() => {
    const result = this.analysis();
    return result ? this.toReview(result) : 0;
  });

  private request?: Subscription;
  private timer?: ReturnType<typeof setInterval>;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.history.destroy();
      this.request?.unsubscribe();
      this.stopTimer();
    });
    this.loadHistory();
  }

  protected issueLabel(type: IssueType): string {
    return ISSUE_LABELS[type] ?? type;
  }

  protected updateText(event: Event): void {
    this.text.set((event.target as HTMLTextAreaElement).value);
    this.status.set('Ready');
  }

  // ---- history ---------------------------------------------------------------------------------------

  protected toReview(item: EnglishAnalysis): number {
    return item.suggestions.filter((s) => s.userAction === 'PENDING').length;
  }

  protected isRunning(item: EnglishAnalysis): boolean {
    return !isFinished(item.status);
  }

  protected historyState(item: EnglishAnalysis): string {
    if (item.status === 'FAILED') {
      return 'Failed';
    }
    if (this.isRunning(item)) {
      return item.status === 'QUEUED' ? 'Waiting' : 'Running';
    }
    const toReview = this.toReview(item);
    if (toReview > 0) {
      return `${toReview} to review`;
    }
    return item.suggestions.length > 0 ? 'Reviewed' : 'No issues';
  }

  /** The start of the text, split so that words still to review can be underlined. */
  protected excerpt(item: EnglishAnalysis): ExcerptPart[] {
    const text = item.originalText;
    const end = Math.min(text.length, EXCERPT_LENGTH);
    const issues = item.suggestions
      .filter(
        (s) =>
          s.userAction === 'PENDING' &&
          s.endOffset > s.startOffset &&
          text.slice(s.startOffset, s.endOffset) === s.originalText
      )
      .sort((a, b) => a.startOffset - b.startOffset);

    const parts: ExcerptPart[] = [];
    let position = 0;
    for (const issue of issues) {
      if (issue.startOffset < position || issue.startOffset >= end) {
        continue;
      }
      parts.push({ text: text.slice(position, issue.startOffset), issue: false });
      position = Math.min(issue.endOffset, end);
      parts.push({ text: text.slice(issue.startOffset, position), issue: true });
    }
    parts.push({ text: text.slice(position, end) + (end < text.length ? '…' : ''), issue: false });
    return parts.filter((part) => part.text !== '');
  }

  protected showOnlyToReview(only: boolean): void {
    this.onlyToReview.set(only);
    this.history.show(only ? (item) => this.toReview(item) > 0 : null);
  }

  protected clearHistorySearch(): void {
    this.history.query.set('');
    this.showOnlyToReview(false);
  }

  protected openHistory(item: EnglishAnalysis): void {
    if (this.busy()) {
      return;
    }
    const current = this.text();
    const saved = this.history.items().some((other) => other.originalText === current.trim());
    if (current.trim() && !saved) {
      this.draft.set(current);
    }
    this.text.set(item.originalText);
    this.history.open.set(false);
    if (this.isRunning(item)) {
      this.beginWait();
      this.follow(item);
      return;
    }
    this.error.set(null);
    this.analysis.set(item);
    this.status.set('Opened from history');
  }

  protected restoreDraft(): void {
    const draft = this.draft();
    if (draft === null || this.busy()) {
      return;
    }
    this.text.set(draft);
    this.analysis.set(null);
    this.error.set(null);
    this.draft.set(null);
    this.status.set('Draft restored');
  }

  // ---- editor and analysis ---------------------------------------------------------------------------

  protected async pasteText(): Promise<void> {
    try {
      this.text.set(await navigator.clipboard.readText());
      this.status.set(this.overLimit() ? this.overLimitMessage() : 'Text pasted');
    } catch {
      this.status.set('Clipboard access unavailable');
    }
  }

  protected uploadText(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      this.text.set(String(reader.result ?? ''));
      this.status.set(this.overLimit() ? this.overLimitMessage() : 'Text uploaded');
    };
    reader.onerror = () => this.status.set('Unable to read file');
    reader.readAsText(file);
    input.value = '';
  }

  protected startAnalysis(event: SubmitEvent): void {
    event.preventDefault();
    if (this.busy()) {
      return;
    }
    if (!this.auth.authenticated()) {
      this.auth.login();
      return;
    }

    const content = this.text().trim();
    if (!content) {
      this.status.set('Add text to start');
      return;
    }
    if (content.length > this.maxLength) {
      this.status.set(this.overLimitMessage());
      return;
    }

    this.beginWait();
    const body: EnglishAnalysisRequest = { text: content };
    this.request = this.http.post<EnglishAnalysis>(ANALYSES_URL, body).subscribe({
      next: (queued) => this.follow(queued),
      error: (error: unknown) => this.showRequestError(error)
    });
  }

  /** Re-runs a failed analysis; the service still has the text. */
  protected rerun(): void {
    const current = this.analysis();
    if (!current || this.busy()) {
      return;
    }
    this.text.set(current.originalText);
    this.beginWait();
    this.request = this.http
      .post<EnglishAnalysis>(`${ANALYSES_URL}/${current.analysisId}/rerun`, null)
      .subscribe({
        next: (queued) => this.follow(queued),
        error: (error: unknown) => this.showRequestError(error)
      });
  }

  /** Stops waiting. The analysis keeps running on the server and shows up in the history. */
  protected stopWaiting(
    message = 'Stopped waiting. The analysis continues in the background.'
  ): void {
    this.request?.unsubscribe();
    this.endWait();
    this.status.set(message);
    this.loadHistory();
  }

  /** Polls the analysis until it is COMPLETED or FAILED, for at most MAX_WAIT_MS. */
  private follow(start: EnglishAnalysis): void {
    this.history.put(start);
    if (isFinished(start.status)) {
      this.finish(start);
      return;
    }
    const poll = this.http
      .get<EnglishAnalysis>(`${ANALYSES_URL}/${start.analysisId}`)
      .pipe(timeout(POLL_TIMEOUT_MS), retry({ count: POLL_RETRIES, delay: POLL_INTERVAL_MS }));
    this.request = timer(POLL_INTERVAL_MS, POLL_INTERVAL_MS)
      .pipe(
        // Not switchMap: it would abort every response that takes longer than the interval.
        exhaustMap(() => poll),
        filter((result) => isFinished(result.status)),
        take(1),
        // After the filter, so that replies saying "still running" do not restart the limit.
        timeout({ first: MAX_WAIT_MS, with: () => of(null) })
      )
      .subscribe({
        next: (result) =>
          result
            ? this.finish(result)
            : this.stopWaiting('Taking longer than usual. Check your history for the result later.'),
        error: (error: unknown) => this.showRequestError(error)
      });
  }

  private finish(result: EnglishAnalysis): void {
    this.endWait();
    this.analysis.set(result);
    this.history.put(result);
    this.loadHistory();
    this.status.set(result.status === 'FAILED' ? 'Analysis failed' : 'Analysis complete');
  }

  private showRequestError(error: unknown): void {
    console.error('Unable to analyze text', error);
    this.endWait();
    this.error.set(AnalysisError.from(error).message(this.errorContext));
    this.status.set('Analysis failed');
  }

  protected decide(suggestion: Suggestion, userAction: SuggestionAction): void {
    const current = this.analysis();
    if (!current || this.decidingId()) {
      return;
    }

    this.decidingId.set(suggestion.suggestionId);
    const body: SuggestionDecisionRequest = { userAction };
    this.http
      .patch<EnglishAnalysis>(
        `${ANALYSES_URL}/${current.analysisId}/suggestions/${suggestion.suggestionId}`,
        body
      )
      .subscribe({
        next: (updated) => {
          this.history.put(updated);
          // Another analysis may have been opened from the history in the meantime.
          if (this.analysis()?.analysisId === updated.analysisId) {
            this.analysis.set(updated);
          }
          this.decidingId.set(null);
          this.status.set(this.decisionMessage(userAction));
        },
        error: (error: unknown) => {
          console.error('Unable to save suggestion decision', error);
          this.decidingId.set(null);
          this.status.set(
            AnalysisError.from(error, AnalysisError.SAVE_FAILED).message(this.errorContext)
          );
        }
      });
  }

  protected async copyCorrectedText(): Promise<void> {
    const corrected = this.analysis()?.correctedText;
    if (!corrected) {
      return;
    }
    try {
      await navigator.clipboard.writeText(corrected);
      this.status.set('Corrected text copied');
    } catch {
      this.status.set('Clipboard access unavailable');
    }
  }

  private loadHistory(): void {
    if (this.auth.authenticated()) {
      this.history.load();
    }
  }

  /**
   * The most recent analyses with their suggestions. The list endpoint leaves suggestions out, so
   * each completed analysis is fetched once. Others are fetched again, because they still change.
   */
  private fetchHistory(limit: number): Observable<HistoryEntries<EnglishAnalysis>> {
    const size = Math.min(limit, ENGLISH_ANALYSIS_MAX_PAGE_SIZE);
    const pages = Array.from({ length: Math.ceil(limit / size) }, (_, page) =>
      this.http.get<EnglishAnalysisPage>(ANALYSES_URL, { params: { page, size } })
    );
    const known = (id: string) =>
      this.history.items().find((item) => item.analysisId === id && item.status === 'COMPLETED');

    return forkJoin(pages).pipe(
      switchMap((loaded) => {
        const total = loaded[0].totalItems;
        const ids = loaded.flatMap((page) => page.items.map((item) => item.analysisId)).slice(0, limit);
        if (ids.length === 0) {
          return of({ items: [], total });
        }
        const analyses = ids.map((id) => {
          const item = known(id);
          return item ? of(item) : this.http.get<EnglishAnalysis>(`${ANALYSES_URL}/${id}`);
        });
        return forkJoin(analyses).pipe(
          // Prefer the copy on the page: a suggestion may have been decided while this was loading.
          map((items) => ({ items: items.map((item) => known(item.analysisId) ?? item), total }))
        );
      })
    );
  }

  private beginWait(): void {
    this.busy.set(true);
    this.error.set(null);
    this.analysis.set(null);
    this.status.set('Analyzing...');
    this.elapsedSeconds.set(0);
    this.stopTimer();
    this.timer = setInterval(() => this.elapsedSeconds.update((s) => s + 1), 1000);
  }

  private endWait(): void {
    this.busy.set(false);
    this.stopTimer();
  }

  private stopTimer(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private overLimitMessage(): string {
    return `Text is longer than ${this.maxLength.toLocaleString('en-US')} characters. Shorten it to start.`;
  }

  private decisionMessage(action: SuggestionAction): string {
    if (action === 'ACCEPTED') {
      return 'Suggestion accepted';
    }
    if (action === 'REJECTED') {
      return 'Suggestion rejected';
    }
    return 'Decision undone';
  }
}
