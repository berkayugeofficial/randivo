"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { MessageCircle } from "lucide-react";
import { markWhatsAppSentAction } from "@/app/panel/actions";

/**
 * WhatsApp'ta hazir hatirlatma mesajini acar ve randevuyu "WhatsApp gonderildi" olarak isaretler.
 * Mesajin gercekten gonderilip gonderilmedigini bilemeyiz; berber sohbeti actiysa gonderdi kabul edilir.
 */
export function WaReminderButton({ id, href, sent }: { id: string; href: string; sent: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-busy={pending}
      onClick={() => start(async () => {
        const r = await markWhatsAppSentAction(id);
        if (r.ok) router.refresh();
      })}
      className={clsx("btn btn-sm shrink-0", sent ? "btn-secondary" : "btn-primary")}
    >
      <MessageCircle className={clsx("size-3.5", sent && "text-[#1a9e4a] dark:text-[#3fd17a]")} />
      {sent ? "Tekrar gönder" : "WhatsApp"}
    </a>
  );
}
