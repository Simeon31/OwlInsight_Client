/** Contract of the English Language Analysis service (via the API Gateway). */

import { AnalysisStatus } from './analysis-status';

export type IssueType = 'SPELLING' | 'PUNCTUATION' | 'GRAMMAR' | 'SEMANTICS' | 'SYNTAX';
export type SuggestionSeverity = 'ERROR' | 'RECOMMENDATION';
export type SuggestionAction = 'PENDING' | 'ACCEPTED' | 'REJECTED';

export interface GrammarReference {
  source?: string;
  excerpt?: string;
  /** Credit required by the book's licence; absent on older analyses. */
  authors?: string;
  url?: string;
  license?: string;
  licenseUrl?: string;
}

export interface Suggestion {
  suggestionId: string;
  issueType: IssueType;
  severity: SuggestionSeverity;
  startOffset: number;
  endOffset: number;
  originalText: string;
  suggestedText: string;
  explanation: string;
  references?: GrammarReference[];
  userAction: SuggestionAction;
  createdAt: string;
  decidedAt?: string;
}

/** There are no suggestions until the status is COMPLETED. */
export interface EnglishAnalysis {
  analysisId: string;
  status: AnalysisStatus;
  /** Why the analysis FAILED. */
  failureReason?: string | null;
  originalText: string;
  correctedText: string;
  createdAt: string;
  completedAt?: string | null;
  suggestions: Suggestion[];
}

/** A past analysis in the list; its suggestions come with the single analysis. */
export interface EnglishAnalysisListItem {
  analysisId: string;
  status: AnalysisStatus;
  originalText: string;
  createdAt: string;
}

/** One zero-based page of the user's past analyses, newest first. */
export interface EnglishAnalysisPage {
  items: EnglishAnalysisListItem[];
  page: number;
  size: number;
  totalItems: number;
}

export interface EnglishAnalysisRequest {
  text: string;
}

export interface SuggestionDecisionRequest {
  userAction: SuggestionAction;
}

/** Largest page the service returns. */
export const ENGLISH_ANALYSIS_MAX_PAGE_SIZE = 100;

/** Service limit for a single analysis request. */
export const ENGLISH_ANALYSIS_MAX_LENGTH = 5000;
