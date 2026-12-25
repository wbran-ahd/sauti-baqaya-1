import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, FileJson, ShieldCheck, Trash2, X } from "lucide-react";
import type { LedgerBackupPreview } from "../utils/backup";
import { useFitScale } from "../hooks/useFitScale";
import "./BackupPreviewModal.css";

interface BackupPreviewModalProps {
  isOpen: boolean;
  preview: LedgerBackupPreview | null;
  /** `deleteExtras` is only ever true when the user ticks the opt-in box. */
  onConfirm: (deleteExtras: boolean) => void;
  onCancel: () => void;
}

/* ایک چھوٹا میٹرک ٹائل: لیبل اوپر، عدد نیچے */
function PreviewMetric({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number;
  tone?: "default" | "warn";
}) {
  return (
    <div
      className={
        tone === "warn"
          ? "sb-preview__metric sb-preview__metric--warn"
          : "sb-preview__metric"
      }
    >
      <span className="sb-preview__metric-label">{label}</span>
      <span className="sb-preview__metric-value">{value.toLocaleString()}</span>
    </div>
  );
}

/**
 * مکمل خودکار-fit بیک اپ / JSON پریویو۔
 *
 * لے آؤٹ کا اصول (ہر ڈیوائس پر ایک جیسا):
 *   1. overlay  = 100dvh + overflow:hidden  → خود کبھی اسکرول نہیں کرتا۔
 *   2. stage    = flex:1 + min-height:0     → باقی بچی ہوئی جگہ لیتا ہے۔
 *   3. sheet    = قدرتی سائز، مگر useFitScale سے `transform: scale()` —
 *      یعنی اگر مواد (چھوٹی سکرین / landscape / بڑا فونٹ) stage سے بڑا ہو
 *      تو کارڈ ہو بہو فٹ ہو جاتا ہے، clip یا scroll نہیں ہوتا۔
 */
export function BackupPreviewModal({
  isOpen,
  preview,
  onConfirm,
  onCancel,
}: BackupPreviewModalProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  // Extra cloud documents are kept unless the user explicitly asks to delete.
  const [deleteExtras, setDeleteExtras] = useState(false);

  const isVisible = isOpen && Boolean(preview);
  // fit scale: resize / orientationchange / font-load پر دوبارہ حساب ہوتا ہے
  const scale = useFitScale(stageRef, sheetRef, isVisible);

  useEffect(() => {
    if (isVisible) setDeleteExtras(false);
  }, [isVisible, preview]);

  useEffect(() => {
    if (!isVisible) return;

    previouslyFocusedRef.current =
      typeof document !== "undefined"
        ? (document.activeElement as HTMLElement | null)
        : null;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // capture phase: ایپ کے global Escape handler تک یہ event نہیں پہنچتا
      event.stopPropagation();
      onCancel();
    };

    window.addEventListener("keydown", handleKeyDown, { capture: true });

    // پچھلی سطح کے ساتھ ساتھ document بھی lock رکھیں (بغیر کچھ بدلنے)
    const rootElement = document.documentElement;
    const previousOverflow = rootElement.style.overflow;
    rootElement.style.overflow = "hidden";

    closeButtonRef.current?.focus({ preventScroll: true });

    return () => {
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      rootElement.style.overflow = previousOverflow;
      previouslyFocusedRef.current?.focus?.({ preventScroll: true });
    };
  }, [isVisible, onCancel]);

  if (!isVisible || !preview) return null;

  const counts = preview.counts;
  const conflicts = preview.conflicts ?? [];
  const hasConflicts = conflicts.length > 0;
  const extras = preview.extras ?? { entries: 0, members: 0, archives: 0 };
  const hasExtras = extras.entries + extras.members + extras.archives > 0;

  return (
    <div
      className="sb-preview"
      role="presentation"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="sb-preview__stage" ref={stageRef}>
        {/* یہ شیٹ scale ہوتی ہے: transform-origin center، parent overflow:hidden */}
        <div
          className="sb-preview__sheet"
          ref={sheetRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="sb-backup-preview-title"
          aria-describedby="sb-backup-preview-subtitle"
          style={{ transform: `scale(${scale})` }}
        >
          <header className="sb-preview__head">
            <div className="sb-preview__heading">
              <span className="sb-preview__badge" aria-hidden="true">
                <FileJson size={16} />
              </span>
              <div className="sb-preview__heading-text">
                <h2 id="sb-backup-preview-title" className="sb-preview__title">
                  بیک اپ پریویو
                  {preview.ok && preview.version ? (
                    <span className="sb-preview__chip">v{preview.version}</span>
                  ) : null}
                </h2>
                <p
                  id="sb-backup-preview-subtitle"
                  className="sb-preview__subtitle"
                >
                  بحالی سے پہلے جانچیں — ابھی کوئی تبدیلی نہیں ہوگی
                </p>
              </div>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              aria-label="پریویو بند کریں"
              onClick={onCancel}
              className="sb-preview__icon-btn"
            >
              <X size={16} />
            </button>
          </header>

          {preview.ok ? (
            <div className="sb-preview__body">
              <div className="sb-preview__metrics">
                <PreviewMetric
                  label="اندراجات"
                  value={counts?.entries ?? 0}
                />
                <PreviewMetric label="ممبران" value={counts?.members ?? 0} />
                <PreviewMetric
                  label="آرکائیوز"
                  value={counts?.archives ?? 0}
                />
                <PreviewMetric
                  label="ناقص چھوڑے"
                  value={counts?.skippedEntries ?? 0}
                  tone={(counts?.skippedEntries ?? 0) > 0 ? "warn" : "default"}
                />
              </div>

              <dl className="sb-preview__meta">
                <div>
                  <dt>مہینہ</dt>
                  <dd>
                    {preview.monthLabel}{" "}
                    <span className="sb-preview__mono">
                      ({preview.monthKey})
                    </span>
                  </dd>
                </div>
                {typeof preview.monthlyBudget === "number" &&
                preview.monthlyBudget > 0 ? (
                  <div>
                    <dt>ماہانہ بجٹ</dt>
                    <dd>{preview.monthlyBudget.toLocaleString()}</dd>
                  </div>
                ) : null}
                {preview.totals ? (
                  <div>
                    <dt>کل بقایا</dt>
                    <dd>{preview.totals.totalBaqi.toLocaleString()}</dd>
                  </div>
                ) : null}
              </dl>

              {hasConflicts ? (
                <section
                  className="sb-preview__conflicts"
                  aria-label="ٹکراؤ کا خلاصہ — کچھ حذف نہیں ہوگا"
                >
                  <p className="sb-preview__conflicts-title">
                    <AlertTriangle size={12} aria-hidden="true" />
                    <span>ٹکراؤ کا خلاصہ (کوئی چیز خودبخود حذف نہیں ہوگی)</span>
                  </p>
                  <ul>
                    {conflicts.map((conflict, index) => (
                      <li key={index}>{conflict}</li>
                    ))}
                  </ul>
                </section>
              ) : (
                <p className="sb-preview__note">
                  <ShieldCheck size={12} aria-hidden="true" />
                  <span>موجودہ ریکارڈ سے کوئی ٹکراؤ نہیں ملا</span>
                </p>
              )}

              {hasExtras ? (
                <label className="sb-preview__optin">
                  <input
                    type="checkbox"
                    checked={deleteExtras}
                    onChange={(event) => setDeleteExtras(event.target.checked)}
                  />
                  <span>
                    <strong>
                      بیک اپ میں شامل نہ ہونے والے {extras.entries.toLocaleString()}{" "}
                      اندراجات، {extras.members.toLocaleString()} ممبران اور{" "}
                      {extras.archives.toLocaleString()} آرکائیوز حذف کریں
                    </strong>
                    <em>
                      ناقابلِ واپسی۔ بغیر نشان زد کیے یہ سب موجودہ ریکارڈ میں محفوظ
                      رہیں گے اور صرف بیک اپ والی اشیاء شامل/اپ ڈیٹ ہوں گی۔
                    </em>
                  </span>
                  <Trash2 size={13} aria-hidden="true" />
                </label>
              ) : (
                <p className="sb-preview__note">
                  <ShieldCheck size={12} aria-hidden="true" />
                  <span>
                    بیک اپ میں شامل نہ ہونے والا کوئی ریکارڈ نہیں — کچھ بھی حذف نہیں
                    ہوگا
                  </span>
                </p>
              )}
            </div>
          ) : (
            <div className="sb-preview__body">
              <section className="sb-preview__error">
                <p className="sb-preview__error-title">
                  <AlertTriangle size={13} aria-hidden="true" />
                  <span>یہ بیک اپ بحال نہیں ہو سکتا</span>
                </p>
                <p>{preview.error || "پریویو ناکام رہا۔"}</p>
              </section>
            </div>
          )}

          <footer className="sb-preview__foot">
            <button
              type="button"
              onClick={onCancel}
              className="sb-preview__btn sb-preview__btn--ghost"
            >
              منسوخ
            </button>
            <button
              type="button"
              onClick={() => onConfirm(deleteExtras)}
              disabled={!preview.ok}
              className="sb-preview__btn sb-preview__btn--primary"
            >
              <Check size={14} aria-hidden="true" />
              <span>
                {deleteExtras ? "بحال کریں اور extras حذف کریں" : "بحال کریں"}
              </span>
            </button>
          </footer>
        </div>
      </div>
    </div>
  );
}
