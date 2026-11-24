"use client";
import { CopyButton } from "@/components/copy-button";

/** Yedek kodlari bir kez gosterir (veritabaninda sadece ozetleri var) */
export function BackupCodes({ codes }: { codes: string[] }) {
  return (
    <div className="rounded-xl border border-warn/30 bg-warn-soft p-4">
      <p className="text-sm font-semibold text-warn">Yedek kodlarınızı şimdi kaydedin</p>
      <p className="mt-1 text-[13px] text-fg-2">
        Telefonunuzu kaybederseniz bu kodlarla girersiniz. Her kod bir kez çalışır. Bu ekran kapanınca kodlar bir daha gösterilmez.
      </p>
      <ul className="mt-3 grid grid-cols-2 gap-1.5 rounded-lg bg-surface p-3 font-mono text-[13px] tabular">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <CopyButton text={codes.join("\n")} label="Kodları kopyala" className="btn-sm mt-3" />
    </div>
  );
}
