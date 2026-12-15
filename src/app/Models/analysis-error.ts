import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';

/** What the user is analyzing; fills the `{content}` placeholder in messages. */
export type AnalysisContent = 'text' | 'code';

export interface AnalysisErrorContext {
  content: AnalysisContent;
  /** Fills the `{maxLength}` placeholder. */
  maxLength: number;
}

/**
 * User-facing analysis errors, written as a parameterized "enum" (TypeScript enums can't take
 * constructor arguments). Every message lives here: change one constant to change it everywhere.
 *
 * Placeholders: `{content}` ("text" / "code"), `{maxLength}` (character limit).
 */
export class AnalysisError {
  static readonly NETWORK = new AnalysisError(
    [0],
    'Could not reach the analysis service. Check your connection and try again.'
  );
  static readonly BAD_REQUEST = new AnalysisError(
    [400, 422],
    'The {content} could not be processed. Check it and try again.'
  );
  static readonly UNAUTHORIZED = new AnalysisError(
    [401],
    'Your session has expired. Log in again, then retry.'
  );
  static readonly FORBIDDEN = new AnalysisError(
    [403],
    'Your account is not allowed to run analyses.'
  );
  static readonly TOO_LARGE = new AnalysisError(
    [413],
    'The {content} is too long. Shorten it to under {maxLength} characters and try again.'
  );
  static readonly TOO_MANY_REQUESTS = new AnalysisError(
    [429],
    'Too many requests. Wait a moment, then try again.'
  );
  static readonly UNAVAILABLE = new AnalysisError(
    [502, 503, 504],
    'The analysis service is unavailable or took too long. Try again in a few minutes.'
  );
  static readonly SERVER_ERROR = new AnalysisError(
    [],
    'The analysis service is having problems. Try again in a few minutes.'
  );
  static readonly TIMEOUT = new AnalysisError(
    [],
    'The analysis took too long. Try again, or shorten the {content}.'
  );
  static readonly SAVE_FAILED = new AnalysisError(
    [],
    'Could not save your choice. Try again.'
  );
  static readonly HISTORY_FAILED = new AnalysisError(
    [],
    'Your history did not load. You can still start a new analysis.'
  );
  static readonly OPEN_FAILED = new AnalysisError(
    [],
    'That analysis could not be opened. Try again.'
  );
  static readonly UNKNOWN = new AnalysisError(
    [],
    'Something went wrong with the analysis. Try again.'
  );

  private static readonly BY_STATUS: readonly AnalysisError[] = [
    AnalysisError.NETWORK,
    AnalysisError.BAD_REQUEST,
    AnalysisError.UNAUTHORIZED,
    AnalysisError.FORBIDDEN,
    AnalysisError.TOO_LARGE,
    AnalysisError.TOO_MANY_REQUESTS,
    AnalysisError.UNAVAILABLE
  ];

  private constructor(
    readonly statuses: readonly number[],
    private readonly template: string
  ) {}

  /** Maps an HTTP status code to its error. */
  static fromStatus(status: number): AnalysisError {
    const match = AnalysisError.BY_STATUS.find((error) => error.statuses.includes(status));
    if (match) {
      return match;
    }
    return status >= 500 ? AnalysisError.SERVER_ERROR : AnalysisError.UNKNOWN;
  }

  /**
   * Maps anything thrown by HttpClient, rxjs `timeout` or `fetch` to its error.
   * @param fallback for actions other than running an analysis: used for all but an expired session.
   */
  static from(error: unknown, fallback?: AnalysisError): AnalysisError {
    if (fallback) {
      const cause = AnalysisError.from(error);
      return cause === AnalysisError.UNAUTHORIZED ? cause : fallback;
    }
    if (error instanceof TimeoutError) {
      return AnalysisError.TIMEOUT;
    }
    if (error instanceof HttpErrorResponse) {
      return AnalysisError.fromStatus(error.status);
    }
    if (error instanceof TypeError) {
      // fetch() rejects with a TypeError when the network request itself fails.
      return AnalysisError.NETWORK;
    }
    return AnalysisError.UNKNOWN;
  }

  /** The user-facing message with placeholders filled in. */
  message(context: AnalysisErrorContext): string {
    return this.template
      .replaceAll('{content}', context.content)
      .replaceAll('{maxLength}', context.maxLength.toLocaleString('en-US'));
  }
}
