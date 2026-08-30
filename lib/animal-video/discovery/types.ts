import type { AnimalEvidenceFrame } from "../types";
import type { VisionAssessment } from "../browse-log-types";

export interface DiscoveredAnimalVideo {
  sourceUrl: string;
  title: string;
  chineseTitle?: string;
  chineseDescription?: string;
  creatorName: string;
  creatorHandle?: string;
  thumbnailUrl?: string;
  publishedAt?: string;
  discoveredAt?: string;
  discoveryScore?: number;
  popularity?: number;
  visualLabels?: string[];
  majorCategory?: string;
  minorCategory?: string;
  contentTags?: string[];
  sceneTags?: string[];
  formatTags?: string[];
  compilationType?: string;
  discoveryMethod: "feed";
  evidenceFrames?: AnimalEvidenceFrame[];
}

export interface DiscoveryResult {
  assessments?: VisionAssessment[];
  warnings?: string[];
  viewedCount?: number;
  items: DiscoveredAnimalVideo[];
  nextCursor?: string;
}

export class DiscoveryActionRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DiscoveryActionRequiredError";
  }
}
