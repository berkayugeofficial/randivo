import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireOwner } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { ImportWizard } from "./wizard";

export const metadata = { title: "Müşterileri içe aktar" };

export default async function ImportPage() {
  await requireOwner();
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/panel/musteriler" className="mb-3 inline-flex items-center gap-1.5 text-sm text-fg-3 hover:text-fg">
        <ArrowLeft className="size-4" /> Müşteriler
      </Link>
      <PageHeader
        title="Müşterileri içe aktar"
        description="Rehberinizdeki veya listenizdeki müşterileri yükleyin; arayan kayıtlı biriyse adıyla görünür."
      />
      <ImportWizard />
    </div>
  );
}
