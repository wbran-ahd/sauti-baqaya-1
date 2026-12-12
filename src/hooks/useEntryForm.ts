import { useCallback, useEffect, useState } from "react";
import { EntryType, FAMILY_MEMBERS } from "../utils/ledger";
import {
  readEntryDraft,
  writeEntryDraft,
  clearEntryDraft,
  type EntryFormDraft,
} from "../utils/localStore";

/**
 * State of the manual add / edit entry form.
 *
 * The draft is persisted to localStorage so an unsaved entry survives a
 * PWA update / page reload, then restored on the next load.
 */
export function useEntryForm() {
  const initial = readEntryDraft();
  const [editingEntryId, setEditingEntryId] = useState<string | null>(
    initial?.editingEntryId ?? null
  );
  const [newType, setNewType] = useState<EntryType>(
    initial?.newType ?? "kharcha"
  );
  const [newMember, setNewMember] = useState(
    initial?.newMember || FAMILY_MEMBERS[0]
  );
  const [newTitle, setNewTitle] = useState(initial?.newTitle ?? "");
  const [newAmount, setNewAmount] = useState(initial?.newAmount ?? "");
  const [newNote, setNewNote] = useState(initial?.newNote ?? "");

  // Persist the current draft whenever any field changes.
  useEffect(() => {
    const draft: EntryFormDraft = {
      editingEntryId,
      newType,
      newMember,
      newTitle,
      newAmount,
      newNote,
    };
    const hasContent =
      newTitle.trim() !== "" ||
      newAmount.trim() !== "" ||
      newNote.trim() !== "" ||
      editingEntryId !== null;
    if (hasContent) {
      writeEntryDraft(draft);
    } else {
      clearEntryDraft();
    }
  }, [editingEntryId, newType, newMember, newTitle, newAmount, newNote]);

  // Clears only the free-text fields, like the previous inline handlers did.
  const clearDraftFields = useCallback(() => {
    setNewTitle("");
    setNewAmount("");
    setNewNote("");
    clearEntryDraft();
  }, []);

  return {
    editingEntryId,
    setEditingEntryId,
    newType,
    setNewType,
    newMember,
    setNewMember,
    newTitle,
    setNewTitle,
    newAmount,
    setNewAmount,
    newNote,
    setNewNote,
    clearDraftFields,
  };
}

export type EntryFormState = ReturnType<typeof useEntryForm>;