import React, { useEffect, useRef } from "react";
import { X, ScrollText } from "lucide-react";
import type { AuditLogEntry } from "../utils/auditLog";

interface AuditLogModalProps {
  isOpen: boolean;
  entries: AuditLogEntry[];
  onClose: () => void;
}

const ACTION_LABELS: Record<string, string> = {
  "entry.create": "اندراج بنایا",
  "entry.update": "اندراج میں ترمیم",
  "entry.delete": "اندراج حذف کیا",
  "member.add": "ممبر شامل کیا",
  "member.update-permissions": "ممبر اختیارات بدلے",
  "member.toggle-active": "ممبر رسائی تبدیل کی",
  "member.delete": "ممبر ختم کیا",
  "archive.rollover": "ماہانہ رول اوور",
  "archive.rollover.blocked": "ماہانہ رول اوور روکا گیا",
  "backup.import": "بیک اپ بحال کیا",
  "budget.update": "بجٹ اپ ڈیٹ",
  "agent.preview": "آواز سے تجویز",
  "agent.confirm": "آواز سے تصدیق",
};

export function AuditLogModal({ isOpen, entries, onClose }: AuditLogModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  // onClose is a fresh closure on most parent renders; keeping it in a ref ties
  // the dialog effect below to open/close only, so it never re-runs (and never
  // re-steals focus) on an unrelated parent render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // Escape بند کرتا ہے (WAI-ARIA dialog)۔ capture phase میں stopPropagation
  // ضروری ہے، ورنہ ایپ کا global Escape handler پیچھے کھلا پینل بھی بند کر دے گا۔
  useEffect(() => {
    if (!isOpen) return;

    previouslyFocusedRef.current =
      typeof document !== "undefined"
        ? (document.activeElement as HTMLElement | null)
        : null;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onCloseRef.current();
    };

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    closeButtonRef.current?.focus({ preventScroll: true });

    return () => {
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      previouslyFocusedRef.current?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 sb-modal-backdrop flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="آڈٹ لاگ"
        className="w-full max-w-lg sb-modal-panel p-5 sm:p-6 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-200/70">
          <div className="flex items-center gap-2">
            <ScrollText className="w-4 h-4 text-slate-700" />
            <h3 className="text-base font-bold text-slate-900">آڈٹ لاگ</h3>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="آڈٹ لاگ بند کریں"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {entries.length === 0 ? (
          <div className="mt-4 text-xs text-slate-500 text-center">
            ابھی کوئی آڈٹ ریکارڈ نہیں ہے۔
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            {entries.map((e) => (
              <div
                key={e.id}
                className="rounded-2xl bg-white border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-700"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {ACTION_LABELS[e.action] || e.action}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {new Date(e.timestamp).toLocaleString()}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {e.actor}
                  {e.target ? ` • ${e.target}` : ""}
                  {e.details ? ` • ${e.details}` : ""}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
