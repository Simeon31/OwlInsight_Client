import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  exhaustMap,
  filter,
  firstValueFrom,
  map,
  of,
  retry,
  Subscription,
  take,
  timeout,
  timer
} from 'rxjs';
import { SiteHeaderComponent } from './site-header.component';
import { AuthService } from '../auth/auth.service';
import { AnalysisError, AnalysisErrorContext } from '../Models/analysis-error';
import { HistoryList } from '../history/history-list';
import { historyTime, historyWhen } from '../history/history-date';
import {
  AnalysisStatus,
  BuildSystem,
  CorrectionSuggestion,
  DiagnosticCategory,
  isFinished,
  JAVA_ANALYSIS_MAX_LENGTH,
  JavaAnalysis,
  JavaAnalysisRequest,
  JavaAnalysisSummary,
  JavaDiagnostic,
  JavaVersions,
  SuggestionAction,
  SuggestionDecisionRequest
} from '../Models/java-analysis.model';

const ANALYSES_URL = '/api/java-analyses';
const POLL_INTERVAL_MS = 2000;
/** For one request while polling. */
const POLL_TIMEOUT_MS = 15 * 1000;
/** A short connection problem should not end the wait for an analysis that is still running. */
const POLL_RETRIES = 3;
/** For the whole wait: the service gives the model up to 180s; allow for queueing on top of that. */
const MAX_WAIT_MS = 6 * 60 * 1000;

/** Status lines shown while the analysis runs, by elapsed seconds. */
const WAIT_STAGES: ReadonlyArray<{ from: number; message: string }> = [
  { from: 0, message: 'Compiling your code…' },
  { from: 3, message: 'Looking up the Java Language Specification…' },
  { from: 10, message: 'Explaining the errors and preparing fixes…' },
  { from: 60, message: 'Still working. Code with many errors takes more time…' },
  { from: 150, message: 'Almost there. This is taking longer than usual…' }
];

const CATEGORY_LABELS: Record<DiagnosticCategory, string> = {
  SYNTAX: 'Syntax',
  LANGUAGE_LEVEL: 'Java version',
  TYPE: 'Type',
  SCOPE: 'Scope',
  API: 'API',
  OTHER: 'Other'
};

const STATUS_LABELS: Record<AnalysisStatus, string> = {
  QUEUED: 'Waiting',
  PROCESSING: 'Running',
  COMPLETED: 'Finished',
  FAILED: 'Failed'
};

/** Which analyses the history shows. */
export type HistoryFilter = 'ALL' | 'RUNNING' | 'FAILED';

const HISTORY_FILTERS: ReadonlyArray<{
  id: HistoryFilter;
  label: string;
  test: ((item: JavaAnalysisSummary) => boolean) | null;
}> = [
  { id: 'ALL', label: 'All', test: null },
  { id: 'RUNNING', label: 'Running', test: (item) => !isFinished(item.status) },
  { id: 'FAILED', label: 'Failed', test: (item) => item.status === 'FAILED' }
];

/** Editor contents that were replaced by a history entry. */
export interface CodeDraft {
  code: string;
  javaVersion: string;
  buildSystem: BuildSystem;
}

/** One line of code before and after a suggestion, for the preview. */
export interface SuggestionPreview {
  lineNumber: number;
  before: string;
  after: string;
}

@Component({
  selector: 'app-programming-analysis',
  imports: [SiteHeaderComponent],
  templateUrl: '../Pages/programming-analysis.html'
})
export class ProgrammingAnalysisComponent {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly errorContext: AnalysisErrorContext = {
    content: 'code',
    maxLength: JAVA_ANALYSIS_MAX_LENGTH
  };

  protected readonly maxLength = JAVA_ANALYSIS_MAX_LENGTH;
  protected readonly buildSystems: readonly BuildSystem[] = ['NONE', 'MAVEN', 'GRADLE'];
  protected readonly javaVersions = signal<string[]>(['8', '11', '17', '21']);
  protected readonly javaVersion = signal('21');
  protected readonly buildSystem = signal<BuildSystem>('NONE');
  protected readonly text = signal('');
  protected readonly status = signal('Ready');
  protected readonly busy = signal(false);
  protected readonly analysis = signal<JavaAnalysis | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly elapsedSeconds = signal(0);
  protected readonly decidingId = signal<string | null>(null);
  protected readonly previewId = signal<string | null>(null);
  /** True while a history entry is being fetched (nothing is being analyzed yet). */
  protected readonly opening = signal(false);
  protected readonly openError = signal<string | null>(null);
  protected readonly draft = signal<CodeDraft | null>(null);
  protected readonly historyFilters = HISTORY_FILTERS;
  protected readonly historyFilter = signal<HistoryFilter>('ALL');
  protected readonly historyTime = historyTime;
  protected readonly historyWhen = historyWhen;
  protected readonly history = new HistoryList<JavaAnalysisSummary>({
    id: (item) => item.requestId,
    createdAt: (item) => item.createdAt,
    searchText: (item) => item.preview ?? '',
    fetch: (limit) =>
      this.http
        .get<JavaAnalysisSummary[]>(`${ANALYSES_URL}?limit=${limit}`)
        .pipe(map((items) => ({ items })))
  });
  protected readonly shortcutKey = /Mac|iPhone|iPad|iPod/.test(navigator.userAgent) ? '⌘' : 'Ctrl';

  protected readonly textLength = computed(() => this.text().length);
  protected readonly overLimit = computed(() => this.textLength() > this.maxLength);

  protected readonly historyErrorMessage = computed(
    () => this.history.error()?.message(this.errorContext) ?? null
  );

  protected readonly waitMessage = computed(() => {
    if (this.opening()) {
      return 'Opening your analysis…';
    }
    const elapsed = this.elapsedSeconds();
    return WAIT_STAGES.filter((stage) => elapsed >= stage.from).at(-1)!.message;
  });

  protected readonly elapsedLabel = computed(() => {
    const seconds = this.elapsedSeconds();
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });

  /** True once the user has decided on every suggestion. */
  protected readonly allDecided = computed(() => {
    const result = this.analysis();
    return result !== null && result.status === 'COMPLETED' && result.pendingSuggestions === 0;
  });

  private polling?: Subscription;
  /** What was on screen before a history entry started to open; shown again if that fails. */
  private beforeOpening: JavaAnalysis | null = null;
  private elapsedTimer?: ReturnType<typeof setInterval>;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.polling?.unsubscribe();
      this.history.destroy();
      this.stopTimer();
    });
    this.loadJavaVersions();
    this.loadHistory();
  }

  protected categoryLabel(category: DiagnosticCategory): string {
    return CATEGORY_LABELS[category] ?? category;
  }

  protected updateCode(event: Event): void {
    this.text.set((event.target as HTMLTextAreaElement).value);
    this.status.set('Ready');
  }

  protected selectJavaVersion(event: Event): void {
    this.javaVersion.set((event.target as HTMLSelectElement).value);
  }

  protected selectBuildSystem(event: Event): void {
    this.buildSystem.set((event.target as HTMLSelectElement).value as BuildSystem);
  }

  protected async pasteCode(): Promise<void> {
    try {
      this.text.set(await navigator.clipboard.readText());
      this.status.set(this.overLimit() ? this.overLimitMessage() : 'Code pasted');
    } catch {
      this.status.set('Clipboard access unavailable');
    }
  }

  protected uploadCodeFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      this.text.set(String(reader.result ?? ''));
      this.status.set(this.overLimit() ? this.overLimitMessage() : 'File uploaded');
    };
    reader.onerror = () => this.status.set('Unable to read file');
    reader.readAsText(file);
    input.value = '';
  }

  // ---- analysis ------------------------------------------------------------------------------------

  protected startAnalysis(event: SubmitEvent): void {
    event.preventDefault();
    if (this.busy()) {
      return;
    }
    if (!this.auth.authenticated()) {
      this.auth.login();
      return;
    }
    const content = this.text();
    if (!content.trim()) {
      this.status.set('Write code to start');
      return;
    }
    if (content.length > this.maxLength) {
      this.status.set(this.overLimitMessage());
      return;
    }

    const body: JavaAnalysisRequest = {
      sourceCode: content,
      javaVersion: this.javaVersion(),
      buildSystem: this.buildSystem()
    };
    this.beginWait();
    this.polling = this.http.post<JavaAnalysis>(ANALYSES_URL, body).subscribe({
      next: (queued) => this.follow(queued),
      error: (error: unknown) => this.showRequestError(error)
    });
  }

  /** Re-runs a failed analysis (the service keeps the request, so nothing has to be pasted again). */
  protected rerun(): void {
    const current = this.analysis();
    if (!current || this.busy()) {
      return;
    }
    this.beginWait();
    this.polling = this.http.post<JavaAnalysis>(`${ANALYSES_URL}/${current.requestId}/rerun`, null).subscribe({
      next: (queued) => this.follow(queued),
      error: (error: unknown) => this.showRequestError(error)
    });
  }

  /** Stops waiting. The analysis keeps running on the server and shows up in the history. */
  protected cancelAnalysis(): void {
    this.polling?.unsubscribe();
    if (this.opening()) {
      this.endWait();
      this.analysis.set(this.beforeOpening);
      this.status.set('Ready');
      return;
    }
    this.stopWaiting('Stopped waiting. The analysis continues in the background.');
  }

  private stopWaiting(message: string): void {
    this.endWait();
    this.analysis.set(null); // an unfinished analysis would look like one without errors
    this.status.set(message);
    this.loadHistory();
  }

  // ---- history ---------------------------------------------------------------------------------------

  protected statusLabel(status: AnalysisStatus): string {
    return STATUS_LABELS[status] ?? status;
  }

  protected selectHistoryFilter(id: HistoryFilter): void {
    this.historyFilter.set(id);
    this.history.show(HISTORY_FILTERS.find((filter) => filter.id === id)!.test);
  }

  protected clearHistorySearch(): void {
    this.history.query.set('');
    this.selectHistoryFilter('ALL');
  }

  protected openHistory(summary: JavaAnalysisSummary): void {
    if (this.busy()) {
      return;
    }
    this.beforeOpening = this.analysis();
    const code = this.text();
    const unsaved = code.trim() !== '' && code !== this.beforeOpening?.sourceCode;
    this.beginWait();
    this.opening.set(true);
    this.status.set('Opening...');
    this.polling = this.http.get<JavaAnalysis>(`${ANALYSES_URL}/${summary.requestId}`).subscribe({
      next: (result) => {
        if (unsaved) {
          this.draft.set({ code, javaVersion: this.javaVersion(), buildSystem: this.buildSystem() });
        }
        this.opening.set(false);
        this.history.open.set(false);
        this.status.set('Analyzing...');
        this.text.set(result.sourceCode);
        this.javaVersion.set(result.javaVersion);
        this.buildSystem.set(result.buildSystem);
        this.follow(result);
      },
      error: (error: unknown) => {
        console.error('Unable to open the analysis', error);
        this.endWait();
        this.analysis.set(this.beforeOpening);
        this.status.set('Ready');
        this.openError.set(
          AnalysisError.from(error, AnalysisError.OPEN_FAILED).message(this.errorContext)
        );
      }
    });
  }

  protected restoreDraft(): void {
    const draft = this.draft();
    if (!draft || this.busy()) {
      return;
    }
    this.text.set(draft.code);
    this.javaVersion.set(draft.javaVersion);
    this.buildSystem.set(draft.buildSystem);
    this.analysis.set(null);
    this.error.set(null);
    this.previewId.set(null);
    this.draft.set(null);
    this.status.set('Draft restored');
  }

  // ---- following an analysis -------------------------------------------------------------------------

  /** Polls the analysis until it is COMPLETED or FAILED, for at most MAX_WAIT_MS. */
  private follow(start: JavaAnalysis): void {
    this.analysis.set(start);
    if (isFinished(start.status)) {
      this.finish(start);
      return;
    }
    this.polling?.unsubscribe();
    const poll = this.http
      .get<JavaAnalysis>(`${ANALYSES_URL}/${start.requestId}`)
      .pipe(timeout(POLL_TIMEOUT_MS), retry({ count: POLL_RETRIES, delay: POLL_INTERVAL_MS }));
    this.polling = timer(POLL_INTERVAL_MS, POLL_INTERVAL_MS)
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

  private finish(result: JavaAnalysis): void {
    this.endWait();
    this.analysis.set(result);
    if (result.status === 'FAILED') {
      this.status.set('Analysis failed');
    } else {
      this.status.set(result.diagnostics.length === 0 ? 'No syntax errors found' : 'Analysis complete');
    }
    this.loadHistory();
  }

  private showRequestError(error: unknown): void {
    console.error('Java analysis request failed', error);
    this.endWait();
    this.analysis.set(null);
    this.error.set(AnalysisError.from(error).message(this.errorContext));
    this.status.set('Analysis failed');
  }

  // ---- reviewing suggestions -------------------------------------------------------------------------

  protected togglePreview(suggestion: CorrectionSuggestion): void {
    this.previewId.set(this.previewId() === suggestion.suggestionId ? null : suggestion.suggestionId);
  }

  /** The affected line before and after applying only this suggestion. */
  protected preview(suggestion: CorrectionSuggestion): SuggestionPreview {
    const code = this.analysis()?.sourceCode ?? '';
    const lineStart = code.lastIndexOf('\n', suggestion.startOffset - 1) + 1;
    const newline = code.indexOf('\n', suggestion.endOffset);
    const lineEnd = newline < 0 ? code.length : newline;
    const before = code.slice(lineStart, lineEnd).replace(/\r$/, '');
    const after = (
      code.slice(lineStart, suggestion.startOffset) +
      suggestion.suggestedText +
      code.slice(suggestion.endOffset, lineEnd)
    ).replace(/\r$/, '');
    const lineNumber = code.slice(0, suggestion.startOffset).split('\n').length;
    return { lineNumber, before, after };
  }

  /** The line a diagnostic points at, to identify the affected fragment. */
  protected fragment(diagnostic: JavaDiagnostic): string {
    const code = this.analysis()?.sourceCode ?? '';
    return code.split('\n')[diagnostic.lineNumber - 1]?.replace(/\r$/, '') ?? '';
  }

  protected decide(suggestion: CorrectionSuggestion, userAction: SuggestionAction): void {
    const current = this.analysis();
    if (!current || this.decidingId()) {
      return;
    }
    this.decidingId.set(suggestion.suggestionId);
    const body: SuggestionDecisionRequest = { userAction };
    this.http
      .patch<JavaAnalysis>(`${ANALYSES_URL}/${current.requestId}/suggestions/${suggestion.suggestionId}`, body)
      .subscribe({
        next: (updated) => {
          // Another analysis may have been opened from the history in the meantime.
          if (this.analysis()?.requestId === updated.requestId) {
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

  protected async copyCorrectedCode(): Promise<void> {
    const corrected = this.analysis()?.correctedCode;
    if (!corrected) {
      return;
    }
    try {
      await navigator.clipboard.writeText(corrected);
      this.status.set('Corrected code copied');
    } catch {
      this.status.set('Clipboard access unavailable');
    }
  }

  /** Puts the corrected code in the editor, so the user can edit it or analyse it again. */
  protected useCorrectedCode(): void {
    const corrected = this.analysis()?.correctedCode;
    if (corrected === undefined) {
      return;
    }
    this.text.set(corrected);
    this.analysis.set(null);
    this.previewId.set(null);
    this.status.set('Corrected code moved to the editor. Start a new analysis to check it again.');
  }

  // ---- data loading ----------------------------------------------------------------------------------

  private async loadJavaVersions(): Promise<void> {
    try {
      const versions = await firstValueFrom(this.http.get<JavaVersions>(`${ANALYSES_URL}/java-versions`));
      if (versions.supported.length > 0) {
        this.javaVersions.set(versions.supported);
        this.javaVersion.set(versions.defaultVersion);
      }
    } catch {
      // Keep the built-in list; the service validates the version anyway.
    }
  }

  private loadHistory(): void {
    if (this.auth.authenticated()) {
      this.history.load();
    }
  }

  // ---- helpers ---------------------------------------------------------------------------------------

  private beginWait(): void {
    this.polling?.unsubscribe();
    this.busy.set(true);
    this.error.set(null);
    this.openError.set(null);
    this.analysis.set(null);
    this.previewId.set(null);
    this.status.set('Analyzing...');
    this.elapsedSeconds.set(0);
    this.stopTimer();
    this.elapsedTimer = setInterval(() => this.elapsedSeconds.update((s) => s + 1), 1000);
  }

  private endWait(): void {
    this.busy.set(false);
    this.opening.set(false);
    this.stopTimer();
  }

  private stopTimer(): void {
    if (this.elapsedTimer !== undefined) {
      clearInterval(this.elapsedTimer);
      this.elapsedTimer = undefined;
    }
  }

  private overLimitMessage(): string {
    return `Code is longer than ${this.maxLength.toLocaleString('en-US')} characters. Shorten it to start.`;
  }

  private decisionMessage(action: SuggestionAction): string {
    if (action === 'ACCEPTED') {
      return 'Correction applied';
    }
    if (action === 'REJECTED') {
      return 'Correction rejected. Your code is unchanged.';
    }
    return 'Decision undone';
  }
}
