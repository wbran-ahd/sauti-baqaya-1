import React, { useState, useEffect, useRef, useCallback, useMemo, Suspense, lazy } from "react";
import { User as FirebaseUser, onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  getDoc,
  query,
  where,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { History, Mic, Share2, ShieldAlert, WifiOff } from "lucide-react";
import {
  auth,
  db,
  testConnection,
  signInWithGoogle,
  signOutUser,
  OperationType,
  classifyFirestoreError,
} from "./firebase";
import {
  ADMIN_PERMISSIONS,
  ArchivedMonth,
  DEFAULT_MEMBER_PERMISSIONS,
  EntryType,
  FAMILY_MEMBERS,
  FamilyMember,
  LedgerEntry,
  MemberPermissions,
  buildArchivedMonthReportText,
  buildGrantClaim,
  buildLedgerBackupJson,
  buildReportText,
  buildWhatsAppShareUrl,
  computeMemberBreakdown,
  computeTotals,
  createEntryId,
  createInviteCode,
  decodeQrPayload,
  filterEntries,
  formatEntryTimestamp,
  formatPKR,
  getNextMonthKeyAndLabel,
  getSystemCurrentMonthInfo,
  normalizePermissions,
  parseVoiceCommand,
  sanitizeText,
} from "./utils/ledger";
import {
  BaqiWalletCoinsIcon,
  JamaBundleHandIcon,
  KharchaTransferHandsIcon,
} from "./components/SketchIcons";
import { LedgerDetailCard } from "./components/LedgerDetailCard";
import { MonthlyOverview } from "./components/MonthlyOverview";
import {
  FamilyMembersModal,
  ManualAddModal,
  QrCodeModal,
  VoiceInputModal,
  ConfirmRolloverModal,
} from "./components/Modals";
const BackupPreviewModal = lazy(() =>
  import("./components/BackupPreviewModal").then((m) => ({ default: m.BackupPreviewModal }))
);
const AuditLogModal = lazy(() =>
  import("./components/AuditLogModal").then((m) => ({ default: m.AuditLogModal }))
);
const SyncTimelineModal = lazy(() =>
  import("./components/SyncTimelineModal").then((m) => ({ default: m.SyncTimelineModal }))
);
const QrScannerPanel = lazy(() =>
  import("./components/QrScannerPanel").then((m) => ({ default: m.QrScannerPanel }))
);
import { useOnlineStatus, usePWAInstall } from "./hooks/usePWA";
import { useFamilyCloudSync } from "./hooks/useFamilyCloudSync";
import type { ActiveMemberSession } from "./hooks/useFamilyCloudSync";
import { useLedgerPanelState } from "./hooks/useLedgerPanelState";
import {
  MonthlyRolloverIO,
  performMonthlyArchiveAndRollover as runMonthlyArchiveRollover,
  rolloverIdempotencyKey,
} from "./utils/rollover";
import { MAX_BACKUP_FILE_BYTES, parseLedgerBackup, previewLedgerBackup } from "./utils/backup";
import { isFeatureEnabled } from "./utils/featureFlags";
import { initObservability } from "./utils/observability";
import {
  AUDIT_COLLECTION,
  AuditLogEntry,
  appendAuditLog,
  buildAuditDocumentId,
  buildAuditRemotePayload,
  createAuditEntry,
  readAuditLogFromStorage,
  writeAuditLogToStorage,
} from "./utils/auditLog";
import {
  SyncHistoryEvent,
  SyncQueueItem,
  appendSyncHistory,
  createSyncQueueItem,
  enqueueSyncMutation,
  formatRelativeUrduTime,
  getNextPendingItem,
  hasPendingWork,
  isPayloadIntact,
  markSyncItemStatus,
  PAYLOAD_MISMATCH_ERROR,
  pruneCompleted,
  readSyncQueueFromStorage,
  writeSyncQueueToStorage,
} from "./utils/syncQueue";
import {
  getTranscriptionHub,
  type VoiceTranscriptSegment,
} from "./utils/transcriptionHub";
import {
  isSecureAudioContext,
  logMicFailure,
  mapSpeechRecognitionError,
  micMessage,
  probeMicrophoneDevice,
  readMicrophonePermission,
} from "./utils/microphone";
import {
  parseUtterance,
} from "./utils/intentRouter";
import {
  type ParsedUtterance,
  type AuditAction,
} from "./utils/intelligence";
import {
  assistantAnswer,
  buildBusinessSummary,
  agentPreviewFromUtterance,
} from "./utils/intelligenceRuntime";
import { resolveTimeframe } from "./utils/intentRouter";
import {
  chooseBestAlternative,
  normalizeVoiceText,
} from "./utils/urduNormalizer";
import { bestLabelMatch } from "./utils/fuzzyMatch";
import { SMART_CATEGORIES } from "./utils/smartCategories";
import {
  clearSessionContext,
  recordSessionTurn,
  rememberSavedEntry,
  resolveSessionReference,
} from "./utils/sessionContext";
import {
  buildConfirmationPrompt,
  buildEntryDraft,
  checkPendingConfirmation,
  fingerprintLedger,
  isAffirmativeUtterance,
  isNegativeUtterance,
  type PendingConfirmation,
} from "./utils/confirmationGuard";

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

const STORAGE_KEYS = {
  entries: "sb_local_entries_v1",
  members: "sb_local_members_v1",
  archives: "sb_local_archives_v1",
  monthMeta: "sb_local_month_meta_v1",
  budget: "sb_local_budget_v1",
  memberSession: "sb_active_member_session_v1",
  revoked: "sb_member_revoked_v1",
  lastSync: "sb_last_sync_v1",
  syncHistory: "sb_sync_history_v1",
};

function readLocalArray<T>(key: string, fallback: T[]): T[] {
  try {
    if (typeof window === "undefined") return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function readLocalMonthMeta(
  key: string,
  fallback: { monthKey: string; label: string }
): { monthKey: string; label: string } {
  try {
    if (typeof window === "undefined") return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<{
      monthKey: string;
      label: string;
    }> | null;
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.monthKey === "string" &&
      parsed.monthKey.trim() &&
      typeof parsed.label === "string" &&
      parsed.label.trim()
    ) {
      return { monthKey: parsed.monthKey, label: parsed.label };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function readLocalMemberSession(): ActiveMemberSession | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(STORAGE_KEYS.memberSession);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveMemberSession> | null;
    if (
      parsed &&
      typeof parsed.memberId === "string" &&
      typeof parsed.memberName === "string" &&
      typeof parsed.inviteCode === "string"
    ) {
      return {
        memberId: parsed.memberId,
        memberName: parsed.memberName,
        inviteCode: parsed.inviteCode,
        familyId: typeof parsed.familyId === "string" ? parsed.familyId : undefined,
        permissions: normalizePermissions(parsed.permissions),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function readLocalBudget(): number {
  try {
    if (typeof window === "undefined") return 0;
    const raw = window.localStorage.getItem(STORAGE_KEYS.budget);
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 ? Math.round(num) : 0;
  } catch {
    return 0;
  }
}

function readLocalSyncAt(): number | null {
  try {
    if (typeof window === "undefined") return null;
    const num = Number(window.localStorage.getItem(STORAGE_KEYS.lastSync));
    return Number.isFinite(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

function readLocalRevoked(): boolean {
  try {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(STORAGE_KEYS.revoked) === "1";
  } catch {
    return false;
  }
}

function writeLocalJson(key: string, value: unknown): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // ignore storage errors
  }
}

export default function App() {
  const isOnline = useOnlineStatus();
  const { isInstallable, isIOS, promptInstall } = usePWAInstall();

  const [isMemberOnboardingUrl, setIsMemberOnboardingUrl] = useState<boolean>(
    () => {
      if (typeof window === "undefined") return false;
      return new URLSearchParams(window.location.search).get("mode") === "member";
    }
  );

  const panelState = useLedgerPanelState();
  const activeTab = panelState.activeTab;
  const setActiveTab = panelState.setActiveTab;
  const [entries, setEntries] = useState<LedgerEntry[]>(() =>
    readLocalArray<LedgerEntry>(STORAGE_KEYS.entries, [])
  );

  // فیملی ممبران، اختیارات اور QR کوڈ رسائی اسٹیٹ
  const [members, setMembers] = useState<FamilyMember[]>(() =>
    readLocalArray<FamilyMember>(STORAGE_KEYS.members, []).map(
      (m) => ({
        ...m,
        permissions: normalizePermissions(
          m.permissions,
          m.role === "ایڈمن" ? ADMIN_PERMISSIONS : DEFAULT_MEMBER_PERMISSIONS
        ),
      })
    )
  );
  const isMembersModalOpen = panelState.isMembersModalOpen;
  const setIsMembersModalOpen = panelState.setIsMembersModalOpen;
  const selectedQrMember = panelState.selectedQrMember;
  const setSelectedQrMember = panelState.setSelectedQrMember;
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberPermissions, setNewMemberPermissions] =
    useState<MemberPermissions>({ ...DEFAULT_MEMBER_PERMISSIONS });
  const [activeMemberSession, setActiveMemberSession] =
    useState<ActiveMemberSession | null>(() => readLocalMemberSession());
  const [isCurrentUserRevoked, setIsCurrentUserRevoked] = useState<boolean>(
    () => readLocalRevoked()
  );

  // تلاش، فلٹر اور ماہانہ بجٹ
  const [searchQuery, setSearchQuery] = useState("");
  const [memberFilter, setMemberFilter] = useState("all");
  const [monthlyBudget, setMonthlyBudget] = useState<number>(() =>
    readLocalBudget()
  );

  // Firebase Auth اسٹیٹ اور محفوظ ErrorBoundary برج
  const [user, setUser] = useState<FirebaseUser | null>(null);
  // خودکار ماہانہ رول اوور صرف اُس وقت چلے جب Firebase سیشن بحال ہو چکا ہو اور
  // کلاؤڈ مہینہ/اندراجات آ چکے ہوں؛ ورنہ صرف پرانا لوکل مہینہ آرکائیو ہو کر
  // کلاؤڈ کا مہینہ کبھی آگے نہیں بڑھتا۔
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isCloudFamilyReady, setIsCloudFamilyReady] = useState(false);
  const [isCloudEntriesReady, setIsCloudEntriesReady] = useState(false);
  const seededUidRef = useRef<string | null>(null);
  const autoRolloverCheckedRef = useRef(false);

  const initialMonth = getSystemCurrentMonthInfo();
  const savedMonthMeta = readLocalMonthMeta(
    STORAGE_KEYS.monthMeta,
    initialMonth
  );

  const [activeMonthKey, setActiveMonthKey] = useState<string>(
    savedMonthMeta.monthKey
  );
  const [currentMonthLabel, setCurrentMonthLabel] = useState<string>(
    savedMonthMeta.label
  );
  const [archivedMonths, setArchivedMonths] = useState<ArchivedMonth[]>(() =>
    readLocalArray<ArchivedMonth>(STORAGE_KEYS.archives, [])
  );
  const [selectedArchiveId, setSelectedArchiveId] = useState<string | null>(
    null
  );

  const cardKey = panelState.cardKey;
  const setCardKey = panelState.setCardKey;
  const isAnimating = panelState.isAnimating;
  const setIsAnimating = panelState.setIsAnimating;

  // وائس / مائیک اوورلے اسٹیٹ
  const isMicOpen = panelState.isMicOpen;
  const setIsMicOpen = panelState.setIsMicOpen;
  const [isListening, setIsListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [voiceFeedback, setVoiceFeedback] = useState("");
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  // ہر مائیک سیشن کا نمبر: پرانے async جوابات نئے سیشن کا پیغام نہ بدلیں۔
  const micSessionRef = useRef(0);

  // تصدیق موڈل اسٹیٹ (نیا مہینہ شروع کرنے کی تصدیق)
  const [isConfirmRolloverModalOpen, setIsConfirmRolloverModalOpen] = useState(false);
  const [pendingRolloverClosingLabel, setPendingRolloverClosingLabel] = useState("");
  const [pendingRolloverNextLabel, setPendingRolloverNextLabel] = useState("");

  // دستی اندراج اور ترمیم موڈل اسٹیٹ
  const isAddModalOpen = panelState.isAddModalOpen;
  const setIsAddModalOpen = panelState.setIsAddModalOpen;
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [newType, setNewType] = useState<EntryType>("kharcha");
  const [newMember, setNewMember] = useState(FAMILY_MEMBERS[0]);
  const [newTitle, setNewTitle] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newNote, setNewNote] = useState("");

  // ٹوسٹ پیغام اور وقت
  const [toastMessage, setToastMessage] = useState("");
  // کلاؤڈ کی ناکامی مہلک نہیں: چھوٹا اردو نوٹس + دوبارہ کوشش کا راستہ
  const [cloudErrorNotice, setCloudErrorNotice] = useState<{
    message: string;
    retryable: boolean;
  } | null>(null);
  // سنیپ شاٹ سبسکرپشن دوبارہ جوڑنے کے لیے کاؤنٹر (retry path)
  const [cloudSyncNonce, setCloudSyncNonce] = useState(0);
  // Google سائن اِن کے لیے Firebase میں شامل کرنے والا ہوسٹ (خرابی کی صورت میں)
  const [googleDomainHint, setGoogleDomainHint] = useState("");
  const [currentDateText, setCurrentDateText] = useState("");
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  // JSON بیک اپ بحال کرنے کے لیے چھپا ہوا فائل ان پٹ
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  // آڈٹ لاگ + آف لائن سنک قطار (wired state)
  const [auditLogEntries, setAuditLogEntries] = useState<AuditLogEntry[]>(() =>
    readAuditLogFromStorage("sb_audit_log_v1")
  );
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>(() =>
    readSyncQueueFromStorage("sb_sync_queue_v1")
  );
  // «آخری سنک» ٹائم لائن: آخری کامیاب سنک کا وقت + حالیہ سنک شدہ تبدیلیاں
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(() =>
    readLocalSyncAt()
  );
  const [syncHistory, setSyncHistory] = useState<SyncHistoryEvent[]>(() =>
    readLocalArray<SyncHistoryEvent>(STORAGE_KEYS.syncHistory, [])
  );
  const [isSyncTimelineOpen, setIsSyncTimelineOpen] = useState(false);
  const [backupPreview, setBackupPreview] = useState<ReturnType<
    typeof previewLedgerBackup
  > | null>(null);
  const [isBackupPreviewOpen, setIsBackupPreviewOpen] = useState(false);
  const [backupPreviewRawText, setBackupPreviewRawText] = useState("");
  const [isAuditLogOpen, setIsAuditLogOpen] = useState(false);
  const syncProcessingRef = useRef(false);

  // صوتی-intelegece wiring (additive، بغیر UI/UX تبدیلی کے)
  const transcriptionHub = useMemo(() => getTranscriptionHub(), []);
  const pendingConfirmationRef = useRef<PendingConfirmation | null>(null);
  const [voiceIntelligenceReply, setVoiceIntelligenceReply] = useState("");

  const isAdminMode = !activeMemberSession;

  const actorName = useMemo(() => {
    if (user?.email) return user.email;
    if (activeMemberSession?.memberName) return activeMemberSession.memberName;
    return "admin";
  }, [user, activeMemberSession]);

  const logAudit = useCallback(
    (action: Parameters<typeof createAuditEntry>[0], target?: string, details?: string) => {
      if (!isFeatureEnabled("auditLog")) return;
      const entry = createAuditEntry(action, actorName, target, details);
      setAuditLogEntries((prev) => appendAuditLog(prev, entry));

      // مرحلہ 4: Firestore میں append-only آڈٹ (سرور ٹائم اسٹیمپ)۔
      // ناکام ہو تو مقامی لاگ رہتا ہے، کوئی رکاوٹ نہیں۔
      const familyId = activeMemberSession?.familyId || user?.uid || "";
      if (user?.emailVerified && familyId) {
        const payload = buildAuditRemotePayload(entry, user.uid);
        // مقررہ ID: دوبارہ کوشش پر وہی دستاویز بنتی ہے، نئی نہیں۔
        void setDoc(
          doc(
            db,
            "families",
            familyId,
            AUDIT_COLLECTION,
            buildAuditDocumentId(payload)
          ),
          { ...payload, createdAt: serverTimestamp() }
        ).catch(() => {
          // آف لائن یا اجازت نہ ہو تو خاموشی سے مقامی ریکارڈ پر اکتفا
        });
      }
    },
    [actorName, activeMemberSession, user]
  );

  const enqueueSync = useCallback(
    (
      operation: "create" | "update" | "delete",
      collection: string,
      documentId: string,
      payload: unknown
    ) => {
      if (!isFeatureEnabled("offlineSyncQueue")) return;
      const item = createSyncQueueItem({
        id: createEntryId(),
        idempotencyKey: `${collection}:${documentId}:${operation}`,
        operation,
        collection,
        documentId,
        payload,
      });
      setSyncQueue((prev) => enqueueSyncMutation(prev, item));
    },
    []
  );
  const activePermissions: MemberPermissions = useMemo(() => {
    if (!activeMemberSession) return ADMIN_PERMISSIONS;
    return normalizePermissions(activeMemberSession.permissions);
  }, [activeMemberSession]);

  const targetFamilyId = useMemo(() => {
    if (activeMemberSession?.familyId) return activeMemberSession.familyId;
    return user?.uid || "";
  }, [activeMemberSession, user]);

  const memberOptionsList = useMemo(() => {
    const names = new Set<string>(FAMILY_MEMBERS);
    members.forEach((m) => {
      if (m.name && m.role !== "ایڈمن") names.add(m.name);
    });
    return Array.from(names);
  }, [members]);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMessage(sanitizeText(msg, 120));
    toastTimerRef.current = setTimeout(() => {
      setToastMessage("");
    }, 3200);
  }, []);

  // Firestore کی ناکامی اب پوری ایپ کو کریش نہیں کرتی: غلطی کی قسم معلوم کر کے
  // صرف ایک غیر مہلک اردو نوٹس دکھایا جاتا ہے (اور ممکن ہو تو دوبارہ کوشش کا بٹن)۔
  const reportFirestoreError = useCallback(
    (error: unknown, operationType: OperationType, path: string | null) => {
      const { message, retryable } = classifyFirestoreError(
        error,
        operationType,
        path
      );
      setCloudErrorNotice((prev) =>
        prev && prev.message === message ? prev : { message, retryable }
      );
    },
    []
  );

  // دوبارہ کوشش: نوٹس ہٹا کر کلاؤڈ سنیپ شاٹس/سبسکرپشنز نئے سرے سے جوڑ دیتا ہے۔
  const retryCloudSync = useCallback(() => {
    setCloudErrorNotice(null);
    setCloudSyncNonce((nonce) => nonce + 1);
  }, []);

  // لوکل اسٹیٹ محفوظ رکھیں
  useEffect(() => {
    if (!user) writeLocalJson(STORAGE_KEYS.entries, entries);
  }, [entries, user]);

  useEffect(() => {
    if (!user) writeLocalJson(STORAGE_KEYS.members, members);
  }, [members, user]);

  useEffect(() => {
    if (!user) writeLocalJson(STORAGE_KEYS.archives, archivedMonths);
  }, [archivedMonths, user]);

  useEffect(() => {
    if (!user) {
      writeLocalJson(STORAGE_KEYS.monthMeta, {
        monthKey: activeMonthKey,
        label: currentMonthLabel,
      });
    }
  }, [activeMonthKey, currentMonthLabel, user]);

  useEffect(() => {
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(
          STORAGE_KEYS.budget,
          String(monthlyBudget)
        );
      }
    } catch {
      // ignore
    }
  }, [monthlyBudget]);

  useEffect(() => {
    writeAuditLogToStorage("sb_audit_log_v1", auditLogEntries);
  }, [auditLogEntries]);

  useEffect(() => {
    writeSyncQueueToStorage(syncQueue, "sb_sync_queue_v1");
  }, [syncQueue]);

  useEffect(() => {
    writeLocalJson(STORAGE_KEYS.syncHistory, syncHistory);
  }, [syncHistory]);

  useEffect(() => {
    try {
      if (typeof window !== "undefined" && lastSyncAt) {
        window.localStorage.setItem(STORAGE_KEYS.lastSync, String(lastSyncAt));
      }
    } catch {
      // ignore storage errors
    }
  }, [lastSyncAt]);

  useEffect(() => {
    try {
      if (typeof window !== "undefined") {
        if (activeMemberSession) {
          window.localStorage.setItem(
            STORAGE_KEYS.memberSession,
            JSON.stringify(activeMemberSession)
          );
        } else {
          window.localStorage.removeItem(STORAGE_KEYS.memberSession);
        }
      }
    } catch {
      // ignore
    }
  }, [activeMemberSession]);

  useEffect(() => {
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(
          STORAGE_KEYS.revoked,
          isCurrentUserRevoked ? "1" : "0"
        );
      }
    } catch {
      // ignore
    }
  }, [isCurrentUserRevoked]);

  // لوکل موڈ میں بھی ممبر حذف یا معطل ہونے پر فوری طور پر ایپ بند کرنا
  useEffect(() => {
    if (!activeMemberSession || activeMemberSession.familyId) return;
    const matched = members.find(
      (m) =>
        m.id === activeMemberSession.memberId ||
        String(m.inviteCode || "").toUpperCase() ===
          activeMemberSession.inviteCode.toUpperCase()
    );
    if (!matched || !matched.active) {
      setIsCurrentUserRevoked(true);
      setActiveTab(null);
      setIsMicOpen(false);
      setIsAddModalOpen(false);
      setIsMembersModalOpen(false);
      return;
    }
    const nextPerms = normalizePermissions(matched.permissions);
    if (
      JSON.stringify(nextPerms) !==
      JSON.stringify(activeMemberSession.permissions)
    ) {
      setActiveMemberSession((prev) =>
        prev ? { ...prev, permissions: nextPerms, memberName: matched.name } : prev
      );
    }
  }, [members, activeMemberSession]);

  useEffect(() => {
    try {
      initObservability();
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    testConnection();
    const updateDateDisplay = () => {
      try {
        const now = new Date();
        const day = now.getDate();
        const month = now.getMonth() + 1;
        const year = now.getFullYear();
        setCurrentDateText(`${day}/${month}/${year}`);
      } catch {
        setCurrentDateText("25/11/2026");
      }
    };
    updateDateDisplay();
    const timer = setInterval(updateDateDisplay, 60000);
    return () => {
      clearInterval(timer);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const handleCloseCard = useCallback(() => {
    if (!activeTab) return;
    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current);
    }
    setIsAnimating(true);
    transitionTimerRef.current = setTimeout(() => {
      setActiveTab(null);
      setIsAnimating(false);
    }, 150);
  }, [activeTab]);

  // Escape کی دبانے پر کھلے پینل یا موڈلز بند کرنے کی سہولت
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isSyncTimelineOpen) {
          setIsSyncTimelineOpen(false);
          return;
        }
        if (selectedQrMember) {
          setSelectedQrMember(null);
          return;
        }
        if (isMembersModalOpen) {
          setIsMembersModalOpen(false);
          return;
        }
        if (isMicOpen) {
          if (recognitionRef.current) {
            try {
              recognitionRef.current.stop();
            } catch {
              // ignore
            }
          }
          setIsListening(false);
          setIsMicOpen(false);
          return;
        }
        if (isAddModalOpen) {
          setIsAddModalOpen(false);
          setEditingEntryId(null);
          return;
        }
        if (activeTab) {
          handleCloseCard();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isSyncTimelineOpen,
    selectedQrMember,
    isMembersModalOpen,
    isMicOpen,
    isAddModalOpen,
    activeTab,
    handleCloseCard,
  ]);

  // Firebase Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        setUser(currentUser);
        setIsAuthReady(true);
      },
      (error) => {
        console.warn("Firebase Auth state listener warning:", error);
      }
    );
    return () => unsubscribe();
  }, []);

  // Cloud Firestore Real-Time Listeners (ایڈمن اور QR ممبر دونوں کے لیے)
  useFamilyCloudSync({
    user,
    activeMemberSession,
    seededUidRef,
    cloudSyncNonce,
    reportFirestoreError,
    showToast,
    setEntries,
    setMembers,
    setArchivedMonths,
    setActiveMonthKey,
    setCurrentMonthLabel,
    setMonthlyBudget,
    setIsCloudFamilyReady,
    setIsCloudEntriesReady,
    setIsCurrentUserRevoked,
    setActiveMemberSession,
    setActiveTab,
    setIsMicOpen,
    setIsAddModalOpen,
  });

  const { totalJama, totalKharcha, totalBaqi } = useMemo(
    () => computeTotals(entries),
    [entries]
  );
  const memberBreakdown = useMemo(
    () => computeMemberBreakdown(entries),
    [entries]
  );

  const performMonthlyArchiveAndRollover = useCallback(
    async (
      input: {
        closingMonthKey: string;
        closingMonthLabel: string;
        nextMonthKey: string;
        nextMonthLabel: string;
        isAutomatic?: boolean;
      },
      io?: MonthlyRolloverIO | null,
      idempotencyKey?: string
    ) => {
      if (!isAdminMode) return;
      const familyId = user?.uid || "";
      const canWriteCloud = Boolean(user && user.emailVerified);

      let plan: Awaited<ReturnType<typeof runMonthlyArchiveRollover>>;
      try {
        plan = await runMonthlyArchiveRollover(
          {
            entries,
            closingMonthKey: input.closingMonthKey,
            closingMonthLabel: input.closingMonthLabel,
            nextMonthKey: input.nextMonthKey,
            nextMonthLabel: input.nextMonthLabel,
          },
          canWriteCloud
            ? {
                saveArchive: async (record) => {
                  await setDoc(
                    doc(db, "families", familyId, "archives", record.id),
                    {
                      ...record,
                      ownerUid: familyId,
                      createdAt: serverTimestamp(),
                    }
                  );
                },
                updateFamilyMonth: async (next) => {
                  await updateDoc(doc(db, "families", familyId), {
                    activeMonthKey: next.monthKey,
                    activeMonthLabel: next.label,
                    updatedAt: serverTimestamp(),
                  });
                },
                deleteEntry: async (entryId) => {
                  await deleteDoc(
                    doc(db, "families", familyId, "entries", entryId)
                  );
                },
                saveEntry: async (entry) => {
                  await setDoc(
                    doc(db, "families", familyId, "entries", entry.id),
                    {
                      ...entry,
                      ownerUid: familyId,
                      createdAt: serverTimestamp(),
                    }
                  );
                },
              }
            : null,
          io ? idempotencyKey : undefined
        );
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.WRITE,
          `families/${familyId}/archives`
        );
        return;
      }

      if (plan.blocked) {
        // Over-cap months are blocked, not partially applied. Entries are
        // preserved so nothing is silently dropped.
        showToast(plan.blockedReason || "ماہانہ رول اوور روکا گیا۔");
        logAudit(
          "archive.rollover.blocked",
          plan.nextMonthKey,
          plan.blockedReason || " entries over cap"
        );
        return;
      }

      if (!canWriteCloud) {
        setArchivedMonths((prev) => [plan.archiveRecord, ...prev].slice(0, 12));
        setEntries(plan.openingEntry ? [plan.openingEntry] : []);
      }

      logAudit("archive.rollover", plan.nextMonthKey, plan.archiveRecord.monthLabel);
      setActiveMonthKey(plan.nextMonthKey);
      setCurrentMonthLabel(plan.nextMonthLabel);
      setCardKey((prev) => prev + 1);
      showToast(
        input.isAutomatic
          ? `نیا مہینہ (${plan.nextMonthLabel}) خودکار شروع ہو گیا اور ${plan.archiveRecord.monthLabel} کلاؤڈ میں محفوظ ہو گیا!`
          : `${plan.nextMonthLabel} شروع ہو گیا! ${plan.archiveRecord.monthLabel} کا پورا ریکارڈ کلاؤڈ میں محفوظ کر دیا گیا ہے۔`
      );
    },
    [
      isAdminMode,
      entries,
      user,
      showToast,
      reportFirestoreError,
      logAudit,
    ]
  );

  // خودکار ماہانہ تبدیلی
  useEffect(() => {
    if (!isAdminMode) return;
    // Firebase سیشن بحال ہونے اور کلاؤڈ مہینہ/اندراجات آنے سے پہلے رول اوور
    // نہ چلائیں، ورنہ صرف پرانا لوکل مہینہ آرکائیو ہو کر کلاؤڈ اپڈیٹ نہیں ہوگا۔
    if (!isAuthReady) return;
    if (user && (!isCloudFamilyReady || !isCloudEntriesReady)) return;
    const sysMonth = getSystemCurrentMonthInfo();
    if (autoRolloverCheckedRef.current) return;
    if (!/^\d{4}-\d{2}$/.test(activeMonthKey)) return;
    if (activeMonthKey >= sysMonth.monthKey) return;

    // Already-archived check: if this closing month was already archived,
    // do not run the rollover again.
    const alreadyArchived = archivedMonths.some(
      (a) => a.monthKey === activeMonthKey
    );
    if (alreadyArchived) return;

    autoRolloverCheckedRef.current = true;
    void performMonthlyArchiveAndRollover({
      closingMonthKey: activeMonthKey,
      closingMonthLabel: currentMonthLabel,
      nextMonthKey: sysMonth.monthKey,
      nextMonthLabel: sysMonth.label,
      isAutomatic: true,
    }, undefined, rolloverIdempotencyKey(activeMonthKey, sysMonth.monthKey));
  }, [
    isAdminMode,
    isAuthReady,
    user,
    isCloudFamilyReady,
    isCloudEntriesReady,
    activeMonthKey,
    currentMonthLabel,
    archivedMonths,
    performMonthlyArchiveAndRollover,
  ]);

  const handleSelectTab = (tab: "jama" | "kharcha" | "baqi") => {
    if (
      (tab === "jama" && !activePermissions.canViewJama) ||
      (tab === "kharcha" && !activePermissions.canViewKharcha) ||
      (tab === "baqi" && !activePermissions.canViewBaqi)
    ) {
      showToast("آپ کو اس حصے کو دیکھنے کی اجازت نہیں ہے۔");
      return;
    }

    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current);
    }

    if (tab === activeTab) {
      setIsAnimating(true);
      transitionTimerRef.current = setTimeout(() => {
        setActiveTab(null);
        setIsAnimating(false);
      }, 150);
      return;
    }

    setSearchQuery("");
    setMemberFilter("all");

    if (!activeTab) {
      setActiveTab(tab);
      setCardKey((prev) => prev + 1);
      return;
    }

    setIsAnimating(true);
    transitionTimerRef.current = setTimeout(() => {
      setActiveTab(tab);
      setCardKey((prev) => prev + 1);
      setIsAnimating(false);
    }, 140);
  };

  const filteredEntries = useMemo(
    () =>
      activeTab && activeTab !== "baqi"
        ? filterEntries(entries, activeTab, searchQuery, memberFilter)
        : [],
    [activeTab, entries, searchQuery, memberFilter]
  );

  const handleOpenManualAdd = (defaultType: EntryType) => {
    setEditingEntryId(null);
    setNewType(defaultType);
    setNewTitle("");
    setNewAmount("");
    setNewNote("");
    if (activeMemberSession) {
      setNewMember(activeMemberSession.memberName);
    }
    setIsAddModalOpen(true);
  };

  const handleDownloadReport = (tabType: "jama" | "kharcha" | "baqi") => {
    if (!activePermissions.canDownloadReport) {
      showToast("آپ کو رپورٹ ڈاؤن لوڈ کرنے کی اجازت نہیں ہے۔");
      return;
    }
    try {
      const content = buildReportText(tabType, currentMonthLabel, entries);
      const blob = new Blob(["\uFEFF" + content], {
        type: "text/plain;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Sauti-Baqaya-${tabType || "report"}.txt`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("رپورٹ فائل آپ کے موبائل/کمپیوٹر میں ڈاؤن لوڈ ہو گئی ہے!");
    } catch {
      showToast("رپورٹ ڈاؤن لوڈ کرنے میں مسئلہ پیش آیا۔");
    }
  };

  // ایک ٹیپ رپورٹ شیئر: کھلا ٹیب ہو تو اس کی رپورٹ، ورنہ ماہ کا مکمل خلاصہ
  const shareReportContent = useMemo(
    () => buildReportText(activeTab || "baqi", currentMonthLabel, entries),
    [activeTab, currentMonthLabel, entries]
  );
  const shareReportUrl = useMemo(
    () => buildWhatsAppShareUrl(shareReportContent),
    [shareReportContent]
  );
  // موبائل پر نیٹو شیئر شیٹ؛ دستیاب نہ ہو تو لنک خود واٹس ایپ کھولتا ہے
  const handleShareReport = useCallback(
    async (event: React.MouseEvent<HTMLAnchorElement>) => {
      if (!activePermissions.canDownloadReport) {
        event.preventDefault();
        showToast("آپ کو رپورٹ شیئر کرنے کی اجازت نہیں ہے۔");
        return;
      }
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function"
      ) {
        event.preventDefault();
        try {
          await navigator.share({
            title: "صوتی بقیہ — ماہانہ رپورٹ",
            text: shareReportContent,
          });
          showToast("رپورٹ شیئر ہو گئی۔");
        } catch (error) {
          if ((error as { name?: string })?.name !== "AbortError") {
            window.open(
              shareReportUrl,
              "_blank",
              "noopener,noreferrer"
            );
          }
        }
      }
    },
    [activePermissions, shareReportContent, shareReportUrl, showToast]
  );

  // ناکام قطار آئٹمز دوبارہ کوشش کے لیے واپس قطار میں
  const handleRetrySyncQueue = useCallback(() => {
    setSyncQueue((prev) =>
      prev.map((q) =>
        q.status === "failed" && q.lastError !== PAYLOAD_MISMATCH_ERROR
          ? { ...q, status: "pending", lastError: undefined }
          : q
      )
    );
  }, []);

  const handleSaveMonthlyBudget = async (budget: number) => {
    if (!isAdminMode) return;
    setMonthlyBudget(budget);
    logAudit("budget.update", "monthlyBudget", String(budget));
    if (user && user.emailVerified) {
      try {
        await updateDoc(doc(db, "families", user.uid), {
          monthlyBudget: budget,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.UPDATE,
          `families/${user.uid}`
        );
        return;
      }
    } else {
      enqueueSync("update", "budget", "monthlyBudget", { monthlyBudget: budget });
    }
    showToast(
      budget > 0
        ? `ماہانہ خرچ حد ${formatPKR(budget)} مقرر ہو گئی!`
        : "ماہانہ بجٹ کی حد ختم کر دی گئی۔"
    );
  };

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
      setVoiceFeedback(parsed.replyUrdu);
      setVoiceIntelligenceReply("");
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
      setEditingEntryId(null);
      if (draft) {
        // تصدیق شدہ تفصیلات پہلے سے بھری ہوئی — ہاں کہنے پر خالی فارم نہیں۔
        setNewType(draft.type);
        setNewTitle(draft.title);
        setNewAmount(String(draft.amount));
        setNewNote(draft.note);
      } else {
        setNewType("kharcha");
        setNewTitle("");
        setNewAmount("");
        setNewNote("");
      }
      if (activeMemberSession) {
        setNewMember(activeMemberSession.memberName);
      } else if (draft?.memberName && memberOptionsList.includes(draft.memberName)) {
        setNewMember(draft.memberName);
      }
      setIsAddModalOpen(true);
      showToast(
        draft
          ? "تصدیق ہو گئی — تفصیلات فارم میں بھر دی گئی ہیں۔ جانچ کر محفوظ کریں۔"
          : "تصدیق ہو گئی — رقم واضح نہیں سنی، تفصیلات خود بھریں۔"
      );
      return;
    }

    if (mutation.mutationType === "entry.delete") {
      showToast("حذف کے لیے سب سے پہلے اندراج منتخب کریں۔");
      return;
    }

    if (mutation.mutationType === "entry.update") {
      showToast("تد سے پہلے اندراج منتخب کریں۔");
      return;
    }

    if (mutation.mutationType === "member.add") {
      showToast("ممبر شامل کرنے کے لیے آگے بڑھیں۔");
      setIsMembersModalOpen(true);
      return;
    }

    if (mutation.mutationType === "member.update-permissions") {
      showToast("اختیارات بدلنے کے لیے ممبر منتخب کریں۔");
      setIsMembersModalOpen(true);
      return;
    }

    if (mutation.mutationType === "member.toggle-active") {
      showToast("رکن کی رسائی بدلنے کے لیے ممبر منتخب کریں۔");
      setIsMembersModalOpen(true);
      return;
    }

    if (mutation.mutationType === "member.delete") {
      showToast("ممبر حذف کرنے کے لیے مخاطب منتخب کریں۔");
      setIsMembersModalOpen(true);
      return;
    }

    if (mutation.mutationType === "archive.rollover") {
      await handleStartNewMonthCarryForward();
      return;
    }

    if (mutation.mutationType === "backup.import") {
      if (!backupFileInputRef.current) return;
      backupFileInputRef.current.click();
      return;
    }

    if (mutation.mutationType === "budget.update") {
      showToast("بجٹ کی تبدیلی کے لیے صفحے پر جائیں۔");
      return;
    }

    showToast("یہ اقدام اس صورت میں نہیں کیا جا سکتا۔");
  };

  const processAndSaveVoiceText = async (rawText: string) => {
    if (!activePermissions.canUseVoice) {
      showToast("آپ کو وائس اندراج کی اجازت نہیں ہے۔");
      return;
    }
    const parsed = parseVoiceCommand(rawText);
    if (!parsed) {
      showToast("براہِ کرم پہلے بولیں یا کوئی جملہ درج کریں۔");
      return;
    }

    if (
      (parsed.detectedType === "jama" && !activePermissions.canAddJama) ||
      (parsed.detectedType === "kharcha" && !activePermissions.canAddKharcha)
    ) {
      showToast(
        parsed.detectedType === "jama"
          ? "آپ کو جمع اندراج شامل کرنے کی اجازت نہیں ہے۔"
          : "آپ کو خرچ اندراج شامل کرنے کی اجازت نہیں ہے۔"
      );
      return;
    }

    const memberDisplay = activeMemberSession
      ? activeMemberSession.memberName
      : parsed.detectedMember;

    const newItem: LedgerEntry = {
      id: createEntryId(),
      type: parsed.detectedType,
      title: parsed.cleanText,
      amount: parsed.extractedAmount,
      memberName: memberDisplay,
      dateTime: formatEntryTimestamp(new Date()),
      note: `${parsed.detectedCategory} • آواز کے ذریعے لائیو شامل کیا گیا`,
      createdAtMs: Date.now(),
    };

    if (user && user.emailVerified && targetFamilyId) {
      try {
        await setDoc(
          doc(db, "families", targetFamilyId, "entries", newItem.id),
          {
            ...newItem,
            ownerUid: targetFamilyId,
            createdAt: serverTimestamp(),
          }
        );
        logAudit("entry.create", newItem.id, "voice");
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.CREATE,
          `families/${targetFamilyId}/entries/${newItem.id}`
        );
        return;
      }
    } else {
      setEntries((prev) => [newItem, ...prev]);
      enqueueSync("create", "entries", newItem.id, newItem);
      logAudit("entry.create", newItem.id, "voice-offline");
    }

    rememberSavedEntry({
      entryId: newItem.id,
      entryType: parsed.detectedType,
      memberName: memberDisplay,
      category: parsed.detectedCategory,
      title: newItem.title,
    });

    if (
      (parsed.detectedType === "jama" && activePermissions.canViewJama) ||
      (parsed.detectedType === "kharcha" && activePermissions.canViewKharcha)
    ) {
      setActiveTab(parsed.detectedType);
      setCardKey((prev) => prev + 1);
    }
    setIsMicOpen(false);
    stopVoiceRecording();
    showToast(
      `${memberDisplay} کی انٹری (${formatPKR(parsed.extractedAmount)}) محفوظ ہو گئی!`
    );
  };

  const handleOpenEditEntry = (entry: LedgerEntry) => {
    if (!activePermissions.canEditEntries) {
      showToast("آپ کو اندراج میں ترمیم کی اجازت نہیں ہے۔");
      return;
    }
    setEditingEntryId(entry.id);
    setNewType(entry.type);
    setNewMember(entry.memberName);
    setNewTitle(entry.title);
    setNewAmount(String(entry.amount));
    setNewNote(entry.note || "");
    setIsAddModalOpen(true);
  };

  const handleManualAddOrEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeTitle = sanitizeText(newTitle, 140);
    const parsedAmount = Number(newAmount);

    if (
      !safeTitle ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      parsedAmount > 100000000
    ) {
      showToast("براہِ کرم تفصیل اور درست رقم درج کریں۔");
      return;
    }

    const safeMember = sanitizeText(newMember, 64) || FAMILY_MEMBERS[0];
    const safeNote =
      sanitizeText(newNote, 200) || "گھر کے مشترکہ کھاتے میں درج کیا گیا";
    const entryType: EntryType = newType === "jama" ? "jama" : "kharcha";

    if (editingEntryId) {
      if (!activePermissions.canEditEntries) {
        showToast("آپ کو ترمیم کی اجازت نہیں ہے۔");
        return;
      }
      if (user && user.emailVerified && targetFamilyId) {
        try {
          await updateDoc(
            doc(db, "families", targetFamilyId, "entries", editingEntryId),
            {
              type: entryType,
              title: safeTitle,
              amount: Math.round(parsedAmount),
              memberName: safeMember,
              note: safeNote,
            }
          );
          logAudit("entry.update", editingEntryId, safeTitle);
        } catch (error) {
          reportFirestoreError(
            error,
            OperationType.UPDATE,
            `families/${targetFamilyId}/entries/${editingEntryId}`
          );
          return;
        }
      } else {
        setEntries((prev) =>
          prev.map((item) =>
            item.id === editingEntryId
              ? {
                  ...item,
                  type: entryType,
                  title: safeTitle,
                  amount: Math.round(parsedAmount),
                  memberName: safeMember,
                  note: safeNote,
                }
              : item
          )
        );
        enqueueSync("update", "entries", editingEntryId, {
          type: entryType,
          title: safeTitle,
          amount: Math.round(parsedAmount),
          memberName: safeMember,
          note: safeNote,
        });
        logAudit("entry.update", editingEntryId, safeTitle);
      }

      setEditingEntryId(null);
      setIsAddModalOpen(false);
      setNewTitle("");
      setNewAmount("");
      setNewNote("");
      showToast("اندراج میں ترمیم محفوظ ہو گئی!");
      return;
    }

    if (
      (entryType === "jama" && !activePermissions.canAddJama) ||
      (entryType === "kharcha" && !activePermissions.canAddKharcha)
    ) {
      showToast("آپ کو اس قسم کا اندراج شامل کرنے کی اجازت نہیں ہے۔");
      return;
    }

    const entry: LedgerEntry = {
      id: createEntryId(),
      type: entryType,
      title: safeTitle,
      amount: Math.round(parsedAmount),
      memberName: safeMember,
      dateTime: formatEntryTimestamp(new Date()),
      note: safeNote,
      createdAtMs: Date.now(),
    };

    if (user && user.emailVerified && targetFamilyId) {
      try {
        await setDoc(doc(db, "families", targetFamilyId, "entries", entry.id), {
          ...entry,
          ownerUid: targetFamilyId,
          createdAt: serverTimestamp(),
        });
        logAudit("entry.create", entry.id, entry.title);
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.CREATE,
          `families/${targetFamilyId}/entries/${entry.id}`
        );
        return;
      }
    } else {
      setEntries((prev) => [entry, ...prev]);
      enqueueSync("create", "entries", entry.id, entry);
      logAudit("entry.create", entry.id, entry.title);
    }

    if (
      (entry.type === "jama" && activePermissions.canViewJama) ||
      (entry.type === "kharcha" && activePermissions.canViewKharcha)
    ) {
      setActiveTab(entry.type);
      setCardKey((prev) => prev + 1);
    }
    setIsAddModalOpen(false);
    setNewTitle("");
    setNewAmount("");
    setNewNote("");
    rememberSavedEntry({
      entryId: entry.id,
      entryType: entry.type,
      memberName: entry.memberName,
      title: entry.title,
    });
    showToast("نیا اندراج تمام گھر والوں کے لیے اپڈیٹ ہو گیا!");
  };

  const handleDeleteEntry = async (id: string) => {
    if (!activePermissions.canDeleteEntries) {
      showToast("آپ کو اندراج حذف کرنے کی اجازت نہیں ہے۔");
      return;
    }
    if (user && user.emailVerified && targetFamilyId) {
      try {
        await deleteDoc(doc(db, "families", targetFamilyId, "entries", id));
        logAudit("entry.delete", id);
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.DELETE,
          `families/${targetFamilyId}/entries/${id}`
        );
        return;
      }
    } else {
      setEntries((prev) => prev.filter((item) => item.id !== id));
      enqueueSync("delete", "entries", id, { id });
      logAudit("entry.delete", id);
    }
    showToast("اندراج کھاتے سے ہٹا دیا گیا۔");
  };

  const handleStartNewMonthCarryForward = () => {
    autoRolloverCheckedRef.current = true;
    const closingMonth = currentMonthLabel;
    const next = getNextMonthKeyAndLabel(activeMonthKey, closingMonth);

    setPendingRolloverClosingLabel(closingMonth);
    setPendingRolloverNextLabel(next.label);
    setIsConfirmRolloverModalOpen(true);
  };

  const confirmRollover = async () => {
    setIsConfirmRolloverModalOpen(false);
    const closingMonth = pendingRolloverClosingLabel;
    const nextLabel = pendingRolloverNextLabel;
    const next = getNextMonthKeyAndLabel(activeMonthKey, closingMonth);

    // Already-archived check: if this closing month was already archived,
    // do not run the rollover again.
    const alreadyArchived = archivedMonths.some(
      (a) => a.monthKey === activeMonthKey
    );
    if (alreadyArchived) {
      showToast(
        `${closingMonth} کا ریکارڈ پہلے سے محفوظ ہے — مہینہ بدلنے کی ضرورت نہیں۔`
      );
      return;
    }

    await performMonthlyArchiveAndRollover({
      closingMonthKey: activeMonthKey,
      closingMonthLabel: closingMonth,
      nextMonthKey: next.monthKey,
      nextMonthLabel: nextLabel,
      isAutomatic: false,
    }, undefined, rolloverIdempotencyKey(activeMonthKey, next.monthKey));
  };


  const handleDownloadArchivedMonth = (archive: ArchivedMonth) => {
    if (!activePermissions.canDownloadReport) return;
    try {
      const content = buildArchivedMonthReportText(archive);
      const blob = new Blob(["\uFEFF" + content], {
        type: "text/plain;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Sauti-Baqaya-Archive-${archive.monthLabel}.txt`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`${archive.monthLabel} کا محفوظ ریکارڈ ڈاؤن لوڈ ہو گیا!`);
    } catch {
      showToast("محفوظ ریکارڈ ڈاؤن لوڈ کرنے میں مسئلہ آیا۔");
    }
  };

  const handleAddFamilyMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeText(newMemberName, 40);
    if (!cleanName) {
      showToast("براہِ کرم ممبر کا نام لکھیں۔");
      return;
    }
    const created: FamilyMember = {
      id: createEntryId(),
      name: cleanName,
      role: "رکن",
      joinedAt: formatEntryTimestamp(new Date()),
      inviteCode: createInviteCode(),
      active: true,
      permissions: normalizePermissions(newMemberPermissions),
    };

    if (user && user.emailVerified) {
      const familyId = user.uid;
      try {
        await setDoc(doc(db, "families", familyId, "members", created.id), {
          ...created,
          ownerUid: familyId,
          createdAt: serverTimestamp(),
        });
        await setDoc(doc(db, "invites", created.inviteCode), {
          inviteCode: created.inviteCode,
          familyId,
          ownerUid: familyId,
          memberId: created.id,
          memberName: created.name,
          permissions: created.permissions,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        logAudit("member.add", created.id, created.name);
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.CREATE,
          `families/${familyId}/members/${created.id}`
        );
        return;
      }
    } else {
      setMembers((prev) => [...prev, created]);
      enqueueSync("create", "members", created.id, created);
      logAudit("member.add", created.id, created.name);
    }

    setNewMemberName("");
    setSelectedQrMember(created);
    showToast(`${cleanName} کے لیے QR کوڈ بن گیا ہے!`);
  };

  const handleUpdateMemberPermissions = async (
    member: FamilyMember,
    perms: MemberPermissions
  ) => {
    if (!member || member.role === "ایڈمن") return;
    const safePerms = normalizePermissions(perms);

    if (user && user.emailVerified) {
      const familyId = user.uid;
      try {
        await updateDoc(doc(db, "families", familyId, "members", member.id), {
          permissions: safePerms,
        });
        await setDoc(
          doc(db, "invites", member.inviteCode),
          {
            inviteCode: member.inviteCode,
            familyId,
            ownerUid: familyId,
            memberId: member.id,
            memberName: member.name,
            permissions: safePerms,
            active: member.active,
            // createdAt کو نہیں چھیڑتے: قواعد پرانی قدر ہی قبول کرتے ہیں۔
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        const grantsSnap = await getDocs(
          query(
            collection(db, "families", familyId, "grants"),
            where("ownerUid", "==", familyId)
          )
        );
        for (const gDoc of grantsSnap.docs) {
          if (gDoc.data()?.memberId === member.id) {
            await updateDoc(gDoc.ref, {
              permissions: safePerms,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.UPDATE,
          `families/${familyId}/members/${member.id}`
        );
        return;
      }
    } else {
      setMembers((prev) =>
        prev.map((m) =>
          m.id === member.id ? { ...m, permissions: safePerms } : m
        )
      );
      enqueueSync("update", "members", member.id, { permissions: safePerms });
    }

    logAudit("member.update-permissions", member.id, member.name);
    showToast(`${member.name} کے اختیارات اپڈیٹ ہو گئے!`);
  };

  const handleToggleMemberActive = async (member: FamilyMember) => {
    if (!member || member.role === "ایڈمن") return;
    const nextActive = !member.active;

    if (user && user.emailVerified) {
      const familyId = user.uid;
      try {
        await updateDoc(doc(db, "families", familyId, "members", member.id), {
          active: nextActive,
        });
        await updateDoc(doc(db, "invites", member.inviteCode), {
          active: nextActive,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        const grantsSnap = await getDocs(
          query(
            collection(db, "families", familyId, "grants"),
            where("ownerUid", "==", familyId)
          )
        );
        for (const gDoc of grantsSnap.docs) {
          if (gDoc.data()?.memberId === member.id) {
            await updateDoc(gDoc.ref, {
              active: nextActive,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.UPDATE,
          `families/${familyId}/members/${member.id}`
        );
        return;
      }
    } else {
      setMembers((prev) =>
        prev.map((m) =>
          m.id === member.id ? { ...m, active: nextActive } : m
        )
      );
      enqueueSync("update", "members", member.id, { active: nextActive });
    }

    logAudit("member.toggle-active", member.id, `${member.name}:${nextActive}`);
    showToast(
      nextActive
        ? `${member.name} کی رسائی دوبارہ بحال کر دی گئی۔`
        : `${member.name} کے لیے ایپ کی رسائی فوری بند کر دی گئی۔`
    );
  };

  const handleDeleteMember = async (member: FamilyMember) => {
    if (!member || member.role === "ایڈمن") return;

    if (user && user.emailVerified) {
      const familyId = user.uid;
      try {
        const grantsSnap = await getDocs(
          query(
            collection(db, "families", familyId, "grants"),
            where("ownerUid", "==", familyId)
          )
        );
        for (const gDoc of grantsSnap.docs) {
          if (gDoc.data()?.memberId === member.id) {
            await deleteDoc(gDoc.ref);
          }
        }
        await deleteDoc(doc(db, "invites", member.inviteCode)).catch(() => {});
        await deleteDoc(doc(db, "families", familyId, "members", member.id));
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.DELETE,
          `families/${familyId}/members/${member.id}`
        );
        return;
      }
    } else {
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      enqueueSync("delete", "members", member.id, { id: member.id });
    }

    if (selectedQrMember && selectedQrMember.id === member.id) {
      setSelectedQrMember(null);
    }
    logAudit("member.delete", member.id, member.name);
    showToast(`${member.name} کو ختم کر دیا گیا — اب وہ ایپ استعمال نہیں کر سکتا۔`);
  };

  // ممبر لنک کا ?mode=member پیرام ایڈریس بار سے ہٹا دیتا ہے (بغیر ری لوڈ، ڈیزائن میں کوئی تبدیلی نہیں)۔
  // ورنہ جائن یا ایڈمن موڈ میں جانے کے بعد ریفریش پر دوبارہ QR ویلکم اسکرین آ جاتی ہے۔
  const clearMemberModeQueryParam = () => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("mode")) return;
    url.searchParams.delete("mode");
    window.history.replaceState(
      {},
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
  };

  const handleQrDecoded = async (rawText: string) => {
    const decoded = decodeQrPayload(rawText);
    if (!decoded) {
      showToast("یہ QR کوڈ درست نہیں ہے۔ براہِ کرم اصل QR استعمال کریں۔");
      return;
    }

    // اگر صارف Google سے لاگ ان ہے اور کلاؤڈ دعوت موجود ہے
    if (user && user.emailVerified) {
      try {
        const inviteSnap = await getDoc(doc(db, "invites", decoded.code));
        if (inviteSnap.exists()) {
          const inv = inviteSnap.data();
          if (inv?.active !== true) {
            showToast("ایڈمن نے یہ QR کوڈ معطل یا ختم کر دیا ہے۔");
            return;
          }
          const perms = normalizePermissions(inv.permissions);
          // ایپ اور Firestore rules ٹیسٹ ایک ہی payload بلڈر استعمال کرتے ہیں۔
          const grantClaim =
            inv.familyId && inv.familyId !== user.uid
              ? buildGrantClaim(
                  {
                    familyId: inv.familyId,
                    ownerUid: inv.ownerUid,
                    memberId: inv.memberId,
                    inviteCode: inv.inviteCode,
                    memberName: inv.memberName,
                    permissions: perms,
                  },
                  user.uid
                )
              : null;
          if (grantClaim) {
            await setDoc(
              doc(
                db,
                "families",
                grantClaim.familyId,
                "grants",
                grantClaim.memberUid
              ),
              {
                ...grantClaim,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }
            );
          }
          setActiveMemberSession({
            memberId: inv.memberId,
            memberName: inv.memberName,
            inviteCode: inv.inviteCode,
            familyId: inv.familyId !== user.uid ? inv.familyId : undefined,
            permissions: perms,
          });
          setIsCurrentUserRevoked(false);
          setIsMemberOnboardingUrl(false);
          clearMemberModeQueryParam();
          setIsMembersModalOpen(false);
          showToast(`${inv.memberName} کے QR سے ایپ کامیابی سے فعال ہو گئی!`);
          return;
        }
      } catch {
        // fallback to local matching if offline or local preview
      }
    }

    const found = members.find(
      (m) => String(m.inviteCode || "").toUpperCase() === decoded.code
    );

    if (!found) {
      if (decoded.familyId && (!user || !user.emailVerified)) {
        showToast(
          "دوسری ڈیوائس کے کھاتے سے جڑنے کے لیے پہلے Google سنک سے سائن ان کریں۔"
        );
        return;
      }
      showToast("یہ QR کوڈ درست نہیں یا ایڈمن نے ختم کر دیا ہے۔");
      return;
    }

    if (!found.active) {
      showToast("ایڈمن نے آپ کی رسائی معطل کر دی ہے۔ اب آپ یہ ایپ استعمال نہیں کر سکتے۔");
      return;
    }

    const effectivePermissions = normalizePermissions(
      found.permissions || decoded.permissions
    );

    setActiveMemberSession({
      memberId: found.id,
      memberName: found.name,
      inviteCode: found.inviteCode,
      permissions: effectivePermissions,
    });
    setIsCurrentUserRevoked(false);
    setIsMemberOnboardingUrl(false);
    clearMemberModeQueryParam();
    setIsMembersModalOpen(false);
    setActiveTab(null);
    showToast(`${found.name} کے QR کوڈ سے ایپ شروع ہو گئی!`);
  };

  const handleExitMemberSession = () => {
    setActiveMemberSession(null);
    setIsCurrentUserRevoked(false);
    setIsMemberOnboardingUrl(false);
    clearMemberModeQueryParam();
    setActiveTab(null);
    showToast("ایڈمن موڈ بحال ہو گیا۔");
  };

  const handleLeaveFamily = async () => {
    // Leave the family by clearing the active member session
    if (activeMemberSession?.familyId && user && user.emailVerified) {
      // Delete the grant document to immediately cut off access
      try {
        await deleteDoc(doc(db, "families", activeMemberSession.familyId, "grants", user.uid));
      } catch {
        // ignore - session will be cleared anyway
      }
    }
    setActiveMemberSession(null);
    setIsCurrentUserRevoked(false);
    setIsMemberOnboardingUrl(false);
    clearMemberModeQueryParam();
    setActiveTab(null);
    showToast("آپ نے فیملی چھوڑ لی — اب آپ ایپ استعمال نہیں کر سکتے۔");
  };

  const handleExportJson = () => {
    if (!activePermissions.canDownloadReport) {
      showToast("آپ کو ڈیٹا Export کرنے کی اجازت نہیں ہے۔");
      return;
    }
    try {
      const jsonData = buildLedgerBackupJson(
        activeMonthKey,
        currentMonthLabel,
        monthlyBudget,
        entries,
        members,
        archivedMonths
      );
      const blob = new Blob([jsonData], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const timestamp = new Date().toISOString().slice(0, 10);
      link.download = `Sauti-Baqaya-Backup-${timestamp}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("مکمل ڈیٹا کا JSON بیک اپ ڈاؤن لوڈ ہو گیا!");
    } catch {
      showToast("JSON Export کرنے میں مسئلہ آیا۔");
    }
  };

  const handleImportJsonFile = async (file: File) => {
    if (!activePermissions.canDownloadReport || !isAdminMode) {
      showToast("آپ کو بیک اپ بحال کرنے کی اجازت نہیں ہے۔");
      return;
    }
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      showToast("بیک اپ فائل بہت بڑی ہے (حد 5 MB)۔");
      return;
    }

    let rawText = "";
    try {
      rawText = await file.text();
    } catch {
      showToast("بیک اپ فائل پڑھنے میں مسئلہ آیا۔");
      return;
    }

    const preview = previewLedgerBackup(
      rawText,
      entries.map((e) => e.id),
      members.map((m) => m.id)
    );
    setBackupPreview(preview);
    setBackupPreviewRawText(rawText);
    if (!preview.ok) {
      showToast(preview.error || "بیک اپ پریویو ناکام");
      return;
    }
    setIsBackupPreviewOpen(true);
  };

  const handleConfirmBackupImport = async () => {
    setIsBackupPreviewOpen(false);
    await performBackupImport(backupPreviewRawText);
  };

  // JSON بیک اپ بحال کریں: پہلے فائل کی مکمل جانچ/صفائی، پھر لوکل state
  // اور (سائن اِن ہوں تو) کلاؤڈ میں setDoc۔ موجودہ UI/ڈیزائن نہیں بدلتا۔
  const performBackupImport = async (rawText: string) => {
    const parsed = parseLedgerBackup(rawText);
    if (!parsed.ok) {
      showToast(parsed.error);
      return;
    }
    const restored = parsed.data;

    setEntries(restored.entries);
    clearSessionContext();
    setMembers(restored.members.length > 0 ? restored.members : members);
    setArchivedMonths(restored.archivedMonths.slice(0, 12));
    setActiveMonthKey(restored.monthKey);
    setCurrentMonthLabel(restored.monthLabel);
    setMonthlyBudget(restored.monthlyBudget);
    setSelectedArchiveId(null);
    setCardKey((prev) => prev + 1);

    if (user && user.emailVerified) {
      const familyId = user.uid;
      try {
        await updateDoc(doc(db, "families", familyId), {
          activeMonthKey: restored.monthKey,
          activeMonthLabel: restored.monthLabel,
          monthlyBudget: restored.monthlyBudget,
          updatedAt: serverTimestamp(),
        });

        // Entries: split into batches of 500 (Firestore writeBatch limit)
        const entryBatchSize = 500;
        for (let start = 0; start < restored.entries.length; start += entryBatchSize) {
          const batch = writeBatch(db);
          const chunk = restored.entries.slice(start, start + entryBatchSize);
          for (const item of chunk) {
            batch.set(
              doc(db, "families", familyId, "entries", item.id),
              {
                ...item,
                ownerUid: familyId,
                createdAt: serverTimestamp(),
              }
            );
          }
          await batch.commit();
        }

        // Members: single batch (max 100, well under 500 limit)
        if (restored.members.length > 0) {
          const memberBatch = writeBatch(db);
          for (const member of restored.members) {
            memberBatch.set(
              doc(db, "families", familyId, "members", member.id),
              {
                ...member,
                ownerUid: familyId,
                createdAt: serverTimestamp(),
              }
            );
          }
          await memberBatch.commit();
        }

        // Archives: single batch (max 24, well under 500 limit)
        if (restored.archivedMonths.length > 0) {
          const archiveBatch = writeBatch(db);
          for (const archiveRecord of restored.archivedMonths) {
            archiveBatch.set(
              doc(db, "families", familyId, "archives", archiveRecord.id),
              {
                ...archiveRecord,
                ownerUid: familyId,
                createdAt: serverTimestamp(),
              }
            );
          }
          await archiveBatch.commit();
        }
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.WRITE,
          `families/${familyId}`
        );
        showToast(
          `بیک اپ کا کلاؤڈ سنک مکمل نہیں ہو سکا — تمام معلومات مقامی طور پر موجود ہیں، آپ دوبارہ کوشش کر سکتے ہیں۔`
        );
        return;
      }
    }

    logAudit(
      "backup.import",
      restored.monthKey,
      `${restored.entries.length} entries, ${restored.members.length} members`
    );
    showToast(
      `بیک اپ بحال ہو گیا — ${restored.entries.length} اندراجات، ${restored.members.length} ممبران۔`
    );
  };

  const handleDeleteArchive = async (archiveId: string) => {
    if (!isAdminMode) {
      showToast("آپ کو محفوظ ریکارڈ حذف کرنے کی اجازت نہیں ہے۔");
      return;
    }
    if (user && user.emailVerified) {
      try {
        await deleteDoc(doc(db, "families", user.uid, "archives", archiveId));
        setArchivedMonths((prev) => prev.filter((a) => a.id !== archiveId));
        showToast("محفوظ ریکارڈ ختم کر دیا گیا۔");
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.DELETE,
          `families/${user.uid}/archives/${archiveId}`
        );
        return;
      }
    }
  };

  const handleCopyText = (text: string, toastMsg: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
      } else {
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.opacity = "0";
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand("copy");
        document.body.removeChild(textArea);
      }
      showToast(toastMsg);
    } catch {
      showToast(text);
    }
  };

  const handleCopyMemberLink = () => {
    if (typeof window === "undefined") return;
    // GitHub Pages project sites live under /<repo>/; BASE_URL keeps the link valid there.
    const url = `${window.location.origin}${import.meta.env.BASE_URL}?mode=member`;
    handleCopyText(url, "ممبر جوائن لنک کاپی ہو گیا!");
  };

  // ممبر لنک (?mode=member) پر پھنسے ایڈمن/مالک کے لیے واپسی کا راستہ:
  // صرف کوئری پیرام ہٹاتا ہے، ڈیزائن یا اسکرین کا ڈھانچہ تبدیل نہیں ہوتا۔
  const handleOpenAdminMode = () => {
    clearMemberModeQueryParam();
    setIsMemberOnboardingUrl(false);
    showToast("ایڈمن موڈ کھل گیا۔");
  };

  const handleGoogleSignIn = async () => {
    try {
      await signInWithGoogle();
      setGoogleDomainHint("");
      showToast("Google اکاؤنٹ کے ساتھ Cloud Sync فعال ہو گیا!");
    } catch (error: unknown) {
      const code =
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code?: string }).code || "")
          : "";
      if (code === "auth/popup-blocked") {
        showToast("پاپ اپ بلاک ہے — براہِ کرم براؤزر میں پاپ اپ کی اجازت دیں۔");
      } else if (code === "auth/popup-closed-by-user") {
        showToast("Google سائن اِن ونڈو بند کر دی گئی۔");
      } else if (code === "auth/unauthorized-domain") {
        setGoogleDomainHint(
          typeof window !== "undefined" ? window.location.hostname : ""
        );
        showToast("یہ ڈومین Firebase Auth میں مجاز نہیں ہے۔");
      } else {
        showToast("Google لاگ ان مکمل نہیں ہو سکا۔");
      }
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      await signOutUser();
      seededUidRef.current = null;
      showToast("Cloud Sync سے لاگ آؤٹ ہو گئے۔");
    } catch {
      showToast("لاگ آؤٹ کرنے میں مسئلہ آیا۔");
    }
  };

  // آف لائن سنک قطار: reconnect پر pending mutations flush کریں
  useEffect(() => {
    if (!isOnline || !user?.emailVerified || !targetFamilyId) return;
    if (!hasPendingWork(syncQueue)) return;
    if (syncProcessingRef.current) return;
    const item = getNextPendingItem(syncQueue);
    if (!item) return;
    // payload چھیڑا گیا تو بھیجنے سے پہلے روکیں۔
    if (!isPayloadIntact(item)) {
      setSyncQueue((prev) =>
        markSyncItemStatus(prev, item.id, "failed", PAYLOAD_MISMATCH_ERROR)
      );
      return;
    }

    let cancelled = false;
    syncProcessingRef.current = true;
    (async () => {
      try {
        setSyncQueue((prev) =>
          markSyncItemStatus(prev, item.id, "syncing")
        );
        if (item.collection === "entries") {
          if (item.operation === "delete") {
            await deleteDoc(
              doc(db, "families", targetFamilyId, "entries", item.documentId)
            );
          } else {
            await setDoc(
              doc(db, "families", targetFamilyId, "entries", item.documentId),
              { ...(item.payload as Record<string, unknown>), ownerUid: targetFamilyId, createdAt: serverTimestamp() },
              { merge: true }
            );
          }
        } else if (item.collection === "members") {
          if (item.operation === "delete") {
            await deleteDoc(
              doc(db, "families", targetFamilyId, "members", item.documentId)
            );
          } else {
            await setDoc(
              doc(db, "families", targetFamilyId, "members", item.documentId),
              { ...(item.payload as Record<string, unknown>), ownerUid: targetFamilyId, createdAt: serverTimestamp() },
              { merge: true }
            );
          }
        } else if (item.collection === "budget") {
          const payload = item.payload as Record<string, unknown>;
          await updateDoc(doc(db, "families", targetFamilyId), {
            monthlyBudget: payload.monthlyBudget,
            updatedAt: serverTimestamp(),
          });
        } else if (item.collection === "archives") {
          const payload = item.payload as Record<string, unknown>;
          await setDoc(
            doc(db, "families", targetFamilyId, "archives", item.documentId),
            { ...payload, ownerUid: targetFamilyId, createdAt: serverTimestamp() },
            { merge: true }
          );
        }
        if (!cancelled) {
          const syncedAt = Date.now();
          setLastSyncAt(syncedAt);
          setSyncHistory((prev) =>
            appendSyncHistory(prev, {
              id: item.id,
              collection: item.collection,
              operation: item.operation,
              at: syncedAt,
            })
          );
          setSyncQueue((prev) =>
            markSyncItemStatus(prev, item.id, "done")
          );
          setSyncQueue((prev) => pruneCompleted(prev));
        }
      } catch (error) {
        if (!cancelled) {
          setSyncQueue((prev) =>
            markSyncItemStatus(prev, item.id, "failed", String(error))
          );
        }
      } finally {
        syncProcessingRef.current = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOnline, user, targetFamilyId, syncQueue]);

  const showMemberLockScreen =
    isCurrentUserRevoked || (isMemberOnboardingUrl && !activeMemberSession);

  return (
    <div
      dir="rtl"
      onClick={handleCloseCard}
      className="h-screen h-dvh w-full relative overflow-hidden flex flex-col justify-between select-none text-slate-800 overscroll-none"
      style={{
        background:
          "linear-gradient(155deg, #d8d9db 0%, #dcdad9 38%, #dfd8d4 72%, #d4d3d3 100%)",
        fontFamily:
          "'Noto Sans Arabic', 'Noto Naskh Arabic', 'Segoe UI', system-ui, -apple-system, sans-serif",
        lineHeight: 1.55,
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
        paddingLeft: "env(safe-area-inset-left)",
        paddingRight: "env(safe-area-inset-right)",
      }}
    >
      {/* نرم محیطی روشنی کے شیڈز (کم طاقت والے فونز پر ہلکے رکھنے کے لیے دو ہی کافی) */}
      <div
        className="pointer-events-none absolute -top-32 right-1/4 h-96 w-96 rounded-full opacity-55 blur-2xl"
        style={{ background: "rgba(255, 255, 255, 0.62)" }}
      />
      <div
        className="pointer-events-none absolute bottom-0 left-1/4 h-96 w-96 rounded-full opacity-50 blur-2xl"
        style={{ background: "rgba(226, 208, 198, 0.72)" }}
      />

      {/* اسٹیٹس بار: کلک کرنے پر فیملی ممبران / QR کوڈ پینل کھلتا ہے */}
      <header
        onClick={(e) => e.stopPropagation()}
        className="relative z-20 w-full shrink-0 px-6 sm:px-10 pt-4 pb-2 flex items-center justify-between text-xs text-slate-600"
      >
        <div className="inline-flex flex-col items-start group">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (!showMemberLockScreen) {
                setIsMembersModalOpen(true);
              }
            }}
            title="فیملی ممبران اور QR رسائی کھولیں"
            className="font-semibold text-slate-700 group-hover:text-slate-950 transition-colors duration-200 cursor-pointer"
          >
            Family AI Agent
          </button>

          {/* Family AI Agent کے بالکل نیچے انتہائی باریک بال جیسی چمکتی ہوئی ملٹی کلر لکیر */}
          <div
            aria-hidden="true"
            className="relative mt-1 h-[1px] w-[82%] mx-auto rounded-full overflow-hidden transition-all duration-300 group-hover:h-[1.25px]"
          >
            <div className="h-full w-full rounded-full opacity-85 blur-[0.45px] sb-aura-line" />
            <div className="pointer-events-none absolute inset-0 rounded-full blur-[1.5px] opacity-30 sb-aura-glow" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {activePermissions.canDownloadReport && (
            <a
              href={shareReportUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
                void handleShareReport(e);
              }}
              title="ایک ٹیپ رپورٹ شیئر کریں"
              aria-label="ایک ٹیپ رپورٹ شیئر کریں"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white border border-slate-900 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer"
            >
              <Share2 className="w-3 h-3" />
              <span className="hidden sm:inline">شیئر</span>
            </a>
          )}
          {!isOnline && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100/90 text-amber-900 border border-amber-200 text-[11px] font-semibold whitespace-nowrap">
              <WifiOff className="w-3 h-3" />
              <span>آف لائن</span>
            </span>
          )}
          {isFeatureEnabled("offlineSyncQueue") && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsSyncTimelineOpen(true);
              }}
              title="آف لائن قطار اور آخری سنک کی ٹائم لائن دیکھیں"
              aria-label="آف لائن قطار اور آخری سنک کی ٹائم لائن دیکھیں"
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                syncQueue.length > 0
                  ? "bg-sky-100/90 text-sky-900 border-sky-200 hover:bg-sky-100"
                  : "bg-white/40 text-slate-600 border-white/50 hover:bg-white/60"
              }`}
            >
              <History className="w-3 h-3" />
              <span>
                {syncQueue.length > 0
                  ? `سنک قطار: ${syncQueue.length}`
                  : lastSyncAt
                    ? `آخری سنک: ${formatRelativeUrduTime(lastSyncAt)}`
                    : "سنک ٹائم لائن"}
              </span>
            </button>
          )}
          {monthlyBudget > 0 && totalKharcha >= Math.round(monthlyBudget * 0.9) && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100/90 text-rose-900 border border-rose-200 text-[11px] font-semibold whitespace-nowrap">
              <span>
                {totalKharcha >= monthlyBudget
                  ? "ماہانہ خرچ حد پار"
                  : "ماہانہ خرچ حد کے قریب"}
              </span>
            </span>
          )}
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/40 backdrop-blur-xs border border-white/50 text-[11px] font-semibold text-slate-600 whitespace-nowrap">
            {user && user.emailVerified ? "کلاؤڈ سنک" : "لوکل محفوظ"}
          </span>
          {isFeatureEnabled("auditLog") && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsAuditLogOpen(true);
              }}
              className="px-2.5 py-0.5 rounded-full bg-white/40 backdrop-blur-xs border border-white/50 text-[11px] font-semibold text-slate-600 hover:bg-white/60 cursor-pointer whitespace-nowrap"
            >
              آڈٹ لاگ
            </button>
          )}
          <div
            dir="ltr"
            className="hidden sm:block tracking-wide font-semibold text-slate-600 px-2.5 py-0.5 rounded-full bg-white/40 backdrop-blur-xs border border-white/50 whitespace-nowrap"
          >
            {currentDateText || "25/11/2026"}
          </div>
        </div>
      </header>

      {/* اگر صارف ختم کر دیا گیا ہو یا ممبر لنک پر QR درکار ہو تو مکمل لاک اسکرین + 2 آپشنز */}
      {showMemberLockScreen ? (
        <main
          onClick={(e) => e.stopPropagation()}
          className="relative z-10 flex-1 min-h-0 w-full max-w-md mx-auto px-6 py-8 flex items-center justify-center overflow-y-auto overscroll-contain"
        >
          <div
            role="region"
            aria-label="QR رسائی اسکرین"
            className="w-full rounded-[28px] bg-[#faf9f8]/95 backdrop-blur-xl border border-white shadow-[0_28px_70px_-18px_rgba(15,23,42,0.16)] p-6 space-y-4"
          >
            {isCurrentUserRevoked && (
              <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-3 flex items-start gap-2.5 text-xs text-rose-800">
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <span>
                  ایڈمن نے آپ کی رسائی ختم یا معطل کر دی ہے۔ اب آپ یہ ایپ
                  استعمال نہیں کر سکتے۔
                </span>
              </div>
            )}

            <Suspense fallback={null}>
              <QrScannerPanel
                onDecoded={handleQrDecoded}
                title={
                  isCurrentUserRevoked
                    ? "ایپ دوبارہ چلانے کے لیے نیا QR اسکین کریں"
                    : "صوتی بقیہ میں خوش آمدید"
                }
                subtitle="ایپ شروع کرنے کے لیے نیچے دی گئی 2 آپشنز میں سے کوئی ایک منتخب کریں:"
              />
            </Suspense>

            {!user && (
              <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>دوسری ڈیوائس کے کلاؤڈ کھاتے کے لیے:</span>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer"
                >
                  Google سنک
                </button>
              </div>
            )}

            {!isCurrentUserRevoked && (
              <button
                type="button"
                onClick={handleOpenAdminMode}
                title="مالک/ایڈمن QR کے بغیر اپنا کھاتہ کھول سکتے ہیں"
                className="w-full text-center text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                ایڈمن / مالک ہیں؟ QR کے بغیر اپنا کھاتہ کھولیں
              </button>
            )}
          </div>
        </main>
      ) : (
        <>
          {/* مرکزی ورک اسپیس: اوپر ایک ہی سیدھی قطار میں جمع، خرچ اور بقایا */}
          <main className="relative z-10 flex-1 min-h-0 w-full max-w-4xl mx-auto px-6 sm:px-10 py-6 flex flex-col items-center justify-start gap-6 overflow-y-auto overscroll-contain">
            <nav
              onClick={(e) => e.stopPropagation()}
              aria-label="کھاتے کے بنیادی حصے"
              className="w-full flex items-center justify-between pt-2"
            >
              {activePermissions.canViewJama ? (
                <button
                  type="button"
                  onClick={() => handleSelectTab("jama")}
                  title="جمع"
                  aria-label="جمع"
                  className={`px-3 py-2 rounded-2xl border transition-all duration-300 flex items-center justify-center cursor-pointer ${
                    activeTab === "jama"
                      ? "bg-white/85 border-white shadow-[0_8px_24px_rgba(15,23,42,0.07)] backdrop-blur-md -translate-y-[1px] scale-105"
                      : "bg-transparent border-transparent hover:bg-white/40 hover:border-white/50 opacity-90 hover:opacity-100"
                  }`}
                >
                  <JamaBundleHandIcon className="w-14 h-12 sm:w-16 sm:h-14" />
                </button>
              ) : (
                <div className="w-16" aria-hidden="true" />
              )}

              {activePermissions.canViewKharcha ? (
                <button
                  type="button"
                  onClick={() => handleSelectTab("kharcha")}
                  title="خرچ"
                  aria-label="خرچ"
                  className={`px-3 py-2 rounded-2xl border transition-all duration-300 flex items-center justify-center cursor-pointer ${
                    activeTab === "kharcha"
                      ? "bg-white/85 border-white shadow-[0_8px_24px_rgba(15,23,42,0.07)] backdrop-blur-md -translate-y-[1px] scale-105"
                      : "bg-transparent border-transparent hover:bg-white/40 hover:border-white/50 opacity-90 hover:opacity-100"
                  }`}
                >
                  <KharchaTransferHandsIcon className="w-14 h-12 sm:w-16 sm:h-14" />
                </button>
              ) : (
                <div className="w-16" aria-hidden="true" />
              )}

              {activePermissions.canViewBaqi ? (
                <button
                  type="button"
                  onClick={() => handleSelectTab("baqi")}
                  title="بقایا"
                  aria-label="بقایا"
                  className={`px-3 py-2 rounded-2xl border transition-all duration-300 flex items-center justify-center cursor-pointer ${
                    activeTab === "baqi"
                      ? "bg-white/85 border-white shadow-[0_8px_24px_rgba(15,23,42,0.07)] backdrop-blur-md -translate-y-[1px] scale-105"
                      : "bg-transparent border-transparent hover:bg-white/40 hover:border-white/50 opacity-90 hover:opacity-100"
                  }`}
                >
                  <BaqiWalletCoinsIcon className="w-14 h-12 sm:w-16 sm:h-14" />
                </button>
              ) : (
                <div className="w-16" aria-hidden="true" />
              )}
            </nav>

            {/* کسی ٹیب کے منتخب نہ ہونے پر خالی جگہ کی بجائے ماہ کا فوری خلاصہ */}
            {!activeTab && (
              <MonthlyOverview
                monthLabel={currentMonthLabel}
                totalJama={totalJama}
                totalKharcha={totalKharcha}
                totalBaqi={totalBaqi}
                monthlyBudget={monthlyBudget}
                entries={entries}
                permissions={activePermissions}
                onSelectTab={handleSelectTab}
                onStartVoice={startVoiceRecording}
                onOpenManualAdd={handleOpenManualAdd}
              />
            )}

            {activeTab && (
              <LedgerDetailCard
                activeTab={activeTab}
                cardKey={cardKey}
                isAnimating={isAnimating}
                currentMonthLabel={currentMonthLabel}
                totalJama={totalJama}
                totalKharcha={totalKharcha}
                totalBaqi={totalBaqi}
                allEntries={entries}
                filteredEntries={filteredEntries}
                memberBreakdown={memberBreakdown}
                memberOptions={memberOptionsList}
                searchQuery={searchQuery}
                memberFilter={memberFilter}
                monthlyBudget={monthlyBudget}
                isAdminMode={isAdminMode}
                permissions={activePermissions}
                archivedMonths={archivedMonths}
                selectedArchiveId={selectedArchiveId}
                onSearchChange={setSearchQuery}
                onMemberFilterChange={setMemberFilter}
                onSaveMonthlyBudget={handleSaveMonthlyBudget}
                onSelectArchiveId={setSelectedArchiveId}
                onDownloadReport={handleDownloadReport}
                onStartVoice={startVoiceRecording}
                onClose={handleCloseCard}
                onEditEntry={handleOpenEditEntry}
                onDeleteEntry={handleDeleteEntry}
                onStartNewMonth={handleStartNewMonthCarryForward}
                onDownloadArchive={handleDownloadArchivedMonth}
                onExportJson={handleExportJson}
                onImportJson={() => backupFileInputRef.current?.click()}
                onOpenManualAdd={handleOpenManualAdd}
              />
            )}
          </main>

          {/* سب سے نیچے خوبصورت اور نمایاں مائیک بٹن */}
          <footer
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 shrink-0 pb-6 pt-2 flex flex-col items-center justify-center min-h-[104px]"
          >
            {activePermissions.canUseVoice ? (
              <>
                <button
                  type="button"
                  onClick={startVoiceRecording}
                  aria-label="مائیک دبا کر بولیں"
                  className="group relative h-16 w-16 rounded-full bg-white/95 hover:bg-white text-slate-900 border border-white shadow-[0_16px_38px_rgba(15,23,42,0.18),inset_0_1px_1px_rgba(255,255,255,0.9)] flex items-center justify-center transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer"
                >
                  <span className="absolute inset-0 rounded-full bg-slate-900/5 group-hover:scale-115 transition-transform duration-300" />
                  <Mic className="w-7 h-7 text-slate-800 transition-transform duration-200 group-hover:scale-105" />
                </button>
                <span className="mt-2.5 text-xs font-medium text-slate-600">
                  مائیک دبائیں اور بول کر جمع یا خرچہ درج کریں
                </span>
              </>
            ) : (
              <span className="text-[11px] text-slate-500">
                فعال رکن: {activeMemberSession?.memberName}
              </span>
            )}
          </footer>
        </>
      )}

      {/* وائس / مائیک ان پٹ اوورلے کارڈ */}
      <VoiceInputModal
        isOpen={isMicOpen}
        isListening={isListening}
        voiceFeedback={voiceFeedback}
        voiceTranscript={voiceTranscript}
        onTranscriptChange={setVoiceTranscript}
        onStartListening={startVoiceRecording}
        onStopListening={stopVoiceRecording}
        onClose={() => {
          stopVoiceRecording();
          setIsMicOpen(false);
        }}
        onSaveVoiceText={processAndSaveVoiceText}
      />

      {/* دستی اندراج / ترمیم پاپ اپ */}
      <ManualAddModal
        isOpen={isAddModalOpen}
        isEditing={Boolean(editingEntryId)}
        canAddJama={activePermissions.canAddJama}
        canAddKharcha={activePermissions.canAddKharcha}
        memberOptions={memberOptionsList}
        newType={newType}
        newMember={newMember}
        newTitle={newTitle}
        newAmount={newAmount}
        newNote={newNote}
        onChangeType={setNewType}
        onChangeMember={setNewMember}
        onChangeTitle={setNewTitle}
        onChangeAmount={setNewAmount}
        onChangeNote={setNewNote}
        onClose={() => {
          setIsAddModalOpen(false);
          setEditingEntryId(null);
        }}
        onSubmit={handleManualAddOrEdit}
      />

      {/* نوٹیفکیشن ٹوسٹ */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-slate-900 text-white text-xs font-medium shadow-xl"
        >
          {toastMessage}
        </div>
      )}

      {/* کلاؤڈ کا غیر مہلک نقص: ایپ چلتی رہتی ہے، ڈیٹا ضائع نہیں ہوتا، دوبارہ کوشش ممکن */}
      {cloudErrorNotice && (
        <div
          role="alert"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[55] w-[min(92vw,26rem)] rounded-2xl bg-[#faf9f8] border border-amber-300 shadow-[0_18px_45px_-12px_rgba(15,23,42,0.35)] px-4 py-3 text-right space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-slate-800 leading-6">
              {cloudErrorNotice.message}
            </p>
            <button
              type="button"
              aria-label="نوٹس بند کریں"
              onClick={() => setCloudErrorNotice(null)}
              className="text-slate-500 hover:text-slate-800 text-sm leading-none px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
          {cloudErrorNotice.retryable && (
            <button
              type="button"
              onClick={retryCloudSync}
              className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-semibold cursor-pointer"
            >
              دوبارہ کوشش کریں
            </button>
          )}
        </div>
      )}

      {/* Google سائن اِن کے لیے Firebase Authorized domains کی رہنمائی */}
      {googleDomainHint && (
        <div
          role="alert"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] w-[min(92vw,30rem)] rounded-2xl bg-[#faf9f8] border border-amber-300 shadow-[0_18px_45px_-12px_rgba(15,23,42,0.35)] px-4 py-3.5 text-right space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-bold text-slate-800 leading-6">
              Google سائن اِن کے لیے یہ ڈومین Firebase میں شامل کریں
            </p>
            <button
              type="button"
              aria-label="ہدایت بند کریں"
              onClick={() => setGoogleDomainHint("")}
              className="text-slate-500 hover:text-slate-800 text-sm leading-none px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
          <p className="text-[11px] text-slate-600 leading-6">
            Firebase Console → Authentication → Settings → Authorized domains
            میں نیچے دیا گیا ہوسٹ شامل کریں، پھر «Google سنک» دوبارہ دبائیں:
          </p>
          <div className="flex items-center gap-2" dir="ltr">
            <code
              dir="ltr"
              className="flex-1 min-w-0 break-all rounded-xl bg-white border border-slate-200 px-2.5 py-1.5 text-[11px] font-mono leading-5 text-slate-800"
            >
              {googleDomainHint}
            </code>
            <button
              type="button"
              onClick={() =>
                handleCopyText(googleDomainHint, "ہوسٹ کاپی ہو گیا!")
              }
              className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
            >
              کاپی کریں
            </button>
          </div>
        </div>
      )}

      {/* فیملی ممبران، اختیارات، QR کوڈ اور رسائی کنٹرول پینل */}
      <FamilyMembersModal
        isOpen={isMembersModalOpen}
        members={members}
        newMemberName={newMemberName}
        newMemberPermissions={newMemberPermissions}
        user={user}
        activeMemberSession={activeMemberSession}
        isInstallable={isInstallable}
        isIOS={isIOS}
        onChangeNewMemberName={setNewMemberName}
        onChangeNewMemberPermissions={setNewMemberPermissions}
        onAddFamilyMember={handleAddFamilyMember}
        onUpdateMemberPermissions={handleUpdateMemberPermissions}
        onToggleMemberActive={handleToggleMemberActive}
        onSelectQrMember={setSelectedQrMember}
        onDeleteMember={handleDeleteMember}
        onQrDecoded={handleQrDecoded}
        onExitMemberSession={handleExitMemberSession}
        onLeaveFamily={handleLeaveFamily}
        onCopyMemberLink={handleCopyMemberLink}
        onInstallApp={async () => {
          const accepted = await promptInstall();
          if (accepted) showToast("صوتی بقیہ ایپ انسٹال ہو رہی ہے!");
        }}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        onClose={() => setIsMembersModalOpen(false)}
      />

      {/* منتخب ممبر کا بڑا حقیقی QR کوڈ کارڈ */}
      <QrCodeModal
        member={selectedQrMember}
        familyId={user?.uid}
        onClose={() => setSelectedQrMember(null)}
        onCopyInviteCode={(code) =>
          handleCopyText(code, `کوڈ ${code} کاپی ہو گیا`)
        }
        onCopyMemberLink={handleCopyMemberLink}
        onDeleteMember={handleDeleteMember}
      />

      {isBackupPreviewOpen && (
        <Suspense fallback={null}>
          <BackupPreviewModal
            isOpen={isBackupPreviewOpen}
            preview={backupPreview}
            onConfirm={handleConfirmBackupImport}
            onCancel={() => setIsBackupPreviewOpen(false)}
          />
        </Suspense>
      )}

      {isAuditLogOpen && (
        <Suspense fallback={null}>
          <AuditLogModal
            isOpen={isAuditLogOpen}
            entries={auditLogEntries}
            onClose={() => setIsAuditLogOpen(false)}
          />
        </Suspense>
      )}

      {isSyncTimelineOpen && (
        <Suspense fallback={null}>
          <SyncTimelineModal
            isOpen={isSyncTimelineOpen}
            queue={syncQueue}
            history={syncHistory}
            lastSyncAt={lastSyncAt}
            isOnline={isOnline}
            onRetry={handleRetrySyncQueue}
            onClose={() => setIsSyncTimelineOpen(false)}
          />
        </Suspense>
      )}

      {/* نیا مہینہ شروع کرنے کی تصدیق موڈل */}
      <ConfirmRolloverModal
        isOpen={isConfirmRolloverModalOpen}
        onClose={() => {
          setIsConfirmRolloverModalOpen(false);
          setPendingRolloverClosingLabel("");
          setPendingRolloverNextLabel("");
        }}
        onConfirm={confirmRollover}
        closingMonthLabel={pendingRolloverClosingLabel}
        nextMonthLabel={pendingRolloverNextLabel}
      />

      <input
        ref={backupFileInputRef}
        type="file"
        accept="application/json,.json"
        aria-label="JSON بیک اپ فائل منتخب کریں"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void handleImportJsonFile(file);
        }}
      />
    </div>
  );
}
