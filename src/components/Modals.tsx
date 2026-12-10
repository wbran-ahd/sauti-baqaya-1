import React, { useEffect, useState, lazy, Suspense } from "react";
import type { User as FirebaseUser } from "firebase/auth";
import {
  Mic,
  Check,
  X,
  Sparkles,
  Trash2,
  QrCode,
  Users,
  Copy,
  UserPlus,
  Cloud,
  LogOut,
  Download,
  SlidersHorizontal,
  PauseCircle,
  PlayCircle,
  Link2,
  Smartphone,
} from "lucide-react";
import {
  ADMIN_PERMISSIONS,
  DEFAULT_MEMBER_PERMISSIONS,
  EntryType,
  FAMILY_MEMBERS,
  FamilyMember,
  MemberPermissions,
  PERMISSION_KEYS,
  encodeQrPayload,
  normalizePermissions,
  parseVoiceCommand,
  formatPKR,
} from "../utils/ledger";
const QrScannerPanel = lazy(() =>
  import("./QrScannerPanel").then((m) => ({ default: m.QrScannerPanel }))
);
import { isFeatureEnabled } from "../utils/featureFlags";

interface VoiceInputModalProps {
  isOpen: boolean;
  isListening: boolean;
  voiceFeedback: string;
  voiceTranscript: string;
  onTranscriptChange: (val: string) => void;
  onStartListening: () => void;
  onStopListening: () => void;
  onClose: () => void;
  onSaveVoiceText: (text: string) => void;
}

export function VoiceInputModal({
  isOpen,
  isListening,
  voiceFeedback,
  voiceTranscript,
  onTranscriptChange,
  onStartListening,
  onStopListening,
  onClose,
  onSaveVoiceText,
}: VoiceInputModalProps) {
  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-slate-900/25 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="اردو آواز سے اندراج"
        className="w-full max-w-md rounded-3xl bg-[#faf9f8] border border-white shadow-2xl p-6"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Sparkles className="w-4 h-4 text-emerald-600" />
            <span>اردو آواز سے اندراج</span>
          </div>
          <button
            type="button"
            aria-label="وائس پینل بند کریں"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-500 leading-relaxed">
          {voiceFeedback}
        </p>

        <div className="my-5 flex flex-col items-center">
          <button
            type="button"
            aria-label={isListening ? "آواز روکیں" : "دوبارہ سنیں"}
            onClick={isListening ? onStopListening : onStartListening}
            className={`h-16 w-16 rounded-full flex items-center justify-center transition-all shadow-lg cursor-pointer ${
              isListening
                ? "bg-rose-600 text-white animate-pulse"
                : "bg-slate-900 text-white hover:bg-slate-800"
            }`}
          >
            <Mic className="w-7 h-7" />
          </button>
          <span className="mt-2 text-[11px] text-slate-500">
            {isListening
              ? "سن رہا ہے... روکنے کے لیے دبائیں"
              : "دوبارہ سننے کے لیے مائیک دبائیں"}
          </span>
        </div>

        <div>
          <label
            htmlFor="voice-transcript-input"
            className="block text-xs font-medium text-slate-600 mb-1.5"
          >
            بولی گئی بات (اردو الفاظ مثلاً "پانچ ہزار" بھی خودکار سمجھتا ہے):
          </label>
          <textarea
            id="voice-transcript-input"
            rows={2}
            value={voiceTranscript}
            onChange={(e) => onTranscriptChange(e.target.value)}
            placeholder="مثلاً: چھوٹے بھائی نے تین ہزار دو سو روپے راشن پر خرچ کیے"
            className="w-full rounded-2xl bg-white border border-slate-200 p-3 text-sm text-slate-800 focus:outline-none focus:border-slate-400"
          />
        </div>

        <div className="mt-3">
          <div className="text-[11px] text-slate-400 mb-1.5">
            فوری ٹیسٹ کے لیے نمونہ منتخب کریں:
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() =>
                onTranscriptChange(
                  "بڑے بھائی نے سعودیہ سے 50000 روپے جمع کروائے"
                )
              }
              className="text-[11px] px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              + 50,000 جمع (بڑے بھائی)
            </button>
            <button
              type="button"
              onClick={() =>
                onTranscriptChange(
                  "چھوٹے بھائی نے تین ہزار دو سو روپے پھل اور سبزی پر خرچ کیے"
                )
              }
              className="text-[11px] px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 hover:bg-rose-100 cursor-pointer"
            >
              - تین ہزار دو سو خرچہ (راشن)
            </button>
          </div>
        </div>

        {isFeatureEnabled("voiceConfirmationCard") &&
          voiceTranscript.trim() &&
          (() => {
            const parsed = parseVoiceCommand(voiceTranscript);
            if (!parsed) return null;
          return (
            <div className="mt-3 rounded-2xl bg-white border border-slate-200/80 px-3.5 py-3 text-xs text-slate-700 space-y-1">
              <div className="font-bold text-slate-800 text-[11px] mb-1">
                تصدیق کارڈ (محفوظ کرنے سے پہلے جانچیں):
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>قسم:</span>
                <span className="font-semibold">
                  {parsed.detectedType === "jama" ? "جمع" : "خرچ"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>رقم:</span>
                <span className="font-semibold">{formatPKR(parsed.extractedAmount)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>فرد:</span>
                <span className="font-semibold">{parsed.detectedMember}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>کیٹیگری:</span>
                <span className="font-semibold">{parsed.detectedCategory}</span>
              </div>
            </div>
          );
        })()}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-200/60 cursor-pointer"
          >
            منسوخ
          </button>
          <button
            type="button"
            onClick={() => onSaveVoiceText(voiceTranscript)}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>تصدیق کر کے محفوظ کریں</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface ManualAddModalProps {
  isOpen: boolean;
  isEditing?: boolean;
  canAddJama?: boolean;
  canAddKharcha?: boolean;
  memberOptions?: string[];
  newType: EntryType;
  newMember: string;
  newTitle: string;
  newAmount: string;
  newNote: string;
  onChangeType: (t: EntryType) => void;
  onChangeMember: (m: string) => void;
  onChangeTitle: (val: string) => void;
  onChangeAmount: (val: string) => void;
  onChangeNote: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function ManualAddModal({
  isOpen,
  isEditing = false,
  canAddJama = true,
  canAddKharcha = true,
  memberOptions,
  newType,
  newMember,
  newTitle,
  newAmount,
  newNote,
  onChangeType,
  onChangeMember,
  onChangeTitle,
  onChangeAmount,
  onChangeNote,
  onClose,
  onSubmit,
}: ManualAddModalProps) {
  if (!isOpen) return null;

  const options =
    memberOptions && memberOptions.length > 0 ? memberOptions : FAMILY_MEMBERS;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-slate-900/25 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <form
        onSubmit={onSubmit}
        role="dialog"
        aria-modal="true"
        aria-label={
          isEditing ? "اندراج میں ترمیم کریں" : "نیا گھریلو اندراج شامل کریں"
        }
        className="w-full max-w-md rounded-3xl bg-[#faf9f8] border border-white shadow-2xl p-6"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-slate-900">
            {isEditing
              ? "اندراج میں ترمیم کریں"
              : "نیا گھریلو اندراج شامل کریں"}
          </h3>
          <button
            type="button"
            aria-label="دستی اندراج بند کریں"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-4">
          <button
            type="button"
            disabled={!isEditing && !canAddJama}
            onClick={() => onChangeType("jama")}
            className={`py-2.5 rounded-xl text-xs font-semibold border transition-all ${
              !isEditing && !canAddJama
                ? "opacity-40 cursor-not-allowed bg-slate-100 text-slate-400 border-slate-200"
                : newType === "jama"
                  ? "bg-emerald-600 text-white border-emerald-600 cursor-pointer"
                  : "bg-white text-slate-600 border-slate-200 cursor-pointer"
            }`}
          >
            جمع (پیسے آئے)
          </button>
          <button
            type="button"
            disabled={!isEditing && !canAddKharcha}
            onClick={() => onChangeType("kharcha")}
            className={`py-2.5 rounded-xl text-xs font-semibold border transition-all ${
              !isEditing && !canAddKharcha
                ? "opacity-40 cursor-not-allowed bg-slate-100 text-slate-400 border-slate-200"
                : newType === "kharcha"
                  ? "bg-rose-600 text-white border-rose-600 cursor-pointer"
                  : "bg-white text-slate-600 border-slate-200 cursor-pointer"
            }`}
          >
            خرچہ (پیسے خرچ ہوئے)
          </button>
        </div>

        <div className="mb-3">
          <div className="text-[11px] text-slate-400 mb-1.5">
            فوری شارٹ کٹس (ایک ٹیپ):
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                onChangeType("kharcha");
                onChangeTitle("ماہانہ راشن");
                onChangeAmount("5000");
              }}
              className="text-[11px] px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 hover:bg-rose-100 cursor-pointer"
            >
              راشن 5,000
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeType("kharcha");
                onChangeTitle("بجلی و گیس بل");
                onChangeAmount("3000");
              }}
              className="text-[11px] px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 hover:bg-rose-100 cursor-pointer"
            >
              بل 3,000
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeType("jama");
                onChangeTitle("تنخواہ / جمع");
                onChangeAmount("50000");
              }}
              className="text-[11px] px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              تنخواہ 50,000
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="manual-member-select"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              کس فرد نے اندراج کیا؟
            </label>
            <select
              id="manual-member-select"
              value={newMember}
              onChange={(e) => onChangeMember(e.target.value)}
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2.5 text-sm text-slate-800 focus:outline-none"
            >
              {options.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="manual-title-input"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              مد / تفصیل (کہاں سے آئے یا کہاں خرچ ہوئے)
            </label>
            <input
              id="manual-title-input"
              type="text"
              required
              value={newTitle}
              onChange={(e) => onChangeTitle(e.target.value)}
              placeholder="مثلاً: راشن خریدا یا سعودیہ سے رقم آئی"
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2.5 text-sm text-slate-800 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="manual-amount-input"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              رقم (روپے میں)
            </label>
            <input
              id="manual-amount-input"
              type="number"
              required
              min="1"
              value={newAmount}
              onChange={(e) => onChangeAmount(e.target.value)}
              placeholder="مثلاً: 5000"
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2.5 text-sm text-slate-800 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="manual-note-input"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              اضافی نوٹ (اختیاری)
            </label>
            <input
              id="manual-note-input"
              type="text"
              value={newNote}
              onChange={(e) => onChangeNote(e.target.value)}
              placeholder="کوئی مزید وضاحت لکھیں"
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2.5 text-sm text-slate-800 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-200/60 cursor-pointer"
          >
            بند کریں
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            {isEditing ? "تبدیلی محفوظ کریں" : "محفوظ کریں"}
          </button>
        </div>
      </form>
    </div>
  );
}

interface FamilyMembersModalProps {
  isOpen: boolean;
  members: FamilyMember[];
  newMemberName: string;
  newMemberPermissions: MemberPermissions;
  user: FirebaseUser | null;
  activeMemberSession: {
    memberName: string;
    inviteCode: string;
    permissions: MemberPermissions;
    familyId?: string;
  } | null;
  isInstallable: boolean;
  isIOS: boolean;
  onChangeNewMemberName: (val: string) => void;
  onChangeNewMemberPermissions: (perms: MemberPermissions) => void;
  onAddFamilyMember: (e: React.FormEvent) => void;
  onUpdateMemberPermissions: (
    member: FamilyMember,
    perms: MemberPermissions
  ) => void;
  onToggleMemberActive: (member: FamilyMember) => void;
  onSelectQrMember: (member: FamilyMember) => void;
  onDeleteMember: (member: FamilyMember) => void;
  onQrDecoded: (rawText: string) => void;
  onExitMemberSession: () => void;
  onLeaveFamily: () => void;
  onCopyMemberLink: () => void;
  onInstallApp: () => void;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onClose: () => void;
}

export function FamilyMembersModal({
  isOpen,
  members,
  newMemberName,
  newMemberPermissions,
  user,
  activeMemberSession,
  isInstallable,
  isIOS,
  onChangeNewMemberName,
  onChangeNewMemberPermissions,
  onAddFamilyMember,
  onUpdateMemberPermissions,
  onToggleMemberActive,
  onSelectQrMember,
  onDeleteMember,
  onQrDecoded,
  onExitMemberSession,
  onLeaveFamily,
  onCopyMemberLink,
  onInstallApp,
  onGoogleSignIn,
  onGoogleSignOut,
  onClose,
}: FamilyMembersModalProps) {
  const [modalTab, setModalTab] = useState<"admin" | "join">(
    activeMemberSession ? "join" : "admin"
  );
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setModalTab(activeMemberSession ? "join" : "admin");
      setEditingMemberId(null);
    }
  }, [isOpen, activeMemberSession]);

  if (!isOpen) return null;

  const isMemberMode = Boolean(activeMemberSession);

  const applyPreset = (preset: "readonly" | "standard" | "full") => {
    if (preset === "readonly") {
      onChangeNewMemberPermissions({
        canViewJama: true,
        canViewKharcha: true,
        canViewBaqi: true,
        canAddJama: false,
        canAddKharcha: false,
        canEditEntries: false,
        canDeleteEntries: false,
        canUseVoice: false,
        canDownloadReport: true,
      });
    } else if (preset === "standard") {
      onChangeNewMemberPermissions({ ...DEFAULT_MEMBER_PERMISSIONS });
    } else {
      onChangeNewMemberPermissions({ ...ADMIN_PERMISSIONS });
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="فیملی ممبران اور QR رسائی"
        className="w-full max-w-lg rounded-3xl bg-[#faf9f8] border border-white shadow-2xl p-5 sm:p-6 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-200/70">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-700" />
            <h3 className="text-base font-bold text-slate-900">
              فیملی ممبران اور QR رسائی
            </h3>
          </div>
          <button
            type="button"
            aria-label="ممبران پینل بند کریں"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cloud Sync + PWA انسٹال */}
        <div className="mt-3 space-y-2">
          <div className="rounded-2xl bg-white border border-slate-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Cloud className="w-4 h-4 text-emerald-700 shrink-0" />
              <div className="text-[11px] text-slate-600 truncate">
                {user
                  ? `کلاؤڈ سنک فعال (${user.email || "Google Account"})`
                  : "ریئل ٹائم کلاؤڈ سنک کے لیے Google سے منسلک ہوں"}
              </div>
            </div>
            {user ? (
              <button
                type="button"
                onClick={onGoogleSignOut}
                className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                <span>لاگ آؤٹ</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoogleSignIn}
                className="px-3 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
              >
                Google سنک
              </button>
            )}
          </div>

          {(isInstallable || isIOS) && (
            <div className="rounded-2xl bg-white border border-slate-200/80 px-3.5 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] text-slate-600">
                <Smartphone className="w-4 h-4 text-slate-700 shrink-0" />
                <span>موبائل میں ایپ (PWA) کے طور پر انسٹال کریں</span>
              </div>
              {isInstallable ? (
                <button
                  type="button"
                  onClick={onInstallApp}
                  className="px-3 py-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                >
                  انسٹال کریں
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowIosGuide((p) => !p)}
                  className="px-3 py-1 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-semibold shrink-0 cursor-pointer"
                >
                  طریقہ دیکھیں
                </button>
              )}
            </div>
          )}

          {showIosGuide && (
            <div className="rounded-xl bg-slate-100 px-3 py-2 text-[11px] text-slate-700">
              iPhone/iPad پر Safari کے نیچے Share بٹن دبائیں اور "Add to Home Screen" منتخب کریں۔
            </div>
          )}
        </div>

        {/* فعال رکن کی حالت اگر QR سے جڑے ہوں */}
        {activeMemberSession && (
          <div className="mt-3 rounded-2xl bg-emerald-50/90 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="text-[11px] text-emerald-900">
              <span className="font-bold">فعال رکن سیشن:</span>{" "}
              {activeMemberSession.memberName} ({activeMemberSession.inviteCode})
            </div>
            <button
              type="button"
              onClick={onExitMemberSession}
              className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-800 text-[11px] font-semibold cursor-pointer"
            >
              ایڈمن موڈ
            </button>
            {onLeaveFamily && (
              <button
                type="button"
                onClick={onLeaveFamily}
                className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold cursor-pointer"
                title="فیملی چھوڑیں"
              >
                فیملی چھوڑیں
              </button>
            )}
          </div>
        )}

        {/* 2 ٹیبز: ایڈمن کنٹرول vs QR سے جڑیں (اسکین / گیلری) */}
        {!isMemberMode && (
          <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/65 p-1">
            <button
              type="button"
              onClick={() => setModalTab("admin")}
              className={`py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                modalTab === "admin"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              ایڈمن: QR اور اختیارات
            </button>
            <button
              type="button"
              onClick={() => setModalTab("join")}
              className={`py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                modalTab === "join"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              QR اسکین / گیلری (رکن)
            </button>
          </div>
        )}

        {modalTab === "join" ? (
          <div className="mt-4">
            <Suspense fallback={null}>
              <QrScannerPanel
                onDecoded={onQrDecoded}
                title="فیملی QR کوڈ اسکین یا اپلوڈ کریں"
                subtitle="ایڈمن کا بھیجا ہوا QR کوڈ استعمال کرنے کے لیے کیمرہ اسکین یا گیلری منتخب کریں:"
                compact
              />
            </Suspense>
          </div>
        ) : (
          <>
            {/* نیا ممبر + اختیارات کا انتخاب */}
            <form
              onSubmit={onAddFamilyMember}
              className="mt-4 rounded-2xl bg-white border border-slate-200/80 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  نیا ممبر بنائیں اور اختیارات منتخب کریں
                </span>
                <button
                  type="button"
                  onClick={onCopyMemberLink}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-slate-900 bg-slate-100 px-2 py-1 rounded-lg cursor-pointer"
                >
                  <Link2 className="w-3 h-3" />
                  <span>ممبر لنک کاپی</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  aria-label="نئے فرد کا نام"
                  value={newMemberName}
                  onChange={(e) => onChangeNewMemberName(e.target.value)}
                  placeholder="فرد کا نام لکھیں (مثلاً: سسٹر، بھائی)"
                  className="flex-1 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:bg-white"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>QR بنائیں</span>
                </button>
              </div>

              <div className="pt-1">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-semibold text-slate-600">
                    یہ رکن ایپ میں کون سی چیزیں استعمال کر سکے؟
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => applyPreset("readonly")}
                      className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                    >
                      صرف دیکھنا
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset("standard")}
                      className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                    >
                      معیاری
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset("full")}
                      className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                    >
                      مکمل
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {PERMISSION_KEYS.map((perm) => {
                    const checked = Boolean(newMemberPermissions[perm.key]);
                    return (
                      <label
                        key={perm.key}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] cursor-pointer transition-colors ${
                          checked
                            ? "bg-emerald-50/80 border-emerald-200 text-emerald-900 font-medium"
                            : "bg-slate-50 border-slate-200/80 text-slate-500"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            onChangeNewMemberPermissions({
                              ...newMemberPermissions,
                              [perm.key]: e.target.checked,
                            })
                          }
                          className="accent-emerald-700 rounded cursor-pointer"
                        />
                        <span className="truncate">{perm.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </form>

            {/* موجودہ فیملی ممبران کی فہرست */}
            <div className="mt-4 space-y-2">
              <div className="text-[11px] font-medium text-slate-500">
                ممبران فہرست — کسی بھی وقت اختیارات بدلیں یا ممبر کو ختم کریں:
              </div>

              {members.map((member) => {
                const perms = normalizePermissions(
                  member.permissions,
                  member.role === "ایڈمن"
                    ? ADMIN_PERMISSIONS
                    : DEFAULT_MEMBER_PERMISSIONS
                );
                const enabledCount = PERMISSION_KEYS.filter(
                  (p) => perms[p.key]
                ).length;
                const isEditingPerms = editingMemberId === member.id;

                return (
                  <div
                    key={member.id}
                    className={`rounded-2xl border p-3 transition-colors ${
                      member.active
                        ? "bg-white border-slate-200/80"
                        : "bg-rose-50/60 border-rose-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                            {member.name}
                          </span>
                          {!member.active && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-700 font-semibold">
                              معطل
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {member.role} • {enabledCount}/9 اختیارات •{" "}
                          <span className="font-mono text-slate-600">
                            {member.inviteCode}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                        <button
                          type="button"
                          aria-label={`QR کوڈ ${member.name}`}
                          onClick={() => onSelectQrMember(member)}
                          className="px-2 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR</span>
                        </button>

                        {member.role !== "ایڈمن" && (
                          <>
                            <button
                              type="button"
                              aria-label={`اختیارات ${member.name}`}
                              onClick={() =>
                                setEditingMemberId(
                                  isEditingPerms ? null : member.id
                                )
                              }
                              title="اختیارات تبدیل کریں"
                              className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              aria-label={
                                member.active
                                  ? `معطل کریں ${member.name}`
                                  : `بحال کریں ${member.name}`
                              }
                              onClick={() => onToggleMemberActive(member)}
                              title={
                                member.active
                                  ? "عارضی طور پر بند کریں"
                                  : "دوبارہ فعال کریں"
                              }
                              className={`p-1.5 rounded-xl cursor-pointer ${
                                member.active
                                  ? "bg-amber-50 hover:bg-amber-100 text-amber-700"
                                  : "bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {member.active ? (
                                <PauseCircle className="w-3.5 h-3.5" />
                              ) : (
                                <PlayCircle className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <button
                              type="button"
                              aria-label={`ختم کریں ${member.name}`}
                              onClick={() => onDeleteMember(member)}
                              title="اس یوزر کو ہمیشہ کے لیے ختم کریں"
                              className="px-2 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>ختم</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {isEditingPerms && member.role !== "ایڈمن" && (
                      <div className="mt-2.5 pt-2.5 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {PERMISSION_KEYS.map((perm) => (
                          <label
                            key={perm.key}
                            className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200/70 text-[11px] text-slate-700 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(perms[perm.key])}
                              onChange={(e) =>
                                onUpdateMemberPermissions(member, {
                                  ...perms,
                                  [perm.key]: e.target.checked,
                                })
                              }
                              className="accent-emerald-700 cursor-pointer"
                            />
                            <span className="truncate">{perm.label}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface QrCodeModalProps {
  member: FamilyMember | null;
  familyId?: string;
  onClose: () => void;
  onCopyInviteCode: (code: string) => void;
  onCopyMemberLink: () => void;
  onDeleteMember: (member: FamilyMember) => void;
}

export function QrCodeModal({
  member,
  familyId,
  onClose,
  onCopyInviteCode,
  onCopyMemberLink,
  onDeleteMember,
}: QrCodeModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  const payload = member ? encodeQrPayload(member, familyId) : "";

  useEffect(() => {
    let active = true;
    if (!payload) {
      setQrDataUrl("");
      return;
    }
    import("qrcode").then((QRCode) =>
      QRCode.toDataURL(payload, {
        width: 320,
        margin: 2,
        errorCorrectionLevel: "M",
        color: {
          dark: "#0f172a",
          light: "#ffffff",
        },
      })
        .then((url) => {
          if (active) setQrDataUrl(url);
        })
        .catch(() => {
          if (active) setQrDataUrl("");
        })
    );
    return () => {
      active = false;
    };
  }, [payload]);

  if (!member) return null;

  const perms = normalizePermissions(
    member.permissions,
    member.role === "ایڈمن" ? ADMIN_PERMISSIONS : DEFAULT_MEMBER_PERMISSIONS
  );
  const allowedLabels = PERMISSION_KEYS.filter((p) => perms[p.key]).map(
    (p) => p.label
  );

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `Sauti-Baqaya-QR-${member.inviteCode}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`QR کوڈ ${member.name}`}
        className="w-full max-w-sm rounded-3xl bg-[#faf9f8] border border-white shadow-2xl p-6 text-center max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-500">
            فیملی رسائی QR کوڈ
          </span>
          <button
            type="button"
            aria-label="QR کارڈ بند کریں"
            onClick={onClose}
            className="p-1 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <h4 className="text-base font-bold text-slate-900">{member.name}</h4>
        <p className="text-[11px] text-slate-500 mt-0.5">
          یہ QR تصویر بھیجیں — اسکین یا گیلری سے منتخب کرتے ہی ایپ چل پڑے گی
        </p>

        {/* حقیقی اسکین ہونے والا QR کوڈ */}
        <div
          data-testid="qr-image-container"
          className="my-4 mx-auto w-48 h-48 p-2.5 rounded-2xl bg-white border border-slate-200 shadow-inner flex items-center justify-center"
        >
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR Code for ${member.name}`}
              className="w-full h-full object-contain rounded-lg"
            />
          ) : (
            <div className="text-xs text-slate-400">QR تیار ہو رہا ہے...</div>
          )}
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-mono font-semibold text-slate-800">
          <span>{member.inviteCode}</span>
          <button
            type="button"
            aria-label="کوڈ کاپی کریں"
            onClick={() => onCopyInviteCode(member.inviteCode)}
            title="کوڈ کاپی کریں"
            className="text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* اس ممبر کو دیے گئے اختیارات */}
        <div className="mt-3 flex flex-wrap justify-center gap-1">
          {allowedLabels.map((lbl) => (
            <span
              key={lbl}
              className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-800"
            >
              {lbl}
            </span>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownloadQrPng}
            disabled={!qrDataUrl}
            className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>QR تصویر ڈاؤن لوڈ</span>
          </button>

          <button
            type="button"
            onClick={onCopyMemberLink}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>ممبر لنک کاپی</span>
          </button>
        </div>

        <div className="mt-3 flex items-center justify-center gap-2">
          {member.role !== "ایڈمن" && (
            <button
              type="button"
              onClick={() => onDeleteMember(member)}
              className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ممبر ختم کریں</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
          >
            ٹھیک ہے
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmRolloverModal({
  isOpen,
  onClose,
  onConfirm,
  closingMonthLabel,
  nextMonthLabel,
}: {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  closingMonthLabel: string
  nextMonthLabel: string
}) {
  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 50,
      }}
    >
      <div
        style={{
          background: "white",
          borderRadius: 12,
          padding: 24,
          maxWidth: 400,
          width: "100%",
          boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 16,
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: 18,
              fontWeight: 600,
            }}
          >
            تصدیق
          </h2>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              fontSize: 24,
              cursor: "pointer",
              padding: 0,
              color: "#64748b",
            }}
          >
            ×
          </button>
        </div>
        <p
          style={{
            margin: 0,
            fontSize: 14,
            lineHeight: 1.6,
            color: "#334155",
          }}
        >
          کیا آپ یقینی ہیں کہ اگر آپ یہ تصدیق کر دیں تو موجودہ مہینے "{closingMonthLabel}" کا ریکارڈ بند ہو کر محفوظ ہو جائے گا اور نیا مہینہ "{nextMonthLabel}" شروع ہو جائے گا؟
        </p >
        <div
          style={{
            marginTop: 20,
            display: "flex",
            gap: 12,
            justifyContent: "flex-end",
          }}
        >
          <button
            onClick={onClose}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              border: "1px solid #e2e8f0",
              background: "white",
              color: "#334155",
              fontSize: 14,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            cancel
          </button>
          <button
            onClick={onConfirm}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              background: "#10b981",
              color: "white",
              border: "none",
              fontSize: 14,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            confirm
          </button>
        </div>
      </div>
    </div>
  );
}
