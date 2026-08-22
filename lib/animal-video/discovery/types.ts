import type { AnimalDiscoverySource } from "../types";

export interface DiscoveredAnimalVideo {
  sourceUrl: string;
  title: string;
  creatorName: string;
  creatorHandle?: string;
  thumbnailUrl?: string;
  publishedAt?: string;
  discoveredAt?: string;
  discoveryScore?: number;
  discoveryMethod: "youtube_api" | "browser";
}

export interface DiscoveryResult {
  items: DiscoveredAnimalVideo[];
  nextCursor?: string;
}

export interface VisibleDiscoveryLink {
  href: string;
  text: string;
  visible: boolean;
}

export interface DiscoveryPageSnapshot {
  title: string;
  antiAutomationDetected: boolean;
  links: VisibleDiscoveryLink[];
}

export interface AnimalDiscoveryAdapter {
  discover(source: AnimalDiscoverySource): Promise<DiscoveryResult>;
}

export class DiscoveryActionRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DiscoveryActionRequiredError";
  }
}
