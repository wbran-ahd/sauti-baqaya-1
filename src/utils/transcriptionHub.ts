// صوتی بقیہ — صوتی-Transcription Hub (Clean Speech Transcription Layer)
//
// یہ ڈیولپمنٹ لایر صرف existing mic button/voice flow میں additive ہے:
//   • صوتی اندراج کی Urdu transcript کو timestamp awareness کے ساتھ purify/record کرتا ہے
//   • transcript کوBahir نہیں ٹھلاکتا، صرف normalized utterance بناتا ہے
//   • IntentRouter کے flow میں hand-off دیتا ہے، مگر entry ذخیرہ existing flow ہی کرتا ہے
//
// UI/UX: کسی بھی existing modal/buttons/layout پر effect نہیں۔ صرف مکمل backup/voice کے
// ذریعے intelligent routing کے لیے ایک wrapper۔

import { sanitizeText } from "./ledger";

const STORAGE_KEY_VOICE_LOG = "sb_intelligence_voice_log_v1";

export interface VoiceTranscriptSegment {
  transcriptUrdu: string;
  timestampMs: number;
  interim: boolean;
}

export interface VoiceTranscriptRecord {
  segments: VoiceTranscriptSegment[];
  startedAtMs: number;
  lastInterimAtMs: number;
  finalizedAtMs: number | null;
}

/**
 * Lightweight transcription record manager. Does not touch ledger, members,
 * audit log, or sync queue directly. Only records what was spoken for the
 * intelligence layer to route.
 */
export class TranscriptionHub {
  private store: typeof globalThis.localStorage | null = null;
  private current: VoiceTranscriptRecord | null = null;

  constructor() {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        this.store = window.localStorage;
      }
    } catch {
      // no-op offline
    }
  }

  /** Start a fresh transcription record for the current mic session. */
  startSession(): VoiceTranscriptRecord {
    const now = Date.now();
    this.current = {
      segments: [],
      startedAtMs: now,
      lastInterimAtMs: now,
      finalizedAtMs: null,
    };
    return this.current;
  }

  /** Append an Urdu transcript chunk (interim or final). */
  append(chunkRaw: string, interim = false): VoiceTranscriptSegment | null {
    if (!this.current) return null;
    const transcriptUrdu = sanitizeText(chunkRaw, 220);
    if (!transcriptUrdu) return null;

    const segment: VoiceTranscriptSegment = {
      transcriptUrdu,
      timestampMs: Date.now(),
      interim,
    };
    this.current.segments.push(segment);
    this.current.lastInterimAtMs = Date.now();
    return segment;
  }

  /**
   * Finalize the current session into a durable record.
   * Returns the finalized transcript summary usable by the router.
   */
  finalize(): VoiceTranscriptRecord | null {
    if (!this.current) return null;
    this.current.finalizedAtMs = Date.now();
    const finalized = this.current;
    this.persist(finalized);
    this.current = null;
    return finalized;
  }

  /** Build a single consolidated Urdu utterance from the current session. */
  currentConsolidated(): string {
    if (!this.current) return "";
    const finals = this.current.segments.filter((s) => !s.interim);
    const parts = finals.map((s) => s.transcriptUrdu).filter(Boolean);
    if (parts.length === 0) {
      const any = this.current.segments.map((s) => s.transcriptUrdu).filter(Boolean);
      return any.join(" ").trim();
    }
    return parts.join(" ").trim();
  }

  /** Read a persisted transcript log entry by index (for audit/history only). */
  readLogEntries(): VoiceTranscriptSegment[][] {
    try {
      if (!this.store) return [];
      const raw = this.store.getItem(STORAGE_KEY_VOICE_LOG);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed as VoiceTranscriptSegment[][];
    } catch {
      return [];
    }
  }

  private persist(record: VoiceTranscriptRecord): void {
    try {
      if (!this.store) return;
      const log = this.readLogEntries();
      const summary: VoiceTranscriptSegment[] = record.segments.slice(-60);
      log.push(summary);
      const trimmed = log.slice(-200);
      this.store.setItem(STORAGE_KEY_VOICE_LOG, JSON.stringify(trimmed));
    } catch {
      // ignore storage errors
    }
  }
}

/** Singleton lifecycle for the transcription hub (lightweight, no secrets). */
let hubInstance: TranscriptionHub | null = null;

export function getTranscriptionHub(): TranscriptionHub {
  if (!hubInstance) hubInstance = new TranscriptionHub();
  return hubInstance;
}

/** Clear the durable voice log (used by testing / privacy controls). */
export function clearVoiceLog(): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY_VOICE_LOG);
    }
  } catch {
    // no-op
  }
  if (hubInstance) hubInstance = null;
}
