import { useState, useEffect, useRef, useCallback, useMemo, Suspense } from "react";
import { lazyWithRetry } from "./utils/lazyWithRetry";
import { Mic, ShieldAlert, WifiOff } from "lucide-react";
import {
  db,
  testConnection,
  OperationType,
  FIREBASE_CONFIG_DIAGNOSTIC,
  IS_FIREBASE_CONFIGURED,
} from "./firebase";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import {
  ADMIN_PERMISSIONS,
  DEFAULT_MEMBER_PERMISSIONS,
  FAMILY_MEMBERS,
  MemberPermissions,
  computeMemberBreakdown,
  computeTotals,
  filterEntries,
  formatPKR,
  normalizePermissions,
  sanitizeText,
} from "./utils/ledger";
import {
  BaqiWalletCoinsIcon,
  JamaBundleHandIcon,
  KharchaTransferHandsIcon,
} from "./components/SketchIcons";
import { LedgerDetailCard } from "./components/LedgerDetailCard";
import { MonthlyOverview } from "./components/MonthlyOverview";
// Static on purpose: the offline sync timeline must open while the network is
// down, so it cannot wait on a lazy chunk fetch.
import { SyncTimelineModal } from "./components/SyncTimelineModal";
import {
  ManualAddModal,
  VoiceInputModal,
  ConfirmRolloverModal,
} from "./components/Modals";
const FamilyMembersModal = lazyWithRetry(() =>
  import("./components/FamilyMembersModal").then((m) => ({ default: m.FamilyMembersModal }))
);
const QrCodeModal = lazyWithRetry(() =>
  import("./components/QrCodeModal").then((m) => ({ default: m.QrCodeModal }))
);
const BackupPreviewModal = lazyWithRetry(() =>
  import("./components/BackupPreviewModal").then((m) => ({ default: m.BackupPreviewModal }))
);
const AuditLogModal = lazyWithRetry(() =>
  import("./components/AuditLogModal").then((m) => ({ default: m.AuditLogModal }))
);
const QrScannerPanel = lazyWithRetry(() =>
  import("./components/QrScannerPanel").then((m) => ({ default: m.QrScannerPanel }))
);
import { useOnlineStatus, usePWAInstall } from "./hooks/usePWA";
import { useFamilyCloudSync } from "./hooks/useFamilyCloudSync";
import { useLedgerPanelState } from "./hooks/useLedgerPanelState";
import { useToast } from "./hooks/useToast";
import { useCloudErrorNotice } from "./hooks/useCloudErrorNotice";
import { useAuthSession } from "./hooks/useAuthSession";
import { useLedgerStore } from "./hooks/useLedgerStore";
import {
  readConfigNoticeDismissed,
  readEntryDraft,
  writeConfigNoticeDismissed,
} from "./utils/localStore";
import { useMemberSession } from "./hooks/useMemberSession";
import { useAuditLog } from "./hooks/useAuditLog";
import { useOfflineSyncQueue } from "./hooks/useOfflineSyncQueue";
import { useMonthlyRollover } from "./hooks/useMonthlyRollover";
import { useEntryForm } from "./hooks/useEntryForm";
import { useEntryActions } from "./hooks/useEntryActions";
import { useMemberActions } from "./hooks/useMemberActions";
import { useBackupTransfer } from "./hooks/useBackupTransfer";
import { useVoiceAssistant } from "./hooks/useVoiceAssistant";
import { isFeatureEnabled } from "./utils/featureFlags";
import { initObservability } from "./utils/observability";
import { copyTextToClipboard } from "./utils/fileDownload";
import type { EntryDraft } from "./utils/confirmationGuard";

export default function App() {
  const isOnline = useOnlineStatus();
  const { isInstallable, isIOS, promptInstall } = usePWAInstall();

  const panelState = useLedgerPanelState();
  const activeTab = panelState.activeTab;
  const setActiveTab = panelState.setActiveTab;
  const cardKey = panelState.cardKey;
  const setCardKey = panelState.setCardKey;
  const isAnimating = panelState.isAnimating;
  const setIsAnimating = panelState.setIsAnimating;
  const isMicOpen = panelState.isMicOpen;
  const setIsMicOpen = panelState.setIsMicOpen;
  const isAddModalOpen = panelState.isAddModalOpen;
  const setIsAddModalOpen = panelState.setIsAddModalOpen;
  const isMembersModalOpen = panelState.isMembersModalOpen;
  const setIsMembersModalOpen = panelState.setIsMembersModalOpen;
  const selectedQrMember = panelState.selectedQrMember;
  const setSelectedQrMember = panelState.setSelectedQrMember;
  const [isSyncTimelineOpen, setIsSyncTimelineOpen] = useState(false);

  const { toastMessage, showToast } = useToast();
  const {
    cloudErrorNotice,
    setCloudErrorNotice,
    cloudSyncNonce,
    reportFirestoreError,
    retryCloudSync,
  } = useCloudErrorNotice();

  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const seededUidRef = useRef<string | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    user,
    isAuthReady,
    googleDomainHint,
    setGoogleDomainHint,
    handleGoogleSignIn,
    handleGoogleSignOut,
  } = useAuthSession(seededUidRef, showToast);

  const {
    entries,
    setEntries,
    members,
    setMembers,
    activeMonthKey,
    setActiveMonthKey,
    currentMonthLabel,
    setCurrentMonthLabel,
    archivedMonths,
    setArchivedMonths,
    selectedArchiveId,
    setSelectedArchiveId,
    monthlyBudget,
    setMonthlyBudget,
  } = useLedgerStore({ user });

  const {
    isMemberOnboardingUrl,
    activeMemberSession,
    setActiveMemberSession,
    isCurrentUserRevoked,
    setIsCurrentUserRevoked,
    handleQrDecoded,
    handleExitMemberSession,
    handleLeaveFamily,
    handleOpenAdminMode,
  } = useMemberSession({
    user,
    members,
    setActiveTab,
    setIsMicOpen,
    setIsAddModalOpen,
    setIsMembersModalOpen,
    showToast,
  });

  const { auditLogEntries, logAudit } = useAuditLog({
    user,
    activeMemberSession,
  });

  const [isCloudFamilyReady, setIsCloudFamilyReady] = useState(false);
  const [isCloudEntriesReady, setIsCloudEntriesReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [memberFilter, setMemberFilter] = useState("all");
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberPermissions, setNewMemberPermissions] =
    useState<MemberPermissions>({ ...DEFAULT_MEMBER_PERMISSIONS });
  const [isAuditLogOpen, setIsAuditLogOpen] = useState(false);
  const [showConfigNotice, setShowConfigNotice] = useState(
    () => !IS_FIREBASE_CONFIGURED && !readConfigNoticeDismissed()
  );
  const [currentDateText, setCurrentDateText] = useState("");

  const isAdminMode = !activeMemberSession;

  const activePermissions: MemberPermissions = useMemo(() => {
    if (!activeMemberSession) return ADMIN_PERMISSIONS;
    return normalizePermissions(activeMemberSession.permissions);
  }, [activeMemberSession]);

  const targetFamilyId = useMemo(() => {
    if (activeMemberSession?.familyId) return activeMemberSession.familyId;
    return user?.uid || "";
  }, [activeMemberSession, user]);

  // Names offered in the entry form: the family's real members first, plus any
  // name already present in the ledger. The old demo names are only a fallback
  // for a brand-new local install, never shown on top of a real family.
  const memberOptionsList = useMemo(() => {
    const names = new Set<string>();
    const addName = (value?: string) => {
      const clean = sanitizeText(value, 64);
      if (clean) names.add(clean);
    };
    members.forEach((member) => {
      if (member.role !== "ایڈمن") addName(member.name);
    });
    entries.forEach((entry) => addName(entry.memberName));
    addName(activeMemberSession?.memberName);
    if (names.size === 0) {
      // Demo names only exist for a local/guest install; a signed-in family
      // gets the neutral label instead of recording "نبیل" in a real ledger.
      if (user) addName("دیگر");
      else FAMILY_MEMBERS.forEach(addName);
    }
    return Array.from(names);
  }, [members, entries, activeMemberSession, user]);

  const { syncQueue, enqueueSync } = useOfflineSyncQueue({
    isOnline,
    user,
    targetFamilyId,
    onStorageError: showToast,
  });

  const {
    handleStartNewMonthCarryForward,
    confirmRollover,
    closeRolloverModal,
    isConfirmRolloverModalOpen,
    pendingRolloverClosingLabel,
    pendingRolloverNextLabel,
  } = useMonthlyRollover({
    user,
    defaultMemberName: memberOptionsList[0],
    isAdminMode,
    isAuthReady,
    isCloudFamilyReady,
    isCloudEntriesReady,
    entries,
    setEntries,
    archivedMonths,
    setArchivedMonths,
    activeMonthKey,
    setActiveMonthKey,
    currentMonthLabel,
    setCurrentMonthLabel,
    setCardKey,
    showToast,
    reportFirestoreError,
    logAudit,
  });

  const form = useEntryForm();
  const {
    editingEntryId,
    setEditingEntryId,
    newType,
    setNewType,
    newMember,
    setNewMember,
    newTitle,
    setNewTitle,
    newAmount,
    setNewAmount,
    newNote,
    setNewNote,
  } = form;

  const fillEntryForm = useCallback(
    (draft: EntryDraft | null) => {
      setEditingEntryId(null);
      if (draft) {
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
      } else if (!activeMemberSession) {
        // Never leave the demo default ("نبیل") preselected for a real family:
        // keep the current name if it is valid, otherwise pick the first real
        // member. Visual layout is unchanged.
        setNewMember((prev) =>
          memberOptionsList.includes(prev) ? prev : memberOptionsList[0] || prev
        );
      }
      setIsAddModalOpen(true);
    },
    [activeMemberSession, memberOptionsList]
  );

  const handleOpenManualAdd = useCallback(
    (type: "jama" | "kharcha") => {
      fillEntryForm(null);
      setNewType(type);
    },
    [fillEntryForm, setNewType]
  );

  const {
    isListening,
    voiceTranscript,
    setVoiceTranscript,
    voiceFeedback,
    startVoiceRecording,
    stopVoiceRecording,
  } = useVoiceAssistant({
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
    navigation: {
      fillEntryForm,
      openMembersModal: () => setIsMembersModalOpen(true),
      startNewMonth: handleStartNewMonthCarryForward,
      openBackupPicker: () => backupFileInputRef.current?.click(),
    },
  });

  const {
    handleOpenEditEntry,
    handleManualAddOrEdit,
    handleDeleteEntry,
    processAndSaveVoiceText,
  } = useEntryActions({
    user,
    targetFamilyId,
    entries,
    activePermissions,
    activeMemberSession,
    memberOptions: memberOptionsList,
    form,
    setEntries,
    setActiveTab,
    setCardKey,
    setIsAddModalOpen,
    setIsMicOpen,
    stopVoiceRecording,
    showToast,
    reportFirestoreError,
    logAudit,
    enqueueSync,
  });

  const {
    backupPreview,
    isBackupPreviewOpen,
    setIsBackupPreviewOpen,
    handleDownloadReport,
    handleDownloadArchivedMonth,
    handleExportJson,
    handleExportCsv,
    handleImportJsonFile,
    handleConfirmBackupImport,
    handleDeleteArchive,
  } = useBackupTransfer({
    user,
    familyId: targetFamilyId,
    isAdminMode,
    activePermissions,
    entries,
    setEntries,
    members,
    setMembers,
    archivedMonths,
    setArchivedMonths,
    activeMonthKey,
    setActiveMonthKey,
    currentMonthLabel,
    setCurrentMonthLabel,
    monthlyBudget,
    setMonthlyBudget,
    selectedArchiveId,
    setSelectedArchiveId,
    setCardKey,
    backupFileInputRef,
    canViewCompleteBalance: activePermissions.canViewJama && activePermissions.canViewKharcha,
    showToast,
    reportFirestoreError,
    logAudit,
  });

  const {
    handleAddFamilyMember,
    handleUpdateMemberPermissions,
    handleToggleMemberActive,
    handleDeleteMember,
  } = useMemberActions({
    user,
    setMembers,
    newMemberName,
    setNewMemberName,
    newMemberPermissions,
    selectedQrMember,
    setSelectedQrMember,
    showToast,
    reportFirestoreError,
    logAudit,
    enqueueSync,
  });

  const { totalJama, totalKharcha, totalBaqi } = useMemo(
    () => computeTotals(entries),
    [entries]
  );
  const memberBreakdown = useMemo(
    () => computeMemberBreakdown(entries),
    [entries]
  );

  const filteredEntries = useMemo(
    () =>
      activeTab && activeTab !== "baqi"
        ? filterEntries(entries, activeTab, searchQuery, memberFilter)
        : [],
    [activeTab, entries, searchQuery, memberFilter]
  );

  // Only queued items bound to the signed-in cloud family count as cloud sync
  // pending work. Local-only signed-out items stay local and are excluded.
  const cloudSyncQueueCount = useMemo(() => {
    if (!user || !user.emailVerified || !targetFamilyId) return 0;
    return syncQueue.filter(
      (item) => item.familyId === targetFamilyId && item.status !== "done"
    ).length;
  }, [syncQueue, user, targetFamilyId]);

  useEffect(() => {
    try {
      initObservability();
    } catch {
      // ignore
    }
  }, []);

  // پہلی پینٹ کے بعد فارغ وقت میں ممبرز / QR پینلز کے chunks پہلے سے لوڈ کر لیں
  useEffect(() => {
    const prefetch = () => {
      void import("./components/FamilyMembersModal");
      void import("./components/QrCodeModal");
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(prefetch, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(prefetch, 2000);
    return () => window.clearTimeout(timer);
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
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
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
        if (selectedQrMember) {
          setSelectedQrMember(null);
          return;
        }
        if (isMembersModalOpen) {
          setIsMembersModalOpen(false);
          return;
        }
        if (isMicOpen) {
          stopVoiceRecording();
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
    selectedQrMember,
    isMembersModalOpen,
    isMicOpen,
    isAddModalOpen,
    activeTab,
    handleCloseCard,
  ]);

  // Cloud Firestore Real-Time Listeners (ایڈمن اور QR ممبر دونوں کے لیے)
  const { syncHistory, lastSyncAt } = useFamilyCloudSync({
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

  const handleSaveMonthlyBudget = async (budget: number) => {
    if (!isAdminMode) return;
    if (!Number.isFinite(budget) || budget < 0 || budget > 100000000) {
      showToast("ماہانہ بجٹ 0 سے 10 کروڑ کے درمیان ہونا چاہیے۔");
      return;
    }
    const safeBudget = Math.round(budget);
    const previousBudget = monthlyBudget;
    setMonthlyBudget(safeBudget);
    logAudit("budget.update", "monthlyBudget", String(safeBudget));
    if (user && user.emailVerified) {
      try {
        await updateDoc(doc(db, "families", user.uid), {
          monthlyBudget: safeBudget,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        setMonthlyBudget(previousBudget);
        reportFirestoreError(
          error,
          OperationType.UPDATE,
          `families/${user.uid}`
        );
        showToast("بجٹ محفوظ نہیں ہو سکا — پرانی حد بحال کر دی گئی۔");
        return;
      }
    } else {
      enqueueSync("update", "budget", "monthlyBudget", { monthlyBudget: safeBudget });
    }
    showToast(
      safeBudget > 0
        ? `ماہانہ خرچ حد ${formatPKR(safeBudget)} مقرر ہو گئی!`
        : "ماہانہ بجٹ کی حد ختم کر دی گئی۔"
    );
  };

  const handleCopyText = (text: string, toastMsg: string) => {
    if (copyTextToClipboard(text)) {
      showToast(toastMsg);
    } else {
      showToast(text);
    }
  };

  const handleCopyMemberLink = () => {
    if (typeof window === "undefined") return;
    // GitHub Pages project sites live under /<repo>/; BASE_URL keeps the link valid there.
    const url = `${window.location.origin}${import.meta.env.BASE_URL}?mode=member`;
    handleCopyText(url, "ممبر جوائن لنک کاپی ہو گیا!");
  };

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
        // صرف headings/body copy نستعلیق میں ہیں (index.css) — چپس 10–11px پر sans
        lineHeight: 1.55,
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
        paddingLeft: "env(safe-area-inset-left)",
        paddingRight: "env(safe-area-inset-right)",
      }}
    >
      {/* نرم محیطی روشنی کے شیڈز */}
      <div
        className="pointer-events-none absolute -top-32 right-1/4 h-96 w-96 rounded-full opacity-55 blur-3xl transition-transform duration-700"
        style={{ background: "rgba(255, 255, 255, 0.62)" }}
      />
      <div
        className="pointer-events-none absolute bottom-0 left-1/4 h-96 w-96 rounded-full opacity-50 blur-3xl transition-transform duration-700"
        style={{ background: "rgba(226, 208, 198, 0.72)" }}
      />
      <div
        className="pointer-events-none absolute top-1/3 left-1/2 -translate-x-1/2 h-72 w-72 rounded-full opacity-30 blur-3xl"
        style={{ background: "rgba(219, 234, 254, 0.45)" }}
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

        <div className="flex items-center gap-2">
          {!isOnline && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100/90 text-amber-900 border border-amber-200 text-[11px] font-semibold">
              <WifiOff className="w-3 h-3" />
              <span>آف لائن</span>
            </span>
          )}
          {isFeatureEnabled("offlineSyncQueue") && cloudSyncQueueCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-100/90 text-sky-900 border border-sky-200 text-[11px] font-semibold">
              <span>سنک قطار: {cloudSyncQueueCount}</span>
            </span>
          )}
          {monthlyBudget > 0 && totalKharcha >= Math.round(monthlyBudget * 0.9) && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100/90 text-rose-900 border border-rose-200 text-[11px] font-semibold">
              <span>
                {totalKharcha >= monthlyBudget
                  ? "ماہانہ خرچ حد پار"
                  : "ماہانہ خرچ حد کے قریب"}
              </span>
            </span>
          )}
          <button
            type="button"
            data-testid="sync-status-trigger"
            onClick={(e) => {
              e.stopPropagation();
              setIsSyncTimelineOpen(true);
            }}
            title="سنک ٹائم لائن دیکھیں"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/40 backdrop-blur-xs border border-white/50 text-[11px] font-semibold text-slate-600 hover:bg-white/60 cursor-pointer"
          >
            {user && user.emailVerified ? "کلاؤڈ سنک" : "لوکل محفوظ"}
          </button>
          {isFeatureEnabled("auditLog") && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsAuditLogOpen(true);
              }}
              className="px-2.5 py-1 rounded-full bg-white/40 backdrop-blur-xs border border-white/50 text-[11px] font-semibold text-slate-600 hover:bg-white/60 cursor-pointer"
            >
              آڈٹ لاگ
            </button>
          )}
          <div
            dir="ltr"
            className="tracking-wide font-semibold text-slate-600 px-2.5 py-1 rounded-full bg-white/40 backdrop-blur-xs border border-white/50"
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
              className="w-full max-w-xl mx-auto flex items-center justify-between pt-2"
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
                canViewCompleteBalance={
                  activePermissions.canViewJama &&
                  activePermissions.canViewKharcha
                }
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
                onExportCsv={handleExportCsv}
                onDeleteArchive={handleDeleteArchive}
                onImportJson={() => backupFileInputRef.current?.click()}
                onOpenManualAdd={(defaultType) => {
                  const draft = readEntryDraft();
                  if (draft && (draft.newTitle || draft.newAmount || draft.newNote)) {
                    setEditingEntryId(draft.editingEntryId);
                    setNewType(draft.newType || defaultType);
                    setNewTitle(draft.newTitle);
                    setNewAmount(draft.newAmount);
                    setNewNote(draft.newNote);
                    if (draft.newMember) {
                      setNewMember(draft.newMember);
                    } else if (activeMemberSession) {
                      setNewMember(activeMemberSession.memberName);
                    }
                  } else {
                    setEditingEntryId(null);
                    setNewType(defaultType);
                    setNewTitle("");
                    setNewAmount("");
                    setNewNote("");
                    if (activeMemberSession) {
                      setNewMember(activeMemberSession.memberName);
                    }
                  }
                  if (!activeMemberSession) {
                    setNewMember((prev) =>
                      memberOptionsList.includes(prev)
                        ? prev
                        : memberOptionsList[0] || prev
                    );
                  }
                  setIsAddModalOpen(true);
                }}
              />
            )}
          </main>

          {/* سب سے نیچے خوبصورت اور نمایاں مائیک بٹن */}
          <footer
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 shrink-0 pb-6 pt-2 flex flex-col items-center justify-center min-h-[104px]"
          >
            <button
              type="button"
              onClick={startVoiceRecording}
              aria-label={
                activePermissions.canUseVoice
                  ? "مائیک دبا کر بولیں"
                  : "وائس اندراج کی اجازت نہیں"
              }
              aria-disabled={!activePermissions.canUseVoice}
              className={`group relative h-16 w-16 rounded-full text-slate-900 border border-white shadow-[0_16px_38px_rgba(15,23,42,0.18),inset_0_1px_1px_rgba(255,255,255,0.9)] flex items-center justify-center transition-all duration-300 ${
                activePermissions.canUseVoice
                  ? "bg-white/95 hover:bg-white hover:scale-105 active:scale-95 cursor-pointer"
                  : "bg-white/55 opacity-70 cursor-not-allowed"
              }`}
            >
              <span className="absolute inset-0 rounded-full bg-slate-900/5 group-hover:scale-115 transition-transform duration-300" />
              <Mic
                className={`w-7 h-7 transition-transform duration-200 group-hover:scale-105 ${
                  activePermissions.canUseVoice ? "text-slate-800" : "text-slate-400"
                }`}
              />
            </button>
            <span className="mt-2.5 text-xs font-medium text-slate-600 text-center">
              {activePermissions.canUseVoice
                ? "مائیک دبائیں اور بول کر جمع یا خرچہ درج کریں"
                : activeMemberSession
                  ? `فعال رکن: ${activeMemberSession.memberName} — وائس کی اجازت نہیں`
                  : "وائس اندراج دستیاب نہیں"}
            </span>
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

      {/* نوٹیفکیشن ٹوسٹ — مائیک بٹن کے اوپر، تاکہ کبھی اسے نہ ڈھکے */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+8.5rem)] left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-slate-900 text-white text-xs font-medium shadow-xl"
        >
          {toastMessage}
        </div>
      )}

      {/* Firebase کنفیگ نامکمل ہو تو غیر مہلک اسٹارٹ اپ تشخیص */}
      {showConfigNotice && !IS_FIREBASE_CONFIGURED && !showMemberLockScreen && (
        <div
          role="alert"
          onClick={(e) => e.stopPropagation()}
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+8.5rem)] left-1/2 -translate-x-1/2 z-[55] w-[min(92vw,26rem)] max-h-[45dvh] overflow-y-auto rounded-2xl bg-[#faf9f8] border border-amber-300 shadow-[0_18px_45px_-12px_rgba(15,23,42,0.35)] px-4 py-3 text-right space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-slate-800 leading-6">
              {FIREBASE_CONFIG_DIAGNOSTIC}
            </p>
            <button
              type="button"
              aria-label="نوٹس بند کریں"
              onClick={() => {
                setShowConfigNotice(false);
                writeConfigNoticeDismissed();
              }}
              className="text-slate-500 hover:text-slate-800 text-sm leading-none px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* کلاؤڈ کا غیر مہلک نقص: ایپ چلتی رہتی ہے، ڈیٹا ضائع نہیں ہوتا، دوبارہ کوشش ممکن */}
      {cloudErrorNotice && (
        <div
          role="alert"
          onClick={(e) => e.stopPropagation()}
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+8.5rem)] left-1/2 -translate-x-1/2 z-[55] w-[min(92vw,26rem)] rounded-2xl bg-[#faf9f8] border border-amber-300 shadow-[0_18px_45px_-12px_rgba(15,23,42,0.35)] px-4 py-3 text-right space-y-2"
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
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+8.5rem)] left-1/2 -translate-x-1/2 z-[60] w-[min(92vw,30rem)] rounded-2xl bg-[#faf9f8] border border-amber-300 shadow-[0_18px_45px_-12px_rgba(15,23,42,0.35)] px-4 py-3.5 text-right space-y-2"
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

      {/* آف لائن سنک ٹائم لائن — ہیڈر کے سنک اسٹیٹس سے کھلتی ہے */}
      {isSyncTimelineOpen && (
        <SyncTimelineModal
          isOpen={isSyncTimelineOpen}
          queue={syncQueue}
          history={syncHistory}
          lastSyncAt={lastSyncAt}
          isOnline={isOnline}
          onRetry={retryCloudSync}
          onClose={() => setIsSyncTimelineOpen(false)}
        />
      )}

      {/* فیملی ممبران، اختیارات، QR کوڈ اور رسائی کنٹرول پینل */}
      {isMembersModalOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {/* منتخب ممبر کا بڑا حقیقی QR کوڈ کارڈ */}
      {selectedQrMember && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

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

      {/* نیا مہینہ شروع کرنے کی تصدیق موڈل */}
      <ConfirmRolloverModal
        isOpen={isConfirmRolloverModalOpen}
        onClose={closeRolloverModal}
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
