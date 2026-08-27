import type { AnimalEvidenceFrame } from "../types";

export interface DiscoveredAnimalVideo {
  sourceUrl: string;
  title: string;
  creatorName: string;
  creatorHandle?: string;
  thumbnailUrl?: string;
  publishedAt?: string;
  discoveredAt?: string;
  discoveryScore?: number;
  popularity?: number;
  visualLabels?: string[];
  discoveryMethod: "feed";
  evidenceFrames?: AnimalEvidenceFrame[];
}

export interface DiscoveryResult {
  items: DiscoveredAnimalVideo[];
  nextCursor?: string;
}

export class DiscoveryActionRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DiscoveryActionRequiredError";
  }
}
