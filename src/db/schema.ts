// Drizzle tablo tanimlari. Asil kaynak db/migrations/*.sql dosyalaridir; bu dosya onlarla birebir eslesir.
import {
  pgTable, uuid, text, integer, smallint, boolean, timestamp, jsonb, bigint, pgEnum, date,
} from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["owner", "staff"]);
export const appointmentStatus = pgEnum("appointment_status", ["booked", "completed", "cancelled", "no_show"]);
export const appointmentSource = pgEnum("appointment_source", ["panel", "voice", "web"]);

export type ReminderStatus = "calling" | "reached" | "confirmed" | "cancelled" | "no_answer" | "failed" | "opted_out";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  timezone: text("timezone").notNull(),
  phoneNumber: text("phone_number"),
  voiceKeyHash: text("voice_key_hash"),
  slotStepMin: integer("slot_step_min").notNull(),
  reminderEnabled: boolean("reminder_enabled").notNull().default(false),
  reminderHoursBefore: integer("reminder_hours_before").notNull().default(24),
  reminderWindowStartMin: integer("reminder_window_start_min").notNull().default(600),
  reminderWindowEndMin: integer("reminder_window_end_min").notNull().default(1200),
  outboundApiKeyEnc: text("outbound_api_key_enc"),
  outboundAssistantId: text("outbound_assistant_id"),
  outboundPhoneNumberId: text("outbound_phone_number_id"),
  onlineBookingEnabled: boolean("online_booking_enabled").notNull().default(false),
  onlineMinNoticeMin: integer("online_min_notice_min").notNull().default(60),
  onlineMaxDays: integer("online_max_days").notNull().default(21),
  smsReminderEnabled: boolean("sms_reminder_enabled").notNull().default(false),
  smsMonthlyLimit: integer("sms_monthly_limit").notNull().default(300),
  address: text("address"),
  mapsUrl: text("maps_url"),
  /** Google yorum baglantisi (0016) */
  googleReviewUrl: text("google_review_url"),
  /** pending: yonetici onayi bekliyor, suspended: askida. Sadece platform fonksiyonlari degistirir. */
  status: text("status").$type<TenantStatus>().notNull().default("active"),
  statusChangedAt: ts("status_changed_at"),
  statusNote: text("status_note"),
  termsAcceptedAt: ts("terms_accepted_at"),
  termsVersion: text("terms_version"),
  /** Abonelik bu tarihe kadar odendi (YYYY-MM-DD); null: takip edilmiyor. Sadece yonetici degistirir. */
  paidUntil: date("paid_until", { mode: "string" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});
export type TenantStatus = "pending" | "active" | "suspended";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull(),
  emailVerifiedAt: ts("email_verified_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  tenantId: uuid("tenant_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: ts("expires_at").notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const staff = pgTable("staff", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  active: boolean("active").notNull().default(true),
  /** Prim yuzdesi (0-100); bos = prim yok (0015) */
  commissionPct: smallint("commission_pct"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const services = pgTable("services", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  durationMin: integer("duration_min").notNull(),
  priceCents: integer("price_cents").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const workingHours = pgTable("working_hours", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  staffId: uuid("staff_id").notNull(),
  weekday: smallint("weekday").notNull(),
  startMin: integer("start_min").notNull(),
  endMin: integer("end_min").notNull(),
});

export const timeOff = pgTable("time_off", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  staffId: uuid("staff_id"),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  reason: text("reason"),
});

export const customers = pgTable("customers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  notes: text("notes"),
  reminderOptOut: boolean("reminder_opt_out").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const appointments = pgTable("appointments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  staffId: uuid("staff_id").notNull(),
  customerId: uuid("customer_id").notNull(),
  serviceId: uuid("service_id").notNull(),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  status: appointmentStatus("status").notNull().default("booked"),
  source: appointmentSource("source").notNull().default("panel"),
  priceCents: integer("price_cents").notNull().default(0),
  notes: text("notes"),
  reminderStatus: text("reminder_status").$type<ReminderStatus>(),
  reminderAttempts: integer("reminder_attempts").notNull().default(0),
  reminderLastAt: ts("reminder_last_at"),
  reminderCallId: text("reminder_call_id"),
  reminderNextAt: ts("reminder_next_at"),
  reminderErrors: integer("reminder_errors").notNull().default(0),
  reminderAlertedAt: ts("reminder_alerted_at"),
  confirmedAt: ts("confirmed_at"),
  manageTokenHash: text("manage_token_hash"),
  smsStatus: text("sms_status").$type<"sending" | "sent" | "failed">(),
  smsAttempts: integer("sms_attempts").notNull().default(0),
  smsLastAt: ts("sms_last_at"),
  smsNextAt: ts("sms_next_at"),
  waRemindedAt: ts("wa_reminded_at"),
  /** Google yorum istegi WhatsApp ile acildi (0016) */
  reviewRequestedAt: ts("review_requested_at"),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id").notNull(),
  endpoint: text("endpoint").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const auditLogs = pgTable("audit_logs", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  meta: jsonb("meta").notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Salonun engelledigi numaralar (0013): online ve telefon asistanindan randevu alamaz */
export const blockedPhones = pgTable("blocked_phones", {
  tenantId: uuid("tenant_id").notNull(),
  phone: text("phone").notNull(),
  note: text("note"),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Berberin bazi hizmetlerdeki farkli kazanc payi (0017); yoksa staff.commissionPct gecerli */
export const staffServiceShares = pgTable("staff_service_shares", {
  tenantId: uuid("tenant_id").notNull(),
  staffId: uuid("staff_id").notNull(),
  serviceId: uuid("service_id").notNull(),
  pct: smallint("pct").notNull(),
});
