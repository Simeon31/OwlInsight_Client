import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../auth/auth.service';
import { CorrectionCheck, JavaAnalysis } from '../Models/java-analysis.model';
import { ProgrammingAnalysisComponent } from './programming-analysis.component';

const CODE = 'class A { int x = 5 }';

function completed(correctionCheck: CorrectionCheck | null | undefined): JavaAnalysis {
  return {
    requestId: 'r1',
    javaVersion: '21',
    buildSystem: 'NONE',
    status: 'COMPLETED',
    sourceCode: CODE,
    correctedCode: CODE,
    correctionCheck,
    pendingSuggestions: 0,
    createdAt: '2026-12-14T10:00:00Z',
    diagnostics: [
      {
        diagnosticId: 'd1',
        code: 'compiler.err.expected',
        category: 'SYNTAX',
        severity: 'ERROR',
        message: "';' expected",
        startOffset: 19,
        endOffset: 19,
        lineNumber: 1,
        columnNumber: 20,
        suggestion: null
      }
    ]
  };
}

describe('ProgrammingAnalysisComponent correction check', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ProgrammingAnalysisComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { authenticated: signal(true), userName: signal('Test') } }
      ]
    });
  });

  /** Submits code, answers with the finished analysis and returns the message shown, if any. */
  async function messageFor(check: CorrectionCheck | null | undefined): Promise<Element | null> {
    const fixture = TestBed.createComponent(ProgrammingAnalysisComponent);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const editor = page.querySelector('textarea')!;
    editor.value = CODE;
    editor.dispatchEvent(new Event('input'));
    page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    TestBed.inject(HttpTestingController)
      .expectOne((request) => request.method === 'POST')
      .flush(completed(check));
    await fixture.whenStable();
    expect(page.querySelector('.suggestion-list')).not.toBeNull();
    return page.querySelector('.correction-check');
  }

  it('says when all corrections together fix the code', async () => {
    expect((await messageFor('PASSED'))?.textContent).toContain('your code has no syntax errors');
  });

  it('warns when errors remain', async () => {
    expect((await messageFor('ERRORS_REMAIN'))?.textContent).toContain('some syntax errors remain');
  });

  it('shows nothing when the corrections were not checked', async () => {
    expect(await messageFor(null)).toBeNull();
  });

  it('shows nothing for a service that does not send the result', async () => {
    expect(await messageFor(undefined)).toBeNull();
  });
});

describe('ProgrammingAnalysisComponent polling', () => {
  const URL = '/api/java-analyses';
  const POLL_MS = 2000;
  let fixture: ComponentFixture<ProgrammingAnalysisComponent>;
  let results: Element;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [ProgrammingAnalysisComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { authenticated: signal(true), userName: signal('Test') } }
      ]
    });
    fixture = TestBed.createComponent(ProgrammingAnalysisComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    results = page.querySelector('.results-card')!;
    const editor = page.querySelector('textarea')!;
    editor.value = CODE;
    editor.dispatchEvent(new Event('input'));
    page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    http.expectOne((request) => request.method === 'POST').flush(running());
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  function running(): JavaAnalysis {
    return { ...completed(null), status: 'PROCESSING', diagnostics: [] };
  }

  it('waits for a slow response instead of aborting it', () => {
    vi.advanceTimersByTime(POLL_MS);
    const slow = http.expectOne(`${URL}/r1`);
    vi.advanceTimersByTime(POLL_MS * 2);
    expect(slow.cancelled).toBe(false);

    slow.flush(completed('PASSED'));
    fixture.detectChanges();
    expect(results.querySelector('.suggestion-list')).not.toBeNull();
  });

  it('stops waiting after 6 minutes, even though the service keeps answering', () => {
    for (let waited = POLL_MS; waited < 6 * 60 * 1000; waited += POLL_MS) {
      vi.advanceTimersByTime(POLL_MS);
      http.expectOne(`${URL}/r1`).flush(running());
    }
    fixture.detectChanges();
    expect(results.querySelector('[aria-busy]')).not.toBeNull();

    vi.advanceTimersByTime(POLL_MS);
    http.match(`${URL}/r1`);
    fixture.detectChanges();
    expect(results.querySelector('[aria-busy]')).toBeNull();
    expect(results.textContent).toContain('Taking longer than usual');
    expect(results.querySelector('.analysis-results')).toBeNull();

    vi.advanceTimersByTime(POLL_MS * 3);
    http.expectNone(`${URL}/r1`);
  });
});
