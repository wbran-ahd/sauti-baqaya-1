import { useEffect, useState } from "react";
import {
  X,
  Trash2,
  Copy,
  Download,
  Link2,
} from "lucide-react";
import {
  ADMIN_PERMISSIONS,
  DEFAULT_MEMBER_PERMISSIONS,
  FamilyMember,
  PERMISSION_KEYS,
  encodeQrPayload,
  normalizePermissions,
} from "../utils/ledger";

interface QrCodeModalProps {
  member: FamilyMember | null;
  familyId?: string;
  onClose: () => void;
  onCopyInviteCode: (code: string) => void;
  onCopyMemberLink: () => void;
  onDeleteMember: (member: FamilyMember) => void;
}

export function QrCodeModal({
  member,
  familyId,
  onClose,
  onCopyInviteCode,
  onCopyMemberLink,
  onDeleteMember,
}: QrCodeModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [qrFailed, setQrFailed] = useState(false);
  const [qrAttempt, setQrAttempt] = useState(0);

  const payload = member ? encodeQrPayload(member, familyId) : "";

  useEffect(() => {
    let active = true;
    setQrFailed(false);
    if (!payload) {
      setQrDataUrl("");
      return;
    }
    import("qrcode")
      .then((QRCode) =>
        QRCode.toDataURL(payload, {
          width: 320,
          margin: 2,
          errorCorrectionLevel: "M",
          color: {
            dark: "#0f172a",
            light: "#ffffff",
          },
        })
      )
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) {
          setQrDataUrl("");
          setQrFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [payload, qrAttempt]);

  if (!member) return null;

  const perms = normalizePermissions(
    member.permissions,
    member.role === "ایڈمن" ? ADMIN_PERMISSIONS : DEFAULT_MEMBER_PERMISSIONS
  );
  const allowedLabels = PERMISSION_KEYS.filter((p) => perms[p.key]).map(
    (p) => p.label
  );

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `Sauti-Baqaya-QR-${member.inviteCode}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 sb-modal-backdrop flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`QR کوڈ ${member.name}`}
        className="w-full max-w-sm sb-modal-panel p-6 text-center max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-500">
            فیملی رسائی QR کوڈ
          </span>
          <button
            type="button"
            aria-label="QR کارڈ بند کریں"
            onClick={onClose}
            className="p-1 rounded-full text-slate-500 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <h4 className="text-base font-bold text-slate-900">{member.name}</h4>
        <p className="text-[11px] text-slate-500 mt-0.5">
          یہ QR تصویر بھیجیں — اسکین یا گیلری سے منتخب کرتے ہی ایپ چل پڑے گی
        </p>

        {/* حقیقی اسکین ہونے والا QR کوڈ */}
        <div
          data-testid="qr-image-container"
          className="my-4 mx-auto w-48 h-48 p-2.5 rounded-2xl bg-white border border-slate-200 shadow-inner flex items-center justify-center"
        >
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR Code for ${member.name}`}
              className="w-full h-full object-contain rounded-lg"
            />
          ) : qrFailed ? (
            <div className="flex flex-col items-center gap-2 text-xs text-slate-500">
              <span>QR نہیں بن سکا</span>
              <button
                type="button"
                onClick={() => setQrAttempt((n) => n + 1)}
                className="px-3 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold cursor-pointer"
              >
                دوبارہ کوشش کریں
              </button>
            </div>
          ) : (
            <div className="text-xs text-slate-500">QR تیار ہو رہا ہے...</div>
          )}
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-mono font-semibold text-slate-800">
          <span>{member.inviteCode}</span>
          <button
            type="button"
            aria-label="کوڈ کاپی کریں"
            onClick={() => onCopyInviteCode(member.inviteCode)}
            title="کوڈ کاپی کریں"
            className="text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* اس ممبر کو دیے گئے اختیارات */}
        <div className="mt-3 flex flex-wrap justify-center gap-1">
          {allowedLabels.map((lbl) => (
            <span
              key={lbl}
              className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-800"
            >
              {lbl}
            </span>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownloadQrPng}
            disabled={!qrDataUrl}
            className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>QR تصویر ڈاؤن لوڈ</span>
          </button>

          <button
            type="button"
            onClick={onCopyMemberLink}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>ممبر لنک کاپی</span>
          </button>
        </div>

        <div className="mt-3 flex items-center justify-center gap-2">
          {member.role !== "ایڈمن" && (
            <button
              type="button"
              onClick={() => onDeleteMember(member)}
              className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ممبر ختم کریں</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
          >
            ٹھیک ہے
          </button>
        </div>
      </div>
    </div>
  );
}
