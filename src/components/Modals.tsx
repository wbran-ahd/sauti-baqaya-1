import React from "react";
import {
  Mic,
  Check,
  X,
  Sparkles,
} from "lucide-react";
import {
  EntryType,
  FAMILY_MEMBERS,
  parseVoiceCommand,
  formatPKR,
} from "../utils/ledger";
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
      className="fixed inset-0 z-50 sb-modal-backdrop flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="اردو آواز سے اندراج"
        className="w-full max-w-md sb-modal-panel p-6"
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
            className="p-1.5 rounded-full text-slate-500 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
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
            className="w-full rounded-2xl bg-white border border-slate-200 p-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
          />
        </div>

        <div className="mt-3">
          <div className="text-[11px] text-slate-500 mb-1.5">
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
                <span className="font-semibold">
                  {parsed.extractedAmount > 0
                    ? formatPKR(parsed.extractedAmount)
                    : "رقم واضح نہیں سنی گئی"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>فرد:</span>
                <span className="font-semibold">
                  {parsed.detectedMember || "طے نہیں"}
                </span>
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
      className="fixed inset-0 z-50 sb-modal-backdrop flex items-center justify-center p-4 overflow-y-auto"
    >
      <form
        onSubmit={onSubmit}
        role="dialog"
        aria-modal="true"
        aria-label={
          isEditing ? "اندراج میں ترمیم کریں" : "نیا گھریلو اندراج شامل کریں"
        }
        className="w-full max-w-md sb-modal-panel p-6"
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
            className="p-1.5 rounded-full text-slate-500 hover:text-slate-700 cursor-pointer"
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
                ? "opacity-40 cursor-not-allowed bg-slate-100 text-slate-500 border-slate-200"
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
                ? "opacity-40 cursor-not-allowed bg-slate-100 text-slate-500 border-slate-200"
                : newType === "kharcha"
                  ? "bg-rose-600 text-white border-rose-600 cursor-pointer"
                  : "bg-white text-slate-600 border-slate-200 cursor-pointer"
            }`}
          >
            خرچہ (پیسے خرچ ہوئے)
          </button>
        </div>

        <div className="mb-3">
          <div className="text-[11px] text-slate-500 mb-1.5">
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
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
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
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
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
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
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
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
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
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 sb-modal-backdrop flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="مہینہ بند کرنے کی تصدیق"
        className="w-full max-w-md sb-modal-panel p-6"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900">
            مہینہ بند کرنے کی تصدیق
          </h2>
          <button
            type="button"
            aria-label="تصدیق بند کریں"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-500 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-slate-700 leading-7">
          کیا آپ یقینی ہیں کہ اگر آپ یہ تصدیق کر دیں تو موجودہ مہینے “{closingMonthLabel}” کا ریکارڈ بند ہو کر محفوظ ہو جائے گا اور نیا مہینہ “{nextMonthLabel}” شروع ہو جائے گا؟
        </p>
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
            onClick={onConfirm}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            تصدیق کریں
          </button>
        </div>
      </div>
    </div>
  );
}
