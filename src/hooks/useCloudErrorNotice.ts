import { useCallback, useState } from "react";
import { OperationType, classifyFirestoreError } from "../firebase";

export interface CloudErrorNotice {
  message: string;
  retryable: boolean;
}

/**
 * Non-fatal Firestore failure notice plus a retry counter that re-connects
 * the cloud snapshot subscriptions.
 */
export function useCloudErrorNotice() {
  const [cloudErrorNotice, setCloudErrorNotice] =
    useState<CloudErrorNotice | null>(null);
  // سنیپ شاٹ سبسکرپشن دوبارہ جوڑنے کے لیے کاؤنٹر (retry path)
  const [cloudSyncNonce, setCloudSyncNonce] = useState(0);

  // Firestore کی ناکامی اب پوری ایپ کو کریش نہیں کرتی: غلطی کی قسم معلوم کر کے
  // صرف ایک غیر مہلک اردو نوٹس دکھایا جاتا ہے (اور ممکن ہو تو دوبارہ کوشش کا بٹن)۔
  const reportFirestoreError = useCallback(
    (error: unknown, operationType: OperationType, path: string | null) => {
      const { message, retryable } = classifyFirestoreError(
        error,
        operationType,
        path
      );
      setCloudErrorNotice((prev) =>
        prev && prev.message === message ? prev : { message, retryable }
      );
    },
    []
  );

  // دوبارہ کوشش: نوٹس ہٹا کر کلاؤڈ سنیپ شاٹس/سبسکرپشنز نئے سرے سے جوڑ دیتا ہے۔
  const retryCloudSync = useCallback(() => {
    setCloudErrorNotice(null);
    setCloudSyncNonce((nonce) => nonce + 1);
  }, []);

  return {
    cloudErrorNotice,
    setCloudErrorNotice,
    cloudSyncNonce,
    reportFirestoreError,
    retryCloudSync,
  };
}
