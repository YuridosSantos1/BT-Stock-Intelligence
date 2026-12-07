export function Flash({ ok, erro }: { ok?: string; erro?: string }) {
  if (!ok && !erro) return null;
  return (
    <div
      role={erro ? "alert" : "status"}
      className={`mb-4 rounded border p-3 text-sm ${
        erro ? "border-red-300 bg-red-50 text-red-800" : "border-green-300 bg-green-50 text-green-800"
      }`}
    >
      {erro ?? ok}
    </div>
  );
}

export function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8 rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export const inputClass = "w-full rounded border border-slate-300 px-2 py-1 text-sm";
export const labelClass = "block text-sm font-medium text-slate-700";
export const buttonClass =
  "rounded bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50";
export const tableClass = "w-full text-sm text-left";
export const thClass = "border-b border-slate-200 py-2 pr-3 font-medium text-slate-600";
export const tdClass = "border-b border-slate-100 py-2 pr-3";
