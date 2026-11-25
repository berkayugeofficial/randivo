"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Star } from "lucide-react";
import { markReviewRequestedAction } from "@/app/panel/actions";

/** WhatsApp'ta hazir Google yorum istegi mesajini acar ve randevuyu "yorum istendi" olarak isaretler. */
export function ReviewRequestButton({ id, href, sent }: { id: string; href: string; sent: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-busy={pending}
      onClick={() => start(async () => {
        const r = await markReviewRequestedAction(id);
        if (r.ok) router.refresh();
      })}
      className={clsx("btn btn-sm shrink-0", sent ? "btn-secondary" : "btn-primary")}
    >
      <Star className={clsx("size-3.5", sent && "text-[#c58a00]")} />
      {sent ? "Tekrar iste" : "Yorum iste"}
    </a>
  );
}
