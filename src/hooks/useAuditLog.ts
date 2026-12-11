import { useCallback, useEffect, useMemo, useState } from "react";
import { User as FirebaseUser } from "firebase/auth";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import {
  AUDIT_COLLECTION,
  AuditLogEntry,
  appendAuditLog,
  buildAuditDocumentId,
  buildAuditRemotePayload,
  createAuditEntry,
  readAuditLogFromStorage,
  writeAuditLogToStorage,
} from "../utils/auditLog";
import type { AuditAction } from "../utils/auditLog";
import { isFeatureEnabled } from "../utils/featureFlags";
import { AUDIT_LOG_STORAGE_KEY } from "../utils/localStore";
import type { ActiveMemberSession } from "./useFamilyCloudSync";

export interface UseAuditLogArgs {
  user: FirebaseUser | null;
  activeMemberSession: ActiveMemberSession | null;
}

/**
 * Local audit trail plus the append-only Firestore audit record.
 */
export function useAuditLog({ user, activeMemberSession }: UseAuditLogArgs) {
  const [auditLogEntries, setAuditLogEntries] = useState<AuditLogEntry[]>(() =>
    readAuditLogFromStorage(AUDIT_LOG_STORAGE_KEY)
  );

  const actorName = useMemo(() => {
    if (user?.email) return user.email;
    if (activeMemberSession?.memberName) return activeMemberSession.memberName;
    return "admin";
  }, [user, activeMemberSession]);

  const logAudit = useCallback(
    (action: AuditAction, target?: string, details?: string) => {
      if (!isFeatureEnabled("auditLog")) return;
      const entry = createAuditEntry(action, actorName, target, details);
      setAuditLogEntries((prev) => appendAuditLog(prev, entry));

      // مرحلہ 4: Firestore میں append-only آڈٹ (سرور ٹائم اسٹیمپ)۔
      // ناکام ہو تو مقامی لاگ رہتا ہے، کوئی رکاوٹ نہیں۔
      const familyId = activeMemberSession?.familyId || user?.uid || "";
      if (user?.emailVerified && familyId) {
        const payload = buildAuditRemotePayload(entry, user.uid);
        // مقررہ ID: دوبارہ کوشش پر وہی دستاویز بنتی ہے، نئی نہیں۔
        void setDoc(
          doc(
            db,
            "families",
            familyId,
            AUDIT_COLLECTION,
            buildAuditDocumentId(payload)
          ),
          { ...payload, createdAt: serverTimestamp() }
        ).catch(() => {
          // آف لائن یا اجازت نہ ہو تو خاموشی سے مقامی ریکارڈ پر اکتفا
        });
      }
    },
    [actorName, activeMemberSession, user]
  );

  useEffect(() => {
    writeAuditLogToStorage(AUDIT_LOG_STORAGE_KEY, auditLogEntries);
  }, [auditLogEntries]);

  return { auditLogEntries, actorName, logAudit };
}
