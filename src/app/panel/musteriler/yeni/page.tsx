import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PageHeader } from "@/components/ui";
import { createCustomerAction } from "../actions";

export const metadata = { title: "Yeni müşteri" };

export default async function NewCustomerPage() {
  await requireUser();
  return (
    <div className="mx-auto max-w-xl">
      <Link href="/panel/musteriler" className="mb-3 inline-flex items-center gap-1.5 text-sm text-fg-3 hover:text-fg">
        <ArrowLeft className="size-4" /> Müşteriler
      </Link>
      <PageHeader title="Yeni müşteri" />
      <ActionForm action={createCustomerAction} className="card space-y-4 p-4 sm:p-5">
        <div>
          <label className="label" htmlFor="name">Ad soyad</label>
          <input className="input" id="name" name="name" required maxLength={120} autoComplete="off" />
        </div>
        <div>
          <label className="label" htmlFor="phone">Telefon</label>
          <input className="input tabular" id="phone" name="phone" type="tel" inputMode="tel" required maxLength={32} placeholder="0532 123 45 67" autoComplete="off" />
        </div>
        <div>
          <label className="label" htmlFor="notes">Not <span className="font-normal text-fg-3">(isteğe bağlı)</span></label>
          <textarea className="textarea" id="notes" name="notes" rows={3} maxLength={1000} placeholder="Örn. kısa saç sever, sakal hassas" />
        </div>
        <SubmitButton>Müşteriyi kaydet</SubmitButton>
      </ActionForm>
    </div>
  );
}
