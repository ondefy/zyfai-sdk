/** A specialist in the Bip backend's existing read-only crew. */
export type BipSpecialistId = "scout" | "flux" | "pulse" | "anchor" | "jinx";

/** Public registry metadata. No private prompts or account data. */
export interface BipSpecialist {
  id: BipSpecialistId;
  name: string;
  role: string;
}

/** Thesis context supplied to the authenticated owner's specialists. */
export interface BipThesisInput {
  proposal: string;
  horizon: string;
  /** Optional ISO date-time, not proof of an executed position. */
  entryDate?: string | null;
}

export interface BipConsultInput extends BipThesisInput {
  agent: BipSpecialistId;
}

export interface BipThesis extends Required<BipThesisInput> {
  id: string;
  version: 1;
  asOf: string;
}

export interface BipReviewComment {
  text: string;
  /** References into this review's sources (empty for opinion or evidence gaps). */
  sourceIds: string[];
}

interface BipReviewIdentity {
  agent: BipSpecialistId;
  thesisId: string;
}

/** A confidence judgement is not a calibrated probability or execution instruction. */
export type BipSpecialistReview = BipReviewIdentity & (
  | {
      status: "completed";
      confidence: number;
      comments: [BipReviewComment, BipReviewComment, BipReviewComment];
      gaps: string[];
    }
  | { status: "unavailable" }
);

export interface BipReviewSource {
  sourceId: string;
  source: string;
  readAt: string;
}

export interface BipThesisReview {
  turnId: string;
  thesis: BipThesis;
  reviews: BipSpecialistReview[];
  completed: number;
  unavailable: number;
  sources: BipReviewSource[];
}

export interface BipChatInput {
  /** The current message (max 2,000 characters). */
  message: string;
  /** Up to ten prior messages; never include signing tickets, credentials or seed phrases. */
  history?: { role: "user" | "assistant"; text: string }[];
  clientCorrelationId?: string;
}

export interface BipChatResult {
  turnId: string;
  text: string;
  activity: string[];
  missingFields: string[];
}

/** Read-only requests to the Bip execution API. An approved signed-in EOA is required. */
export interface BipCapabilities {
  /** Talk to Bip using the same read-only crew as the web app. Never creates a signing intent. */
  chat(input: BipChatInput): Promise<BipChatResult>;
  /** Discover the backend's available specialists. */
  listAgents(): Promise<{ agents: BipSpecialist[] }>;
  /** Review the thesis using the selected specialist. */
  consultSpecialist(input: BipConsultInput): Promise<BipThesisReview>;
  /** Review the same thesis across the entire crew, including partial results. */
  reviewThesis(input: BipThesisInput): Promise<BipThesisReview>;
}
