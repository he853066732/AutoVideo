import type { AnimalEvidenceFrame } from "./types";
import type { GeminiEvidenceClassification } from "./gemini-vision";

export interface VisionAssessment {
  sourceUrl: string;
  provider: string;
  model: string;
  reasoning?: string;
  durationMs: number;
  status: "classified" | "blocked" | "failed";
  result?: GeminiEvidenceClassification;
  error?: string;
}

export interface BrowseLog {
  id: string;
  sourceId: string;
  runId?: string;
  createdAt: string;
  updatedAt: string;
  sourceUrl?: string;
  title: string;
  description: string;
  creatorName: string;
  popularity?: number;
  evidenceFrames: AnimalEvidenceFrame[];
  status: "observed" | "matched" | "filtered" | "skipped" | "failed" | "historical";
  reason?: string;
  liked?: boolean;
  likeAction: "not_attempted" | "liked" | "already-liked" | "failed" | "unknown";
  likeError?: string;
  assessment?: VisionAssessment;
  candidateId?: string;
  labels?: string[];
}

export type BrowseLogSummary = Pick<BrowseLog, "id" | "createdAt" | "updatedAt" | "title" | "creatorName" | "status" | "liked" | "likeAction"> & { thumbnail?: string };
export interface BrowseLogPage { items: BrowseLogSummary[]; total: number; page: number; pageSize: number }
