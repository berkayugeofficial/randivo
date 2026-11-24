import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import type { TenantStatus } from "@/db/schema";
import { catalogEntry, type CatalogEntry, type LogLevel } from "./error-catalog";
import { salonHealth, type SalonHealth } from "./salon-health";
import { smsAvailable } from "./sms";

/** Yonetici paneli veri okuma (sadece platform SQL fonksiyonlari uzerinden). */
const d = (v: string | Date | null) => (v ? new Date(v) : null);

export type PlatformTenant = {
  id: string; name: string; slug: string; status: TenantStatus; statusNote: string | null;
  createdAt: Date; statusChangedAt: Date | null;
  ownerName: string | null; ownerEmail: string | null; ownerVerified: boolean;
  staffActive: number; servicesActive: number; hoursRows: number;
  onlineBooking: boolean; smsEnabled: boolean; hasPhone: boolean; voiceEnabled: boolean;
  appts7d: number; upcoming: number; smsSent7d: number; smsFailed7d: number; lastLoginAt: Date | null;
  openCritical: number; openError: number; openWarning: number;
  smsMonth: number; paidUntil: string | null; termsAcceptedAt: Date | null;
  health: SalonHealth;
};

export async function loadTenants(): Promise<PlatformTenant[]> {
  const rows = await db.execute<Record<string, unknown>>(sql`select * from platform_tenants()`);
  const smsReady = smsAvailable();
  return rows.map((r) => {
    const t = {
      id: r.id as string, name: r.name as string, slug: r.slug as string, status: r.status as TenantStatus,
      statusNote: (r.status_note as string | null) ?? null,
      createdAt: new Date(r.created_at as string), statusChangedAt: d(r.status_changed_at as string | null),
      ownerName: (r.owner_name as string | null) ?? null, ownerEmail: (r.owner_email as string | null) ?? null,
      ownerVerified: !!r.owner_verified,
      staffActive: Number(r.staff_active), servicesActive: Number(r.services_active), hoursRows: Number(r.hours_rows),
      onlineBooking: !!r.online_booking, smsEnabled: !!r.sms_enabled, hasPhone: !!r.has_phone, voiceEnabled: !!r.voice_enabled,
      appts7d: Number(r.appts_7d), upcoming: Number(r.upcoming), smsSent7d: Number(r.sms_sent_7d), smsFailed7d: Number(r.sms_failed_7d),
      lastLoginAt: d(r.last_login_at as string | null),
      openCritical: Number(r.open_critical), openError: Number(r.open_error), openWarning: Number(r.open_warning),
      smsMonth: Number(r.sms_month ?? 0),
      paidUntil: r.paid_until ? String(r.paid_until instanceof Date ? (r.paid_until as Date).toISOString().slice(0, 10) : r.paid_until).slice(0, 10) : null,
      termsAcceptedAt: d(r.terms_accepted_at as string | null),
    };
    return { ...t, health: salonHealth(t, { smsReady }) };
  });
}

export type PlatformLog = {
  id: string; level: LogLevel; code: string; source: string; message: string; detail: Record<string, unknown>;
  tenantId: string | null; tenantName: string | null; count: number;
  firstSeenAt: Date; lastSeenAt: Date; resolvedAt: Date | null; resolvedByName: string | null;
  catalog: CatalogEntry;
};

export async function loadLogs(resolved: boolean, limit = 200): Promise<PlatformLog[]> {
  const rows = await db.execute<Record<string, unknown>>(sql`select * from platform_logs(${resolved}, ${limit})`);
  return rows.map((r) => ({
    id: r.id as string, level: r.level as LogLevel, code: r.code as string, source: r.source as string,
    message: r.message as string, detail: (r.detail as Record<string, unknown>) ?? {},
    tenantId: (r.tenant_id as string | null) ?? null, tenantName: (r.tenant_name as string | null) ?? null,
    count: Number(r.count), firstSeenAt: new Date(r.first_seen_at as string), lastSeenAt: new Date(r.last_seen_at as string),
    resolvedAt: d(r.resolved_at as string | null), resolvedByName: (r.resolved_by_name as string | null) ?? null,
    catalog: catalogEntry(r.code as string),
  }));
}

export type Overview = {
  tenantsActive: number; tenantsPending: number; tenantsSuspended: number; usersTotal: number;
  apptsToday: number; appts7d: number; invitesOpen: number; logsCritical: number; logsError: number; logsWarning: number;
};

export async function loadOverview(): Promise<Overview> {
  const [r] = await db.execute<Record<string, number>>(sql`select * from platform_overview()`);
  const n = (k: string) => Number(r?.[k] ?? 0);
  return {
    tenantsActive: n("tenants_active"), tenantsPending: n("tenants_pending"), tenantsSuspended: n("tenants_suspended"),
    usersTotal: n("users_total"), apptsToday: n("appts_today"), appts7d: n("appts_7d"), invitesOpen: n("invites_open"),
    logsCritical: n("logs_critical"), logsError: n("logs_error"), logsWarning: n("logs_warning"),
  };
}

export const fmtDateTime = (v: Date) =>
  new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }).format(v);

export { addMonths, billingState, fmtDay } from "./billing";
