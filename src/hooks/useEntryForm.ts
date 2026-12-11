import { useCallback, useState } from "react";
import { EntryType, FAMILY_MEMBERS } from "../utils/ledger";

/**
 * State of the manual add / edit entry form.
 */
export function useEntryForm() {
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [newType, setNewType] = useState<EntryType>("kharcha");
  const [newMember, setNewMember] = useState(FAMILY_MEMBERS[0]);
  const [newTitle, setNewTitle] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newNote, setNewNote] = useState("");

  // Clears only the free-text fields, like the previous inline handlers did.
  const clearDraftFields = useCallback(() => {
    setNewTitle("");
    setNewAmount("");
    setNewNote("");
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
