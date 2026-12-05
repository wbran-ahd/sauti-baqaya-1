import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

/**
 * یکنواخت fit-scale (کوئی distortion نہیں):
 *
 *   scale = min(1, stageWidth / contentWidth, stageHeight / contentHeight)
 *
 * یعنی جب بھی preview شیٹ قدرتی سائز میں stage سے بڑی ہو (چھوٹی سکرین،
 * landscape فون، بڑا فونٹ وغیرہ) تو اسے `transform: scale()` سے اتنا ہی
 * چھوٹا کیا جاتا ہے کہ وہ مکمل طور پر فٹ ہو جائے — کبھی اسکرول نہیں آتا۔
 *
 * اہم: ناپنے کے لیے `offsetWidth` / `offsetHeight` استعمال ہوتے ہیں، جو
 * *untransformed* layout box دیتے ہیں — اس لیے transform کبھی اپنی ہی
 * پیمائش میں feed-back نہیں کرتا (کوئی infinite re-measure loop نہیں).
 */
export function useFitScale(
  stageRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  isActive: boolean
): number {
  const [scale, setScale] = useState(1);
  const frameRef = useRef<number | null>(null);

  const measure = useCallback(() => {
    const stage = stageRef.current;
    const content = contentRef.current;
    if (!stage || !content) return;

    const availableWidth = stage.clientWidth;
    const availableHeight = stage.clientHeight;
    const contentWidth = content.offsetWidth;
    const contentHeight = content.offsetHeight;

    // 0 = ابھی layout نہیں ہوا (display:none وغیرہ) → scale نہ چھیڑیں
    if (!availableWidth || !availableHeight || !contentWidth || !contentHeight) {
      return;
    }

    const next = Math.min(
      1,
      availableWidth / contentWidth,
      availableHeight / contentHeight
    );

    setScale((prev) =>
      // بے مقصد re-render سے بچنے کے لیے 0.2% سے کم فرق نظر انداز
      Math.abs(prev - next) < 0.002 ? prev : Number(next.toFixed(4))
    );
  }, [stageRef, contentRef]);

  const scheduleMeasure = useCallback(() => {
    if (typeof window === "undefined") return;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    // rAF: orientationchange کے فوراً بعد layout ابھی settle نہیں ہوا ہوتا
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      measure();
    });
  }, [measure]);

  useEffect(() => {
    if (!isActive) return;

    scheduleMeasure();

    // ونڈو resize + orientation change + mobile keyboard / URL-bar resize
    window.addEventListener("resize", scheduleMeasure);
    window.addEventListener("orientationchange", scheduleMeasure);
    window.visualViewport?.addEventListener("resize", scheduleMeasure);

    // مواد بدلنے پر (مثلاً conflicts کی لمبی فہرست) دوبارہ ناپیں
    const observers: ResizeObserver[] = [];
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(scheduleMeasure);
      if (stageRef.current) observer.observe(stageRef.current);
      if (contentRef.current) observer.observe(contentRef.current);
      observers.push(observer);
    }

    // webfonts (Noto Naskh/Sans Arabic) پہلی پینٹ کے بعد metrics بدلتی ہیں
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(scheduleMeasure);
    }

    return () => {
      window.removeEventListener("resize", scheduleMeasure);
      window.removeEventListener("orientationchange", scheduleMeasure);
      window.visualViewport?.removeEventListener("resize", scheduleMeasure);
      observers.forEach((observer) => observer.disconnect());
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [isActive, scheduleMeasure, stageRef, contentRef]);

  return isActive ? scale : 1;
}
