import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../auth/auth.service';
import { AnalysisStatus } from '../Models/analysis-status';
import { EnglishAnalysis } from '../Models/english-analysis.model';
import { HumanAnalysisComponent } from './human-analysis.component';

const TEXT = 'She go to school.';
const URL = '/api/analyses';
const POLL_MS = 2000;

function analysis(status: AnalysisStatus): EnglishAnalysis {
  return {
    analysisId: 'a1',
    status,
    failureReason: status === 'FAILED' ? 'The language model is down.' : null,
    originalText: TEXT,
    correctedText: TEXT,
    createdAt: '2026-12-14T10:00:00Z',
    suggestions:
      status !== 'COMPLETED'
        ? []
        : [
            {
              suggestionId: 's1',
              issueType: 'GRAMMAR',
              severity: 'ERROR',
              startOffset: 4,
              endOffset: 6,
              originalText: 'go',
              suggestedText: 'goes',
              explanation: 'Third person singular.',
              userAction: 'PENDING',
              createdAt: '2026-12-14T10:00:00Z'
            }
          ]
  };
}

describe('HumanAnalysisComponent background analysis', () => {
  let fixture: ComponentFixture<HumanAnalysisComponent>;
  let page: HTMLElement;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      imports: [HumanAnalysisComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { authenticated: signal(true), userName: signal('Test') } }
      ]
    });
    fixture = TestBed.createComponent(HumanAnalysisComponent);
    page = fixture.nativeElement as HTMLElement;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Answers the history's list request, and the request for the one analysis in it, if made. */
  function answerHistory(status?: AnalysisStatus): void {
    const items = status ? [analysis(status)] : [];
    http
      .expectOne((request) => request.url === URL && request.method === 'GET')
      .flush({ items, page: 0, size: 20, totalItems: items.length });
    if (status) {
      http.match(`${URL}/a1`).forEach((request) => request.flush(analysis(status)));
    }
    fixture.detectChanges();
  }

  function submit(): void {
    const editor = page.querySelector('textarea')!;
    editor.value = TEXT;
    editor.dispatchEvent(new Event('input'));
    page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    http.expectOne((request) => request.url === URL && request.method === 'POST').flush(analysis('QUEUED'));
    fixture.detectChanges();
  }

  function answerPoll(status: AnalysisStatus): void {
    vi.advanceTimersByTime(POLL_MS);
    http.expectOne(`${URL}/a1`).flush(analysis(status));
    fixture.detectChanges();
  }

  function click(label: string): void {
    const button = [...page.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
    expect(button, label).toBeDefined();
    button!.click();
    fixture.detectChanges();
  }

  const results = () => page.querySelector('.results-card')!;

  it('polls until the analysis is completed', () => {
    answerHistory();
    submit();
    expect(results().textContent).not.toContain('No issues found');
    answerPoll('PROCESSING');
    expect(results().querySelector('[aria-busy]')).not.toBeNull();
    answerPoll('COMPLETED');

    expect(results().querySelectorAll('.suggestion')).toHaveLength(1);
    vi.advanceTimersByTime(POLL_MS * 3);
    http.expectNone(`${URL}/a1`);
  });

  it('shows why an analysis failed and re-runs it', () => {
    answerHistory();
    submit();
    answerPoll('FAILED');
    answerHistory('FAILED');
    expect(results().textContent).toContain('The language model is down.');

    click('Re-run analysis');
    http.expectOne(`${URL}/a1/rerun`).flush(analysis('QUEUED'));
    answerPoll('COMPLETED');
    expect(results().querySelectorAll('.suggestion')).toHaveLength(1);
  });

  it('survives a short connection problem', () => {
    answerHistory();
    submit();
    vi.advanceTimersByTime(POLL_MS);
    http.expectOne(`${URL}/a1`).error(new ProgressEvent('error'));
    answerPoll('COMPLETED');
    expect(results().querySelectorAll('.suggestion')).toHaveLength(1);
  });

  it('waits for a slow response instead of aborting it', () => {
    answerHistory();
    submit();
    vi.advanceTimersByTime(POLL_MS);
    const slow = http.expectOne(`${URL}/a1`);
    vi.advanceTimersByTime(POLL_MS * 2);
    expect(slow.cancelled).toBe(false);
    slow.flush(analysis('COMPLETED'));
    fixture.detectChanges();
    expect(results().querySelectorAll('.suggestion')).toHaveLength(1);
  });

  it('stops waiting after 6 minutes, even though the service keeps answering', () => {
    answerHistory();
    submit();
    for (let waited = POLL_MS; waited < 6 * 60 * 1000; waited += POLL_MS) {
      vi.advanceTimersByTime(POLL_MS);
      http.expectOne(`${URL}/a1`).flush(analysis('PROCESSING'));
    }
    fixture.detectChanges();
    expect(results().querySelector('[aria-busy]')).not.toBeNull();

    vi.advanceTimersByTime(POLL_MS);
    http.match(`${URL}/a1`);
    answerHistory('PROCESSING');
    expect(results().querySelector('[aria-busy]')).toBeNull();
    expect(results().textContent).toContain('Taking longer than usual');
    vi.advanceTimersByTime(POLL_MS * 3);
    http.expectNone(`${URL}/a1`);
  });

  it('stops polling on request and can pick the analysis up again from the history', () => {
    answerHistory();
    submit();
    click('Stop waiting');
    answerHistory('PROCESSING');
    vi.advanceTimersByTime(POLL_MS * 3);
    http.expectNone(`${URL}/a1`);
    expect(page.querySelector('.history-state')?.textContent).toContain('Running');
    expect(results().textContent).not.toContain('No issues found');

    page.querySelector<HTMLButtonElement>('button.history-sheet')!.click();
    answerPoll('COMPLETED');
    expect(results().querySelectorAll('.suggestion')).toHaveLength(1);
    expect(page.querySelector('.history-state')?.textContent).toContain('Open now');
  });
});
