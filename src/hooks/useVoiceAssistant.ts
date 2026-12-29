import { useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import {
  ArchivedMonth,
  FamilyMember,
  LedgerEntry,
  MemberPermissions,
  detectMemberFromList,
  parseVoiceCommand,
  sanitizeText,
} from "../utils/ledger";
import {
  getTranscriptionHub,
} from "../utils/transcriptionHub";
import {
  isSecureAudioContext,
  logMicFailure,
  mapSpeechRecognitionError,
  micMessage,
  probeMicrophoneDevice,
  readMicrophonePermission,
} from "../utils/microphone";
import { parseUtterance, resolveTimeframe } from "../utils/intentRouter";
import type { AuditAction } from "../utils/auditLog";
import {
  assistantAnswer,
  buildBusinessSummary,
  agentPreviewFromUtterance,
} from "../utils/intelligenceRuntime";
import {
  chooseBestAlternative,
  normalizeVoiceText,
} from "../utils/urduNormalizer";
import { bestLabelMatch } from "../utils/fuzzyMatch";
import { SMART_CATEGORIES } from "../utils/smartCategories";
import {
  recordSessionTurn,
  resolveSessionReference,
} from "../utils/sessionContext";
import {
  buildConfirmationPrompt,
  buildEntryDraft,
  checkPendingConfirmation,
  fingerprintLedger,
  isAffirmativeUtterance,
  isNegativeUtterance,
  type EntryDraft,
  type PendingConfirmation,
} from "../utils/confirmationGuard";
import type { ActiveMemberSession } from "./useFamilyCloudSync";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
  message?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognitionInstance;
}

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

export interface VoiceAssistantNavigation {
  /** Fills the manual entry form with the confirmed draft and opens it. */
  fillEntryForm: (draft: EntryDraft | null) => void;
  openMembersModal: () => void;
  startNewMonth: () => void;
  openBackupPicker: () => void;
}

export interface UseVoiceAssistantArgs {
  activePermissions: MemberPermissions;
  activeMemberSession: ActiveMemberSession | null;
  entries: LedgerEntry[];
  members: FamilyMember[];
  archivedMonths: ArchivedMonth[];
  memberOptionsList: string[];
  monthlyBudget: number;
  activeMonthKey: string;
  currentMonthLabel: string;
  setIsMicOpen: Dispatch<SetStateAction<boolean>>;
  showToast: (message: string) => void;
  logAudit: (action: AuditAction, target?: string, details?: string) => void;
  navigation: VoiceAssistantNavigation;
}

/**
 * Urdu speech recognition and the voice intelligence routing that turns an
 * utterance into an answer, a report or a confirmed mutation.
 */
export function useVoiceAssistant({
  activePermissions,
  activeMemberSession,
  entries,
  members,
  archivedMonths,
  memberOptionsList,
  monthlyBudget,
  activeMonthKey,
  currentMonthLabel,
  setIsMicOpen,
  showToast,
  logAudit,
  navigation,
}: UseVoiceAssistantArgs) {
  const [isListening, setIsListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [voiceFeedback, setVoiceFeedback] = useState("");
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  // ہر مائیک سیشن کا نمبر: پرانے async جوابات نئے سیشن کا پیغام نہ بدلیں۔
  const micSessionRef = useRef(0);
  // صوتی-intelegece wiring (additive، بغیر UI/UX تبدیلی کے)
  const transcriptionHub = useMemo(() => getTranscriptionHub(), []);
  const pendingConfirmationRef = useRef<PendingConfirmation | null>(null);
  const [voiceIntelligenceReply, setVoiceIntelligenceReply] = useState("");

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const startVoiceRecording = () => {
    if (!activePermissions.canUseVoice) {
      showToast("آپ کو وائس اندراج کی اجازت نہیں ہے۔");
      return;
    }
    setIsMicOpen(true);
    setVoiceTranscript("");
    transcriptionHub.startSession();
    setVoiceIntelligenceReply("");
    pendingConfirmationRef.current = null;

    const session = micSessionRef.current + 1;
    micSessionRef.current = session;

    // 1) مائیک صرف secure context (HTTPS/localhost) میں دستیاب ہے۔
    if (!isSecureAudioContext()) {
      setIsListening(false);
      setVoiceFeedback(micMessage("insecure-context"));
      logMicFailure(
        "secure-context",
        "insecure-context",
        typeof window !== "undefined" ? window.location.protocol : "no-window"
      );
      return;
    }

    const SpeechRecognition =
      typeof window !== "undefined" &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRecognition) {
      setIsListening(false);
      setVoiceFeedback(micMessage("unsupported"));
      logMicFailure("support", "unsupported");
      return;
    }

    setVoiceFeedback(
      "بولیں... مثلاً: 'چھوٹے بھائی نے تین ہزار دو سو روپے راشن پر خرچ کیے' یا '50000 روپے سعودیہ سے جمع ہوئے'"
    );

    // 2) اجازت پہلے سے مسترد ہو تو start کر کے بیکار ناکامی نہ دکھائیں۔
    void readMicrophonePermission().then((state) => {
      if (micSessionRef.current !== session) return;
      if (state === "denied") {
        setIsListening(false);
        setVoiceFeedback(micMessage("permission-denied"));
        logMicFailure("permission-query", "denied");
      }
    });

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }

    let hasStarted = false;
    let watchdog: ReturnType<typeof setTimeout> | null = null;
    const clearWatchdog = () => {
      if (watchdog !== null) {
        clearTimeout(watchdog);
        watchdog = null;
      }
    };

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "ur-PK";
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        hasStarted = true;
        clearWatchdog();
        if (micSessionRef.current !== session) return;
        setIsListening(true);
      };

      recognition.onresult = (event) => {
        try {
          const results = event?.results;
          if (!results) return;
          hasStarted = true;
          clearWatchdog();
          // ہر event میں 0 سے پورے نتائج پڑھیں: resultIndex > 0 آنے پر
          // پہلے کہے گئے الفاظ گم ہو کر ادھورا جملہ محفوظ ہو جاتا تھا۔
          let isFinal = false;
          // مرحلہ 2: تین متبادل نتائج جمع کریں، پھر نارملائزر سے بہترین چنیں۔
          const perAlternative: string[] = ["", "", ""];
          for (let i = 0; i < results.length; i++) {
            isFinal = results[i]?.isFinal === true;
            for (let a = 0; a < perAlternative.length; a++) {
              const chunk = results[i]?.[a]?.transcript;
              if (typeof chunk === "string") {
                perAlternative[a] += chunk;
              }
            }
          }
          const chosen = chooseBestAlternative(perAlternative);
          const transcriptText = chosen.text || perAlternative[0] || "";
          const safe = sanitizeText(transcriptText, 220);
          if (micSessionRef.current === session) setVoiceTranscript(safe);
          if (safe) {
            transcriptionHub.append(transcriptText, !isFinal);
          }
        } catch {
          // ignore malformed recognition event
        }
      };

      recognition.onerror = (event) => {
        clearWatchdog();
        setIsListening(false);
        const code = mapSpeechRecognitionError(event?.error);
        if (micSessionRef.current !== session) return;
        setVoiceFeedback(micMessage(code));
        logMicFailure(
          "recognition",
          event?.error || "unknown",
          event?.message
        );
        // مبہم کوڈ کی جگہ اصل وجہ (اجازت/ڈیوائس/مصروفیت) معلوم کریں۔
        if (
          code === "permission-denied" ||
          code === "no-device" ||
          code === "device-busy"
        ) {
          void probeMicrophoneDevice().then((probe) => {
            if (micSessionRef.current !== session) return;
            if (!probe.ok && probe.code) {
              setVoiceFeedback(micMessage(probe.code));
              logMicFailure("device-probe", probe.code, probe.detail);
            }
          });
        }
      };

      recognition.onend = () => {
        clearWatchdog();
        setIsListening(false);
        const finalized = transcriptionHub.finalize();
        if (finalized) {
          const consolidated = finalized.segments
            .filter((s) => !s.interim)
            .map((s) => s.transcriptUrdu)
            .filter(Boolean)
            .join(" ")
            .trim();
          if (consolidated) {
            void handleIntelligenceRouting(consolidated);
          }
        }
      };

      recognitionRef.current = recognition;
      recognition.start();

      // 3) سراغ: اگر نہ start ہو اور نہ error آئے تو UI خاموش نہ رہے۔
      watchdog = setTimeout(() => {
        if (micSessionRef.current !== session || hasStarted) return;
        try {
          recognition.stop();
        } catch {
          // ignore
        }
        setIsListening(false);
        setVoiceFeedback(micMessage("unknown"));
        logMicFailure("watchdog", "no-start");
      }, 8000);
    } catch (error) {
      clearWatchdog();
      const rawName = error instanceof Error ? error.name : "";
      const code = mapSpeechRecognitionError(rawName);
      setIsListening(false);
      setVoiceFeedback(
        micMessage(code === "unknown" ? "service-blocked" : code)
      );
      logMicFailure(
        "start",
        code,
        error instanceof Error ? error.message : String(error)
      );
    }
  };

  const stopVoiceRecording = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsListening(false);
  };

  const handleIntelligenceRouting = async (consolidated: string) => {
    if (!activePermissions.canUseVoice) return;

    // مرحلہ 1: پینڈنگ تصدیق — میعاد (60 سیکنڈ) اور ڈیٹا اسنیپ شاٹ پہلے جانچیں۔
    const fingerprint = fingerprintLedger({
      entries,
      members,
      monthlyBudget,
      activeMonthKey,
    });
    const pending = pendingConfirmationRef.current;
    if (pending) {
      const verdict = checkPendingConfirmation(pending, Date.now(), fingerprint);
      if (verdict.verdict !== "valid") {
        // پرانی تصدیق خود باطل: کوئی تبدیلی نہیں، اور صاف اردو پیغام۔
        pendingConfirmationRef.current = null;
        setVoiceFeedback(verdict.messageUrdu);
        setVoiceIntelligenceReply("");
        showToast(verdict.messageUrdu);
      } else if (isNegativeUtterance(consolidated)) {
        pendingConfirmationRef.current = null;
        const cancelled = "تصدیق منسوخ کر دی گئی — کوئی تبدیلی نہیں کی گئی۔";
        setVoiceFeedback(cancelled);
        setVoiceIntelligenceReply("");
        showToast(cancelled);
        return;
      } else if (isAffirmativeUtterance(consolidated)) {
        await applyAgentPreview(pending);
        return;
      }
    }

    // مرحلہ 2: پہلے نارملائزیشن (اردو + رومن اردو + ہندسے)، پھر پارس۔
    const normalizedText = normalizeVoiceText(consolidated).text || consolidated;

    // مرحلہ 3: «اُس نے» / «پچھلا اندراج» جیسے حوالے سیشن (صرف ریم) سے۔
    const sessionRef = resolveSessionReference(normalizedText);
    const contextText = sessionRef.text || normalizedText;

    // صوتی پارس صرف ledger.ts سے — تاکہ رقم اور نام تصدیق شدہ ہوں۔
    const entryParse = parseVoiceCommand(contextText);
    const parsed = parseUtterance(contextText, { entryParse });
    const snap: Parameters<typeof buildBusinessSummary>[0] = {
      entries: entries.map((e) => ({
        id: e.id,
        type: e.type,
        title: e.title,
        amount: e.amount,
        memberName: e.memberName,
        dateTime: e.dateTime,
        createdAtMs: e.createdAtMs,
      })),
      members: members.map((m) => ({ id: m.id, name: m.name, role: m.role, active: m.active })),
      currentMonthLabel,
      currentMonthKey: activeMonthKey,
      activeMonthKey,
      monthlyBudget,
      archivedMonths: archivedMonths.map((a) => ({
        id: a.id,
        monthKey: a.monthKey,
        monthLabel: a.monthLabel,
        totalJama: a.totalJama,
        totalKharcha: a.totalKharcha,
        closingBaqi: a.closingBaqi,
        entriesCount: a.entriesCount,
      })),
    };

    if (parsed.action === "query_answer") {
      const timeframe = resolveTimeframe(consolidated);
      const reply = assistantAnswer(parsed, snap, timeframe ?? undefined);
      setVoiceIntelligenceReply(reply);
      setVoiceFeedback(reply);
      return;
    }

    if (parsed.action === "filter_or_report") {
      const summary = buildBusinessSummary(snap);
      const reply = summary.titleUrdu + "\n" + summary.bodyUrdu;
      setVoiceIntelligenceReply(reply);
      setVoiceFeedback(reply);
      return;
    }

    if (parsed.action === "agent_action") {
      const preview = agentPreviewFromUtterance(parsed, snap, activePermissions);
      // فزی میچ صرف نام، عنوان اور کیٹیگری پر — رقم پر کبھی نہیں۔
      const rawDraft = buildEntryDraft(entryParse);
      const spokenMember = detectMemberFromList(contextText, memberOptionsList);
      const draft = rawDraft
        ? {
            ...rawDraft,
            memberName:
              spokenMember ||
              bestLabelMatch(rawDraft.memberName, memberOptionsList)?.value ||
              rawDraft.memberName,
            category:
              bestLabelMatch(rawDraft.category, SMART_CATEGORIES)?.value ||
              rawDraft.category,
          }
        : null;
      const similarTitle = draft
        ? bestLabelMatch(
            draft.title,
            entries.map((e) => e.title),
            0.86
          )
        : null;
      const nextPending: PendingConfirmation = {
        preview,
        rawUtterance: normalizedText,
        draft,
        fingerprint,
        createdAtMs: Date.now(),
        traceId: parsed.traceId,
      };
      // صرف تبدیل کرنے والے کام تصدیق کے منتظر رہتے ہیں۔
      pendingConfirmationRef.current = preview.willMutate ? nextPending : null;
      const promptText = buildConfirmationPrompt(nextPending);
      const sessionNotes: string[] = [];
      if (sessionRef.noteUrdu) sessionNotes.push(sessionRef.noteUrdu);
      if (similarTitle) {
        sessionNotes.push(
          `نوٹ: پہلے سے ملتا جلتا اندراج موجود ہے — «${similarTitle.value}»۔`
        );
      }
      setVoiceFeedback(
        sessionNotes.length
          ? `${promptText}\n\n${sessionNotes.join("\n")}`
          : promptText
      );
      // سیشن میں صرف نام/عنوان/کیٹیگری — رقم کبھی نہیں۔
      recordSessionTurn({
        kind: draft ? "entry" : "other",
        entryType: draft?.type,
        memberName: draft?.memberName,
        category: draft?.category,
        title: draft?.title,
      });
      setVoiceIntelligenceReply(draft ? "" : preview.detailUrdu);
      if (preview.willMutate) {
        logAudit("agent.preview", parsed.traceId, preview.confirmUrdu.slice(0, 120));
      }
      return;
    }

    if (parsed.action === "entry_draft") {
      const rawDraft = buildEntryDraft(entryParse);
      const draft = rawDraft
        ? {
            ...rawDraft,
            memberName:
              bestLabelMatch(rawDraft.memberName, memberOptionsList)?.value ||
              rawDraft.memberName,
            category:
              bestLabelMatch(rawDraft.category, SMART_CATEGORIES)?.value ||
              rawDraft.category,
          }
        : null;
      if (!draft) {
        setVoiceFeedback(parsed.replyUrdu);
        setVoiceIntelligenceReply("");
        return;
      }
      if (
        (draft.type === "jama" && !activePermissions.canAddJama) ||
        (draft.type === "kharcha" && !activePermissions.canAddKharcha)
      ) {
        const denied =
          draft.type === "jama"
            ? "آپ کو جمع اندراج شامل کرنے کی اجازت نہیں ہے۔"
            : "آپ کو خرچ اندراج شامل کرنے کی اجازت نہیں ہے۔";
        setVoiceFeedback(denied);
        setVoiceIntelligenceReply("");
        showToast(denied);
        return;
      }
      // Connect the verified draft to the real entry form instead of a
      // dead-end message. The user still reviews and saves it manually.
      recordSessionTurn({
        kind: "entry",
        entryType: draft.type,
        memberName: draft.memberName,
        category: draft.category,
        title: draft.title,
      });
      stopVoiceRecording();
      setIsMicOpen(false);
      setVoiceFeedback("");
      setVoiceIntelligenceReply("");
      logAudit("agent.confirm", parsed.traceId, `${draft.type}:${draft.amount}`);
      navigation.fillEntryForm(draft);
      showToast(
        "تفصیلات فارم میں بھر دی گئی ہیں۔ جانچ کر محفوظ کریں۔"
      );
      return;
    }

    setVoiceFeedback(parsed.replyUrdu);
    setVoiceIntelligenceReply("");
  };

  // صرف اُس جگہ سے بلایا جاتا ہے جہاں میعاد اور fingerprint ابھی جانچے گئے۔
  const applyAgentPreview = async (pending: PendingConfirmation) => {
    const preview = pending.preview;
    const draft = pending.draft;

    setVoiceFeedback("");
    setVoiceIntelligenceReply("");
    pendingConfirmationRef.current = null;

    if (!preview.willMutate) {
      showToast("یہ کام کسی تبدیلی نہیں کرے گا۔");
      return;
    }

    const mutation = preview.requestedMutation;
    if (!mutation) {
      showToast("کام کی تفصیل نہیں ملا، دوبارہ کوشش کریں۔");
      return;
    }

    // تصدیق کے بعد وائس پینل بند کریں تاکہ اگلا فارم صاف نظر آئے۔
    stopVoiceRecording();
    setIsMicOpen(false);

    if (mutation.mutationType === "entry.create") {
      logAudit(
        "agent.confirm",
        pending.traceId,
        draft ? `${draft.type}:${draft.amount}` : "no-draft"
      );
      navigation.fillEntryForm(draft);
      showToast(
        draft
          ? "تصدیق ہو گئی — تفصیلات فارم میں بھر دی گئی ہیں۔ جانچ کر محفوظ کریں۔"
          : "تصدیق ہو گئی — رقم واضح نہیں سنی، تفصیلات خود بھریں۔"
      );
      return;
    }

    if (mutation.mutationType === "entry.delete") {
      showToast(
        "آواز سے حذف کرنا ابھی دستیاب نہیں — براہِ کرم فہرست سے اندراج منتخب کر کے حذف کریں۔"
      );
      return;
    }

    if (mutation.mutationType === "entry.update") {
      showToast(
        "آواز سے ترمیم ابھی دستیاب نہیں — براہِ کرم اندراج منتخب کر کے ترمیم کریں۔"
      );
      return;
    }

    if (mutation.mutationType === "member.add") {
      navigation.openMembersModal();
      showToast(
        "آواز سے ممبر شامل کرنا ابھی دستیاب نہیں — ممبر پینل کھول دیا گیا ہے، وہاں سے شامل کریں۔"
      );
      return;
    }

    if (mutation.mutationType === "member.update-permissions") {
      navigation.openMembersModal();
      showToast(
        "آواز سے اختیارات بدلنا ابھی دستیاب نہیں — ممبر پینل کھول دیا گیا ہے، وہاں سے بدلیں۔"
      );
      return;
    }

    if (mutation.mutationType === "member.toggle-active") {
      navigation.openMembersModal();
      showToast(
        "آواز سے رسائی بدلنا ابھی دستیاب نہیں — ممبر پینل کھول دیا گیا ہے، وہاں سے بدلیں۔"
      );
      return;
    }

    if (mutation.mutationType === "member.delete") {
      navigation.openMembersModal();
      showToast(
        "آواز سے ممبر حذف کرنا ابھی دستیاب نہیں — ممبر پینل کھول دیا گیا ہے، وہاں سے ختم کریں۔"
      );
      return;
    }

    if (mutation.mutationType === "archive.rollover") {
      navigation.startNewMonth();
      return;
    }

    if (mutation.mutationType === "backup.import") {
      navigation.openBackupPicker();
      return;
    }

    if (mutation.mutationType === "budget.update") {
      showToast(
        "آواز سے بجٹ بدلنا ابھی دستیاب نہیں — صفحے پر بجٹ کی حد سے بدلیں۔"
      );
      return;
    }

    showToast("یہ اقدام اس صورت میں نہیں کیا جا سکتا۔");
  };

  return {
    isListening,
    voiceTranscript,
    setVoiceTranscript,
    voiceFeedback,
    voiceIntelligenceReply,
    startVoiceRecording,
    stopVoiceRecording,
  };
}
