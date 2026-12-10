import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  announcements,
  attendance,
  auditLogs,
  facultyProfiles,
  feeAdjustments,
  feeCycles,
  notifications,
  otpCodes,
  ownerSettings,
  payments,
  students,
  users,
} from './src/db/schema.ts';
import {
  hashSecret,
  markOwnerCredentialsRotated,
  requireOwner,
  requireParent,
  signSessionToken,
  verifySecret,
  type AuthedRequest,
} from './src/server/auth.ts';
import { validateOwnerCredentialUpdate } from './src/utils/ownerCredentials.ts';
import {
  createDynamicQrPaymentRequest,
  createParentGatewayOrder,
  dispatchNotification,
  generateNextStudentCode,
  generateReceiptNumber,
  getEnrichedStudents,
  getIstNow,
  getOrInitSettings,
  getStudentDeletionPreview,
  logAudit,
  PaymentTxError,
  permanentlyDeleteStudentTx,
  recordVerifiedDirectPaymentTx,
  StudentDeleteError,
  submitParentPendingPaymentTx,
  syncAllActiveStudentsFeeCycles,
  syncStudentFeeCycles,
  verifyAndRecordParentGatewayPaymentTx,
  verifyPendingPaymentTx,
} from './src/server/services.ts';
import {
  abortCloudStorageReservationTx,
  CloudStorageError,
  commitCloudStorageUploadTx,
  deleteCloudStorageFileTx,
  getCloudStorageSummaryAndFiles,
  reserveCloudStorageSlotTx,
} from './src/server/cloudStorageService.ts';
import { computeStudentPaymentLedger } from './src/utils/paymentLedger.ts';
import { generateCoachingAiReply, synthesizeVoiceReminderWav } from './src/server/ai.ts';
import {
  calculateStudentFeeSummary,
  computeMissingFeeCycles,
  isValidIndianMobile,
  normalizeMobile,
} from './src/utils/feeEngine.ts';
import { isChildOwnedByParent } from './src/utils/parentFamily.ts';
import { MoneyDecimal, roundCurrency } from './src/utils/financialCalculator.ts';
import {
  CONSECUTIVE_ABSENCE_THRESHOLD,
  computeAttendanceStreaksByStudent,
  findStudentsTriggeringAbsenceAlert,
  shiftIsoDate,
} from './src/utils/attendanceEngine.ts';
import { BRAND_LOGO_URL } from './src/utils/brand.ts';
import {
  normalizeFacultyPhone,
  validateDirectorInput,
  validateTeacherInput,
} from './src/utils/faculty.ts';
import {
  buildAiVoiceReminderScript,
  buildConsecutiveAbsenceSms,
  buildPaymentSuccessSms,
  type Language,
} from './src/utils/i18n.ts';
import {
  deliverSmsViaIndianGateway,
  getSmsGatewayStatus,
  resendNotificationById,
  runAutomaticMonthlyFeeReminders,
  sendAutomaticAdmissionSms,
  sendAutomaticPaymentConfirmationSms,
  sendDeduplicatedSms,
  startMonthlyFeeReminderScheduler,
  verifyCronSecretHeader,
} from './src/server/smsService.ts';
import { summarizeNotificationStats } from './src/utils/smsNotificationEngine.ts';
import {
  enqueueAdmissionSmsJob,
  enqueueBackgroundTask,
} from './src/server/backgroundJobQueue.ts';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

// Zero-dependency gzip compression for JSON API payloads (>= 512 bytes) to cut mobile network transfer ~75%
app.use((req, res, next) => {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!acceptEncoding.includes('gzip')) {
    return next();
  }
  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    try {
      const payload = Buffer.from(JSON.stringify(body), 'utf8');
      if (payload.length < 512 || res.headersSent) {
        return originalJson(body);
      }
      zlib.gzip(payload, { level: zlib.constants.Z_BEST_SPEED }, (err, compressed) => {
        if (err || res.headersSent) {
          if (!res.headersSent) originalJson(body);
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', String(compressed.length));
        res.end(compressed);
      });
      return res;
    } catch {
      return originalJson(body);
    }
  }) as typeof res.json;
  next();
});

// Cache public static images cleanly on mobile browsers
app.use(
  '/assets/aistudio',
  express.static(path.resolve(process.cwd(), 'public', 'assets', 'aistudio'), {
    maxAge: '1d',
    etag: true,
  })
);

function isValidPhotoDataUrl(val: unknown): val is string {
  if (typeof val !== 'string' || !val) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val) && val.length <= 2_500_000;
}

function isValidIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function asLanguage(val: unknown): Language {
  if (val === 'en' || val === 'bho' || val === 'mai' || val === 'hi') return val;
  return 'hi';
}

// Short-lived in-memory cache for /api/public/config (invalidated immediately on setup/settings updates)
let publicConfigCache: { payload: Record<string, unknown>; expiresAt: number } | null = null;
function invalidatePublicConfigCache() {
  publicConfigCache = null;
}

// ============================================================================
// PUBLIC CONFIG
// ============================================================================
app.get('/api/public/config', async (_req, res) => {
  try {
    const now = Date.now();
    if (publicConfigCache && publicConfigCache.expiresAt > now) {
      res.setHeader('Cache-Control', 'public, max-age=15');
      return res.json(publicConfigCache.payload);
    }
    const settings = await getOrInitSettings();
    const envConfigured = Boolean(process.env.OWNER_USERNAME && process.env.OWNER_PASSWORD);
    const dbConfigured = Boolean(settings.username && settings.passwordHash);
    const payload = {
      instituteName: settings.instituteName,
      ownerName: settings.ownerName,
      contactPhone: settings.contactPhone,
      contactWhatsapp: settings.contactWhatsapp,
      contactAddress: settings.contactAddress,
      upiAccountName: settings.upiAccountName,
      aiCallingEnabled: settings.aiCallingEnabled,
      ownerSetupRequired: !envConfigured && !dbConfigured,
      smsProviderConfigured: getSmsGatewayStatus().configured,
    };
    publicConfigCache = { payload, expiresAt: now + 30_000 };
    res.setHeader('Cache-Control', 'public, max-age=15');
    res.json(payload);
  } catch (err: any) {
    console.error('GET /api/public/config error:', err);
    res.status(500).json({ error: err?.message || 'Failed to load configuration' });
  }
});

// ============================================================================
// OWNER AUTHENTICATION (Env Secrets, First-Run Setup, Recovery & Firebase Google)
// ============================================================================
app.post('/api/auth/owner/setup', async (req, res) => {
  try {
    if (process.env.OWNER_USERNAME && process.env.OWNER_PASSWORD) {
      return res.status(403).json({ error: 'Owner credentials are already configured via environment secrets.' });
    }
    const settings = await getOrInitSettings();
    if (settings.passwordHash && settings.username) {
      return res.status(403).json({ error: 'Owner account has already been claimed. Please sign in.' });
    }

    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const recoveryCode = String(req.body?.recoveryCode || '').trim();
    const instituteName = String(req.body?.instituteName || settings.instituteName).trim();

    if (username.length < 3 || username.length > 50) {
      return res.status(400).json({ error: 'Username must be between 3 and 50 characters.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    if (recoveryCode.length < 4) {
      return res.status(400).json({ error: 'Please set a recovery PIN/code (at least 4 characters).' });
    }

    const passwordHash = hashSecret(password);
    const recoveryCodeHash = hashSecret(recoveryCode);

    const updated = await db
      .update(ownerSettings)
      .set({
        username,
        passwordHash,
        recoveryCodeHash,
        instituteName: instituteName || settings.instituteName,
        updatedAt: new Date(),
      })
      .where(and(eq(ownerSettings.id, settings.id), sql`${ownerSettings.passwordHash} IS NULL`))
      .returning();

    if (updated.length === 0) {
      return res.status(409).json({ error: 'Owner account was already initialized.' });
    }

    await logAudit({
      actor: username,
      role: 'owner',
      action: 'OWNER_INITIAL_SETUP',
      entityType: 'owner_settings',
      entityId: settings.id,
      details: `Owner credentials initialized for ${username}`,
    });

    invalidatePublicConfigCache();
    const token = signSessionToken({ role: 'owner', sub: username });
    res.json({
      token,
      owner: { username, instituteName: updated[0].instituteName, ownerName: updated[0].ownerName },
    });
  } catch (err: any) {
    console.error('POST /api/auth/owner/setup error:', err);
    res.status(500).json({ error: 'Failed to set up owner account.' });
  }
});

app.post('/api/auth/owner/login', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const settings = await getOrInitSettings();
    const envUser = process.env.OWNER_USERNAME;
    const envPass = process.env.OWNER_PASSWORD;

    let authenticated = false;
    if (envUser && envPass) {
      const userBuf = Buffer.from(username);
      const envUserBuf = Buffer.from(envUser);
      const passBuf = Buffer.from(password);
      const envPassBuf = Buffer.from(envPass);
      if (
        userBuf.length === envUserBuf.length &&
        crypto.timingSafeEqual(userBuf, envUserBuf) &&
        passBuf.length === envPassBuf.length &&
        crypto.timingSafeEqual(passBuf, envPassBuf)
      ) {
        authenticated = true;
      }
    } else if (settings.username && settings.passwordHash) {
      if (username === settings.username && verifySecret(password, settings.passwordHash)) {
        authenticated = true;
      }
    } else {
      return res.status(400).json({ error: 'Owner account not set up yet. Complete first-run setup first.' });
    }

    if (!authenticated) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    await logAudit({
      actor: username,
      role: 'owner',
      action: 'OWNER_LOGIN',
      entityType: 'auth',
      details: 'Owner signed in via username & password',
    });

    const token = signSessionToken({ role: 'owner', sub: username });
    res.json({
      token,
      owner: { username, instituteName: settings.instituteName, ownerName: settings.ownerName },
    });
  } catch (err: any) {
    console.error('POST /api/auth/owner/login error:', err);
    res.status(500).json({ error: 'Owner login failed.' });
  }
});

app.post('/api/auth/owner/firebase', (_req, res) => {
  res.status(403).json({
    error: 'Google sign-in is disabled. Please log in with your authorized username and password.',
  });
});

app.post('/api/auth/owner/recover', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const recoveryCode = String(req.body?.recoveryCode || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!username || !recoveryCode || newPassword.length < 6) {
      return res.status(400).json({
        error: 'Username, recovery code, and a new password (min 6 chars) are required.',
      });
    }

    if (process.env.OWNER_USERNAME && process.env.OWNER_PASSWORD) {
      return res.status(400).json({
        error: 'Owner password is managed via server environment secrets (OWNER_PASSWORD). Update it in Settings -> Secrets.',
      });
    }

    const settings = await getOrInitSettings();
    if (!settings.username || !settings.recoveryCodeHash || settings.username !== username) {
      return res.status(401).json({ error: 'Invalid username or recovery code.' });
    }

    const envRecovery = process.env.OWNER_RECOVERY_CODE;
    const valid =
      (envRecovery && recoveryCode === envRecovery) ||
      verifySecret(recoveryCode, settings.recoveryCodeHash);

    if (!valid) {
      return res.status(401).json({ error: 'Invalid recovery code.' });
    }

    await db
      .update(ownerSettings)
      .set({ passwordHash: hashSecret(newPassword), updatedAt: new Date() })
      .where(eq(ownerSettings.id, settings.id));

    markOwnerCredentialsRotated();

    await logAudit({
      actor: username,
      role: 'owner',
      action: 'OWNER_PASSWORD_RECOVERY',
      entityType: 'owner_settings',
      entityId: settings.id,
      details: 'Owner password reset via recovery code',
    });

    res.json({ ok: true, message: 'Password updated successfully. Please sign in with your new password.' });
  } catch (err: any) {
    console.error('POST /api/auth/owner/recover error:', err);
    res.status(500).json({ error: 'Password recovery failed.' });
  }
});

// ============================================================================
// PARENT OTP AUTHENTICATION
// ============================================================================
app.post('/api/auth/parent/send-otp', async (req, res) => {
  try {
    const mobile = normalizeMobile(String(req.body?.mobile || ''));
    const language = asLanguage(req.body?.language);

    if (!isValidIndianMobile(mobile)) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
    }

    const linkedChildren = await db
      .select({ id: students.id, studentName: students.studentName })
      .from(students)
      .where(eq(students.parentMobile, mobile));

    if (linkedChildren.length === 0) {
      return res.status(404).json({
        error:
          'यह मोबाइल नंबर किसी भी छात्र से पंजीकृत नहीं है। कृपया कोचिंग संचालक से अपना नंबर जुड़वाएँ। (Mobile number not registered with any student.)',
      });
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await db.insert(otpCodes).values({
      mobile,
      codeHash: hashSecret(otp),
      expiresAt,
      attempts: 0,
      consumed: false,
    });

    const settings = await getOrInitSettings();
    const smsText = `${settings.instituteName}: आपका लॉगिन OTP ${otp} है। यह 5 मिनट तक मान्य है। इसे किसी के साथ साझा न करें।`;
    const maskedSmsLog = `${settings.instituteName}: आपका लॉगिन OTP ****** है। यह 5 मिनट तक मान्य है।`;
    const notif = await dispatchNotification({
      studentId: linkedChildren[0].id,
      recipientMobile: mobile,
      channel: 'sms',
      eventType: 'parent_otp',
      language,
      messageBody: smsText,
      logMessageBody: maskedSmsLog,
    });

    const smsConfigured = notif?.status === 'sent';

    res.json({
      ok: true,
      mobile,
      childrenCount: linkedChildren.length,
      smsDelivered: smsConfigured,
      // When external Indian SMS gateway keys are not configured yet, return previewOtp so parents & owner can test end-to-end securely
      ...(smsConfigured ? {} : { previewOtp: otp }),
    });
  } catch (err: any) {
    console.error('POST /api/auth/parent/send-otp error:', err);
    res.status(500).json({ error: 'Could not generate OTP. Please try again.' });
  }
});

app.post('/api/auth/parent/verify-otp', async (req, res) => {
  try {
    const mobile = normalizeMobile(String(req.body?.mobile || ''));
    const otp = String(req.body?.otp || '').trim();

    if (!isValidIndianMobile(mobile) || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ error: 'Please enter a valid mobile number and 6-digit OTP.' });
    }

    const latest = await db
      .select()
      .from(otpCodes)
      .where(and(eq(otpCodes.mobile, mobile), eq(otpCodes.consumed, false)))
      .orderBy(desc(otpCodes.createdAt))
      .limit(1);

    const record = latest[0];
    if (!record) {
      return res.status(400).json({ error: 'No active OTP found. Please request a new OTP.' });
    }
    if (record.expiresAt.getTime() < Date.now()) {
      return res.status(400).json({ error: 'OTP has expired. Please request a new OTP.' });
    }
    if (record.attempts >= 5) {
      return res.status(429).json({ error: 'Too many failed attempts. Please request a new OTP.' });
    }

    const matches = verifySecret(otp, record.codeHash);
    if (!matches) {
      await db
        .update(otpCodes)
        .set({ attempts: record.attempts + 1 })
        .where(eq(otpCodes.id, record.id));
      return res.status(401).json({ error: 'Incorrect OTP. Please check and try again.' });
    }

    await db.update(otpCodes).set({ consumed: true }).where(eq(otpCodes.id, record.id));

    const token = signSessionToken({ role: 'parent', sub: mobile });
    await logAudit({
      actor: mobile,
      role: 'parent',
      action: 'PARENT_OTP_LOGIN',
      entityType: 'auth',
      details: `Parent verified OTP for mobile ${mobile}`,
    });

    res.json({ token, mobile });
  } catch (err: any) {
    console.error('POST /api/auth/parent/verify-otp error:', err);
    res.status(500).json({ error: 'OTP verification failed.' });
  }
});

// ============================================================================
// PARENT ROUTES (Strictly isolated to req.session.sub === parentMobile)
// ============================================================================
app.get('/api/parent/dashboard', requireParent, async (req: AuthedRequest, res) => {
  try {
    const mobile = req.session!.sub;
    const rawChildren = await db
      .select({ id: students.id })
      .from(students)
      .where(eq(students.parentMobile, mobile));

    if (rawChildren.length > 0) {
      await Promise.all(rawChildren.map((child) => syncStudentFeeCycles(child.id)));
    }

    const [children, noticeList, settings] = await Promise.all([
      getEnrichedStudents({ parentMobile: mobile, includeDetails: true }),
      db.select().from(announcements).orderBy(desc(announcements.createdAt)).limit(20),
      getOrInitSettings(),
    ]);

    res.json({
      mobile,
      children,
      announcements: noticeList,
      institute: {
        instituteName: settings.instituteName,
        ownerName: settings.ownerName,
        contactPhone: settings.contactPhone,
        contactWhatsapp: settings.contactWhatsapp,
        contactAddress: settings.contactAddress,
        upiAccountName: settings.upiAccountName,
      },
    });
  } catch (err: any) {
    console.error('GET /api/parent/dashboard error:', err);
    res.status(500).json({ error: 'Failed to load parent dashboard.' });
  }
});

app.get('/api/parent/students/:id', requireParent, async (req: AuthedRequest, res) => {
  try {
    const mobile = req.session!.sub;
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const [studentRow] = await db
      .select({ id: students.id, parentMobile: students.parentMobile })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (!studentRow) {
      return res.status(404).json({ error: 'Student record not found.' });
    }

    if (!isChildOwnedByParent(studentRow.parentMobile, mobile)) {
      return res.status(403).json({
        error: 'Access denied: this student record is not linked to your verified mobile number.',
      });
    }

    await syncStudentFeeCycles(studentId);
    const [enriched] = await getEnrichedStudents({ studentId, includeDetails: true });
    if (!enriched) {
      return res.status(404).json({ error: 'Student record not found.' });
    }

    res.json({ student: enriched });
  } catch (err: any) {
    console.error('GET /api/parent/students/:id error:', err);
    res.status(500).json({ error: 'Failed to load student details.' });
  }
});

app.post('/api/parent/payments/qr-request', requireParent, async (req: AuthedRequest, res) => {
  try {
    const mobile = req.session!.sub;
    const studentId = Number(req.body?.studentId);
    const amount = req.body?.amount;

    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: 'Invalid student selected.' });
    }

    const qrRequest = await createDynamicQrPaymentRequest({
      studentId,
      amount,
      parentMobile: mobile,
    });

    await logAudit({
      actor: mobile,
      role: 'parent',
      action: 'GENERATE_DYNAMIC_QR',
      entityType: 'payment_request',
      entityId: qrRequest.requestRef,
      details: `Generated ${qrRequest.mode} UPI QR for ₹${qrRequest.requestedAmount} (${qrRequest.studentName} / ${qrRequest.studentCode}, Ref: ${qrRequest.requestRef})`,
    });

    res.status(201).json(qrRequest);
  } catch (err: any) {
    if (err instanceof PaymentTxError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('POST /api/parent/payments/qr-request error:', err);
    res.status(500).json({ error: 'Failed to generate exact-amount UPI QR code.' });
  }
});

app.post('/api/parent/payments', requireParent, async (req: AuthedRequest, res) => {
  try {
    const mobile = req.session!.sub;
    const studentId = Number(req.body?.studentId);
    const amount = req.body?.amount;
    const utrNumber = String(req.body?.utrNumber || '').trim().toUpperCase();
    const paymentDate = req.body?.paymentDate ? String(req.body.paymentDate).trim() : undefined;
    const paymentApp = req.body?.paymentApp ? String(req.body.paymentApp).trim().toLowerCase() : null;
    const requestRef = req.body?.requestRef ? String(req.body.requestRef).trim() : null;
    const idempotencyKey = req.body?.idempotencyKey ? String(req.body.idempotencyKey).trim() : null;
    const notes = String(req.body?.notes || '').trim().slice(0, 250);

    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: 'Invalid student selected.' });
    }

    const { payment: created, student: child } = await submitParentPendingPaymentTx({
      studentId,
      parentMobile: mobile,
      amount,
      utrNumber,
      paymentDate,
      paymentApp,
      requestRef,
      idempotencyKey,
      notes,
    });

    await logAudit({
      actor: mobile,
      role: 'parent',
      action: 'SUBMIT_PHONEPE_PAYMENT',
      entityType: 'payment',
      entityId: created.id,
      details: `Parent submitted ₹${created.amount} via ${created.paymentMethod} on ${created.paymentDate} (UTR: ${utrNumber}${requestRef ? `, Ref: ${requestRef}` : ''}) for ${child.studentName} — awaiting owner verification`,
    });

    res.status(201).json({
      payment: created,
      message: 'Payment details submitted for Owner verification. Balance will update after approval.',
    });
  } catch (err: any) {
    if (err instanceof PaymentTxError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('POST /api/parent/payments error:', err);
    if (err?.code === '23505') {
      return res.status(409).json({ error: 'Duplicate UTR / Transaction ID detected.' });
    }
    res.status(500).json({ error: 'Failed to submit payment request.' });
  }
});

app.post('/api/parent/payments/gateway/order', requireParent, async (req: AuthedRequest, res) => {
  try {
    const mobile = req.session!.sub;
    const studentId = Number(req.body?.studentId);
    const amount = req.body?.amount;
    const requestRef = req.body?.requestRef ? String(req.body.requestRef).trim() : null;

    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: 'Invalid student selected.' });
    }

    const order = await createParentGatewayOrder({
      studentId,
      parentMobile: mobile,
      amount,
      requestRef,
    });

    await logAudit({
      actor: mobile,
      role: 'parent',
      action: 'CREATE_GATEWAY_ORDER',
      entityType: 'payment_order',
      entityId: order.orderId,
      details: `Created Razorpay order ${order.orderId} for ₹${order.amountRupees} (${order.studentName}, Ref: ${order.requestRef})`,
    });

    res.status(201).json(order);
  } catch (err: any) {
    if (err instanceof PaymentTxError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('POST /api/parent/payments/gateway/order error:', err);
    res.status(500).json({ error: 'Failed to initialize payment gateway order.' });
  }
});

app.post('/api/parent/payments/gateway/verify', requireParent, async (req: AuthedRequest, res) => {
  try {
    const mobile = req.session!.sub;
    const studentId = Number(req.body?.studentId);
    const razorpayOrderId = String(req.body?.razorpayOrderId || '').trim();
    const razorpayPaymentId = String(req.body?.razorpayPaymentId || '').trim();
    const razorpaySignature = String(req.body?.razorpaySignature || '').trim();
    const expectedAmount = req.body?.expectedAmount;
    const requestRef = req.body?.requestRef ? String(req.body.requestRef).trim() : null;
    const paymentApp = req.body?.paymentApp ? String(req.body.paymentApp).trim().toLowerCase() : null;

    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: 'Invalid student selected.' });
    }

    const result = await verifyAndRecordParentGatewayPaymentTx({
      studentId,
      parentMobile: mobile,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      expectedAmount,
      requestRef,
      paymentApp,
    });

    const smsResult = await sendAutomaticPaymentConfirmationSms({
      student: result.student,
      payment: result.payment,
      remainingBalance: result.balanceAfter,
    });

    await logAudit({
      actor: mobile,
      role: 'parent',
      action: 'GATEWAY_VERIFY_PAYMENT',
      entityType: 'payment',
      entityId: result.payment.id,
      details: `Gateway-verified ₹${result.payment.amount} (${result.payment.paymentMethod}, ${razorpayPaymentId}) for ${result.student.studentName}; remaining balance ₹${result.balanceAfter}`,
    });

    res.status(201).json({
      payment: result.payment,
      totalPaidAfter: result.totalPaidAfter,
      balanceAfter: result.balanceAfter,
      smsNotification: smsResult.notification,
      message: 'Payment verified by gateway and remaining fee balance updated.',
    });
  } catch (err: any) {
    if (err instanceof PaymentTxError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('POST /api/parent/payments/gateway/verify error:', err);
    res.status(500).json({ error: 'Failed to verify gateway payment.' });
  }
});

app.post('/api/parent/ai-assistant', requireParent, async (req: AuthedRequest, res) => {
  try {
    const mobile = req.session!.sub;
    const question = String(req.body?.question || '').trim().slice(0, 400);
    const language = asLanguage(req.body?.language);
    const withAudio = Boolean(req.body?.withAudio);
    const requestedStudentId =
      req.body?.studentId !== undefined && req.body?.studentId !== null
        ? Number(req.body.studentId)
        : null;

    if (!question) {
      return res.status(400).json({ error: 'Please ask a question.' });
    }

    const allChildren = await getEnrichedStudents({ parentMobile: mobile, includeDetails: false });
    let scopedChildren = allChildren;
    if (requestedStudentId !== null) {
      if (!Number.isInteger(requestedStudentId) || requestedStudentId <= 0) {
        return res.status(400).json({ error: 'Invalid student selection.' });
      }
      const matched = allChildren.find((c) => c.id === requestedStudentId);
      if (!matched) {
        return res.status(403).json({
          error: 'Access denied: selected student is not linked to your verified mobile number.',
        });
      }
      scopedChildren = [matched];
    }

    const settings = await getOrInitSettings();
    const context =
      `Institute: ${settings.instituteName}, Owner: ${settings.ownerName}, Contact: ${settings.contactPhone}, PhonePe Account Name: ${settings.upiAccountName}.\n` +
      `Linked Student Details:\n` +
      scopedChildren
        .map(
          (c) =>
            `- ${c.studentName} (ID: ${c.studentCode}, Class ${c.className}, Monthly Fee ₹${c.monthlyFee}, Admission: ${c.admissionDate}, Total Due: ₹${c.feeSummary.totalFeeDue}, Paid: ₹${c.feeSummary.totalFeePaid}, Remaining: ₹${c.feeSummary.remainingFee}, Pending Verification: ₹${c.feeSummary.pendingVerificationAmount}, Next Due Date: ${c.feeSummary.nextDueDate})`
        )
        .join('\n');

    const replyText = await generateCoachingAiReply({
      question,
      context,
      language,
      role: 'parent',
    });

    let audio: { base64Wav: string; mimeType: string } | null = null;
    if (withAudio) {
      try {
        audio = await synthesizeVoiceReminderWav({ scriptText: replyText, language });
      } catch (ttsErr) {
        console.error('Parent AI assistant TTS failed (returning text):', ttsErr);
      }
    }

    res.json({ replyText, audio });
  } catch (err: any) {
    console.error('POST /api/parent/ai-assistant error:', err);
    res.status(502).json({ error: err?.message || 'AI Voice Assistant is temporarily unavailable.' });
  }
});

// ============================================================================
// OWNER ROUTES (Strictly protected by requireOwner)
// ============================================================================
app.get('/api/owner/dashboard', requireOwner, async (_req, res) => {
  try {
    await syncAllActiveStudentsFeeCycles();
    const [enriched, allPayments, settings] = await Promise.all([
      getEnrichedStudents({ includeDetails: false }),
      db.select().from(payments).orderBy(desc(payments.createdAt)),
      getOrInitSettings(),
    ]);

    const { isoDate, monthKey } = getIstNow();

    let totalFees = new MoneyDecimal(0);
    let feesReceived = new MoneyDecimal(0);
    let remainingFees = new MoneyDecimal(0);
    let activeStudents = 0;
    let newAdmissionsThisMonth = 0;

    for (const s of enriched) {
      if (s.status === 'active') activeStudents += 1;
      if (s.admissionDate.startsWith(monthKey)) newAdmissionsThisMonth += 1;
      totalFees = totalFees.plus(s.feeSummary.totalFeeDue);
      feesReceived = feesReceived.plus(s.feeSummary.totalFeePaid);
      remainingFees = remainingFees.plus(s.feeSummary.remainingFee);
    }

    let todaysPayments = new MoneyDecimal(0);
    let pendingPaymentsCount = 0;
    let pendingPaymentsAmount = new MoneyDecimal(0);

    for (const p of allPayments) {
      if (p.status === 'verified' && p.paymentDate === isoDate) {
        todaysPayments = todaysPayments.plus(p.amount);
      }
      if (p.status === 'pending') {
        pendingPaymentsCount += 1;
        pendingPaymentsAmount = pendingPaymentsAmount.plus(p.amount);
      }
    }

    res.json({
      stats: {
        totalStudents: enriched.length,
        activeStudents,
        totalFees: Number(roundCurrency(totalFees)),
        feesReceived: Number(roundCurrency(feesReceived)),
        remainingFees: Number(roundCurrency(remainingFees)),
        todaysPayments: Number(roundCurrency(todaysPayments)),
        pendingPaymentsCount,
        pendingPaymentsAmount: Number(roundCurrency(pendingPaymentsAmount)),
        newAdmissionsThisMonth,
      },
      settings: {
        id: settings.id,
        username: settings.username,
        credentialsManagedByEnv: Boolean(process.env.OWNER_USERNAME && process.env.OWNER_PASSWORD),
        hasRecoveryCode: Boolean(settings.recoveryCodeHash),
        instituteName: settings.instituteName,
        ownerName: settings.ownerName,
        contactPhone: settings.contactPhone,
        contactWhatsapp: settings.contactWhatsapp,
        contactAddress: settings.contactAddress,
        upiAccountName: settings.upiAccountName,
        aiCallingEnabled: settings.aiCallingEnabled,
        reminderDaysBefore: settings.reminderDaysBefore,
        callingStartHour: settings.callingStartHour,
        callingEndHour: settings.callingEndHour,
      },
    });
  } catch (err: any) {
    console.error('GET /api/owner/dashboard error:', err);
    res.status(500).json({ error: 'Failed to load owner dashboard.' });
  }
});

app.get('/api/owner/students', requireOwner, async (req, res) => {
  try {
    await syncAllActiveStudentsFeeCycles();
    const q = String(req.query.q || '').trim().toLowerCase();
    const statusFilter = String(req.query.status || 'all');
    const all = await getEnrichedStudents({ includeDetails: true });

    const filtered = all.filter((s) => {
      if (statusFilter === 'active' && s.status !== 'active') return false;
      if (statusFilter === 'inactive' && s.status !== 'inactive') return false;
      if (statusFilter === 'pending_fees' && s.feeSummary.remainingFee <= 0) return false;
      if (!q) return true;
      return (
        s.studentName.toLowerCase().includes(q) ||
        s.fatherName.toLowerCase().includes(q) ||
        s.parentMobile.includes(q) ||
        (s.altMobile || '').includes(q) ||
        s.village.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q)
      );
    });

    res.json({ students: filtered });
  } catch (err: any) {
    console.error('GET /api/owner/students error:', err);
    res.status(500).json({ error: 'Failed to load students.' });
  }
});

app.post('/api/owner/students', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const studentName = String(req.body?.studentName || '').trim();
    const fatherName = String(req.body?.fatherName || '').trim();
    const parentMobile = normalizeMobile(String(req.body?.parentMobile || ''));
    const altMobileRaw = String(req.body?.altMobile || '').trim();
    const altMobile = altMobileRaw ? normalizeMobile(altMobileRaw) : null;
    const village = String(req.body?.village || '').trim();
    const className = String(req.body?.className || '').trim();
    const monthlyFee = Math.round(Number(req.body?.monthlyFee));
    const admissionDate = String(req.body?.admissionDate || '').trim();
    const preferredLanguage = asLanguage(req.body?.preferredLanguage);
    const callConsent = req.body?.callConsent !== false;
    const photoUrl = isValidPhotoDataUrl(req.body?.photoUrl) ? req.body.photoUrl : null;

    if (!studentName || !fatherName || !village || !className) {
      return res.status(400).json({ error: 'Student Name, Father Name, Village, and Class are required.' });
    }
    if (!isValidIndianMobile(parentMobile)) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit Parent Mobile Number.' });
    }
    if (altMobile && !isValidIndianMobile(altMobile)) {
      return res.status(400).json({ error: 'Alternative mobile number must be a valid 10-digit number.' });
    }
    if (!Number.isFinite(monthlyFee) || monthlyFee <= 0 || monthlyFee > 200000) {
      return res.status(400).json({ error: 'Monthly Fee must be a valid positive number.' });
    }
    if (!isValidIsoDate(admissionDate)) {
      return res.status(400).json({ error: 'Please select a valid Admission Date (YYYY-MM-DD).' });
    }

    const startedAt = Date.now();
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
    const [recentSameMobile, studentCode] = await Promise.all([
      db
        .select({
          studentName: students.studentName,
          fatherName: students.fatherName,
          className: students.className,
          studentCode: students.studentCode,
        })
        .from(students)
        .where(
          and(
            eq(students.parentMobile, parentMobile),
            eq(students.admissionDate, admissionDate),
            gte(students.createdAt, fiveMinutesAgo)
          )
        ),
      generateNextStudentCode(),
    ]);

    const duplicateAdmission = recentSameMobile.find(
      (s) =>
        s.studentName.trim().toLowerCase() === studentName.toLowerCase() &&
        s.fatherName.trim().toLowerCase() === fatherName.toLowerCase() &&
        s.className.trim().toLowerCase() === className.toLowerCase()
    );
    if (duplicateAdmission) {
      return res.status(409).json({
        error: `Duplicate admission prevented: ${duplicateAdmission.studentName} (${duplicateAdmission.studentCode}) was already submitted for this mobile number.`,
        code: 'DUPLICATE_ADMISSION',
        existingStudentCode: duplicateAdmission.studentCode,
      });
    }

    const admissionStage = req.body?.admissionStage === 'received' ? 'received' : 'confirmed';
    const [created] = await db
      .insert(students)
      .values({
        studentCode,
        studentName,
        fatherName,
        parentMobile,
        altMobile,
        village,
        className,
        monthlyFee,
        admissionDate,
        photoUrl,
        status: 'active',
        preferredLanguage,
        callConsent,
      })
      .returning();

    // Compute and insert initial fee cycles directly in memory (eliminates 2 redundant SELECTs!)
    const { isoDate } = getIstNow();
    const initialCycles = computeMissingFeeCycles({
      studentId: created.id,
      admissionDate: created.admissionDate,
      currentMonthlyFee: created.monthlyFee,
      status: 'active',
      existingCycles: [],
      asOfDate: isoDate,
    });
    const insertedCycles =
      initialCycles.length > 0
        ? await db.insert(feeCycles).values(initialCycles).onConflictDoNothing().returning()
        : [];

    // Compute feeSummary directly in memory (eliminates 5-query getEnrichedStudents round-trip!)
    const feeSummary = calculateStudentFeeSummary({
      admissionDate: created.admissionDate,
      cycles: insertedCycles,
      adjustments: [],
      payments: [],
      asOfDate: isoDate,
    });

    const enriched = {
      ...created,
      feeSummary,
      cycles: insertedCycles,
      adjustments: [],
      payments: [],
      attendance: [],
    };

    // Offload Admission SMS delivery & audit logging to server-side background job queue
    // so the Owner gets instant confirmation without waiting for external SMS provider latency!
    const smsJob = created.callConsent
      ? enqueueAdmissionSmsJob({
          student: created,
          stage: admissionStage,
        })
      : { queued: false, dedupeKey: '' };

    enqueueBackgroundTask(`audit:create-student:${created.id}`, () =>
      logAudit({
        actor: req.session!.sub,
        role: 'owner',
        action: 'CREATE_STUDENT',
        entityType: 'student',
        entityId: created.id,
        details: `Admitted ${studentName} (${studentCode}), Class ${className}, Monthly Fee ₹${monthlyFee}, Admission ${admissionDate}`,
      })
    );

    res.status(201).json({
      student: enriched,
      admissionSms: null,
      admissionSmsQueued: smsJob.queued,
      processingMs: Date.now() - startedAt,
    });
  } catch (err: any) {
    console.error('POST /api/owner/students error:', err);
    res.status(500).json({ error: 'Failed to create student admission.' });
  }
});

// Dedicated fast photo upload endpoint so photo upload never blocks student admission save
app.patch('/api/owner/students/:id/photo', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const rawPhoto = req.body?.photoUrl;
    if (rawPhoto !== null && !isValidPhotoDataUrl(rawPhoto)) {
      return res.status(400).json({ error: 'Please provide a valid compressed PNG, JPG, or WebP photo.' });
    }

    const [updated] = await db
      .update(students)
      .set({
        photoUrl: rawPhoto,
        updatedAt: new Date(),
      })
      .where(eq(students.id, id))
      .returning({
        id: students.id,
        photoUrl: students.photoUrl,
      });

    if (!updated) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    res.json({
      studentId: updated.id,
      photoUrl: updated.photoUrl,
    });
  } catch (err: any) {
    console.error('PATCH /api/owner/students/:id/photo error:', err);
    res.status(500).json({ error: 'Failed to upload student photo. The student record is safely saved.' });
  }
});

// Lightweight 1-row background SMS status check for recently admitted student
app.get('/api/owner/students/:id/sms-status', requireOwner, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const [latest] = await db
      .select({
        id: notifications.id,
        status: notifications.status,
        eventType: notifications.eventType,
        recipientMobile: notifications.recipientMobile,
        providerRef: notifications.providerRef,
        errorMessage: notifications.errorMessage,
        retryCount: notifications.retryCount,
        lastAttemptAt: notifications.lastAttemptAt,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(and(eq(notifications.studentId, id), eq(notifications.channel, 'sms')))
      .orderBy(desc(notifications.createdAt))
      .limit(1);

    res.json({
      sms: latest ?? null,
    });
  } catch (err: any) {
    console.error('GET /api/owner/students/:id/sms-status error:', err);
    res.status(500).json({ error: 'Failed to check admission SMS status.' });
  }
});

app.put('/api/owner/students/:id', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid student ID.' });

    const [existing] = await db.select().from(students).where(eq(students.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Student not found.' });

    const studentName = String(req.body?.studentName ?? existing.studentName).trim();
    const fatherName = String(req.body?.fatherName ?? existing.fatherName).trim();
    const parentMobile = normalizeMobile(String(req.body?.parentMobile ?? existing.parentMobile));
    const altMobileRaw = req.body?.altMobile !== undefined ? String(req.body.altMobile || '').trim() : existing.altMobile;
    const altMobile = altMobileRaw ? normalizeMobile(altMobileRaw) : null;
    const village = String(req.body?.village ?? existing.village).trim();
    const className = String(req.body?.className ?? existing.className).trim();
    const monthlyFee = Math.round(Number(req.body?.monthlyFee ?? existing.monthlyFee));
    const admissionDate = String(req.body?.admissionDate ?? existing.admissionDate).trim();
    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
    const preferredLanguage = asLanguage(req.body?.preferredLanguage ?? existing.preferredLanguage);
    const callConsent = req.body?.callConsent !== undefined ? Boolean(req.body.callConsent) : existing.callConsent;
    const feeChangeReason = String(req.body?.feeChangeReason || 'Monthly fee updated by owner').trim();
    const photoUrl =
      req.body?.photoUrl === null
        ? null
        : isValidPhotoDataUrl(req.body?.photoUrl)
        ? req.body.photoUrl
        : existing.photoUrl;

    if (!studentName || !fatherName || !village || !className || !isValidIndianMobile(parentMobile)) {
      return res.status(400).json({ error: 'Required student fields or mobile number are invalid.' });
    }
    if (!Number.isFinite(monthlyFee) || monthlyFee <= 0) {
      return res.status(400).json({ error: 'Monthly fee must be positive.' });
    }
    if (!isValidIsoDate(admissionDate)) {
      return res.status(400).json({ error: 'Invalid admission date.' });
    }

    await db
      .update(students)
      .set({
        studentName,
        fatherName,
        parentMobile,
        altMobile,
        village,
        className,
        monthlyFee,
        admissionDate,
        status,
        preferredLanguage,
        callConsent,
        photoUrl,
        updatedAt: new Date(),
      })
      .where(eq(students.id, id));

    // If monthlyFee changed: keep OLD fee_cycles completely unchanged and record an audit adjustment!
    if (monthlyFee !== existing.monthlyFee) {
      await db.insert(feeAdjustments).values({
        studentId: id,
        type: 'fee_change',
        amount: Math.abs(monthlyFee - existing.monthlyFee),
        previousFee: existing.monthlyFee,
        newFee: monthlyFee,
        reason: feeChangeReason,
        createdBy: req.session!.sub,
      });

      enqueueBackgroundTask('student-fee-change-sms', async () => {
        const settings = await getOrInitSettings();
        await dispatchNotification({
          studentId: id,
          recipientMobile: parentMobile,
          channel: 'sms',
          eventType: 'fee_amount_changed',
          language: preferredLanguage,
          messageBody: `${settings.instituteName}: सूचना — ${studentName} की नई मासिक फीस ₹${existing.monthlyFee} से बदलकर ₹${monthlyFee} की गई है (पिछला रिकॉर्ड अपरिवर्तित है)।`,
        });
      });
    }

    await syncStudentFeeCycles(id);

    const actorSub = req.session!.sub;
    enqueueBackgroundTask('audit-update-student', async () => {
      await logAudit({
        actor: actorSub,
        role: 'owner',
        action: 'UPDATE_STUDENT',
        entityType: 'student',
        entityId: id,
        details: `Updated ${studentName} (Status: ${status}, Monthly Fee: ₹${monthlyFee})`,
      });
    });

    const [enriched] = await getEnrichedStudents({ studentId: id, includeDetails: true });
    res.json({ student: enriched });
  } catch (err: any) {
    console.error('PUT /api/owner/students/:id error:', err);
    res.status(500).json({ error: 'Failed to update student.' });
  }
});

app.patch('/api/owner/students/:id/mobile', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const parentMobile = normalizeMobile(String(req.body?.parentMobile || ''));
    if (!isValidIndianMobile(parentMobile)) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).' });
    }

    const [existing] = await db.select().from(students).where(eq(students.id, id)).limit(1);
    if (!existing) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const callConsent = req.body?.callConsent !== undefined ? Boolean(req.body.callConsent) : existing.callConsent;

    const [updated] = await db
      .update(students)
      .set({
        parentMobile,
        callConsent,
        updatedAt: new Date(),
      })
      .where(eq(students.id, id))
      .returning();

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'UPDATE_PARENT_MOBILE',
      entityType: 'student',
      entityId: id,
      details: `Updated parent mobile for ${existing.studentName} (${existing.studentCode}) from +91 ${existing.parentMobile} to +91 ${parentMobile}; SMS/Call consent: ${callConsent ? 'Yes' : 'Opted Out'}`,
    });

    res.json({
      student: {
        id: updated.id,
        studentCode: updated.studentCode,
        studentName: updated.studentName,
        parentMobile: updated.parentMobile,
        callConsent: updated.callConsent,
      },
      message: `Parent mobile updated to +91 ${updated.parentMobile}.`,
    });
  } catch (err: any) {
    console.error('PATCH /api/owner/students/:id/mobile error:', err);
    res.status(500).json({ error: 'Failed to update parent mobile number.' });
  }
});

app.post('/api/owner/students/:id/adjustments', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const type = req.body?.type === 'extra_charge' ? 'extra_charge' : 'discount';
    const amount = Math.round(Number(req.body?.amount));
    const reason = String(req.body?.reason || '').trim();

    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid student ID.' });
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Adjustment amount must be greater than ₹0.' });
    }
    if (reason.length < 2) {
      return res.status(400).json({ error: 'Please provide a reason for this fee discount/adjustment.' });
    }

    const [student] = await db.select().from(students).where(eq(students.id, id)).limit(1);
    if (!student) return res.status(404).json({ error: 'Student not found.' });

    const [created] = await db
      .insert(feeAdjustments)
      .values({
        studentId: id,
        type,
        amount,
        reason,
        createdBy: req.session!.sub,
      })
      .returning();

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: type === 'discount' ? 'FEE_DISCOUNT' : 'FEE_EXTRA_CHARGE',
      entityType: 'fee_adjustment',
      entityId: created.id,
      details: `${type === 'discount' ? 'Discount' : 'Extra Charge'} of ₹${amount} for ${student.studentName}: ${reason}`,
    });

    const [enriched] = await getEnrichedStudents({ studentId: id, includeDetails: true });
    res.status(201).json({ adjustment: created, student: enriched });
  } catch (err: any) {
    console.error('POST /api/owner/students/:id/adjustments error:', err);
    res.status(500).json({ error: 'Failed to save fee adjustment.' });
  }
});

app.get('/api/owner/students/:id/delete-preview', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }
    const preview = await getStudentDeletionPreview(id);
    res.json(preview);
  } catch (err: any) {
    if (err instanceof StudentDeleteError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('GET /api/owner/students/:id/delete-preview error:', err);
    res.status(500).json({ error: 'Failed to inspect student records before deletion.' });
  }
});

app.delete('/api/owner/students/:id', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const confirmStudentCode = String(req.body?.confirmStudentCode || '');
    const acknowledgedIrreversible = req.body?.acknowledgedIrreversible === true;
    const deletePaymentHistory = req.body?.deletePaymentHistory !== false;

    const result = await permanentlyDeleteStudentTx({
      studentId: id,
      confirmStudentCode,
      acknowledgedIrreversible,
      deletePaymentHistory,
      actor: req.session!.sub,
    });

    res.json(result);
  } catch (err: any) {
    if (err instanceof StudentDeleteError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('DELETE /api/owner/students/:id error:', err);
    res.status(500).json({ error: 'Failed to permanently delete student.' });
  }
});

// ============================================================================
// OWNER PAYMENTS & MANUAL VERIFICATION
// ============================================================================
app.get('/api/owner/payments', requireOwner, async (req, res) => {
  try {
    const statusFilter = String(req.query.status || 'all');
    const studentIdParam = req.query.studentId ? Number(req.query.studentId) : null;

    const baseQuery = db
      .select({
        id: payments.id,
        receiptNo: payments.receiptNo,
        studentId: payments.studentId,
        studentName: students.studentName,
        studentCode: students.studentCode,
        fatherName: students.fatherName,
        parentMobile: students.parentMobile,
        className: students.className,
        village: students.village,
        amount: payments.amount,
        paymentDate: payments.paymentDate,
        paymentTime: payments.paymentTime,
        paymentMethod: payments.paymentMethod,
        utrNumber: payments.utrNumber,
        idempotencyKey: payments.idempotencyKey,
        status: payments.status,
        submittedBy: payments.submittedBy,
        notes: payments.notes,
        verifiedBy: payments.verifiedBy,
        verifiedAt: payments.verifiedAt,
        rejectionReason: payments.rejectionReason,
        totalPaidAfter: payments.totalPaidAfter,
        balanceAfter: payments.balanceAfter,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .leftJoin(students, eq(payments.studentId, students.id));

    const rows =
      studentIdParam && Number.isInteger(studentIdParam) && studentIdParam > 0
        ? await baseQuery
            .where(eq(payments.studentId, studentIdParam))
            .orderBy(desc(payments.paymentDate), desc(payments.createdAt), desc(payments.id))
        : await baseQuery.orderBy(desc(payments.paymentDate), desc(payments.createdAt), desc(payments.id));

    // Compute authoritative running totalPaidAfter & balanceAfter per active student
    const enrichedStudents = await getEnrichedStudents({
      studentId: studentIdParam && studentIdParam > 0 ? studentIdParam : undefined,
      includeDetails: false,
    });
    const feeDueByStudent = new Map<number, number>();
    for (const s of enrichedStudents) {
      feeDueByStudent.set(s.id, s.feeSummary.totalFeeDue);
    }

    const rowsByStudent = new Map<number, typeof rows>();
    for (const r of rows) {
      if (r.studentId == null) continue;
      const list = rowsByStudent.get(r.studentId) ?? [];
      list.push(r);
      rowsByStudent.set(r.studentId, list);
    }

    const computedMetaById = new Map<
      number,
      { transactionIndex: number | null; totalPaidAfter: number | null; balanceAfter: number | null }
    >();
    for (const [sid, sRows] of rowsByStudent.entries()) {
      const ledger = computeStudentPaymentLedger({
        totalCourseFee: feeDueByStudent.get(sid) ?? 0,
        payments: sRows,
      });
      for (const entry of ledger.entriesChronological) {
        computedMetaById.set(entry.payment.id, {
          transactionIndex: entry.transactionIndex,
          totalPaidAfter: entry.totalPaidAfter,
          balanceAfter: entry.balanceAfter,
        });
      }
    }

    const hydrated = rows.map((r) => {
      const meta = computedMetaById.get(r.id);
      return {
        ...r,
        studentName: r.studentName ?? 'Archived Accounting Record',
        studentCode: r.studentCode ?? 'DELETED',
        fatherName: r.fatherName ?? '—',
        parentMobile: r.parentMobile ?? '—',
        className: r.className ?? '—',
        village: r.village ?? '—',
        transactionIndex: meta?.transactionIndex ?? null,
        totalPaidAfter: meta?.totalPaidAfter != null ? meta.totalPaidAfter : r.totalPaidAfter,
        balanceAfter: meta?.balanceAfter != null ? meta.balanceAfter : r.balanceAfter,
      };
    });

    const filtered =
      statusFilter === 'all' ? hydrated : hydrated.filter((r) => r.status === statusFilter);
    res.json({ payments: filtered });
  } catch (err: any) {
    console.error('GET /api/owner/payments error:', err);
    res.status(500).json({ error: 'Failed to load payments.' });
  }
});

app.get('/api/owner/students/:id/payments', requireOwner, async (req, res) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }
    await syncStudentFeeCycles(studentId);
    const [enriched] = await getEnrichedStudents({ studentId, includeDetails: true });
    if (!enriched) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const ledger = computeStudentPaymentLedger({
      totalCourseFee: enriched.feeSummary.totalFeeDue,
      payments: enriched.payments || [],
    });

    res.json({
      student: {
        id: enriched.id,
        studentCode: enriched.studentCode,
        studentName: enriched.studentName,
        fatherName: enriched.fatherName,
        className: enriched.className,
        village: enriched.village,
        parentMobile: enriched.parentMobile,
        monthlyFee: enriched.monthlyFee,
        admissionDate: enriched.admissionDate,
        status: enriched.status,
      },
      summary: {
        totalCourseFee: ledger.totalCourseFee,
        totalPaid: ledger.totalPaid,
        remainingFee: ledger.remainingFee,
        advanceCredit: ledger.advanceCredit,
        pendingAmount: ledger.pendingAmount,
        verifiedPaymentsCount: ledger.verifiedPaymentsCount,
        totalTransactionsCount: ledger.totalTransactionsCount,
        latestPayment: ledger.latestPayment,
      },
      payments: ledger.entriesNewestFirst.map((entry) => ({
        ...entry.payment,
        studentName: enriched.studentName,
        studentCode: enriched.studentCode,
        fatherName: enriched.fatherName,
        className: enriched.className,
        village: enriched.village,
        parentMobile: enriched.parentMobile,
        transactionIndex: entry.transactionIndex,
        totalPaidAfter: entry.countsTowardBalance
          ? entry.totalPaidAfter
          : entry.payment.totalPaidAfter,
        balanceAfter: entry.countsTowardBalance
          ? entry.balanceAfter
          : entry.payment.balanceAfter,
      })),
    });
  } catch (err: any) {
    console.error('GET /api/owner/students/:id/payments error:', err);
    res.status(500).json({ error: 'Failed to load student payment ledger.' });
  }
});

app.post('/api/owner/students/:id/qr-request', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const qrRequest = await createDynamicQrPaymentRequest({
      studentId,
      amount: req.body?.amount,
    });

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'OWNER_GENERATE_DYNAMIC_QR',
      entityType: 'payment_request',
      entityId: qrRequest.requestRef,
      details: `Owner generated ${qrRequest.mode} UPI QR for ₹${qrRequest.requestedAmount} for ${qrRequest.studentName} (${qrRequest.studentCode}, Ref: ${qrRequest.requestRef})`,
    });

    res.status(201).json(qrRequest);
  } catch (err: any) {
    if (err instanceof PaymentTxError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('POST /api/owner/students/:id/qr-request error:', err);
    res.status(500).json({ error: 'Failed to generate exact-amount UPI QR code.' });
  }
});

app.post('/api/owner/payments/direct', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const studentId = Number(req.body?.studentId);
    const amount = req.body?.amount;
    const paymentMethod = String(req.body?.paymentMethod || 'Cash').trim().slice(0, 60);
    const paymentDate = req.body?.paymentDate ? String(req.body.paymentDate).trim() : undefined;
    const utrRaw = String(req.body?.utrNumber || '').trim().toUpperCase();
    const utrNumber = utrRaw || null;
    const idempotencyKey = req.body?.idempotencyKey ? String(req.body.idempotencyKey).trim() : null;
    const notes = String(req.body?.notes || '').trim().slice(0, 250);

    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: 'Valid student is required.' });
    }

    const { payment: created, student, feeSummary } = await recordVerifiedDirectPaymentTx({
      studentId,
      amount,
      paymentMethod,
      paymentDate,
      utrNumber,
      idempotencyKey,
      notes,
      verifiedBy: req.session!.sub,
    });

    const remaining = feeSummary.remainingFee;
    const settings = await getOrInitSettings();
    const whatsappBody = buildPaymentSuccessSms({
      studentName: student.studentName,
      paidNow: created.amount,
      totalFee: feeSummary.totalFeeDue,
      totalPaid: feeSummary.totalFeePaid,
      remainingFee: remaining,
      paymentDate: created.paymentDate,
      paymentTime: created.paymentTime,
      instituteName: settings.instituteName,
      language: asLanguage(student.preferredLanguage),
    });

    const [smsResult] = await Promise.all([
      sendAutomaticPaymentConfirmationSms({
        student,
        payment: created,
        remainingBalance: remaining,
      }),
      dispatchNotification({
        studentId,
        recipientMobile: student.parentMobile,
        channel: 'whatsapp',
        eventType: remaining > 0 ? 'partial_payment_verified' : 'payment_verified',
        language: student.preferredLanguage,
        messageBody: whatsappBody,
      }),
      logAudit({
        actor: req.session!.sub,
        role: 'owner',
        action: 'OWNER_DIRECT_PAYMENT',
        entityType: 'payment',
        entityId: created.id,
        details: `Recorded verified ${paymentMethod} payment of ₹${created.amount} on ${created.paymentDate} for ${student.studentName} (Total Paid: ₹${feeSummary.totalFeePaid}, Remaining: ₹${remaining})`,
      }),
    ]);

    res.status(201).json({
      payment: created,
      feeSummary,
      smsPreview: smsResult.notification?.messageBody || whatsappBody,
      smsNotification: smsResult.notification,
    });
  } catch (err: any) {
    if (err instanceof PaymentTxError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('POST /api/owner/payments/direct error:', err);
    if (err?.code === '23505') {
      return res.status(409).json({ error: 'Duplicate UTR / Reference Number.' });
    }
    res.status(500).json({ error: 'Failed to record direct payment.' });
  }
});

app.post('/api/owner/payments/:id/verify', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const paymentId = Number(req.params.id);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      return res.status(400).json({ error: 'Invalid payment ID.' });
    }

    const rawVerifiedAmount = req.body?.verifiedAmount;
    const verificationNote =
      typeof req.body?.verificationNote === 'string' ? req.body.verificationNote : null;

    if (rawVerifiedAmount === undefined || rawVerifiedAmount === null || String(rawVerifiedAmount).trim() === '') {
      return res.status(400).json({
        error: 'Please enter the exact actual amount received in Bank / PhonePe before verifying this payment.',
        code: 'VERIFIED_AMOUNT_REQUIRED',
      });
    }

    const { payment: verifiedPayment, submittedAmount, student, feeSummary } = await verifyPendingPaymentTx({
      paymentId,
      verifiedBy: req.session!.sub,
      verifiedAmount: rawVerifiedAmount,
      verificationNote,
    });

    const remainingFee = feeSummary.remainingFee;
    const settings = await getOrInitSettings();
    const whatsappBody = buildPaymentSuccessSms({
      studentName: student.studentName,
      paidNow: verifiedPayment.amount,
      totalFee: feeSummary.totalFeeDue,
      totalPaid: feeSummary.totalFeePaid,
      remainingFee,
      paymentDate: verifiedPayment.paymentDate,
      paymentTime: verifiedPayment.paymentTime,
      instituteName: settings.instituteName,
      language: asLanguage(student.preferredLanguage),
    });

    const amountMismatchDetail =
      submittedAmount !== verifiedPayment.amount
        ? ` (Parent submitted ₹${submittedAmount}, Owner verified actual received ₹${verifiedPayment.amount})`
        : '';

    const [smsResult] = await Promise.all([
      sendAutomaticPaymentConfirmationSms({
        student,
        payment: verifiedPayment,
        remainingBalance: remainingFee,
      }),
      dispatchNotification({
        studentId: student.id,
        recipientMobile: student.parentMobile,
        channel: 'whatsapp',
        eventType: remainingFee > 0 ? 'partial_payment_verified' : 'payment_verified',
        language: student.preferredLanguage,
        messageBody: whatsappBody,
      }),
      logAudit({
        actor: req.session!.sub,
        role: 'owner',
        action: 'VERIFY_PAYMENT',
        entityType: 'payment',
        entityId: verifiedPayment.id,
        details: `Verified ₹${verifiedPayment.amount}${amountMismatchDetail} (UTR: ${verifiedPayment.utrNumber || 'N/A'}) for ${student.studentName}. Total Paid: ₹${feeSummary.totalFeePaid}, Remaining: ₹${remainingFee}${feeSummary.advanceCredit > 0 ? `, Advance Credit: ₹${feeSummary.advanceCredit}` : ''}`,
      }),
    ]);

    res.json({
      payment: verifiedPayment,
      feeSummary,
      smsBody: smsResult.notification?.messageBody || whatsappBody,
      smsNotification: smsResult.notification,
    });
  } catch (err: any) {
    if (err instanceof PaymentTxError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('POST /api/owner/payments/:id/verify error:', err);
    res.status(500).json({ error: 'Failed to verify payment.' });
  }
});

app.post('/api/owner/payments/:id/reject', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const paymentId = Number(req.params.id);
    const reason = String(req.body?.reason || 'UTR / Transaction could not be matched').trim().slice(0, 250);

    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      return res.status(400).json({ error: 'Invalid payment ID.' });
    }

    const updatedRows = await db
      .update(payments)
      .set({
        status: 'rejected',
        verifiedBy: req.session!.sub,
        verifiedAt: new Date(),
        rejectionReason: reason,
      })
      .where(and(eq(payments.id, paymentId), eq(payments.status, 'pending')))
      .returning();

    if (updatedRows.length === 0) {
      return res.status(409).json({ error: 'Payment has already been processed.' });
    }

    const rejected = updatedRows[0];
    const [student] =
      rejected.studentId != null
        ? await db.select().from(students).where(eq(students.id, rejected.studentId)).limit(1)
        : [undefined];

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'REJECT_PAYMENT',
      entityType: 'payment',
      entityId: rejected.id,
      details: `Rejected ₹${rejected.amount} (UTR: ${rejected.utrNumber || 'N/A'}) for ${student?.studentName || rejected.studentId}. Reason: ${reason}`,
    });

    res.json({ payment: rejected });
  } catch (err: any) {
    console.error('POST /api/owner/payments/:id/reject error:', err);
    res.status(500).json({ error: 'Failed to reject payment.' });
  }
});

// ============================================================================
// ATTENDANCE, ANNOUNCEMENTS, REPORTS, AI VOICE CALLING, AUDIT & BACKUP
// ============================================================================
async function loadAttendanceContext(date: string) {
  const windowStart = shiftIsoDate(date, -14);
  const [dateRecords, recentRecords, allStudents, absenceAudits, recentAlertRows] = await Promise.all([
    db.select().from(attendance).where(eq(attendance.date, date)),
    db
      .select()
      .from(attendance)
      .where(and(gte(attendance.date, windowStart), lte(attendance.date, date))),
    db.select().from(students),
    db
      .select({ entityId: auditLogs.entityId })
      .from(auditLogs)
      .where(eq(auditLogs.action, 'AUTO_ABSENCE_ALERT_SMS')),
    db
      .select()
      .from(notifications)
      .where(eq(notifications.eventType, 'consecutive_absence_alert'))
      .orderBy(desc(notifications.createdAt))
      .limit(15),
  ]);

  const studentById = new Map(allStudents.map((s) => [s.id, s]));
  const activeStudentIds = allStudents.filter((s) => s.status === 'active').map((s) => s.id);
  const allRelevantIds = Array.from(
    new Set([...activeStudentIds, ...dateRecords.map((r) => r.studentId)])
  );

  const alreadyAlertedKeys = new Set(
    absenceAudits.map((row) => row.entityId).filter((v): v is string => Boolean(v))
  );

  const rawStreaks = computeAttendanceStreaksByStudent(
    allRelevantIds,
    recentRecords,
    date,
    CONSECUTIVE_ABSENCE_THRESHOLD
  );

  const streaks: Record<
    number,
    {
      streakDays: number;
      priorStreakDays: number;
      streakDates: string[];
      priorStreakDates: string[];
      triggersAlert: boolean;
      alertedOnDate: boolean;
    }
  > = {};

  for (const id of allRelevantIds) {
    const info = rawStreaks[id];
    streaks[id] = {
      ...info,
      alertedOnDate: alreadyAlertedKeys.has(`${id}:${date}`),
    };
  }

  const recentAlerts = recentAlertRows.map((row) => ({
    ...row,
    studentName: row.studentId ? studentById.get(row.studentId)?.studentName ?? null : null,
  }));

  return {
    dateRecords,
    recentRecords,
    studentById,
    alreadyAlertedKeys,
    streaks,
    recentAlerts,
  };
}

app.get('/api/owner/attendance', requireOwner, async (req, res) => {
  try {
    const date = isValidIsoDate(req.query.date) ? String(req.query.date) : getIstNow().isoDate;
    const context = await loadAttendanceContext(date);
    res.json({
      date,
      records: context.dateRecords,
      streaks: context.streaks,
      recentAlerts: context.recentAlerts,
    });
  } catch (err: any) {
    console.error('GET /api/owner/attendance error:', err);
    res.status(500).json({ error: 'Failed to load attendance.' });
  }
});

app.post('/api/owner/attendance', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const date = isValidIsoDate(req.body?.date) ? String(req.body.date) : getIstNow().isoDate;
    const records = Array.isArray(req.body?.records) ? req.body.records : [];
    if (records.length === 0) {
      return res.status(400).json({ error: 'No attendance records submitted.' });
    }

    const submittedStudentIds: number[] = [];
    for (const item of records) {
      const studentId = Number(item.studentId);
      const status = item.status === 'absent' ? 'absent' : item.status === 'late' ? 'late' : 'present';
      if (!Number.isInteger(studentId) || studentId <= 0) continue;
      submittedStudentIds.push(studentId);
      await db
        .insert(attendance)
        .values({ studentId, date, status, markedBy: req.session!.sub })
        .onConflictDoUpdate({
          target: [attendance.studentId, attendance.date],
          set: { status, markedBy: req.session!.sub },
        });
    }

    const bulkStatus =
      req.body?.bulkStatus === 'present' || req.body?.bulkStatus === 'absent' || req.body?.bulkStatus === 'late'
        ? String(req.body.bulkStatus)
        : null;
    const bulkClass = typeof req.body?.bulkClass === 'string' && req.body.bulkClass.trim()
      ? req.body.bulkClass.trim()
      : null;

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: bulkStatus ? 'BULK_MARK_ATTENDANCE' : 'MARK_ATTENDANCE',
      entityType: 'attendance',
      entityId: date,
      details: bulkStatus
        ? `Bulk marked ${bulkClass && bulkClass !== 'all' ? bulkClass : 'all active classes'} (${submittedStudentIds.length} student(s)) as ${bulkStatus} on ${date}`
        : `Marked attendance for ${submittedStudentIds.length} student(s) on ${date}`,
    });

    const preContext = await loadAttendanceContext(date);
    const candidates = findStudentsTriggeringAbsenceAlert({
      studentIds: Array.from(new Set(submittedStudentIds)),
      records: preContext.recentRecords,
      referenceDate: date,
      alreadyAlertedKeys: preContext.alreadyAlertedKeys,
      threshold: CONSECUTIVE_ABSENCE_THRESHOLD,
    });

    const triggeredAlerts: Array<{
      studentId: number;
      studentCode: string;
      studentName: string;
      className: string;
      parentMobile: string;
      streakDays: number;
      streakDates: string[];
      channel: 'sms';
      status: string;
      messageBody: string;
      notificationId: number | null;
    }> = [];

    if (candidates.length > 0) {
      const settings = await getOrInitSettings();
      const targetStudents = await db
        .select()
        .from(students)
        .where(inArray(students.id, candidates.map((c) => c.studentId)));
      const targetMap = new Map(targetStudents.map((s) => [s.id, s]));

      for (const candidate of candidates) {
        const student = targetMap.get(candidate.studentId);
        if (!student) continue;
        const lang = asLanguage(student.preferredLanguage);
        const smsBody = buildConsecutiveAbsenceSms({
          studentName: student.studentName,
          className: student.className,
          streakDays: candidate.streakDays,
          streakDates: candidate.streakDates,
          instituteName: settings.instituteName,
          contactPhone: settings.contactPhone,
          language: lang,
        });

        const savedNotification = await dispatchNotification({
          studentId: student.id,
          recipientMobile: student.parentMobile,
          channel: 'sms',
          eventType: 'consecutive_absence_alert',
          language: lang,
          messageBody: smsBody,
        });

        await logAudit({
          actor: req.session!.sub,
          role: 'owner',
          action: 'AUTO_ABSENCE_ALERT_SMS',
          entityType: 'attendance',
          entityId: `${student.id}:${date}`,
          details: `Auto-triggered ${candidate.streakDays}-day consecutive absence SMS alert for ${student.studentName} (${student.studentCode}) to ${student.parentMobile} (${candidate.streakDates.join(', ')})`,
        });

        triggeredAlerts.push({
          studentId: student.id,
          studentCode: student.studentCode,
          studentName: student.studentName,
          className: student.className,
          parentMobile: student.parentMobile,
          streakDays: candidate.streakDays,
          streakDates: candidate.streakDates,
          channel: 'sms',
          status: savedNotification?.status || 'provider_not_configured',
          messageBody: smsBody,
          notificationId: savedNotification?.id ?? null,
        });
      }
    }

    const postContext = await loadAttendanceContext(date);
    res.json({
      date,
      records: postContext.dateRecords,
      streaks: postContext.streaks,
      triggeredAlerts,
      recentAlerts: postContext.recentAlerts,
    });
  } catch (err: any) {
    console.error('POST /api/owner/attendance error:', err);
    res.status(500).json({ error: 'Failed to save attendance.' });
  }
});

app.get('/api/owner/announcements', requireOwner, async (_req, res) => {
  try {
    const rows = await db.select().from(announcements).orderBy(desc(announcements.createdAt));
    res.json({ announcements: rows });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to load announcements.' });
  }
});

app.post('/api/owner/announcements', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const message = String(req.body?.message || '').trim();
    const category = ['holiday', 'exam', 'notice', 'fee'].includes(req.body?.category)
      ? req.body.category
      : 'notice';
    const eventDate = isValidIsoDate(req.body?.eventDate) ? req.body.eventDate : null;
    const broadcastSms = Boolean(req.body?.broadcastSms);

    if (!title || !message) {
      return res.status(400).json({ error: 'Announcement title and message are required.' });
    }

    const [created] = await db
      .insert(announcements)
      .values({
        title,
        message,
        category,
        eventDate,
        createdBy: req.session!.sub,
      })
      .returning();

    if (broadcastSms) {
      const activeList = await db.select().from(students).where(eq(students.status, 'active'));
      const seenMobiles = new Set<string>();
      for (const s of activeList) {
        if (seenMobiles.has(s.parentMobile)) continue;
        seenMobiles.add(s.parentMobile);
        await dispatchNotification({
          studentId: s.id,
          recipientMobile: s.parentMobile,
          channel: 'sms',
          eventType: 'coaching_announcement',
          language: s.preferredLanguage,
          messageBody: `${title}: ${message}${eventDate ? ` (${eventDate})` : ''}`,
        });
      }
    }

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'CREATE_ANNOUNCEMENT',
      entityType: 'announcement',
      entityId: created.id,
      details: `Posted ${category} announcement: ${title}`,
    });

    res.status(201).json({ announcement: created });
  } catch (err: any) {
    console.error('POST /api/owner/announcements error:', err);
    res.status(500).json({ error: 'Failed to publish announcement.' });
  }
});

app.delete('/api/owner/announcements/:id', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid ID.' });
    await db.delete(announcements).where(eq(announcements.id, id));
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete announcement.' });
  }
});

app.get('/api/owner/reports/monthly', requireOwner, async (req, res) => {
  try {
    await syncAllActiveStudentsFeeCycles();
    const monthParam = String(req.query.month || '').trim();
    const month = /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : getIstNow().monthKey;

    const enriched = await getEnrichedStudents({ includeDetails: true });
    let totalFeesGenerated = new MoneyDecimal(0);
    let totalFeesCollected = new MoneyDecimal(0);
    let totalRemainingFees = new MoneyDecimal(0);
    let paidStudentsCount = 0;
    let pendingStudentsCount = 0;

    const studentRows = enriched.map((s) => {
      const monthCycles = (s.cycles || []).filter((c) => c.cycleMonth === month);
      const monthGeneratedDec = monthCycles.reduce(
        (acc, c) => acc.plus(c.feeAmount),
        new MoneyDecimal(0)
      );
      const monthCollectedDec = (s.payments || [])
        .filter((p) => p.status === 'verified' && p.paymentDate.startsWith(month))
        .reduce((acc, p) => acc.plus(p.amount), new MoneyDecimal(0));

      totalFeesGenerated = totalFeesGenerated.plus(monthGeneratedDec);
      totalFeesCollected = totalFeesCollected.plus(monthCollectedDec);
      totalRemainingFees = totalRemainingFees.plus(s.feeSummary.remainingFee);

      if (s.feeSummary.remainingFee === 0 && s.feeSummary.totalFeeDue > 0) {
        paidStudentsCount += 1;
      } else if (s.feeSummary.remainingFee > 0) {
        pendingStudentsCount += 1;
      }

      return {
        studentCode: s.studentCode,
        studentName: s.studentName,
        fatherName: s.fatherName,
        className: s.className,
        village: s.village,
        parentMobile: s.parentMobile,
        monthlyFee: s.monthlyFee,
        totalDue: s.feeSummary.totalFeeDue,
        totalPaid: s.feeSummary.totalFeePaid,
        remainingFee: s.feeSummary.remainingFee,
        monthCollected: Number(roundCurrency(monthCollectedDec)),
        status: s.status,
      };
    });

    res.json({
      month,
      totalFeesGenerated: Number(roundCurrency(totalFeesGenerated)),
      totalFeesCollected: Number(roundCurrency(totalFeesCollected)),
      totalRemainingFees: Number(roundCurrency(totalRemainingFees)),
      paidStudentsCount,
      pendingStudentsCount,
      students: studentRows,
    });
  } catch (err: any) {
    console.error('GET /api/owner/reports/monthly error:', err);
    res.status(500).json({ error: 'Failed to generate monthly report.' });
  }
});

app.get('/api/owner/notifications', requireOwner, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: notifications.id,
        studentId: notifications.studentId,
        studentName: students.studentName,
        studentCode: students.studentCode,
        recipientMobile: notifications.recipientMobile,
        channel: notifications.channel,
        eventType: notifications.eventType,
        language: notifications.language,
        messageBody: notifications.messageBody,
        status: notifications.status,
        providerRef: notifications.providerRef,
        dedupeKey: notifications.dedupeKey,
        errorMessage: notifications.errorMessage,
        dltTemplateId: notifications.dltTemplateId,
        retryCount: notifications.retryCount,
        lastAttemptAt: notifications.lastAttemptAt,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .leftJoin(students, eq(notifications.studentId, students.id))
      .orderBy(desc(notifications.createdAt))
      .limit(200);

    const stats = summarizeNotificationStats(rows);
    const gatewayStatus = getSmsGatewayStatus();

    res.json({ notifications: rows, stats, gatewayStatus });
  } catch (err: any) {
    console.error('GET /api/owner/notifications error:', err);
    res.status(500).json({ error: 'Failed to load notification history.' });
  }
});

app.post('/api/owner/ai-calling/run', requireOwner, async (req: AuthedRequest, res) => {
  try {
    await syncAllActiveStudentsFeeCycles();
    const settings = await getOrInitSettings();
    const forceNow = Boolean(req.body?.forceNow);
    const { hour24 } = getIstNow();

    if (!settings.aiCallingEnabled && !forceNow) {
      return res.status(400).json({
        error: 'Automatic AI Voice Calling is currently disabled. Enable it in AI Voice settings first.',
      });
    }

    if (!forceNow && (hour24 < settings.callingStartHour || hour24 >= settings.callingEndHour)) {
      return res.status(400).json({
        error: `Calling restricted to permitted hours (${settings.callingStartHour}:00–${settings.callingEndHour}:00 IST) to respect parents.`,
      });
    }

    const enriched = await getEnrichedStudents({ includeDetails: false });
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentCalls = await db
      .select({ studentId: notifications.studentId })
      .from(notifications)
      .where(and(eq(notifications.channel, 'voice_call'), gte(notifications.createdAt, since24h)));

    const recentlyCalledSet = new Set(recentCalls.map((r) => r.studentId).filter(Boolean));
    const eligible = enriched.filter(
      (s) =>
        s.status === 'active' &&
        s.callConsent &&
        s.feeSummary.remainingFee > 0 &&
        !recentlyCalledSet.has(s.id)
    );

    const results = [];
    for (const s of eligible) {
      const script = buildAiVoiceReminderScript({
        studentName: s.studentName,
        remainingFee: s.feeSummary.remainingFee,
        instituteName: settings.instituteName,
        language: s.preferredLanguage,
      });

      const logged = await dispatchNotification({
        studentId: s.id,
        recipientMobile: s.parentMobile,
        channel: 'voice_call',
        eventType: 'fee_due_voice_reminder',
        language: s.preferredLanguage,
        messageBody: script,
      });

      results.push({
        studentId: s.id,
        studentName: s.studentName,
        mobile: s.parentMobile,
        remainingFee: s.feeSummary.remainingFee,
        language: s.preferredLanguage,
        script,
        status: logged?.status || 'queued',
      });
    }

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'RUN_AI_VOICE_REMINDERS',
      entityType: 'notifications',
      details: `Processed ${results.length} due-fee AI voice reminder call(s) (respecting consent & 24h anti-spam cooldown)`,
    });

    res.json({
      processedCount: results.length,
      skippedRecentlyCalled: recentlyCalledSet.size,
      results,
    });
  } catch (err: any) {
    console.error('POST /api/owner/ai-calling/run error:', err);
    res.status(500).json({ error: 'Failed to run AI voice calling campaign.' });
  }
});

app.post('/api/owner/ai-calling/preview-voice', requireOwner, async (req, res) => {
  try {
    const studentName = String(req.body?.studentName || 'छात्र').trim();
    const remainingFee = Math.max(1, Math.round(Number(req.body?.remainingFee || 500)));
    const language = asLanguage(req.body?.language);
    const settings = await getOrInitSettings();

    const script = buildAiVoiceReminderScript({
      studentName,
      remainingFee,
      instituteName: settings.instituteName,
      language,
    });

    const audio = await synthesizeVoiceReminderWav({ scriptText: script, language });
    res.json({ script, audio });
  } catch (err: any) {
    console.error('POST /api/owner/ai-calling/preview-voice error:', err);
    res.status(502).json({ error: err?.message || 'Could not synthesize AI voice preview.' });
  }
});

app.post('/api/owner/notifications/send', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const studentId = Number(req.body?.studentId);
    const channel = req.body?.channel === 'whatsapp' ? 'whatsapp' : 'sms';
    const customMessage = String(req.body?.message || '').trim();
    const requestedEvent = String(req.body?.eventType || 'remaining_fee_reminder').trim();

    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: 'Valid student is required.' });
    }

    const [enriched] = await getEnrichedStudents({ studentId, includeDetails: true });
    if (!enriched) return res.status(404).json({ error: 'Student not found.' });

    if (channel === 'sms' && (requestedEvent === 'admission_confirmed' || requestedEvent === 'admission_received')) {
      const result = await sendAutomaticAdmissionSms({
        student: enriched,
        stage: requestedEvent === 'admission_received' ? 'received' : 'confirmed',
        allowDuplicate: true,
      });
      if (result.skipped && result.reason === 'NO_CONSENT') {
        return res.status(400).json({ error: 'Parent has opted out of SMS/Call reminders. Update consent first.' });
      }
      return res.status(201).json({ notification: result.notification });
    }

    if (channel === 'sms' && requestedEvent === 'monthly_fee_reminder') {
      if (enriched.feeSummary.remainingFee <= 0) {
        return res.status(400).json({
          error: `${enriched.studentName} has ₹0 remaining fee. Monthly fee reminders are skipped for paid students.`,
        });
      }
      const batch = await runAutomaticMonthlyFeeReminders({
        triggeredBy: req.session!.sub,
        role: 'owner',
        studentId: enriched.id,
        forceResend: true,
      });
      const firstResult = batch.results[0] ?? null;
      let savedNotification = null;
      if (firstResult?.notificationId) {
        const [row] = await db
          .select()
          .from(notifications)
          .where(eq(notifications.id, firstResult.notificationId))
          .limit(1);
        savedNotification = row ?? null;
      }
      return res.status(201).json({
        batch,
        notificationId: firstResult?.notificationId ?? null,
        notification: savedNotification,
        errorMessage: firstResult?.errorMessage ?? null,
      });
    }

    if (channel === 'sms' && requestedEvent === 'payment_verified') {
      const latestVerified = (enriched.payments || []).find((p) => p.status === 'verified');
      if (!latestVerified) {
        return res.status(400).json({
          error: 'No verified payment found for this student. Payment confirmation SMS is only sent for verified payments.',
        });
      }
      const result = await sendAutomaticPaymentConfirmationSms({
        student: enriched,
        payment: latestVerified,
        remainingBalance: enriched.feeSummary.remainingFee,
        allowDuplicate: true,
      });
      return res.status(201).json({ notification: result.notification });
    }

    const eventType =
      requestedEvent === 'consecutive_absence_alert'
        ? 'consecutive_absence_alert'
        : 'remaining_fee_reminder';

    const settings = await getOrInitSettings();
    const messageBody =
      customMessage ||
      `नमस्कार! ${settings.instituteName} से स्मरण पत्र: ${enriched.studentName} की ₹${enriched.feeSummary.remainingFee} फीस बाकी है। कृपया PhonePe QR या कोचिंग कार्यालय में जमा करें। धन्यवाद!`;

    if (channel === 'sms') {
      const result = await sendDeduplicatedSms({
        studentId: enriched.id,
        recipientMobile: enriched.parentMobile,
        consent: enriched.callConsent,
        requireConsent: true,
        eventType,
        language: enriched.preferredLanguage,
        messageBody,
        allowDuplicate: true,
      });
      if (result.skipped && result.reason === 'NO_CONSENT') {
        return res.status(400).json({ error: 'Parent has opted out of SMS reminders.' });
      }
      return res.status(201).json({ notification: result.notification });
    }

    const saved = await dispatchNotification({
      studentId: enriched.id,
      recipientMobile: enriched.parentMobile,
      channel,
      eventType,
      language: enriched.preferredLanguage,
      messageBody,
    });

    res.status(201).json({ notification: saved });
  } catch (err: any) {
    console.error('POST /api/owner/notifications/send error:', err);
    res.status(500).json({ error: 'Failed to send notification.' });
  }
});

app.post('/api/owner/notifications/:id/resend', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const notificationId = Number(req.params.id);
    if (!Number.isInteger(notificationId) || notificationId <= 0) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }

    const result = await resendNotificationById({
      notificationId,
      actor: req.session!.sub,
    });

    if (!result.ok) {
      return res.status(result.statusCode).json({ error: result.error });
    }

    res.json({
      notification: result.notification,
      delivered: result.delivered,
    });
  } catch (err: any) {
    console.error('POST /api/owner/notifications/:id/resend error:', err);
    res.status(500).json({ error: 'Failed to resend SMS notification.' });
  }
});

app.post('/api/owner/notifications/run-monthly-reminders', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const forceResend = Boolean(req.body?.forceResend);
    const summary = await runAutomaticMonthlyFeeReminders({
      triggeredBy: req.session!.sub,
      role: 'owner',
      forceResend,
    });

    res.json(summary);
  } catch (err: any) {
    console.error('POST /api/owner/notifications/run-monthly-reminders error:', err);
    res.status(500).json({ error: 'Failed to run monthly fee reminder SMS batch.' });
  }
});

app.post('/api/owner/notifications/test-sms', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const mobile = normalizeMobile(String(req.body?.mobile || ''));
    if (!isValidIndianMobile(mobile)) {
      return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.' });
    }

    const settings = await getOrInitSettings();
    const messageBody = `Test SMS from ${settings.instituteName}. Your automated Admission & Monthly Fee Reminder SMS gateway is connected and working properly. Contact: ${settings.contactPhone}`;
    const attempt = await deliverSmsViaIndianGateway({
      mobile,
      messageBody,
    });

    const [saved] = await db
      .insert(notifications)
      .values({
        studentId: null,
        recipientMobile: mobile,
        channel: 'sms',
        eventType: 'sms_gateway_test',
        language: 'en',
        messageBody,
        status: attempt.status,
        providerRef: attempt.providerRef,
        errorMessage: attempt.errorMessage,
        retryCount: 0,
        lastAttemptAt: new Date(),
      })
      .returning();

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'TEST_SMS_GATEWAY',
      entityType: 'notification',
      entityId: saved.id,
      details: `Live SMS gateway test to +91 ${mobile}: ${attempt.status}${attempt.errorMessage ? ` (${attempt.errorMessage.slice(0, 120)})` : ''}`,
    });

    res.status(attempt.ok ? 200 : 200).json({
      delivered: attempt.ok,
      notification: saved,
      gatewayStatus: getSmsGatewayStatus(),
    });
  } catch (err: any) {
    console.error('POST /api/owner/notifications/test-sms error:', err);
    res.status(500).json({ error: 'Failed to test SMS delivery.' });
  }
});

app.post('/api/cron/monthly-fee-reminders', async (req, res) => {
  try {
    if (!(process.env.CRON_SECRET || '').trim()) {
      return res.status(503).json({
        error: 'External cron webhook is not configured. Set CRON_SECRET in server environment variables.',
      });
    }
    const authHeader = req.headers.authorization || (req.headers['x-cron-secret'] as string | undefined);
    if (!verifyCronSecretHeader(authHeader)) {
      return res.status(401).json({ error: 'Unauthorized cron request.' });
    }

    const summary = await runAutomaticMonthlyFeeReminders({
      triggeredBy: 'external_cron',
      role: 'system',
      forceResend: false,
    });

    res.json(summary);
  } catch (err: any) {
    console.error('POST /api/cron/monthly-fee-reminders error:', err);
    res.status(500).json({ error: 'Monthly fee reminder cron job failed.' });
  }
});

app.get('/api/owner/audit-logs', requireOwner, async (_req, res) => {
  try {
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(150);
    res.json({ logs: rows });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

app.get('/api/owner/backup', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const [allStudents, allCycles, allAdjustments, allPayments, allAttendance, allAnnouncements, allNotifs, settings] =
      await Promise.all([
        db.select().from(students),
        db.select().from(feeCycles),
        db.select().from(feeAdjustments),
        db.select().from(payments),
        db.select().from(attendance),
        db.select().from(announcements),
        db.select().from(notifications),
        getOrInitSettings(),
      ]);

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'EXPORT_DATABASE_BACKUP',
      entityType: 'backup',
      details: `Exported backup snapshot (${allStudents.length} students, ${allPayments.length} payments)`,
    });

    res.json({
      exportedAt: new Date().toISOString(),
      institute: {
        instituteName: settings.instituteName,
        ownerName: settings.ownerName,
        upiAccountName: settings.upiAccountName,
      },
      students: allStudents,
      feeCycles: allCycles,
      feeAdjustments: allAdjustments,
      payments: allPayments,
      attendance: allAttendance,
      announcements: allAnnouncements,
      notifications: allNotifs,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to export database backup.' });
  }
});

app.put('/api/owner/settings', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const settings = await getOrInitSettings();
    const updated = await db
      .update(ownerSettings)
      .set({
        instituteName: String(req.body?.instituteName ?? settings.instituteName).trim() || settings.instituteName,
        ownerName: String(req.body?.ownerName ?? settings.ownerName).trim() || settings.ownerName,
        contactPhone: String(req.body?.contactPhone ?? settings.contactPhone).trim(),
        contactWhatsapp: String(req.body?.contactWhatsapp ?? settings.contactWhatsapp).trim(),
        contactAddress: String(req.body?.contactAddress ?? settings.contactAddress).trim(),
        upiAccountName: String(req.body?.upiAccountName ?? settings.upiAccountName).trim() || 'GUDDU SIR',
        aiCallingEnabled:
          req.body?.aiCallingEnabled !== undefined ? Boolean(req.body.aiCallingEnabled) : settings.aiCallingEnabled,
        reminderDaysBefore:
          req.body?.reminderDaysBefore !== undefined
            ? Math.max(0, Math.min(15, Number(req.body.reminderDaysBefore)))
            : settings.reminderDaysBefore,
        callingStartHour:
          req.body?.callingStartHour !== undefined
            ? Math.max(7, Math.min(20, Number(req.body.callingStartHour)))
            : settings.callingStartHour,
        callingEndHour:
          req.body?.callingEndHour !== undefined
            ? Math.max(8, Math.min(21, Number(req.body.callingEndHour)))
            : settings.callingEndHour,
        updatedAt: new Date(),
      })
      .where(eq(ownerSettings.id, settings.id))
      .returning();

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'UPDATE_SETTINGS',
      entityType: 'owner_settings',
      entityId: settings.id,
      details: `Updated institute & AI calling settings (AI Calling: ${updated[0].aiCallingEnabled ? 'ON' : 'OFF'})`,
    });

    invalidatePublicConfigCache();

    res.json({
      settings: {
        id: updated[0].id,
        username: updated[0].username,
        credentialsManagedByEnv: Boolean(process.env.OWNER_USERNAME && process.env.OWNER_PASSWORD),
        hasRecoveryCode: Boolean(updated[0].recoveryCodeHash),
        instituteName: updated[0].instituteName,
        ownerName: updated[0].ownerName,
        contactPhone: updated[0].contactPhone,
        contactWhatsapp: updated[0].contactWhatsapp,
        contactAddress: updated[0].contactAddress,
        upiAccountName: updated[0].upiAccountName,
        aiCallingEnabled: updated[0].aiCallingEnabled,
        reminderDaysBefore: updated[0].reminderDaysBefore,
        callingStartHour: updated[0].callingStartHour,
        callingEndHour: updated[0].callingEndHour,
      },
    });
  } catch (err: any) {
    console.error('PUT /api/owner/settings error:', err);
    res.status(500).json({ error: 'Failed to update settings.' });
  }
});

app.put('/api/owner/credentials', requireOwner, async (req: AuthedRequest, res) => {
  try {
    if (process.env.OWNER_USERNAME && process.env.OWNER_PASSWORD) {
      return res.status(400).json({
        error:
          'Owner login credentials are managed via server environment secrets (OWNER_USERNAME and OWNER_PASSWORD). Update them in Settings -> Secrets.',
      });
    }

    const settings = await getOrInitSettings();
    if (!settings.username || !settings.passwordHash) {
      return res.status(400).json({
        error: 'Owner account is not initialized yet. Complete first-run setup first.',
      });
    }

    const validation = validateOwnerCredentialUpdate({
      currentUsername: settings.username,
      currentPassword: String(req.body?.currentPassword || ''),
      newUsername: req.body?.newUsername !== undefined ? String(req.body.newUsername) : settings.username,
      newPassword: String(req.body?.newPassword || ''),
      confirmNewPassword:
        req.body?.confirmNewPassword !== undefined ? String(req.body.confirmNewPassword) : undefined,
      newRecoveryCode: String(req.body?.newRecoveryCode || ''),
    });

    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const { data } = validation;
    const currentPassword = String(req.body?.currentPassword || '');
    if (!verifySecret(currentPassword, settings.passwordHash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const updatePayload: {
      username: string;
      passwordHash?: string;
      recoveryCodeHash?: string;
      updatedAt: Date;
    } = {
      username: data.nextUsername,
      updatedAt: new Date(),
    };

    const changedParts: string[] = [];
    if (data.usernameChanged) {
      changedParts.push(`username (${settings.username} -> ${data.nextUsername})`);
    }
    if (data.passwordChanged) {
      updatePayload.passwordHash = hashSecret(data.newPassword);
      changedParts.push('password');
    }
    if (data.recoveryCodeChanged) {
      updatePayload.recoveryCodeHash = hashSecret(data.newRecoveryCode);
      changedParts.push('recovery PIN');
    }

    await db
      .update(ownerSettings)
      .set(updatePayload)
      .where(eq(ownerSettings.id, settings.id));

    markOwnerCredentialsRotated();

    await logAudit({
      actor: data.nextUsername,
      role: 'owner',
      action: 'OWNER_CREDENTIALS_UPDATED',
      entityType: 'owner_settings',
      entityId: settings.id,
      details: `Updated owner credentials: ${changedParts.join(', ')}`,
    });

    const token = signSessionToken({ role: 'owner', sub: data.nextUsername });
    const messageParts: string[] = [];
    if (data.usernameChanged) messageParts.push(`username updated to ${data.nextUsername}`);
    if (data.passwordChanged) messageParts.push('password updated securely');
    if (data.recoveryCodeChanged) messageParts.push('recovery PIN updated');

    res.json({
      ok: true,
      token,
      username: data.nextUsername,
      updatedFields: {
        username: data.usernameChanged,
        password: data.passwordChanged,
        recoveryCode: data.recoveryCodeChanged,
      },
      message: `Login credentials updated (${messageParts.join(', ')}). Old credentials are no longer valid.`,
    });
  } catch (err: any) {
    console.error('PUT /api/owner/credentials error:', err?.message || 'Unexpected error');
    res.status(500).json({ error: 'Failed to update login credentials.' });
  }
});

// ============================================================================
// DIRECTOR & EXPERT FACULTY DIRECTORY (Student Read-Only + Admin Management)
// ============================================================================
async function ensureDefaultDirectorProfile() {
  const existingDirectors = await db
    .select()
    .from(facultyProfiles)
    .where(eq(facultyProfiles.roleType, 'director'))
    .orderBy(facultyProfiles.id)
    .limit(1);

  if (existingDirectors.length > 0) {
    return existingDirectors[0];
  }

  const settings = await getOrInitSettings();
  const normalizedPhone = normalizeFacultyPhone(settings.contactPhone);
  const safeMobile = /^[6-9]\d{9}$/.test(normalizedPhone) ? normalizedPhone : '9876543210';

  const inserted = await db
    .insert(facultyProfiles)
    .values({
      roleType: 'director',
      fullName: settings.ownerName || 'Siddhant Sir',
      designation: 'Founder & Director',
      subject: 'Mathematics',
      mobileNumber: safeMobile,
      shortIntro:
        'Founder & Director of Siddhant Mathematics Class — committed to strong mathematical foundations, disciplined mentorship, and personal attention for every student.',
      photoUrl: BRAND_LOGO_URL,
      isActive: true,
      displayOrder: 0,
    })
    .returning();

  return inserted[0];
}

// Student / Parent read-only endpoint: returns ONLY active Director & active Teachers
app.get('/api/parent/faculty', requireParent, async (_req: AuthedRequest, res) => {
  try {
    await ensureDefaultDirectorProfile();

    const [activeDirectors, activeTeachers] = await Promise.all([
      db
        .select()
        .from(facultyProfiles)
        .where(and(eq(facultyProfiles.roleType, 'director'), eq(facultyProfiles.isActive, true)))
        .orderBy(facultyProfiles.id)
        .limit(1),
      db
        .select()
        .from(facultyProfiles)
        .where(and(eq(facultyProfiles.roleType, 'teacher'), eq(facultyProfiles.isActive, true)))
        .orderBy(facultyProfiles.displayOrder, facultyProfiles.id),
    ]);

    res.json({
      director: activeDirectors[0] || null,
      teachers: activeTeachers,
    });
  } catch (err: any) {
    console.error('GET /api/parent/faculty error:', err);
    res.status(500).json({ error: 'Failed to load director and faculty directory.' });
  }
});

// Admin-only: view Director & all Teachers (active & inactive)
app.get('/api/owner/faculty', requireOwner, async (_req: AuthedRequest, res) => {
  try {
    const director = await ensureDefaultDirectorProfile();
    const teachers = await db
      .select()
      .from(facultyProfiles)
      .where(eq(facultyProfiles.roleType, 'teacher'))
      .orderBy(facultyProfiles.displayOrder, facultyProfiles.id);

    res.json({
      director,
      teachers,
    });
  } catch (err: any) {
    console.error('GET /api/owner/faculty error:', err);
    res.status(500).json({ error: 'Failed to load faculty management directory.' });
  }
});

// Admin-only: add or update Director profile
app.put('/api/owner/faculty/director', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const validation = validateDirectorInput({
      fullName: req.body?.fullName,
      designation: req.body?.designation,
      mobileNumber: req.body?.mobileNumber,
      shortIntro: req.body?.shortIntro,
      photoUrl: req.body?.photoUrl,
      isActive: req.body?.isActive,
    });

    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const existing = await ensureDefaultDirectorProfile();
    const updated = await db
      .update(facultyProfiles)
      .set({
        fullName: validation.data.fullName,
        designation: validation.data.designation,
        mobileNumber: validation.data.mobileNumber,
        shortIntro: validation.data.shortIntro,
        photoUrl: validation.data.photoUrl,
        isActive: validation.data.isActive,
        updatedAt: new Date(),
      })
      .where(and(eq(facultyProfiles.id, existing.id), eq(facultyProfiles.roleType, 'director')))
      .returning();

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'UPDATE_DIRECTOR_PROFILE',
      entityType: 'faculty_profiles',
      entityId: updated[0].id,
      details: `Updated Director profile: ${updated[0].fullName} (${updated[0].designation}) · Active: ${updated[0].isActive}`,
    });

    res.json({ director: updated[0] });
  } catch (err: any) {
    console.error('PUT /api/owner/faculty/director error:', err);
    res.status(500).json({ error: 'Failed to save Director profile.' });
  }
});

// Admin-only: add unlimited new Teacher profile
app.post('/api/owner/faculty/teachers', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const validation = validateTeacherInput({
      fullName: req.body?.fullName,
      designation: req.body?.designation,
      subject: req.body?.subject,
      mobileNumber: req.body?.mobileNumber,
      photoUrl: req.body?.photoUrl,
      isActive: req.body?.isActive,
      displayOrder: req.body?.displayOrder,
    });

    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const inserted = await db
      .insert(facultyProfiles)
      .values({
        roleType: 'teacher',
        fullName: validation.data.fullName,
        designation: validation.data.designation,
        subject: validation.data.subject,
        mobileNumber: validation.data.mobileNumber,
        photoUrl: validation.data.photoUrl,
        isActive: validation.data.isActive,
        displayOrder: validation.data.displayOrder,
      })
      .returning();

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'ADD_TEACHER_PROFILE',
      entityType: 'faculty_profiles',
      entityId: inserted[0].id,
      details: `Added teacher ${inserted[0].fullName} (${inserted[0].designation} · ${inserted[0].subject})`,
    });

    res.status(201).json({ teacher: inserted[0] });
  } catch (err: any) {
    console.error('POST /api/owner/faculty/teachers error:', err);
    res.status(500).json({ error: 'Failed to add teacher profile.' });
  }
});

// Admin-only: update existing Teacher profile
app.put('/api/owner/faculty/teachers/:id', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const teacherId = Number(req.params.id);
    if (!Number.isInteger(teacherId) || teacherId <= 0) {
      return res.status(400).json({ error: 'Invalid teacher ID.' });
    }

    const validation = validateTeacherInput({
      fullName: req.body?.fullName,
      designation: req.body?.designation,
      subject: req.body?.subject,
      mobileNumber: req.body?.mobileNumber,
      photoUrl: req.body?.photoUrl,
      isActive: req.body?.isActive,
      displayOrder: req.body?.displayOrder,
    });

    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const updated = await db
      .update(facultyProfiles)
      .set({
        fullName: validation.data.fullName,
        designation: validation.data.designation,
        subject: validation.data.subject,
        mobileNumber: validation.data.mobileNumber,
        photoUrl: validation.data.photoUrl,
        isActive: validation.data.isActive,
        displayOrder: validation.data.displayOrder,
        updatedAt: new Date(),
      })
      .where(and(eq(facultyProfiles.id, teacherId), eq(facultyProfiles.roleType, 'teacher')))
      .returning();

    if (updated.length === 0) {
      return res.status(404).json({ error: 'Teacher profile not found.' });
    }

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'UPDATE_TEACHER_PROFILE',
      entityType: 'faculty_profiles',
      entityId: teacherId,
      details: `Updated teacher ${updated[0].fullName} (${updated[0].designation} · ${updated[0].subject})`,
    });

    res.json({ teacher: updated[0] });
  } catch (err: any) {
    console.error('PUT /api/owner/faculty/teachers/:id error:', err);
    res.status(500).json({ error: 'Failed to update teacher profile.' });
  }
});

// Admin-only: activate or deactivate Teacher profile
app.put('/api/owner/faculty/teachers/:id/status', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const teacherId = Number(req.params.id);
    if (!Number.isInteger(teacherId) || teacherId <= 0) {
      return res.status(400).json({ error: 'Invalid teacher ID.' });
    }
    if (typeof req.body?.isActive !== 'boolean') {
      return res.status(400).json({ error: 'isActive boolean value is required.' });
    }

    const updated = await db
      .update(facultyProfiles)
      .set({
        isActive: req.body.isActive,
        updatedAt: new Date(),
      })
      .where(and(eq(facultyProfiles.id, teacherId), eq(facultyProfiles.roleType, 'teacher')))
      .returning();

    if (updated.length === 0) {
      return res.status(404).json({ error: 'Teacher profile not found.' });
    }

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'TOGGLE_TEACHER_STATUS',
      entityType: 'faculty_profiles',
      entityId: teacherId,
      details: `${updated[0].isActive ? 'Activated' : 'Deactivated'} teacher ${updated[0].fullName}`,
    });

    res.json({ teacher: updated[0] });
  } catch (err: any) {
    console.error('PUT /api/owner/faculty/teachers/:id/status error:', err);
    res.status(500).json({ error: 'Failed to update teacher status.' });
  }
});

// Admin-only: permanently delete Teacher profile
app.delete('/api/owner/faculty/teachers/:id', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const teacherId = Number(req.params.id);
    if (!Number.isInteger(teacherId) || teacherId <= 0) {
      return res.status(400).json({ error: 'Invalid teacher ID.' });
    }

    const deleted = await db
      .delete(facultyProfiles)
      .where(and(eq(facultyProfiles.id, teacherId), eq(facultyProfiles.roleType, 'teacher')))
      .returning();

    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Teacher profile not found.' });
    }

    await logAudit({
      actor: req.session!.sub,
      role: 'owner',
      action: 'DELETE_TEACHER_PROFILE',
      entityType: 'faculty_profiles',
      entityId: teacherId,
      details: `Deleted teacher profile: ${deleted[0].fullName} (${deleted[0].subject || 'General'})`,
    });

    res.json({ ok: true, deletedId: teacherId });
  } catch (err: any) {
    console.error('DELETE /api/owner/faculty/teachers/:id error:', err);
    res.status(500).json({ error: 'Failed to delete teacher profile.' });
  }
});

// ============================================================================
// 10GB CLOUD STORAGE MANAGEMENT (Atomic Backend Quota Enforcement + Firebase)
// ============================================================================
app.get('/api/owner/storage/summary', requireOwner, async (_req: AuthedRequest, res) => {
  try {
    const data = await getCloudStorageSummaryAndFiles();
    res.json(data);
  } catch (err: any) {
    console.error('GET /api/owner/storage/summary error:', err);
    res.status(500).json({ error: 'Failed to load cloud storage summary.' });
  }
});

app.post('/api/owner/storage/reserve', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const {
      fileName,
      mimeType,
      sizeBytes,
      uploadedByUid,
      uploadedByEmail,
      uploadedByName,
      visibility,
    } = req.body || {};

    const numericSize = Number(sizeBytes);
    const reservation = await reserveCloudStorageSlotTx({
      fileName: String(fileName || ''),
      mimeType: String(mimeType || ''),
      sizeBytes: numericSize,
      uploadedByUid: String(uploadedByUid || req.session?.sub || 'owner'),
      uploadedByEmail: String(uploadedByEmail || req.session?.sub || 'owner@local'),
      uploadedByName: String(uploadedByName || req.session?.sub || 'Admin'),
      uploadedByRole: req.session?.role || 'owner',
      visibility: visibility === 'authorized' ? 'authorized' : 'private',
    });

    res.status(201).json(reservation);
  } catch (err: any) {
    if (err instanceof CloudStorageError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('POST /api/owner/storage/reserve error:', err);
    res.status(500).json({ error: 'Failed to validate cloud storage quota.' });
  }
});

app.post('/api/owner/storage/files/:fileId/commit', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const fileId = String(req.params.fileId || '').trim();
    const { downloadUrl, actualSizeBytes, firestoreSynced } = req.body || {};
    const result = await commitCloudStorageUploadTx({
      fileId,
      downloadUrl: String(downloadUrl || ''),
      actualSizeBytes: actualSizeBytes !== undefined ? Number(actualSizeBytes) : undefined,
      firestoreSynced: Boolean(firestoreSynced),
      actor: req.session?.sub || 'owner',
    });
    res.json(result);
  } catch (err: any) {
    if (err instanceof CloudStorageError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('POST /api/owner/storage/files/:fileId/commit error:', err);
    res.status(500).json({ error: 'Failed to commit uploaded file metadata.' });
  }
});

app.post('/api/owner/storage/files/:fileId/abort', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const fileId = String(req.params.fileId || '').trim();
    const result = await abortCloudStorageReservationTx({ fileId });
    res.json(result);
  } catch (err: any) {
    console.error('POST /api/owner/storage/files/:fileId/abort error:', err);
    res.status(500).json({ error: 'Failed to release storage reservation.' });
  }
});

app.delete('/api/owner/storage/files/:fileId', requireOwner, async (req: AuthedRequest, res) => {
  try {
    const fileId = String(req.params.fileId || '').trim();
    const result = await deleteCloudStorageFileTx({
      fileId,
      actor: req.session?.sub || 'owner',
    });
    res.json(result);
  } catch (err: any) {
    if (err instanceof CloudStorageError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('DELETE /api/owner/storage/files/:fileId error:', err);
    res.status(500).json({ error: 'Failed to delete cloud file.' });
  }
});

// ============================================================================
// DIRECT ANDROID RELEASE PACKAGE DOWNLOADS
// ============================================================================
function resolveDownloadArtifact(fileName: string): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'dist', fileName),
    path.resolve(process.cwd(), 'android', 'dist', fileName),
    path.resolve(process.cwd(), fileName),
    path.resolve(process.cwd(), 'public', 'downloads', fileName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

app.get(
  [
    '/SiddhantMathematicsClass.zip',
    '/api/download/SiddhantMathematicsClass.zip',
    '/downloads/SiddhantMathematicsClass.zip',
  ],
  (_req, res) => {
    const filePath = resolveDownloadArtifact('SiddhantMathematicsClass.zip');
    if (!filePath) {
      return res.status(404).json({ error: 'SiddhantMathematicsClass.zip is not available yet.' });
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="SiddhantMathematicsClass.zip"');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(filePath);
  }
);

app.get(
  ['/api/download/SiddhantMathematicsClass.apk', '/downloads/SiddhantMathematicsClass.apk'],
  (_req, res) => {
    const filePath = resolveDownloadArtifact('SiddhantMathematicsClass.apk');
    if (!filePath) {
      return res.status(404).json({ error: 'SiddhantMathematicsClass.apk is not available yet.' });
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="SiddhantMathematicsClass.apk"');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(filePath);
  }
);

// ============================================================================
// HEALTH CHECK & VITE DEV MIDDLEWARE / PRODUCTION STATIC HOSTING
// ============================================================================
app.get(['/healthz', '/api/health'], (_req, res) => {
  res.status(200).json({ ok: true });
});

async function startServer() {
  const PORT = Number(process.env.PORT || 3000);
  const distDir = path.resolve(process.cwd(), 'dist');
  const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));
  const isProd =
    process.env.NODE_ENV === 'production' || (Boolean(process.env.K_SERVICE) && hasBuiltDist);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
        etag: true,
      })
    );
    app.use(
      express.static(distDir, {
        maxAge: '1h',
        etag: true,
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Coaching Management server listening on http://0.0.0.0:${PORT}`);
    startMonthlyFeeReminderScheduler();
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
