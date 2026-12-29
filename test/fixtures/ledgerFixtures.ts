// Test-only fixtures. Kept out of src/ so the demo invite codes and sample
// members never ship in the production bundle (see lesson: demo invite codes
// in source). Only *.test.ts files import this.
import {
  ADMIN_PERMISSIONS,
  DEFAULT_MEMBER_PERMISSIONS,
  type FamilyMember,
  type LedgerEntry,
} from "../../src/utils/ledger";

export const INITIAL_ENTRIES: LedgerEntry[] = [];

export const INITIAL_MEMBERS: FamilyMember[] = [
  {
    id: "mem-nabeel",
    name: "نبیل (ایڈمن)",
    role: "ایڈمن",
    joinedAt: "شروع سے فعال",
    inviteCode: "SB-FAM-8821",
    active: true,
    permissions: ADMIN_PERMISSIONS,
  },
  {
    id: "mem-walid",
    name: "والد صاحب",
    role: "رکن",
    joinedAt: "10 نومبر",
    inviteCode: "SB-FAM-4109",
    active: true,
    permissions: DEFAULT_MEMBER_PERMISSIONS,
  },
  {
    id: "mem-brother-saudi",
    name: "بڑے بھائی (سعودیہ)",
    role: "رکن",
    joinedAt: "12 نومبر",
    inviteCode: "SB-FAM-9304",
    active: true,
    permissions: DEFAULT_MEMBER_PERMISSIONS,
  },
  {
    id: "mem-brother-small",
    name: "چھوٹا بھائی",
    role: "رکن",
    joinedAt: "15 نومبر",
    inviteCode: "SB-FAM-5520",
    active: true,
    permissions: DEFAULT_MEMBER_PERMISSIONS,
  },
];
