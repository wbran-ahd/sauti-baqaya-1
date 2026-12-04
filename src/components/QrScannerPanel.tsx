import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, Image as ImageIcon, KeyRound, X } from "lucide-react";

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
                onDecoded(result.data);
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      });
    } catch {
      stopCamera();
      setCameraError(
        "کیمرہ کی اجازت نہیں ملی یا کیمرہ مصروف ہے۔ آپ 'گیلری' آپشن سے QR تصویر اپلوڈ کر سکتے ہیں۔"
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
        onDecoded(result.data);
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
    if (!val) return;
    onDecoded(val);
    setManualCode("");
  };

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      <div>
        <h4 className="text-sm font-bold text-slate-900">{title}</h4>
        <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
          {subtitle}
        </p>
      </div>

      {/* 2 نمایاں آپشنز: 1. QR کوڈ اسکین اور 2. گیلری */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={isCameraOpen ? stopCamera : startCameraScan}
          className={`rounded-2xl border p-3.5 flex flex-col items-center justify-center gap-2 transition-all cursor-pointer ${
            isCameraOpen
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-slate-900 hover:bg-slate-800 border-slate-900 text-white shadow-sm"
          }`}
        >
          <Camera className="w-5 h-5" />
          <span className="text-xs font-semibold">
            {isCameraOpen ? "کیمرہ بند کریں" : "1. QR کوڈ اسکین"}
          </span>
          <span
            className={`text-[10px] ${
              isCameraOpen ? "text-rose-600" : "text-slate-300"
            }`}
          >
            کیمرہ سے براہِ راست
          </span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="rounded-2xl bg-white hover:bg-slate-50 border border-slate-200/90 p-3.5 flex flex-col items-center justify-center gap-2 text-slate-800 shadow-sm transition-all cursor-pointer"
        >
          <ImageIcon className="w-5 h-5 text-emerald-700" />
          <span className="text-xs font-semibold">2. گیلری</span>
          <span className="text-[10px] text-slate-500">
            گیلری سے QR تصویر
          </span>
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        aria-label="گیلری سے QR تصویر منتخب کریں"
        onChange={handleGalleryFileChange}
        className="hidden"
      />

      {isCameraOpen && (
        <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-300">
          <video
            ref={videoRef}
            playsInline
            muted
            className="w-full h-52 object-cover"
          />
          <canvas ref={canvasRef} className="hidden" />
          <button
            type="button"
            onClick={stopCamera}
            aria-label="کیمرہ بند کریں"
            className="absolute top-2 left-2 p-1.5 rounded-full bg-slate-900/80 text-white hover:bg-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="bg-slate-900/85 text-white text-[11px] text-center py-1.5 px-3">
            QR کوڈ کو کیمرہ کے سامنے رکھیں...
          </div>
        </div>
      )}

      {cameraError && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
          {cameraError}
        </div>
      )}

      {galleryError && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] text-rose-800">
          {galleryError}
        </div>
      )}

      {/* کوڈ دستی درج کرنے کا متبادل آپشن */}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowManualCode((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
        >
          <KeyRound className="w-3 h-3" />
          <span>
            {showManualCode
              ? "دستی کوڈ باکس چھپائیں"
              : "یا QR کوڈ / انوائٹ کوڈ لکھ کر درج کریں"}
          </span>
        </button>

        {showManualCode && (
          <form onSubmit={handleManualSubmit} className="mt-2 flex gap-2">
            <input
              type="text"
              aria-label="QR انوائٹ کوڈ درج کریں"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="مثلاً SB-FAM-4109"
              className="flex-1 rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs text-slate-800 font-mono focus:outline-none"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              فعال کریں
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
