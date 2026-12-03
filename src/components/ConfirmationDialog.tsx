import { CheckCircle2, LogOut } from "lucide-react";

type Props = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: "danger" | "success";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export default function ConfirmationDialog({ open, title, message, confirmLabel = "تأكيد", tone = "success", busy = false, onConfirm, onCancel }: Props) {
  if (!open) return null;
  const danger = tone === "danger";
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 px-4 py-6 backdrop-blur-sm" dir="rtl" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
      <section role="alertdialog" aria-modal="true" aria-labelledby="confirmation-title" className="w-full max-w-sm overflow-hidden rounded-3xl border border-teal-100 bg-white shadow-2xl shadow-slate-950/25">
        <div className="bg-gradient-to-l from-teal-950 to-teal-700 px-6 pb-6 pt-5 text-center text-white">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/20 bg-white/15">{danger ? <LogOut size={27} /> : <CheckCircle2 size={28} />}</div>
          <p className="mt-3 text-xs font-bold tracking-wide text-teal-100">DENTAL WORLD</p>
          <h2 id="confirmation-title" className="mt-1 text-xl font-extrabold">{title}</h2>
        </div>
        <div className="p-6 text-center">
          <p className="text-sm leading-7 text-slate-600">{message}</p>
          <div className="mt-6 grid grid-cols-2 gap-3">
            <button type="button" onClick={onCancel} disabled={busy} className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50">إلغاء</button>
            <button type="button" onClick={onConfirm} disabled={busy} className={`rounded-xl px-4 py-3 text-sm font-extrabold text-white shadow-sm transition disabled:opacity-60 ${danger ? "bg-rose-600 hover:bg-rose-700" : "bg-teal-700 hover:bg-teal-800"}`}>{busy ? "يرجى الانتظار..." : confirmLabel}</button>
          </div>
        </div>
      </section>
    </div>
  );
}
