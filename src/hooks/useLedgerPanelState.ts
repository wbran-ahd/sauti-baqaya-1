import { useState } from "react";
import type { FamilyMember } from "../utils/ledger";

export function useLedgerPanelState() {
  const [activeTab, setActiveTab] = useState<"jama" | "kharcha" | "baqi" | null>(
    null
  );
  const [isMembersModalOpen, setIsMembersModalOpen] = useState(false);
  const [selectedQrMember, setSelectedQrMember] =
    useState<FamilyMember | null>(null);
  const [isMicOpen, setIsMicOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [cardKey, setCardKey] = useState(0);

  return {
    activeTab,
    setActiveTab,
    isMembersModalOpen,
    setIsMembersModalOpen,
    selectedQrMember,
    setSelectedQrMember,
    isMicOpen,
    setIsMicOpen,
    isAddModalOpen,
    setIsAddModalOpen,
    isAnimating,
    setIsAnimating,
    cardKey,
    setCardKey,
  };
}