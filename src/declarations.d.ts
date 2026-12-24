// Type declarations for Firebase modular SDK subpackages that don't ship .d.ts files.
// Suppresses TS7016 errors while keeping runtime behavior unchanged.
declare module "firebase/app" {
  export interface FirebaseApp { name: string; options: any; delete(): Promise<void>; }
  export interface FirebaseOptions { apiKey: string; authDomain: string; projectId: string; storageBucket?: string; messagingSenderId?: string; appId?: string; measurementId?: string; }
  export function initializeApp(options: FirebaseOptions): FirebaseApp;
  export function getApp(name?: string): FirebaseApp;
}
declare module "firebase/auth" {
  import { FirebaseApp } from "firebase/app";
  export interface User { uid: string; email: string | null; emailVerified: boolean; isAnonymous: boolean; tenantId: string | null; providerData: Array<{ providerId: string; email: string | null }>; }
  export interface Auth { currentUser: User | null; }
  export class GoogleAuthProvider { setCustomParameters(params: { prompt: string }): void; }
  export function getAuth(app?: FirebaseApp): Auth;
  export function signInWithPopup(auth: Auth, provider: GoogleAuthProvider): Promise<{ user: User }>;
  export function signOut(auth: Auth): Promise<void>;
  export function connectAuthEmulator(auth: Auth, url: string, options?: { disableWarnings?: boolean }): void;
  export function onAuthStateChanged(auth: Auth, next: (user: User | null) => void, error?: (e: unknown) => void, completed?: () => void): () => void;
}
declare module "firebase/firestore" {
  import { FirebaseApp } from "firebase/app";
  export class Firestore { app: FirebaseApp; }
  export class Timestamp { static fromDate(d: Date): Timestamp; static now(): Timestamp; static fromMillis(m: number): Timestamp; toDate(): Date; toMillis(): number; isEqual(o: Timestamp): boolean; }
  export interface DocumentData { [key: string]: unknown; }
  export interface QueryDocumentSnapshot<T = DocumentData> { id: string; ref: any; data(): T; exists(): boolean; get(f: string): unknown; }
  export interface QuerySnapshot<T = DocumentData> { docs: QueryDocumentSnapshot<T>[]; forEach(cb: (r: QueryDocumentSnapshot<T>) => void): void; empty: boolean; size: number; }
  export interface DocumentSnapshot<T = DocumentData> { id: string; ref: any; exists(): boolean; data(): T | undefined; get(f: string): unknown; }
  export interface WriteBatch { set(r: any, d: unknown, o?: { merge?: boolean }): WriteBatch; update(r: any, d: unknown): WriteBatch; delete(r: any): WriteBatch; commit(): Promise<void>; }
  export interface Unsubscribe { (): void; }
  export function initializeFirestore(app: FirebaseApp, s: { localCache: unknown; databaseId?: string }): Firestore;
  export function getFirestore(app?: FirebaseApp, databaseId?: string): Firestore;
  export function persistentLocalCache(s?: unknown): unknown;
  export function persistentMultipleTabManager(): unknown;
  export function getDocFromServer(ref: any): Promise<DocumentSnapshot>;
  export function connectFirestoreEmulator(fs: Firestore, host: string, port: number): void;
  export function writeBatch(firestore: Firestore): WriteBatch;
  export function doc(fs: Firestore, p: string, ...pp: string[]): any;
  export function doc(fs: Firestore, p1: string, p2: string, p3: string, p4: string): any;
  export function collection(fs: Firestore, p: string, ...pp: string[]): any;
  export function query(e: unknown, ...c: unknown[]): unknown;
  export function where(f: string, o: unknown, v: unknown): unknown;
  export function setDoc(r: any, d: unknown, o?: { merge?: boolean }): Promise<void>;
  export function updateDoc(r: any, d: unknown): Promise<void>;
  export function deleteDoc(r: any): Promise<void>;
  export function getDoc(r: any): Promise<DocumentSnapshot>;
  export function getDocs(q: unknown): Promise<QuerySnapshot>;
  export function onSnapshot(r: any, obs: { next: (s: any) => void; e?: (e: unknown) => void; c?: () => void }): Unsubscribe;
  export function onSnapshot(r: any, onNext: (s: any) => void, onErr?: (e: unknown) => void, onComp?: () => void): Unsubscribe;
  export function serverTimestamp(): unknown;
  export function initializeFirestore(app: FirebaseApp, s: unknown, dbId?: string): Firestore;
}

declare module "lucide-react" {
  export const Menu: any; export const X: any; export const Plus: any;
  export const Mic: any; export const MicOff: any; export const Save: any;
  export const Download: any; export const Share2: any; export const QrCode: any;
  export const Scan: any; export const Clock: any; export const Calendar: any;
  export const Users: any; export const User: any; export const Shield: any;
  export const Lock: any; export const Unlock: any; export const Edit: any;
  export const Trash2: any; export const AlertCircle: any; export const CheckCircle: any;
  export const AlertTriangle: any; export const Info: any; export const HelpCircle: any;
  export const Settings: any; export const LogOut: any; export const LogIn: any;
  export const ArrowLeft: any; export const ArrowRight: any; export const ArrowUp: any;
  export const ArrowDown: any; export const ChevronLeft: any; export const ChevronRight: any;
  export const Maximize: any; export const Minimize: any; export const Maximize2: any;
  export const Minimize2: any; export const MoreVertical: any; export const MoreHorizontal: any;
  export const Search: any; export const Filter: any; export const Print: any;
  export const FileText: any; export const File: any; export const Folder: any;
  export const Upload: any; export const Cloud: any; export const Database: any;
  export const HardDrive: any; export const Smartphone: any; export const Tablet: any;
  export const Laptop: any; export const Monitor: any; export const Keyboard: any;
  export const Mouse: any; export const Headphones: any; export const Volume2: any;
  export const VolumeX: any; export const Pause: any; export const Play: any;
  export const StopCircle: any; export const SkipBack: any; export const SkipForward: any;
  export const Shuffle: any; export const Repeat: any; export const ThumbsUp: any;
  export const ThumbsDown: any; export const Heart: any; export const Star: any;
  export const StarHalf: any; export const RefreshCw: any; export const RefreshCcw: any;
  export const RotateCw: any; export const RotateCcw: any; export const Trash: any;
  export const Edit2: any; export const Edit3: any; export const Copy: any;
  export const Paste: any; export const Cut: any; export const Undo: any;
  export const Redo: any; export const PlusCircle: any; export const MinusCircle: any;
  export const Check: any; export const CheckSquare: any; export const XCircle: any;
  export const XSquare: any; export const AlertOctagon: any; export const Settings2: any;
  export const Sliders: any; export const SlidersH: any; export const CornerLeftUp: any;
  export const CornerRightUp: any; export const CornerLeftDown: any; export const CornerRightDown: any;
  export const ArrowRightCircle: any; export const ArrowLeftCircle: any;
  export const ArrowUpCircle: any; export const ArrowDownCircle: any;
  export const User2: any; export const UserPlus: any; export const UserMinus: any;
  export const UserCheck: any; export const UserX: any; export const Group: any;
  export const ShieldCheck: any; export const ShieldOff: any; export const ShieldAlert: any;
  export const Key: any; export const Anchor: any; export const Link: any;
  export const Link2: any; export const LinkExternal: any; export const ExternalLink: any;
  export const Barcode: any; export const ScanLine: any; export const Image: any;
  export const ImageOff: any; export const ImageMinus: any; export const ImagePlus: any;
  export const Video: any; export const VideoOff: any; export const Film: any;
  export const Camera: any; export const CameraOff: any; export const Mic2: any;
  export const Volume: any; export const Volume1: any; export const PauseOctagon: any;
  export const PauseCircle: any; export const PlayCircle: any; export const RepeatOne: any;
  export const Random: any; export const FilePlus: any; export const FileMinus: any;
  export const FileX: any; export const FileCheck: any; export const FileClock: any;
  export const FileEdit: any; export const FolderOpen: any; export const FolderPlus: any;
  export const FolderMinus: any; export const FolderX: any; export const FolderCheck: any;
  export const FolderArchive: any; export const FolderKanban: any; export const UploadCloud: any;
  export const Wifi: any; export const WifiOff: any; export const Bluetooth: any;
  export const BluetoothConnected: any; export const BluetoothSearching: any;
  export const Signal: any; export const SignalZero: any; export const SignalOne: any;
  export const SignalTwo: any; export const Plug: any; export const PlugZap: any;
  export const Zap: any; export const ZapOff: any; export const Sun: any;
  export const Moon: any; export const SunMoon: any; export const Sunrise: any;
  export const Sunset: any; export const Stars: any; export const HeartOff: any;
  export const HeartPulse: any; export const Smile: any; export const Frown: any;
  export const Mehs: any; export const Tongue: any; export const Eye: any;
  export const EyeOff: any; export const Eye2: any; export const Eye2Off: any;
  export const Watch: any; export const CalendarCheck: any; export const CalendarX: any;
  export const CalendarMinus: any; export const CalendarPlus: any;
  export const CalendarRange: any;
  export const ScrollText: any; export const FileJson: any; export const Pencil: any;
  export const ChevronDown: any; export const Sparkles: any;
  export const SlidersHorizontal: any; export const KeyRound: any;
}