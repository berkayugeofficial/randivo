// Demo verisi: bir salona ornek hizmet, berber, musteri ve son 30 gune ait randevular ekler.
// Kullanim: npm run db:seed -- <salon-kisa-adi>   (varsayilan: demo-kuafor)
// Sadece yerel gelistirme icindir.
import { config } from "dotenv";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });
if (process.env.NODE_ENV === "production") throw new Error("Seed uretimde calistirilamaz");
const slug = process.argv[2] ?? "demo-kuafor";
const admin = postgres(process.env.DATABASE_URL_ADMIN!, { max: 1, onnotice: () => {} });
const TZ_OFFSET_H = 3; // Europe/Istanbul

const SERVICES = [
  ["Saç kesimi", 30, 30000], ["Sakal tıraşı", 20, 15000], ["Saç + sakal", 45, 40000],
  ["Çocuk saç kesimi", 20, 20000], ["Cilt bakımı", 30, 35000],
] as const;
const NAMES = ["Ahmet Yılmaz", "Mehmet Kaya", "Mustafa Demir", "Emre Şahin", "Burak Çelik", "Can Arslan", "Oğuz Koç",
  "Serkan Aydın", "Murat Öztürk", "Hakan Yıldız", "Kerem Aksoy", "Tolga Erdem", "Deniz Polat", "Barış Kılıç", "Yusuf Güneş"];

const rnd = (n: number) => Math.floor(Math.random() * n);

async function main() {
  const [t] = await admin`select id from tenants where slug = ${slug}`;
  if (!t) throw new Error(`Salon bulunamadi: ${slug}`);
  const tenantId = t.id as string;

  await admin.begin(async (tx) => {
    for (const [name, dur, price] of SERVICES) {
      await tx`insert into services (tenant_id, name, duration_min, price_cents)
               select ${tenantId}, ${name}, ${dur}, ${price}
               where not exists (select 1 from services where tenant_id = ${tenantId} and lower(name) = lower(${name}))`;
    }
    const staffCount = (await tx`select count(*)::int n from staff where tenant_id = ${tenantId}`)[0]!.n as number;
    if (staffCount < 2) {
      const [s] = await tx`insert into staff (tenant_id, name) values (${tenantId}, 'Kemal Usta') returning id`;
      for (let d = 1; d <= 6; d++) {
        await tx`insert into working_hours (tenant_id, staff_id, weekday, start_min, end_min) values (${tenantId}, ${s!.id}, ${d}, 600, 1260)`;
      }
    }
    const svcs = await tx`select id, duration_min, price_cents from services where tenant_id = ${tenantId} and active`;
    const staffRows = await tx`select id from staff where tenant_id = ${tenantId} and active`;
    const custIds: string[] = [];
    for (const [i, name] of NAMES.entries()) {
      const phone = `+90532${String(1000000 + i * 7919).slice(0, 7)}`;
      const [c] = await tx`insert into customers (tenant_id, name, phone) values (${tenantId}, ${name}, ${phone})
                           on conflict (tenant_id, phone) do update set name = excluded.name returning id`;
      custIds.push(c!.id);
    }

    let created = 0;
    const now = new Date();
    for (let back = 30; back >= 1; back--) {
      const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - back));
      if (day.getUTCDay() === 0) continue; // Pazar kapali
      const busyness = day.getUTCDay() === 6 ? 1.5 : day.getUTCDay() === 5 ? 1.25 : 1;
      for (const st of staffRows) {
        let minute = 9 * 60 + rnd(4) * 15;
        const target = Math.round((3 + rnd(5)) * busyness);
        for (let k = 0; k < target && minute < 19 * 60; k++) {
          const svc = svcs[rnd(svcs.length)]!;
          const start = new Date(day.getTime() + (minute - TZ_OFFSET_H * 60) * 60_000);
          const end = new Date(start.getTime() + svc.duration_min * 60_000);
          const roll = Math.random();
          const status = roll < 0.84 ? "completed" : roll < 0.92 ? "no_show" : "cancelled";
          const source = Math.random() < 0.35 ? "voice" : "panel";
          await tx`insert into appointments (tenant_id, staff_id, customer_id, service_id, starts_at, ends_at, status, source, price_cents)
                   values (${tenantId}, ${st.id}, ${custIds[rnd(custIds.length)]!}, ${svc.id}, ${start}, ${end}, ${status}, ${source}, ${svc.price_cents})
                   on conflict do nothing`;
          created++;
          minute += svc.duration_min + rnd(4) * 15;
        }
      }
    }
    console.log(`${slug}: ${created} gecmis randevu eklendi`);
  });
}

main().finally(() => admin.end());
