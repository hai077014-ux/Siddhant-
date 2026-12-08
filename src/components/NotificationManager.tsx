import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Edit3,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  NotificationDashboardStats,
  NotificationItem,
  SmsGatewayStatus,
  StudentWithSummary,
} from '../types';
import { apiRequest } from '../utils/api';

interface NotificationManagerProps {
  token: string;
  students: StudentWithSummary[];
  notifications: NotificationItem[];
  stats: NotificationDashboardStats | null;
  gatewayStatus: SmsGatewayStatus | null;
  onRefreshNotifications: () => Promise<void>;
  onStudentUpdated: () => Promise<void>;
  onFlash: (type: 'success' | 'error', text: string) => void;
}

type LogFilter = 'all' | 'failed' | 'sent' | 'admission' | 'monthly_fee' | 'payment';

function formatEventLabel(eventType: string): string {
  switch (eventType) {
    case 'admission_confirmed':
    case 'new_admission':
      return 'Admission Confirmed';
    case 'admission_received':
      return 'Admission Application Received';
    case 'monthly_fee_reminder':
      return 'Monthly Fee Reminder';
    case 'payment_verified':
      return 'Payment Confirmation (Full)';
    case 'partial_payment_verified':
      return 'Payment Confirmation (Partial)';
    case 'remaining_fee_reminder':
      return 'Manual Fee Reminder';
    case 'fee_due_voice_reminder':
      return 'AI Voice Fee Reminder';
    case 'consecutive_absence_alert':
      return '3-Day Absence Alert';
    case 'fee_amount_changed':
      return 'Monthly Fee Updated';
    case 'sms_gateway_test':
      return 'Live SMS Gateway Test';
    default:
      return eventType
        .split('_')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
  }
}

export function NotificationManager({
  token,
  students,
  notifications,
  stats,
  gatewayStatus,
  onRefreshNotifications,
  onStudentUpdated,
  onFlash,
}: NotificationManagerProps) {
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [editingMobile, setEditingMobile] = useState(false);
  const [mobileDraft, setMobileDraft] = useState('');
  const [consentDraft, setConsentDraft] = useState(true);
  const [savingMobile, setSavingMobile] = useState(false);

  const [runningMonthly, setRunningMonthly] = useState(false);
  const [monthlyBatchReport, setMonthlyBatchReport] = useState<{
    monthKey: string;
    eligibleCount: number;
    sentCount: number;
    failedCount: number;
    skippedPaidCount: number;
    skippedDuplicateCount: number;
    skippedNoConsentCount: number;
  } | null>(null);

  const [manualBusy, setManualBusy] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<number | null>(null);
  const [testMobile, setTestMobile] = useState('');
  const [testingSms, setTestingSms] = useState(false);
  const [filter, setFilter] = useState<LogFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'active'),
    [students]
  );

  const selectedStudent = useMemo(() => {
    if (!selectedStudentId) return activeStudents[0] || null;
    return students.find((s) => String(s.id) === selectedStudentId) || activeStudents[0] || null;
  }, [students, activeStudents, selectedStudentId]);

  const computedStats: NotificationDashboardStats = useMemo(() => {
    if (stats) return stats;
    const smsRows = notifications.filter((n) => n.channel === 'sms');
    return {
      totalSms: smsRows.length,
      deliveredSms: smsRows.filter((n) => n.status === 'sent' || n.status === 'delivered').length,
      failedSms: smsRows.filter((n) => n.status === 'failed' || n.status === 'provider_not_configured').length,
      admissionSms: smsRows.filter((n) => n.eventType.startsWith('admission') || n.eventType === 'new_admission').length,
      monthlyFeeSms: smsRows.filter((n) => n.eventType === 'monthly_fee_reminder' || n.eventType === 'remaining_fee_reminder').length,
      paymentConfirmationSms: smsRows.filter((n) => n.eventType === 'payment_verified' || n.eventType === 'partial_payment_verified').length,
    };
  }, [notifications, stats]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notifications.filter((n) => {
      if (filter === 'failed' && n.status !== 'failed' && n.status !== 'provider_not_configured') return false;
      if (filter === 'sent' && n.status !== 'sent' && n.status !== 'delivered') return false;
      if (filter === 'admission' && !n.eventType.startsWith('admission') && n.eventType !== 'new_admission') return false;
      if (
        filter === 'monthly_fee' &&
        n.eventType !== 'monthly_fee_reminder' &&
        n.eventType !== 'remaining_fee_reminder'
      ) {
        return false;
      }
      if (
        filter === 'payment' &&
        n.eventType !== 'payment_verified' &&
        n.eventType !== 'partial_payment_verified'
      ) {
        return false;
      }

      if (!q) return true;
      return (
        (n.studentName || '').toLowerCase().includes(q) ||
        (n.studentCode || '').toLowerCase().includes(q) ||
        n.recipientMobile.includes(q) ||
        n.messageBody.toLowerCase().includes(q) ||
        (n.errorMessage || '').toLowerCase().includes(q)
      );
    });
  }, [notifications, filter, searchQuery]);

  function startEditMobile(student: StudentWithSummary) {
    setSelectedStudentId(String(student.id));
    setMobileDraft(student.parentMobile);
    setConsentDraft(student.callConsent);
    setEditingMobile(true);
  }

  async function handleSaveMobile() {
    if (!selectedStudent || savingMobile) return;
    const digits = mobileDraft.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      onFlash('error', 'Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.');
      return;
    }

    setSavingMobile(true);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/owner/students/${selectedStudent.id}/mobile`,
        {
          method: 'PATCH',
          token,
          body: { parentMobile: digits, callConsent: consentDraft },
        }
      );
      setEditingMobile(false);
      onFlash('success', res.message || 'Parent mobile number updated.');
      await onStudentUpdated();
    } catch (err: any) {
      onFlash('error', err?.message || 'Failed to update parent mobile number.');
    } finally {
      setSavingMobile(false);
    }
  }

  async function handleRunMonthlyReminders(forceResend = false) {
    if (runningMonthly) return;
    setRunningMonthly(true);
    try {
      const res = await apiRequest<{
        monthKey: string;
        eligibleCount: number;
        sentCount: number;
        failedCount: number;
        skippedPaidCount: number;
        skippedDuplicateCount: number;
        skippedNoConsentCount: number;
      }>('/api/owner/notifications/run-monthly-reminders', {
        method: 'POST',
        token,
        body: { forceResend },
      });
      setMonthlyBatchReport(res);
      await onRefreshNotifications();
      if (res.eligibleCount === 0) {
        onFlash('success', `Monthly check (${res.monthKey}): All active students have ₹0 remaining fee.`);
      } else if (res.sentCount > 0) {
        onFlash(
          'success',
          `Monthly fee SMS (${res.monthKey}): ${res.sentCount} delivered, ${res.failedCount} failed, ${res.skippedPaidCount} paid skipped.`
        );
      } else if (res.failedCount > 0) {
        onFlash(
          'error',
          `Monthly fee SMS (${res.monthKey}): ${res.failedCount} failed (check SMS gateway configuration or failure reason below).`
        );
      } else {
        onFlash(
          'success',
          `Monthly fee SMS (${res.monthKey}): ${res.skippedDuplicateCount} already processed this month, ${res.skippedPaidCount} paid skipped.`
        );
      }
    } catch (err: any) {
      onFlash('error', err?.message || 'Could not run monthly fee reminders.');
    } finally {
      setRunningMonthly(false);
    }
  }

  async function handleSendManualSms(eventType: 'admission_confirmed' | 'monthly_fee_reminder' | 'payment_verified') {
    if (!selectedStudent || manualBusy) return;
    setManualBusy(eventType);
    try {
      const res = await apiRequest<{
        notification?: NotificationItem | null;
        errorMessage?: string | null;
        batch?: { sentCount: number; failedCount: number; results?: Array<{ errorMessage?: string | null }> };
      }>('/api/owner/notifications/send', {
        method: 'POST',
        token,
        body: {
          studentId: selectedStudent.id,
          channel: 'sms',
          eventType,
        },
      });
      await onRefreshNotifications();

      const delivered =
        res.notification?.status === 'sent' ||
        res.notification?.status === 'delivered' ||
        (res.batch && res.batch.sentCount > 0);
      if (delivered) {
        onFlash('success', `${formatEventLabel(eventType)} SMS delivered to +91 ${selectedStudent.parentMobile}.`);
      } else {
        const reason =
          res.notification?.errorMessage ||
          res.errorMessage ||
          res.batch?.results?.[0]?.errorMessage ||
          'SMS logged as Failed because SMS gateway credentials are not configured on the server.';
        onFlash('error', reason);
      }
    } catch (err: any) {
      onFlash('error', err?.message || 'Failed to send SMS.');
    } finally {
      setManualBusy(null);
    }
  }

  async function handleTestSmsGateway() {
    const digits = testMobile.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      onFlash('error', 'Enter a valid 10-digit Indian mobile number to test SMS delivery.');
      return;
    }
    setTestingSms(true);
    try {
      const res = await apiRequest<{
        delivered: boolean;
        notification: NotificationItem;
      }>('/api/owner/notifications/test-sms', {
        method: 'POST',
        token,
        body: { mobile: digits },
      });
      await onRefreshNotifications();
      if (res.delivered) {
        onFlash(
          'success',
          `Live test SMS accepted by provider for +91 ${digits} (Ref: ${res.notification.providerRef || 'OK'}).`
        );
      } else {
        onFlash(
          'error',
          res.notification.errorMessage || 'Test SMS failed. Check SMS gateway credentials in Settings → Secrets.'
        );
      }
    } catch (err: any) {
      onFlash('error', err?.message || 'Failed to send test SMS.');
    } finally {
      setTestingSms(false);
    }
  }

  async function handleResend(notificationId: number) {
    if (resendingId !== null) return;
    setResendingId(notificationId);
    try {
      const res = await apiRequest<{ notification: NotificationItem; delivered: boolean }>(
        `/api/owner/notifications/${notificationId}/resend`,
        {
          method: 'POST',
          token,
        }
      );
      await onRefreshNotifications();
      if (res.delivered) {
        onFlash('success', `SMS successfully delivered to +91 ${res.notification.recipientMobile}.`);
      } else {
        onFlash(
          'error',
          res.notification.errorMessage || 'Resend failed. Check SMS gateway credentials or mobile number.'
        );
      }
    } catch (err: any) {
      onFlash('error', err?.message || 'Resend request failed.');
    } finally {
      setResendingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Automatic SMS System Header & Honest Gateway Status */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Automatic SMS & Fee Notification Center
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Automatically dispatches SMS on new admissions, on the 1st of every month for pending fees, and immediately after verified payments.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onRefreshNotifications()}
              className="min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Refresh Logs</span>
            </button>
            <button
              type="button"
              disabled={runningMonthly}
              onClick={() => handleRunMonthlyReminders(false)}
              className="min-h-11 px-4 py-2.5 rounded-xl bg-indigo-900 dark:bg-indigo-600 hover:bg-indigo-800 dark:hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <CalendarClock className="w-4 h-4" />
              <span>{runningMonthly ? 'Running Monthly Batch...' : 'Run 1st-of-Month Fee SMS'}</span>
            </button>
          </div>
        </div>

        {/* Gateway & Scheduler Readiness Strip */}
        <div
          data-testid="sms-gateway-status-banner"
          className={`rounded-xl p-4 border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
            gatewayStatus?.configured
              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900'
              : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900'
          }`}
        >
          <div className="flex items-start gap-3">
            {gatewayStatus?.configured ? (
              <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 text-xs sm:text-sm">
              <p className="font-bold text-slate-900 dark:text-white">
                {gatewayStatus?.configured
                  ? `SMS Gateway Connected: ${gatewayStatus.providerLabel || gatewayStatus.providerHost} (Sender: ${gatewayStatus.senderId})`
                  : 'SMS Gateway Credentials Not Configured Yet'}
              </p>
              <p className="text-slate-700 dark:text-slate-300 text-xs leading-relaxed">
                {gatewayStatus?.configured
                  ? `Host: ${gatewayStatus.providerHost} · DLT Compliance: ${gatewayStatus.dltConfigured ? 'Configured' : 'Optional/Quick Route'} · 1st-of-Month Auto-Scheduler: ${gatewayStatus.monthlySchedulerActive ? 'Running' : 'Standby'} (${gatewayStatus.currentIstDate} IST)`
                  : gatewayStatus?.configError ||
                    'Add FAST2SMS_API_KEY, MSG91_AUTH_KEY, TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM_NUMBER, or SMS_PROVIDER_URL + SMS_PROVIDER_API_KEY in Settings → Secrets to deliver live carrier SMS.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="tel"
              inputMode="numeric"
              maxLength={10}
              aria-label="Test mobile number for live SMS check"
              value={testMobile}
              onChange={(e) => setTestMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="Test 10-digit mobile"
              className="w-44 min-h-10 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num text-slate-900 dark:text-white"
            />
            <button
              type="button"
              disabled={testingSms || testMobile.length !== 10}
              onClick={handleTestSmsGateway}
              className="min-h-10 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{testingSms ? 'Testing...' : 'Send Test SMS'}</span>
            </button>
          </div>
        </div>

        {monthlyBatchReport && (
          <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 p-4 text-xs sm:text-sm space-y-1.5">
            <p className="font-bold text-indigo-950 dark:text-indigo-200">
              Monthly Fee Reminder Run Summary ({monthlyBatchReport.monthKey})
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-slate-700 dark:text-slate-300 font-mono-num">
              <span>Due Students: <strong>{monthlyBatchReport.eligibleCount}</strong></span>
              <span className="text-emerald-700 dark:text-emerald-400">Delivered: <strong>{monthlyBatchReport.sentCount}</strong></span>
              <span className="text-red-700 dark:text-red-400">Failed: <strong>{monthlyBatchReport.failedCount}</strong></span>
              <span>Paid Skipped: <strong>{monthlyBatchReport.skippedPaidCount}</strong></span>
              <span>Duplicates Skipped: <strong>{monthlyBatchReport.skippedDuplicateCount}</strong></span>
              <span>Opted-Out Skipped: <strong>{monthlyBatchReport.skippedNoConsentCount}</strong></span>
            </div>
          </div>
        )}

        {/* 6 KPI Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Total SMS
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white mt-1">
              {computedStats.totalSms}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              Delivered
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-emerald-800 dark:text-emerald-300 mt-1">
              {computedStats.deliveredSms}
            </p>
          </div>
          <div className="rounded-xl border border-red-200/80 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-red-700 dark:text-red-400">
              Failed
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-red-700 dark:text-red-300 mt-1">
              {computedStats.failedSms}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Admissions
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-indigo-800 dark:text-indigo-300 mt-1">
              {computedStats.admissionSms}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Fee Reminders
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-amber-700 dark:text-amber-300 mt-1">
              {computedStats.monthlyFeeSms}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Payments
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-teal-700 dark:text-teal-300 mt-1">
              {computedStats.paymentConfirmationSms}
            </p>
          </div>
        </div>
      </div>

      {/* Parent Mobile Number Management & Manual SMS Dispatch */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              Parent Mobile Verification & Manual SMS Actions
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Fix an incorrect parent mobile number or send an individual Admission, Monthly Fee Reminder, or Payment Confirmation SMS.
            </p>
          </div>
        </div>

        {students.length === 0 ? (
          <p className="text-sm text-slate-500">No students enrolled yet.</p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-5 space-y-3">
              <label htmlFor="sms-student-select" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Select Student
              </label>
              <select
                id="sms-student-select"
                value={selectedStudent ? String(selectedStudent.id) : ''}
                onChange={(e) => {
                  setSelectedStudentId(e.target.value);
                  setEditingMobile(false);
                }}
                className="w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              >
                {students.map((s) => {
                  const formattedClass = s.className.toLowerCase().startsWith('class')
                    ? s.className
                    : `Class ${s.className}`;
                  return (
                    <option key={s.id} value={String(s.id)}>
                      {s.studentName} ({s.studentCode}) — {formattedClass} · ₹{s.feeSummary.remainingFee.toLocaleString('en-IN')} due
                    </option>
                  );
                })}
              </select>

              {selectedStudent && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                      <Phone className="w-3.5 h-3.5 text-indigo-700 dark:text-indigo-400" />
                      <span className="font-mono-num">+91 {selectedStudent.parentMobile}</span>
                    </div>
                    {!editingMobile && (
                      <button
                        type="button"
                        onClick={() => startEditMobile(selectedStudent)}
                        className="text-indigo-700 dark:text-indigo-400 font-bold inline-flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit Mobile</span>
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600 dark:text-slate-400">
                    <span>
                      Remaining Fee:{' '}
                      <strong className="font-mono-num text-slate-900 dark:text-white">
                        ₹{selectedStudent.feeSummary.remainingFee.toLocaleString('en-IN')}
                      </strong>
                    </span>
                    <span>
                      SMS Consent:{' '}
                      <strong className={selectedStudent.callConsent ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                        {selectedStudent.callConsent ? 'Enabled' : 'Opted Out'}
                      </strong>
                    </span>
                  </div>

                  {editingMobile && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div>
                        <label htmlFor="edit-parent-mobile" className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Corrected 10-Digit Parent Mobile Number
                        </label>
                        <input
                          id="edit-parent-mobile"
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={mobileDraft}
                          onChange={(e) => setMobileDraft(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          placeholder="e.g. 9876543210"
                          className="w-full min-h-11 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono-num text-slate-900 dark:text-white"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={consentDraft}
                          onChange={(e) => setConsentDraft(e.target.checked)}
                          className="w-4 h-4 accent-indigo-700"
                        />
                        <span>Parent consents to automatic SMS & fee reminders</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingMobile}
                          onClick={handleSaveMobile}
                          className="min-h-10 px-3.5 py-2 rounded-lg bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          {savingMobile ? 'Saving...' : 'Save Mobile'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingMobile(false)}
                          className="min-h-10 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-3">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Send On-Demand Notification (Uses Live Database Details)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  disabled={!selectedStudent || manualBusy !== null}
                  onClick={() => handleSendManualSms('admission_confirmed')}
                  className="min-h-11 px-3.5 py-2.5 rounded-xl border border-indigo-300 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/60 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{manualBusy === 'admission_confirmed' ? 'Sending...' : 'Admission SMS'}</span>
                </button>
                <button
                  type="button"
                  disabled={!selectedStudent || manualBusy !== null || selectedStudent.feeSummary.remainingFee <= 0}
                  onClick={() => handleSendManualSms('monthly_fee_reminder')}
                  className="min-h-11 px-3.5 py-2.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-amber-100/70 dark:hover:bg-amber-950/60 disabled:opacity-50 cursor-pointer"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>{manualBusy === 'monthly_fee_reminder' ? 'Sending...' : 'Fee Reminder SMS'}</span>
                </button>
                <button
                  type="button"
                  disabled={!selectedStudent || manualBusy !== null}
                  onClick={() => handleSendManualSms('payment_verified')}
                  className="min-h-11 px-3.5 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/60 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{manualBusy === 'payment_verified' ? 'Sending...' : 'Latest Receipt SMS'}</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Fee Reminder SMS is automatically disabled when a student has ₹0 remaining fee. Payment Confirmation SMS is strictly limited to verified payments.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Filterable SMS & Notification Delivery Log */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-indigo-700 dark:text-indigo-400" />
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              SMS & Notification Delivery History
            </h3>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student, mobile, message..."
              className="w-full min-h-10 pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['all', `All (${notifications.length})`],
              ['failed', `Failed (${computedStats.failedSms})`],
              ['sent', `Delivered (${computedStats.deliveredSms})`],
              ['admission', 'Admissions'],
              ['monthly_fee', 'Fee Reminders'],
              ['payment', 'Payment Confirmations'],
            ] as Array<[LogFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filter === key
                  ? 'bg-indigo-900 dark:bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredLogs.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            No notification records match this filter.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredLogs.map((n) => {
              const isDelivered = n.status === 'sent' || n.status === 'delivered';
              const isFailed = n.status === 'failed' || n.status === 'provider_not_configured';
              const matchingStudent = n.studentId
                ? students.find((s) => s.id === n.studentId) || null
                : null;

              return (
                <div key={n.id} className="py-4 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                      <span className="font-extrabold uppercase tracking-wide text-indigo-800 dark:text-indigo-300">
                        {n.channel.replace('_', ' ')}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">|</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {formatEventLabel(n.eventType)}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">|</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {n.studentName ? `${n.studentName}${n.studentCode ? ` (${n.studentCode})` : ''}` : 'General'}
                      </span>
                      <span className="font-mono-num text-slate-600 dark:text-slate-400">
                        +91 {n.recipientMobile}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 font-bold ${
                          isDelivered
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isFailed
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {isDelivered ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : isFailed ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isDelivered ? 'Delivered' : isFailed ? 'Failed' : 'Pending / Logged'}
                        </span>
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                        {new Date(n.lastAttemptAt || n.createdAt).toLocaleString('en-IN')}
                      </span>
                      {typeof n.retryCount === 'number' && n.retryCount > 0 && (
                        <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                          (Retries: {n.retryCount})
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-line bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800/80 rounded-xl p-3 leading-relaxed">
                    {n.messageBody}
                  </p>

                  {isFailed && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                      <p className="text-xs text-red-700 dark:text-red-400 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{n.errorMessage || 'SMS delivery failed.'}</span>
                      </p>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {matchingStudent && (
                          <button
                            type="button"
                            onClick={() => startEditMobile(matchingStudent)}
                            className="min-h-9 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Fix Mobile</span>
                          </button>
                        )}
                        {n.channel === 'sms' && (
                          <button
                            type="button"
                            disabled={resendingId !== null}
                            onClick={() => handleResend(n.id)}
                            className="min-h-9 px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${resendingId === n.id ? 'animate-spin' : ''}`} />
                            <span>{resendingId === n.id ? 'Resending...' : 'Resend SMS'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
