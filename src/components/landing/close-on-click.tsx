"use client";

/** Telefon menusu: icindeki bir baglantiya dokununca acik <details> menusunu kapatir. */
export function CloseOnClick({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <nav
      aria-label="Sayfa bölümleri"
      className={className}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a")) e.currentTarget.closest("details")?.removeAttribute("open");
      }}
    >
      {children}
    </nav>
  );
}
