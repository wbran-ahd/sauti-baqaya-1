import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, Image as ImageIcon, KeyRound, X } from "lucide-react";
import { logMicFailure, mapMediaStreamError } from "../utils/microphone";
import { decodeQrPayload } from "../utils/ledger";

interface QrScannerPanelProps {
  onDecoded: (rawText: string) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

export function QrScannerPanel({
  onDecoded,
  title = "QR کوڈ کے ذریعے ایپ شروع کریں",
  subtitle = "ایپ چلانے کے لیے نیچے دی گئی 2 آپشنز میں سے کوئی ایک منتخب کریں:",
  compact = false,
}: QrScannerPanelProps) {
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [galleryError, setGalleryError] = useState("");
  const [showManualCode, setShowManualCode] = useState(false);
  const [manualCode, setManualCode] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    setIsCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
      }
    };
  }, []);

  const startCameraScan = async () => {
    setCameraError("");
    setGalleryError("");
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        "اس ڈیوائس یا براؤزر میں کیمرہ دستیاب نہیں۔ براہِ کرم گیلری سے QR تصویر منتخب کریں۔"
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      setIsCameraOpen(true);

      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play().catch(() => {});

        const scanFrame = () => {
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (!v || !canvas || !streamRef.current) return;

          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            const w = Math.min(v.videoWidth, 720);
            const h = Math.round((v.videoHeight / v.videoWidth) * w);
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, w, h);
              const imgData = ctx.getImageData(0, 0, w, h);
              const result = jsQR(imgData.data, w, h, {
                inversionAttempts: "attemptBoth",
              });
              if (result && result.data) {
                stopCamera();
                const code = result.data.trim();
                // Accept both plain invite codes (4-32 chars of A-Z, 0-9, -)
                // and valid SBQR1|... / JSON payloads. Malformed or oversized
                // payloads are rejected by decodeQrPayload before handoff.
                if (!decodeQrPayload(code)) {
                  setGalleryError("درست انوائٹ کوڈ نہیں ملا۔ براہِ کرم دوبارہ کوشش کریں۔");
                  return;
                }
                onDecoded(code);
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      });
    } catch (error) {
      stopCamera();
      const code = mapMediaStreamError(error);
      // اصل وجہ (اجازت / کیمرہ نہیں ملا / مصروف / غیر محفوظ کنکشن) الگ الگ بتائیں۔
      const cameraMessages: Record<string, string> = {
        "permission-denied":
          "کیمرہ کی اجازت بند ہے۔ ایڈریس بار کے لاک/آئیکن سے کیمرہ Allow کریں، یا 'گیلری' آپشن سے QR تصویر اپلوڈ کریں۔",
        "no-device":
          "اس ڈیوائس پر کوئی کیمرہ نہیں ملا۔ آپ 'گیلری' آپشن سے QR تصویر اپلوڈ کر سکتے ہیں۔",
        "device-busy":
          "کیمرہ کسی دوسری ایپ کے استعمال میں ہے۔ وہ بند کر کے دوبارہ کوشش کریں، یا 'گیلری' آپشن استعمال کریں۔",
        "insecure-context":
          "کیمرہ صرف محفوظ (HTTPS) کنکشن پر کام کرتا ہے۔ 'گیلری' آپشن سے QR تصویر اپلوڈ کریں۔",
        unsupported:
          "اس ڈیوائس یا براؤزر میں کیمرہ دستیاب نہیں۔ براہِ کرم گیلری سے QR تصویر منتخب کریں۔",
      };
      setCameraError(
        cameraMessages[code] ||
          "کیمرہ کھولنے میں مسئلہ آیا۔ آپ 'گیلری' آپشن سے QR تصویر اپلوڈ کر سکتے ہیں۔"
      );
      logMicFailure(
        "qr-camera",
        code,
        error instanceof Error ? error.message : String(error)
      );
    }
  };

  const handleGalleryFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setGalleryError("");
    setCameraError("");
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image load failed"));
        el.src = objectUrl;
      });

      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
      const w = Math.max(64, Math.round(img.width * scale));
      const h = Math.max(64, Math.round(img.height * scale));

      const offscreen = document.createElement("canvas");
      offscreen.width = w;
      offscreen.height = h;
      const ctx = offscreen.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        setGalleryError("تصویر پڑھنے میں مسئلہ پیش آیا۔");
        return;
      }

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      const imageData = ctx.getImageData(0, 0, w, h);
      const result = jsQR(imageData.data, w, h, {
        inversionAttempts: "attemptBoth",
      });

      if (result && result.data) {
        const rawPayload = result.data.trim();
        if (!decodeQrPayload(rawPayload)) {
          setGalleryError(
            "اس تصویر میں درست QR کوڈ نہیں ملا۔ براہِ کرم واضح QR تصویر منتخب کریں۔"
          );
          return;
        }
        onDecoded(rawPayload);
      } else {
        setGalleryError(
          "اس تصویر میں درست QR کوڈ نہیں ملا۔ براہِ کرم واضح QR تصویر منتخب کریں۔"
        );
      }
    } catch {
      setGalleryError("تصویر لوڈ کرنے میں مسئلہ آیا۔");
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = manualCode.trim();
    if (!val) {
      setGalleryError("براہِ کرم کوڈ درج کریں");
      return;
    }
    // Accept a plain invite code or a full SBQR1|... / JSON QR payload.
    // decodeQrPayload enforces the same code format as firestore.rules
    // (isValidInviteCode) and rejects malformed or oversized input.
    if (!decodeQrPayload(val)) {
      setGalleryError("درست انوائٹ کوڈ درج کریں۔ مثلاً SB-FAM-ABCD2345");
      return;
    }
    stopCamera();
    onDecoded(val);
    setShowManualCode(false);
    setManualCode("");
  };

  const startGalleryPick = () => {
    setGalleryError("");
    if (isCameraOpen) {
      stopCamera();
    }
    fileInputRef.current?.click();
  };

  return (
    <div
      className={compact ? "max-w-[380px] w-full" : "max-w-[520px] w-full"}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        aria-label="گیلری سے QR تصویر منتخب کریں"
        onChange={handleGalleryFileChange}
        className="hidden"
      />

      <div className="text-center space-y-2">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <p className="text-xs text-slate-600">{subtitle}</p>
      </div>

      {cameraError && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-3 text-xs text-rose-800"
        >
          {cameraError}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => {
            setCameraError("");
            startCameraScan();
          }}
          className="group flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 hover:bg-slate-50 transition-colors"
        >
          <Camera className="w-4 h-4 text-slate-500" />
          <span>کیمرہ اسکین کریں</span>
        </button>

          <button
            type="button"
            onClick={() => {
              setGalleryError("");
              startGalleryPick();
            }}
            className="group flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 hover:bg-slate-50 transition-colors"
          >
            <ImageIcon className="w-4 h-4 text-slate-500" />
            <span>گیلری سے QR تصویر منتخب کریں</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowManualCode((v) => !v);
              setManualCode("");
            setGalleryError("");
          }}
          className="group flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 hover:bg-slate-50 transition-colors"
        >
          <KeyRound className="w-4 h-4 text-slate-500" />
          <span>یا QR کوڈ / انوائٹ کوڈ لکھ کر درج کریں</span>
        </button>

        {showManualCode && (
          <form onSubmit={handleManualSubmit} className="space-y-2">
            <input
              type="text"
              aria-label="QR انوائٹ کوڈ درج کریں"
              value={manualCode}
              onChange={(e) => {
                setManualCode(e.target.value);
                setGalleryError("");
              }}
              placeholder="مثلاً SB-FAM-ABCD2345"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 bg-white font-mono"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                فعال کریں
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowManualCode(false);
                  setManualCode("");
                  setGalleryError("");
                }}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                واپس
              </button>
            </div>
          </form>
        )}
      </div>

      {isCameraOpen && (
        <div className="fixed inset-0 z-10 flex items-center justify-center">
          <div className="relative w-full max-w-[380px]">
            <video
              ref={videoRef}
              className="w-full rounded-2xl border-2 border-slate-300 bg-slate-900 shadow-[0_8px_24px_-8px_rgba(15,23,42,0.25)]"
              autoPlay
              playsInline
              muted
              aria-label="QR کوڈ کیمرہ اسکین"
            />
            <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setCameraError("");
              }}
              className="absolute -top-3 -right-3 rounded-full bg-white border border-slate-200 shadow-[0_4px_8px_-4px_rgba(15,23,42,0.2)] p-1.5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
