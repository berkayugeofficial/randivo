import { BellRing, CalendarDays, ChartColumnBig, Plus, Scissors, Users } from "lucide-react";

/**
 * Giris ekranindaki telefon cercevesi: uygulamanin takvim ekraninin temsili goruntusu.
 * Ornek veridir; gercek salon verisi gostermez. Tarihler her istekte bugune gore yazilir.
 */
const TZ = "Europe/Istanbul";

const rows = [
  { time: "10:00", color: "#2a78d6", name: "Mehmet K.", detail: "Saç + Sakal · ₺450", badge: "Geleceğim dedi", tone: "text-[#0d7d45] bg-[#e5f4ec]" },
  { time: "11:30", color: "#0d7d45", name: "Emre Y.", detail: "Saç kesimi · Online", badge: "SMS gitti", tone: "text-[#1d62b6] bg-[#e9f1fb]" },
  { time: "13:00", color: "#5a48cf", name: "Burak A.", detail: "Sakal · ₺200", badge: "WhatsApp gitti", tone: "text-[#1d62b6] bg-[#e9f1fb]" },
  { time: "14:30", color: "#9a5b00", name: "Can D.", detail: "Saç kesimi · Telefon asistanı", badge: "Bekliyor", tone: "text-[#52514e] bg-[#f2f2ef]" },
];

export function AppPreview({ className = "" }: { className?: string }) {
  const now = Date.now();
  const weekday = new Intl.DateTimeFormat("tr-TR", { weekday: "short", timeZone: TZ });
  const dayNum = new Intl.DateTimeFormat("tr-TR", { day: "numeric", timeZone: TZ });
  const days = [-1, 0, 1, 2, 3].map((i) => {
    const d = new Date(now + i * 86_400_000);
    return { key: i, wd: weekday.format(d).replace(".", ""), n: dayNum.format(d), today: i === 0 };
  });
  const title = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long", timeZone: TZ }).format(now);

  return (
    <div
      role="img"
      aria-label="Uygulamanın takvim ekranından örnek görüntü"
      className={`h-[568px] w-[276px] shrink-0 rounded-[46px] bg-[#1d1e22] p-2.5 shadow-[0_50px_90px_-20px_rgba(0,0,0,0.8),inset_0_0_0_1px_rgba(255,255,255,0.14)] ${className}`}
    >
      <div aria-hidden className="relative size-full overflow-hidden rounded-[36px] bg-[#f5f5f3] text-[#0e0f11]">
        <div className="flex items-center justify-between px-4 pt-[22px] pb-2.5">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-[7px] bg-[#121315] text-white"><Scissors className="size-3" /></span>
            <span className="text-xs font-semibold">Demo Berber</span>
          </div>
          <BellRing className="size-[15px] text-[#52514e]" />
        </div>

        <div className="px-4 pb-2.5">
          <p className="text-[10px] text-[#6b6a66]">Bugün</p>
          <p className="text-base font-semibold tracking-tight">{title}</p>
        </div>

        <div className="flex gap-1.5 px-4 pb-3">
          {days.map((d) => (
            <div key={d.key} className={`flex-1 rounded-[10px] py-1.5 text-center text-[9px] ${d.today ? "bg-[#121315] text-[#c3c2ba]" : "bg-white text-[#6b6a66]"}`}>
              {d.wd}
              <div className={`text-[13px] font-semibold ${d.today ? "text-white" : "text-[#0e0f11]"}`}>{d.n}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5 px-4 pb-3">
          {[["Randevu", "8"], ["Kalan", "5"], ["Kazanç", "₺1.950"]].map(([k, v]) => (
            <div key={k} className="rounded-[10px] bg-white px-2 py-[7px]">
              <p className="text-[8.5px] text-[#6b6a66]">{k}</p>
              <p className="text-sm font-semibold">{v}</p>
            </div>
          ))}
        </div>

        <div className="mx-4 divide-y divide-[#ecebe6] overflow-hidden rounded-[14px] bg-white">
          {rows.map((r) => (
            <div key={r.time} className="flex items-center gap-2 px-2.5 py-[9px]">
              <span className="w-[30px] text-[10.5px] font-semibold">{r.time}</span>
              <span className="h-[30px] w-[3px] rounded-sm" style={{ background: r.color }} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11px] font-semibold">{r.name}</p>
                <p className="truncate text-[9px] text-[#6b6a66]">{r.detail}</p>
              </div>
              <span className={`shrink-0 rounded-full px-1.5 py-[3px] text-[8.5px] font-semibold ${r.tone}`}>{r.badge}</span>
            </div>
          ))}
        </div>

        <div className="absolute inset-x-0 bottom-0 flex h-[58px] items-center justify-around border-t border-[#e6e5e0] bg-white px-2.5">
          <CalendarDays className="size-4 text-[#121315]" />
          <BellRing className="size-4 text-[#8a8984]" />
          <span className="-mt-[18px] flex size-10 items-center justify-center rounded-[13px] bg-[#121315] text-white shadow-[0_0_0_4px_#f5f5f3]">
            <Plus className="size-[18px]" />
          </span>
          <ChartColumnBig className="size-4 text-[#8a8984]" />
          <Users className="size-4 text-[#8a8984]" />
        </div>
      </div>
    </div>
  );
}
