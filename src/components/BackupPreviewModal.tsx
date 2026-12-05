import React from "react";
import { Check, X, AlertTriangle, FileJson } from "lucide-react";
import type { LedgerBackupPreview } from "../utils/backup";

interface BackupPreviewModalProps {
  isOpen: boolean;
  preview: LedgerBackupPreview | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function BackupPreviewModal({
  isOpen,
  preview,
  onConfirm,
  onCancel,
}: BackupPreviewModalProps) {
  if (!isOpen || !preview) return null;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-slate-900/25 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="بیک اپ پریویو تصدیق"
        className="w-full max-w-md rounded-3xl bg-[#faf9f8] border border-white shadow-2xl p-6"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <FileJson className="w-4 h-4 text-slate-700" />
            <span>بیک اپ پریویو (بحالی سے پہلے جانچیں)</span>
          </div>
          <button
            type="button"
            aria-label="پریویو بند کریں"
            onClick={onCancel}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {preview.ok ? (
          <div className="mt-3 space-y-3 text-xs text-slate-700">
            <div className="rounded-2xl bg-white border border-slate-200/80 px-3.5 py-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span>اندراجات:</span>
                <span className="font-semibold">{preview.counts?.entries ?? 0}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>ممبران:</span>
                <span className="font-semibold">{preview.counts?.members ?? 0}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>آرکائیوز:</span>
                <span className="font-semibold">{preview.counts?.archives ?? 0}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>مہینہ:</span>
                <span className="font-semibold">
                  {preview.monthLabel} ({preview.monthKey})
                </span>
              </div>
              {preview.totals && (
                <div className="flex items-center justify-between">
                  <span>کل بقایا:</span>
                  <span className="font-semibold">
                    {preview.totals.totalBaqi.toLocaleString()}
                  </span>
                </div>
              )}
            </div>

            {preview.conflicts && preview.conflicts.length > 0 && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-3 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-amber-900 text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>ممکنہ ٹکراؤ / اوور رائٹ:</span>
                </div>
                {preview.conflicts.map((c, i) => (
                  <div key={i} className="text-[11px] text-amber-800">
                    • {c}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-3 rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-3 text-xs text-rose-800">
            {preview.error || "پریویو ناکام"}
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-200/60 cursor-pointer"
          >
            منسوخ
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!preview.ok}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>بحال کریں</span>
          </button>
        </div>
      </div>
    </div>
  );
}
