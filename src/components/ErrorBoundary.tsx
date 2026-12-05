import React from "react";
import { captureError } from "../utils/observability";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "Unexpected error",
    };
  }

  componentDidCatch(error: Error) {
    console.error("Application ErrorBoundary caught:", error);
    try {
      captureError(error, "ErrorBoundary");
    } catch {
      // ignore
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="h-screen h-dvh w-full flex items-center justify-center p-6 bg-[#dcdad9] text-slate-800 overflow-hidden overscroll-none"
        >
          <div className="max-w-md w-full rounded-3xl bg-[#faf9f8] border border-white shadow-xl p-6 text-center space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              ایپلیکیشن میں غیر متوقع خرابی پیش آئی
            </h2>
            <p className="text-xs text-slate-500 break-words">
              براہِ کرم صفحہ ریفریش کریں یا دوبارہ لاگ ان کریں۔ آپ کا آف لائن کھاتہ
              محفوظ رہے گا۔
            </p>
            <button
              type="button"
              onClick={() => {
                // صرف صفحہ دوبارہ لوڈ ہوتا ہے؛ مقامی کھاتہ (localStorage) نہیں مٹایا جاتا۔
                window.location.reload();
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              دوبارہ لوڈ کریں
            </button>
            <button
              type="button"
              onClick={() => {
                const confirmed = window.confirm(
                  "مقامی (آف لائن) کھاتہ واقعی ری سیٹ کرنا ہے؟ اندراجات، ممبران اور محفوظ مہینے مٹ جائیں گے۔"
                );
                if (!confirmed) return;
                try {
                  window.localStorage.removeItem("sb_local_entries_v1");
                  window.localStorage.removeItem("sb_local_members_v1");
                  window.localStorage.removeItem("sb_local_archives_v1");
                  window.localStorage.removeItem("sb_local_month_meta_v1");
                } catch {
                  // ignore
                }
                window.location.reload();
              }}
              className="block mx-auto text-[11px] text-slate-500 underline cursor-pointer"
            >
              مقامی ڈیٹا ری سیٹ کریں (ڈیٹا مٹ جائے گا)
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
