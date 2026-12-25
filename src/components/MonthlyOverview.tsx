import React, { useMemo } from "react";
import { Mic, Plus, ArrowLeft } from "lucide-react";
import { LedgerEntry, MemberPermissions, formatPKR } from "../utils/ledger";

interface MonthlyOverviewProps {
  monthLabel: string;
  totalJama: number;
  totalKharcha: number;
  totalBaqi: number;
  monthlyBudget: number;
  entries: LedgerEntry[];
  permissions: MemberPermissions;
  onSelectTab: (tab: "jama" | "kharcha" | "baqi") => void;
  onStartVoice: () => void;
  onOpenManualAdd: (type: "jama" | "kharcha") => void;
}

const URDU_DAYS = ["اتوار", "پیر", "منگل", "بدھ", "جمعرات", "جمعہ", "ہفتہ"];

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * پہلی اسکرین: ماہ کا فوری خلاصہ + پچھلے 7 دن کے خرچ کا رجحان۔
 * کسی ٹیب کے منتخب نہ ہونے پر دکھایا جاتا ہے تاکہ خالی جگہ کی جگہ
 * صارف کو فوراً اعداد و شمار اور اگلا قدم نظر آئے۔
 */
export function MonthlyOverview({
  monthLabel,
  totalJama,
  totalKharcha,
  totalBaqi,
  monthlyBudget,
  entries,
  permissions,
  onSelectTab,
  onStartVoice,
  onOpenManualAdd,
}: MonthlyOverviewProps) {
  const budgetRatio =
    monthlyBudget > 0
      ? Math.min(100, Math.round((totalKharcha / monthlyBudget) * 100))
      : 0;
  const isBudgetOver = monthlyBudget > 0 && totalKharcha > monthlyBudget;

  const week = useMemo(() => {
    const today = startOfDay(new Date());
    const days = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(today);
      date.setDate(today.getDate() - (6 - i));
      return { date, total: 0 };
    });
    entries.forEach((entry) => {
      if (entry.type !== "kharcha") return;
      const ms = Number(entry.createdAtMs);
      if (!Number.isFinite(ms) || ms <= 0) return;
      const key = startOfDay(new Date(ms)).getTime();
      const bucket = days.find((day) => day.date.getTime() === key);
      if (bucket) bucket.total += Number(entry.amount) || 0;
    });
    return days;
  }, [entries]);

  const weekTotal = week.reduce((sum, day) => sum + day.total, 0);
  const weekMax = Math.max(...week.map((day) => day.total), 1);
  const todayKey = startOfDay(new Date()).getTime();
  const isFresh = entries.length === 0;

  const allStats: Array<{
    key: "jama" | "kharcha" | "baqi";
    label: string;
    value: number;
    allowed: boolean;
    tone: string;
  }> = [
    {
      key: "jama",
      label: "جمع",
      value: totalJama,
      allowed: permissions.canViewJama,
      tone: "text-emerald-700",
    },
    {
      key: "kharcha",
      label: "خرچ",
      value: totalKharcha,
      allowed: permissions.canViewKharcha,
      tone: "text-rose-700",
    },
    {
      key: "baqi",
      label: "بقایا",
      value: totalBaqi,
      allowed: permissions.canViewBaqi,
      tone: "text-slate-900",
    },
  ];
  const stats = allStats.filter((stat) => stat.allowed);

  return (
    <section
      data-testid="monthly-overview"
      onClick={(e) => e.stopPropagation()}
      aria-label="اس ماہ کا خلاصہ"
      className="w-full max-w-xl sb-fade-up"
    >
      <div className="w-full rounded-[24px] bg-[#faf9f8]/95 backdrop-blur-md border border-white/90 shadow-[0_28px_70px_-18px_rgba(15,23,42,0.16),0_2px_6px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm sm:text-base leading-[1.9] font-semibold tracking-tight text-slate-900">
            اس ماہ کا خلاصہ
          </h2>
          <span className="text-[11px] leading-[1.9] text-slate-400">{monthLabel}</span>
        </div>

        {/* جمع / خرچ / بقایا کے فوری خانے — ہر خانہ متعلقہ تفصیل کھولتا ہے */}
        {stats.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {stats.map((stat) => (
              <button
                key={stat.key}
                type="button"
                onClick={() => onSelectTab(stat.key)}
                aria-label={`${stat.label} کی تفصیل دیکھیں`}
                className="group rounded-2xl bg-white border border-slate-200/80 hover:border-slate-300 px-2.5 py-3 text-right transition-all duration-200 hover:-translate-y-[1px] hover:shadow-[0_8px_20px_rgba(15,23,42,0.06)] cursor-pointer"
              >
                <span className="block text-[11px] leading-[1.9] font-medium text-slate-500">
                  {stat.label}
                </span>
                <span
                  dir="ltr"
                  className={`sb-num block mt-1 text-xs sm:text-sm leading-[2] py-0.5 font-semibold truncate ${stat.tone}`}
                >
                  {formatPKR(stat.value)}
                </span>
                <span className="mt-1 inline-flex items-center gap-0.5 text-[10px] leading-[1.9] text-slate-400 group-hover:text-slate-600 transition-colors">
                  تفصیل
                  <ArrowLeft className="w-3 h-3" />
                </span>
              </button>
            ))}
          </div>
        )}

        {/* ماہانہ بجٹ کی پیش رفت */}
        {monthlyBudget > 0 && permissions.canViewKharcha && (
          <div className="rounded-2xl bg-white border border-slate-200/80 px-3.5 py-3">
            <div className="flex items-center justify-between text-[11px] leading-[1.9] mb-1.5">
              <span className="text-slate-600">ماہانہ بجٹ استعمال</span>
              <span
                dir="ltr"
                className={`sb-num font-semibold ${
                  isBudgetOver ? "text-rose-700" : "text-slate-700"
                }`}
              >
                {budgetRatio}% · {formatPKR(monthlyBudget)}
              </span>
            </div>
            <div
              className="h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={budgetRatio}
              aria-label="ماہانہ بجٹ کا استعمال"
            >
              <div
                className={`h-full rounded-full transition-[width] duration-500 ${
                  isBudgetOver
                    ? "bg-rose-500"
                    : budgetRatio >= 85
                      ? "bg-amber-500"
                      : "bg-emerald-600"
                }`}
                style={{ width: `${Math.max(budgetRatio, 2)}%` }}
              />
            </div>
          </div>
        )}

        {/* پچھلے 7 دن کے خرچ کا رجحان */}
        {!isFresh && permissions.canViewKharcha && (
          <div className="rounded-2xl bg-white border border-slate-200/80 px-3.5 py-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] leading-[1.9] font-medium text-slate-600">
                پچھلے 7 دن کا خرچ
              </span>
              <span
                dir="ltr"
                className="sb-num text-[11px] leading-[1.9] font-semibold text-slate-800"
              >
                {formatPKR(weekTotal)}
              </span>
            </div>

            <div className="mt-2.5 flex items-end justify-between gap-1.5 h-14">
              {week.map((day) => {
                const isToday = day.date.getTime() === todayKey;
                const height = Math.max(
                  day.total > 0 ? (day.total / weekMax) * 100 : 0,
                  6
                );
                return (
                  <div
                    key={day.date.getTime()}
                    className="flex-1 h-full flex flex-col items-center justify-end gap-1"
                    title={`${URDU_DAYS[day.date.getDay()]} — ${formatPKR(day.total)}`}
                  >
                    <div
                      className={`w-full rounded-full transition-all duration-300 ${
                        isToday
                          ? "bg-slate-900"
                          : day.total > 0
                            ? "bg-slate-300"
                            : "bg-slate-200/60"
                      }`}
                      style={{ height: `${height}%` }}
                    />
                    <span
                      className={`sb-num text-[9px] leading-none ${
                        isToday
                          ? "font-bold text-slate-800"
                          : "text-slate-400"
                      }`}
                      dir="ltr"
                    >
                      {day.date.getDate()}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[10px] leading-[1.9] text-slate-400">
              آخری ستون آج کا خرچ ہے۔
            </p>
          </div>
        )}

        {/* پہلی بار استعمال: تین آسان قدم */}
        {isFresh && (
          <div className="rounded-2xl bg-white border border-slate-200/80 px-3.5 py-3 space-y-2">
            <p className="text-[11px] leading-[1.9] font-semibold text-slate-800">
              شروعات کیسے کریں؟ (3 آسان قدم)
            </p>
            <ol className="space-y-1.5 text-[11px] text-slate-600 leading-[1.9]">
              <li className="flex gap-2">
                <span className="shrink-0 w-4 h-4 rounded-full bg-slate-900 text-white text-[9px] font-bold flex items-center justify-center mt-1">
                  1
                </span>
                <span>
                  نیچے مائیک دبا کر بولیں: «راشن پر دو ہزار روپے خرچ»۔
                </span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 w-4 h-4 rounded-full bg-slate-900 text-white text-[9px] font-bold flex items-center justify-center mt-1">
                  2
                </span>
                <span>یا نیچے سے دستی اندراج کریں — نام، رقم اور قسم۔</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 w-4 h-4 rounded-full bg-slate-900 text-white text-[9px] font-bold flex items-center justify-center mt-1">
                  3
                </span>
                <span>
                  اوپر «Family AI Agent» سے فیملی ممبر شامل کریں تاکہ سب مل
                  کر لکھ سکیں۔
                </span>
              </li>
            </ol>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {permissions.canUseVoice && (
                <button
                  type="button"
                  onClick={onStartVoice}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  بولیں
                </button>
              )}
              {permissions.canAddKharcha && (
                <button
                  type="button"
                  onClick={() => onOpenManualAdd("kharcha")}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold border border-slate-200/90 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  خرچ درج کریں
                </button>
              )}
              {permissions.canAddJama && (
                <button
                  type="button"
                  onClick={() => onOpenManualAdd("jama")}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold border border-slate-200/90 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  جمع درج کریں
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
