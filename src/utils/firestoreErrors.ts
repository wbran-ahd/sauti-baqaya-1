/**
 * Firestore missing-index errors are recoverable: the query can fall back to a
 * broader form until the composite index finishes building. Keeping the
 * detector pure makes it unit-testable without a Firebase client.
 */
export function isMissingIndexError(error: unknown): boolean {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? (error as { code?: unknown }).code
      : undefined;
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : typeof error === "object" && error !== null && "message" in error
          ? String((error as { message?: unknown }).message ?? "")
          : "";
  return code === "failed-precondition" && /index/i.test(message);
}
