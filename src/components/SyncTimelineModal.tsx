import React, { useEffect, useRef } from "react";
import { X, History, RefreshCw, Wifi, WifiOff } from "lucide-react";
import {
  SyncHistoryEvent,
  SyncQueueItem,
  formatRelativeUrduTime,
} from "../utils/syncQueue";

interface SyncTimelineModalProps {
  isOpen: boolean;
  queue: SyncQueueItem[];
  history: SyncHistoryEvent[];
  lastSyncAt: number | null;
  isOnline: boolean;
  onRetry: () => void;
  onClose: () => void;
}

const COLLECTION_LABELS: Record<string, string> = {
  entries: "اندراج",
  families: "فیملی",
  network: "نیٹ ورک",
  members: "فرد",
  budget: "ماہانہ بجٹ",
  archives: "محفوظ مہینہ",
};

const OPERATION_LABELS: Record<string, string> = {
  create: "شامل",
  update: "ترمیم",
  delete: "حذف",
};

const STATUS_META: Record<
  SyncQueueItem["status"],
  { label: string; dot: string; text: string }
> = {
  pending: { label: "زیرِ التوا", dot: "bg-amber-500", text: "text-amber-700" },
  syncing: { label: "سنک ہو رہا ہے", dot: "bg-sky-500", text: "text-sky-700" },
  failed: { label: "ناکام", dot: "bg-rose-500", text: "text-rose-700" },
  done: { label: "مکمل", dot: "bg-emerald-500", text: "text-emerald-700" },
};

/** ٹائم لائن کے واقعات کی حالت — ہر واقعہ "مکمل" نہیں ہوتا۔ */
const EVENT_STATUS: Record<
  string,
  { label: string; tone: string }
> = {
  "sync-offline": { label: "آف لائن", tone: "text-amber-700" },
  "sync-online": { label: "آن لائن", tone: "text-emerald-700" },
  "sync-start": { label: "شروع", tone: "text-sky-700" },
  "sync-error": { label: "ناکام", tone: "text-rose-700" },
};

function describeEvent(event: SyncHistoryEvent): string {
  // نیٹ ورک کی تبدیلی کا کوئی "کلیکشن — آپریشن" مفہوم نہیں ہوتا۔
  return event.collection === "network"
    ? COLLECTION_LABELS.network
    : describeItem(event.collection, event.operation);
}

function describeItem(collection: string, operation: string): string {
  const collectionLabel = COLLECTION_LABELS[collection] || collection;
  const operationLabel = OPERATION_LABELS[operation] || operation;
  return `${collectionLabel} — ${operationLabel}`;
}

function formatAbsolute(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString("ur-PK");
  } catch {
    return "";
  }
}

/** آف لائن قطار کی «آخری سنک» ٹائم لائن: زیرِ التوا آئٹمز + حالیہ کامیاب سنک۔ */
export function SyncTimelineModal({
  isOpen,
  queue,
  history,
  lastSyncAt,
  isOnline,
  onRetry,
  onClose,
}: SyncTimelineModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<Element | null>(null);

  // Escape سے بند ہونا ضروری ہے: یہ پینل ہیڈر سے کھلتا ہے، صارف پھنسا نہ رہے۔
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // WAI-ARIA dialog: focus into the panel on open, restore to the trigger on close.
  useEffect(() => {
    if (!isOpen) return;
    previouslyFocusedRef.current = document.activeElement;
    const timer = window.setTimeout(
      () => closeButtonRef.current?.focus({ preventScroll: true }),
      0
    );
    return () => {
      window.clearTimeout(timer);
      const previous = previouslyFocusedRef.current as HTMLElement | null;
      previous?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const failedCount = queue.filter((item) => item.status === "failed").length;

  return (
    <div
      data-testid="sync-timeline-backdrop"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/25 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="آف لائن سنک ٹائم لائن"
        data-testid="sync-timeline-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl bg-[#faf9f8] border border-white shadow-2xl p-5 sm:p-6 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-200/70">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-700" />
            <h3 className="text-base font-bold text-slate-900">
              آف لائن سنک ٹائم لائن
            </h3>
          </div>
          <button
            type="button"
            ref={closeButtonRef}
            aria-label="سنک ٹائم لائن بند کریں"
            data-testid="sync-timeline-close"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* آخری کامیاب سنک + نیٹ ورک کی حالت */}
        <div className="mt-4 rounded-2xl bg-white border border-slate-200/80 p-3.5 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] text-slate-500">آخری کامیاب سنک</div>
            <div className="sb-urdu text-sm font-semibold text-slate-900 mt-0.5">
              {formatRelativeUrduTime(lastSyncAt)}
            </div>
            {lastSyncAt && (
              <div dir="ltr" className="sb-num text-[10px] text-slate-400 mt-0.5">
                {formatAbsolute(lastSyncAt)}
              </div>
            )}
          </div>
          <span
            data-testid="sync-connection-state"
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${
              isOnline
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-amber-100/90 text-amber-900 border-amber-200"
            }`}
          >
            {isOnline ? (
              <Wifi className="w-3 h-3" />
            ) : (
              <WifiOff className="w-3 h-3" />
            )}
            <span>{isOnline ? "آن لائن" : "آف لائن"}</span>
          </span>
        </div>

        {/* زیرِ التوا / ناکام آئٹمز */}
        {queue.length > 0 && (
          <div className="mt-5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-800">
                زیرِ التوا قطار ({queue.length})
              </h4>
              {failedCount > 0 && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>دوبارہ کوشش کریں</span>
                </button>
              )}
            </div>

            <div className="relative mt-3 space-y-3">
              <span
                aria-hidden="true"
                className="absolute right-[5px] top-2 bottom-2 w-px bg-slate-200"
              />
              {queue.map((item) => {
                const meta = STATUS_META[item.status];
                return (
                  <div key={item.id} className="relative pr-6">
                    <span
                      aria-hidden="true"
                      className={`absolute right-0 top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#faf9f8] ${meta.dot}`}
                    />
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-slate-800 truncate py-0.5">
                        {describeItem(item.collection, item.operation)}
                      </span>
                      <span className={`shrink-0 font-medium ${meta.text}`}>
                        {meta.label}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {formatRelativeUrduTime(item.createdAt)}
                      {item.attempts > 0 ? ` • کوششیں: ${item.attempts}` : ""}
                    </div>
                    {item.status === "failed" && item.lastError && (
                      <div className="text-[10px] text-rose-600 mt-0.5 truncate py-0.5">
                        {item.lastError}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* حالیہ کامیاب سنک کی تاریخ */}
        <div className="mt-5">
          <h4 className="text-xs font-semibold text-slate-800">حالیہ سنک</h4>
          {history.length === 0 ? (
            <div className="mt-2 rounded-2xl border border-dashed border-slate-200 bg-white/60 px-4 py-5 text-center text-[11px] text-slate-500">
              ابھی تک کوئی آف لائن تبدیلی سنک نہیں ہوئی۔ جب بھی تبدیلی محفوظ
              ہوگی، یہیں وقت کے ساتھ نظر آئے گی۔
            </div>
          ) : (
            <div className="relative mt-3 space-y-3">
              <span
                aria-hidden="true"
                className="absolute right-[5px] top-2 bottom-2 w-px bg-slate-200"
              />
              {history.map((event) => (
                <div
                  key={event.id}
                  data-testid="sync-history-entry"
                  data-collection={event.collection}
                  className="relative pr-6"
                >
                  <span
                    aria-hidden="true"
                    className="absolute right-0 top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#faf9f8] bg-emerald-500"
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-slate-800 truncate py-0.5">
                      {describeEvent(event)}
                    </span>
                    <span
                      className={`shrink-0 font-medium ${
                        EVENT_STATUS[event.id]?.tone ?? "text-emerald-700"
                      }`}
                    >
                      {EVENT_STATUS[event.id]?.label ?? "مکمل"}
                    </span>
                  </div>
                  <div
                    data-testid="sync-history-time"
                    className="text-[10px] text-slate-400 mt-0.5"
                  >
                    {formatRelativeUrduTime(event.at)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <p className="mt-4 text-[10px] text-slate-400">
          آف لائن ہونے پر تبدیلیاں محفوظ رہتی ہیں اور آن لائن ہوتے ہی خودکار سنک
          ہو جاتی ہیں۔
        </p>
      </div>
    </div>
  );
}
