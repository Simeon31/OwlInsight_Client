/** Contract of the Java Analysis service (via the API Gateway, /api/java-analyses). */

import { AnalysisStatus } from './analysis-status';

export { type AnalysisStatus, isFinished } from './analysis-status';
export type BuildSystem = 'NONE' | 'MAVEN' | 'GRADLE';
export type DiagnosticCategory = 'SYNTAX' | 'LANGUAGE_LEVEL' | 'TYPE' | 'SCOPE' | 'API' | 'OTHER';
export type DiagnosticSeverity = 'ERROR' | 'WARNING' | 'INFO';
/** Result of compiling the syntax of the code with every suggestion applied. */
export type CorrectionCheck = 'PASSED' | 'ERRORS_REMAIN';
export type SuggestionAction = 'PENDING' | 'ACCEPTED' | 'REJECTED';

export interface JavaReference {
  source?: string;
  title?: string;
  url?: string;
  excerpt?: string;
}

/** Offsets index into sourceCode; an empty span (start === end) is an insertion. */
export interface CorrectionSuggestion {
  suggestionId: string;
  startOffset: number;
  endOffset: number;
  originalText: string;
  suggestedText: string;
  explanation?: string;
  references?: JavaReference[];
  userAction: SuggestionAction;
  createdAt: string;
  decidedAt?: string;
}

export interface JavaDiagnostic {
  diagnosticId: string;
  code: string;
  category: DiagnosticCategory;
  severity: DiagnosticSeverity;
  message: string;
  startOffset: number;
  endOffset: number;
  lineNumber: number;
  columnNumber: number;
  /** Null when no safe correction could be proposed. */
  suggestion: CorrectionSuggestion | null;
}

export interface JavaAnalysis {
  requestId: string;
  analysisId?: string;
  inputVersionId?: string;
  javaVersion: string;
  buildSystem: BuildSystem;
  status: AnalysisStatus;
  failureReason?: string;
  sourceCode: string;
  correctedCode: string;
  /** Covers all suggestions together. Missing when nothing was checked. */
  correctionCheck?: CorrectionCheck | null;
  pendingSuggestions: number;
  createdAt: string;
  completedAt?: string;
  diagnostics: JavaDiagnostic[];
}

export interface JavaAnalysisSummary {
  requestId: string;
  javaVersion: string;
  status: AnalysisStatus;
  preview: string;
  createdAt: string;
  completedAt?: string;
}

export interface JavaAnalysisRequest {
  sourceCode: string;
  javaVersion: string;
  buildSystem: BuildSystem;
}

export interface JavaVersions {
  supported: string[];
  defaultVersion: string;
}

export interface SuggestionDecisionRequest {
  userAction: SuggestionAction;
}

/** Service limit for a single analysis request. */
export const JAVA_ANALYSIS_MAX_LENGTH = 20000;
