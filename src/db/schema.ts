import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// Firebase Auth linked users table (mandatory for Cloud SQL + Firebase Auth)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('owner'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Coaching Institute settings & Owner credentials (password hashed via scrypt)
export const ownerSettings = pgTable('owner_settings', {
  id: serial('id').primaryKey(),
  username: text('username').unique(),
  passwordHash: text('password_hash'),
  recoveryCodeHash: text('recovery_code_hash'),
  instituteName: text('institute_name').notNull().default('विद्यासेतु कोचिंग संस्थान'),
  ownerName: text('owner_name').notNull().default('GUDDU SIR'),
  contactPhone: text('contact_phone').notNull().default('+91 98765 43210'),
  contactWhatsapp: text('contact_whatsapp').notNull().default('+91 98765 43210'),
  contactAddress: text('contact_address').notNull().default('Main Market Road, Near High School'),
  upiAccountName: text('upi_account_name').notNull().default('GUDDU SIR'),
  aiCallingEnabled: boolean('ai_calling_enabled').notNull().default(false),
  reminderDaysBefore: integer('reminder_days_before').notNull().default(2),
  callingStartHour: integer('calling_start_hour').notNull().default(9),
  callingEndHour: integer('calling_end_hour').notNull().default(19),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// OTP verification store for Parent login & password reset
export const otpCodes = pgTable('otp_codes', {
  id: serial('id').primaryKey(),
  mobile: text('mobile').notNull(),
  codeHash: text('code_hash').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  consumed: boolean('consumed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Registered Parent / Student username & password login accounts (scrypt hashed, linked via parent_mobile)
export const userAccounts = pgTable(
  'user_accounts',
  {
    id: serial('id').primaryKey(),
    username: text('username').notNull(),
    usernameNormalized: text('username_normalized').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull().default('parent'), // 'parent' | 'student'
    parentMobile: text('parent_mobile').notNull(),
    displayName: text('display_name').notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'disabled'
    passwordVersion: integer('password_version').notNull().default(1),
    failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    passwordUpdatedAt: timestamp('password_updated_at', { withTimezone: true }).defaultNow().notNull(),
    createdBy: text('created_by').notNull().default('owner'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('user_accounts_parent_mobile_idx').on(table.parentMobile)]
);

// Students table
export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  studentCode: text('student_code').notNull().unique(),
  studentName: text('student_name').notNull(),
  fatherName: text('father_name').notNull(),
  parentMobile: text('parent_mobile').notNull(),
  altMobile: text('alt_mobile'),
  village: text('village').notNull(),
  className: text('class_name').notNull(),
  monthlyFee: integer('monthly_fee').notNull(),
  admissionDate: text('admission_date').notNull(), // YYYY-MM-DD
  photoUrl: text('photo_url'),
  status: text('status').notNull().default('active'), // 'active' | 'inactive'
  preferredLanguage: text('preferred_language').notNull().default('hi'), // 'hi' | 'en' | 'bho' | 'mai'
  callConsent: boolean('call_consent').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Monthly fee billing cycles generated automatically from admissionDate
export const feeCycles = pgTable(
  'fee_cycles',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    cycleMonth: text('cycle_month').notNull(), // YYYY-MM
    dueDate: text('due_date').notNull(), // YYYY-MM-DD (anniversary day)
    feeAmount: integer('fee_amount').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('fee_cycles_student_month_idx').on(table.studentId, table.cycleMonth),
  ]
);

// Fee adjustments, discounts, and monthly fee change audit trail
export const feeAdjustments = pgTable('fee_adjustments', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // 'discount' | 'extra_charge' | 'fee_change'
  amount: integer('amount').notNull(),
  previousFee: integer('previous_fee'),
  newFee: integer('new_fee'),
  reason: text('reason').notNull(),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Payments table (unlimited partial payments: PhonePe QR verification + owner direct cash/UPI)
export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    receiptNo: text('receipt_no').notNull().unique(),
    studentId: integer('student_id').references(() => students.id, { onDelete: 'set null' }),
    amount: integer('amount').notNull(),
    paymentDate: text('payment_date').notNull(), // YYYY-MM-DD (supports any payment date)
    paymentTime: text('payment_time').notNull(), // e.g. 10:30 AM
    paymentMethod: text('payment_method').notNull().default('PhonePe QR'),
    utrNumber: text('utr_number').unique(),
    idempotencyKey: text('idempotency_key'),
    status: text('status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected' | 'failed' | 'cancelled'
    submittedBy: text('submitted_by').notNull().default('parent'), // 'parent' | 'owner'
    notes: text('notes'),
    verifiedBy: text('verified_by'),
    verifiedAt: timestamp('verified_at'),
    rejectionReason: text('rejection_reason'),
    totalPaidAfter: integer('total_paid_after'),
    balanceAfter: integer('balance_after'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('payments_student_created_idx').on(table.studentId, table.createdAt),
    index('payments_idempotency_key_idx').on(table.idempotencyKey),
  ]
);

// Student attendance records
export const attendance = pgTable(
  'attendance',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    status: text('status').notNull(), // 'present' | 'absent' | 'late'
    markedBy: text('marked_by').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_student_date_idx').on(table.studentId, table.date),
  ]
);

// Coaching holidays & announcements
export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull().default('notice'), // 'holiday' | 'exam' | 'notice' | 'fee'
  eventDate: text('event_date'), // YYYY-MM-DD
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// SMS, WhatsApp, and AI Voice Call history (with deduplication, DLT tracking, and retry audit)
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id').references(() => students.id, { onDelete: 'set null' }),
    recipientMobile: text('recipient_mobile').notNull(),
    channel: text('channel').notNull(), // 'sms' | 'whatsapp' | 'voice_call'
    eventType: text('event_type').notNull(),
    language: text('language').notNull().default('hi'),
    messageBody: text('message_body').notNull(),
    status: text('status').notNull().default('queued'), // 'sent' | 'delivered' | 'failed' | 'queued' | 'provider_not_configured'
    providerRef: text('provider_ref'),
    dedupeKey: text('dedupe_key'),
    errorMessage: text('error_message'),
    dltTemplateId: text('dlt_template_id'),
    retryCount: integer('retry_count').notNull().default(0),
    lastAttemptAt: timestamp('last_attempt_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('notifications_dedupe_key_idx').on(table.dedupeKey),
    index('notifications_event_created_idx').on(table.eventType, table.createdAt),
  ]
);

// Admin & sensitive action audit logs
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actor: text('actor').notNull(),
  role: text('role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Premium License Keys table (server-authoritative activation, expiry & revocation)
export const licenseKeys = pgTable('license_keys', {
  id: serial('id').primaryKey(),
  keyCode: text('key_code').notNull().unique(),
  durationDays: integer('duration_days').notNull().default(7),
  label: text('label'),
  status: text('status').notNull().default('unused'), // 'unused' | 'active' | 'expired' | 'revoked'
  activatedBy: text('activated_by'), // parent mobile or user identifier
  activatedUserLabel: text('activated_user_label'),
  activatedAt: timestamp('activated_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  revokedBy: text('revoked_by'),
  revokeReason: text('revoke_reason'),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// Director & Expert Faculty profiles (managed by Admin, read-only for Students/Parents)
export const facultyProfiles = pgTable(
  'faculty_profiles',
  {
    id: serial('id').primaryKey(),
    roleType: text('role_type').notNull().default('teacher'), // 'director' | 'teacher'
    fullName: text('full_name').notNull(),
    designation: text('designation').notNull(),
    subject: text('subject'),
    mobileNumber: text('mobile_number').notNull(),
    shortIntro: text('short_intro'),
    photoUrl: text('photo_url'),
    isActive: boolean('is_active').notNull().default(true),
    displayOrder: integer('display_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('faculty_profiles_role_active_order_idx').on(
      table.roleType,
      table.isActive,
      table.displayOrder
    ),
  ]
);

// Global 10GB Cloud Storage quota singleton (row id = 1, locked with FOR UPDATE during reservations/deletions)
export const cloudStorageQuota = pgTable('cloud_storage_quota', {
  id: integer('id').primaryKey(),
  maxBytes: bigint('max_bytes', { mode: 'number' }).notNull().default(10737418240),
  usedBytes: bigint('used_bytes', { mode: 'number' }).notNull().default(0),
  reservedBytes: bigint('reserved_bytes', { mode: 'number' }).notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Authoritative backend ledger of Firebase Cloud Storage files (prevents duplicate calculations & concurrent over-quota writes)
export const cloudStorageFiles = pgTable(
  'cloud_storage_files',
  {
    id: serial('id').primaryKey(),
    fileId: text('file_id').notNull().unique(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    category: text('category').notNull(), // 'image' | 'pdf' | 'document'
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    storagePath: text('storage_path').notNull().unique(),
    downloadUrl: text('download_url'),
    storageProvider: text('storage_provider').notNull().default('firebase_storage'),
    status: text('status').notNull().default('reserved'), // 'reserved' | 'committed' | 'deleted' | 'aborted'
    uploadedByUid: text('uploaded_by_uid').notNull(),
    uploadedByEmail: text('uploaded_by_email').notNull(),
    uploadedByName: text('uploaded_by_name').notNull().default('Admin'),
    uploadedByRole: text('uploaded_by_role').notNull().default('owner'),
    visibility: text('visibility').notNull().default('private'), // 'private' | 'authorized'
    firestoreSynced: boolean('firestore_synced').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    committedAt: timestamp('committed_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    index('cloud_storage_files_status_created_idx').on(table.status, table.createdAt),
  ]
);

// Drizzle Relations
export const studentsRelations = relations(students, ({ many }) => ({
  feeCycles: many(feeCycles),
  feeAdjustments: many(feeAdjustments),
  payments: many(payments),
  attendance: many(attendance),
  notifications: many(notifications),
}));

export const feeCyclesRelations = relations(feeCycles, ({ one }) => ({
  student: one(students, {
    fields: [feeCycles.studentId],
    references: [students.id],
  }),
}));

export const feeAdjustmentsRelations = relations(feeAdjustments, ({ one }) => ({
  student: one(students, {
    fields: [feeAdjustments.studentId],
    references: [students.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  student: one(students, {
    fields: [payments.studentId],
    references: [students.id],
  }),
}));

export const attendanceRelations = relations(attendance, ({ one }) => ({
  student: one(students, {
    fields: [attendance.studentId],
    references: [students.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  student: one(students, {
    fields: [notifications.studentId],
    references: [students.id],
  }),
}));
