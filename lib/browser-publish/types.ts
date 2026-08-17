import type {
  Candidate,
  PublicationPlatform,
  PublicationStatus,
} from "../types";

export type ContentDeclaration = "self_made" | "secondary_creation";

export interface PublishPayload {
  candidateId: string;
  platform: PublicationPlatform;
  title: string;
  description: string;
  tags: string[];
  videoPath: string;
  coverPath: string;
  sourceUrl: string;
  declaration: ContentDeclaration;
}

export interface PublishAdapterContext {
  candidate: Candidate;
  payload: PublishPayload;
  publicationId: string;
  setStatus(status: PublicationStatus): void;
}
