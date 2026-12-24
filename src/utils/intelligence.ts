// صوتی بقیہ — صوتی ذہانت (intelligence) کا ڈومین لیئر
// صرف یہ استعمال کرتا ہے: صوتی-Transcription Hub، Intent Router، اور تین
// coordinated intelligence roles (Assistant / Business Manager / Agent) جو
// موجودہ مائیک بٹن/وائس پاتھ میں وائر ہوتے ہیں، بغیر کسی UI/UX تبدیلی کے۔

/**
 * Urdu-lead intent language for the voice-controlled intelligence runtime.
 * All spoken input is transcribed/stored in Urdu (`ur`); English fragments are
 * only tolerated as mixed-language triggers inside an Urdu utterance.
 */
export type IntelligenceAction =
  | "entry_draft"
  | "query_answer"
  | "filter_or_report"
  | "agent_action";

export interface ParsedUtterance {
  /** Urdu-primary transcript, normalized (safe text, kept short). */
  urduText: string;
  /** ISO-639-1 tag we target for transcription/rendering. */
  languageTag: string;
  /** Determined intent category. */
  action: IntelligenceAction;
  /** Optional deterministic sub-intent routed to the responsible role. */
  subKind: string;
  /** Extracted/resolved entities, always in Urdu where meaningful. */
  entities: UtteranceEntities;
  /** Short Urdu reply or confirmation cue produced by the router/roles. */
  replyUrdu: string;
  /** Confidence 0..1 for advisory / duplicate / suggestion surfaces. */
  confidence: number;
  /** Stable trace id for audit + observability tie-back. */
  traceId: string;
}

export interface UtteranceEntities {
  /** Normalized extracted amount in PKR units; 0 when none. */
  amount: number;
  /** Nominal timeframe hint the router resolved (empty when not a timeframe query). */
  timeframe: string;
  /** Party/member mention resolved into an existing member name when possible. */
  party: string;
  /** Category hint for auto-categorization / suggestions. */
  category: string;
  /** Raw date/time window hint text (for confirmation displays). */
  windowText: string;
  /** Tab-scoping hint the router may use for filter/report kind. */
  tabHint: "jama" | "kharcha" | "baqi" | "";
}

/** Non-destructive preview of an agent_action from the Guarded Agent role. */
export interface AgentPreview {
  kind: "create_entry" | "edit_entry" | "delete_entry" | "member_change" | "rollover" | "backup_restore" | "budget_change" | "view_filter_report" | "no_action";
  willMutate: boolean;
  confirmUrdu: string;
  detailUrdu: string;
  requestedMutation?: RequestedMutation;
}

export interface RequestedMutation {
  mutationType: "entry.create" | "entry.update" | "entry.delete" | "member.add" | "member.update-permissions" | "member.toggle-active" | "member.delete" | "archive.rollover" | "backup.import" | "budget.update";
  target: string;
  details: string;
}

/**
 * نسبتاً وقت (relative timeframe) کی strings کو معیاری UTC حدود میں بدلنے
 * کے لیے استعمال ہوتا ہے، تاکہ Query/BusinessManager رپورٹس میں واضح رہے کہ
 * اندراج کس مخصوص وقت سے تعلق رکھتا ہے۔
 */
export interface TimeframeBounds {
  labelUrdu: string;
  startMs: number;
  endMs: number;
}

export type SortingPreference = "newest-first" | "oldest-first" | "highest-first" | "lowest-first";

export type ViewPreference = "all" | "jama" | "kharcha" | "baqi" | "members" | "archives" | "budget";
