import clsx from "clsx";
import { MessageCircle, Phone } from "lucide-react";
import { waLink } from "@/lib/whatsapp";

/** Telefonla ara (tel:) */
export function CallButton({ phone, label, className, iconOnly }: { phone: string; label?: string; className?: string; iconOnly?: boolean }) {
  const local = phone.replace(/^\+90/, "0");
  return iconOnly ? (
    <a href={`tel:${phone}`} className={clsx("icon-btn border border-line", className)} aria-label={`Ara: ${local}`} title={`Ara: ${local}`}>
      <Phone className="size-4" />
    </a>
  ) : (
    <a href={`tel:${phone}`} className={clsx("btn btn-secondary btn-sm", className)} aria-label={`Ara: ${local}`}>
      <Phone className="size-3.5" /><span className="tabular">{label ?? local}</span>
    </a>
  );
}

/** WhatsApp'ta hazir mesajla sohbet ac (wa.me). Yeni sekmede acilir; opener/referrer sizdirilmaz. */
export function WhatsAppButton({ phone, text, label = "WhatsApp", className, iconOnly }: {
  phone: string; text?: string; label?: string; className?: string; iconOnly?: boolean;
}) {
  const href = waLink(phone, text);
  return iconOnly ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={clsx("icon-btn border border-line text-[#1a9e4a] dark:text-[#3fd17a]", className)} aria-label="WhatsApp'tan yaz" title="WhatsApp'tan yaz">
      <MessageCircle className="size-4" />
    </a>
  ) : (
    <a href={href} target="_blank" rel="noopener noreferrer" className={clsx("btn btn-secondary btn-sm", className)}>
      <MessageCircle className="size-3.5 text-[#1a9e4a] dark:text-[#3fd17a]" />{label}
    </a>
  );
}
