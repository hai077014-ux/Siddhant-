import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Calculator,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CreditCard,
  Database,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  History,
  IdCard,
  Image as ImageIcon,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Percent,
  PhoneCall,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  User,
  Users,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AnnouncementItem,
  AttendanceStreakSummary,
  AuditLogItem,
  DashboardStats,
  InstituteSettings,
  MonthlyReportData,
  NotificationDashboardStats,
  NotificationItem,
  PaymentItem,
  SmsGatewayStatus,
  StudentDeleteResultResponse,
  StudentWithSummary,
  TriggeredAbsenceAlert,
} from '../types';
import {
  applyAdmissionToDashboardStats,
  upsertStudentInList,
} from '../utils/admissionPerformance';
import { apiRequest } from '../utils/api';
import { buildBulkAttendancePayload } from '../utils/attendanceEngine';
import { BRAND_LOGO_URL } from '../utils/brand';
import { buildDocumentFilename } from '../utils/documentFilename';
import {
  exportAdmissionFormPdf,
  exportMonthlyReportExcel,
  exportMonthlyReportPdf,
  exportPaymentReceiptPdf,
  triggerBlobDownload,
} from '../utils/exporters';
import { formatDateDDMMYYYY, LANGUAGE_OPTIONS, t, type Language } from '../utils/i18n';
import {
  isOwnerMoreMenuActive,
  OWNER_DRAWER_GROUPS,
} from '../utils/mobileNav';
import { createClientIdempotencyKey, validatePartialPaymentRequest } from '../utils/paymentLedger';
import { validateVerifiedAmountMatchesRequest } from '../utils/upiQr';
import { DeleteStudentModal } from './DeleteStudentModal';
import { MobileBottomNav } from './MobileBottomNav';
import { MobileSideDrawer, type MobileDrawerSection } from './MobileSideDrawer';
import { OwnerCredentialsCard } from './OwnerCredentialsCard';
import { OwnerFeeQrModal } from './OwnerFeeQrModal';
import { PaymentReceiptModal, StudentIdCardModal } from './ReceiptAndIdCard';
import {
  FeeAdjustmentModal,
  StudentAdmissionModal,
  type StudentAdmissionSaveResult,
} from './StudentAdmissionModal';
import { StudentPaymentLedgerModal } from './StudentPaymentLedgerModal';
import { StudentProfileModal } from './StudentProfileModal';

const AdminFacultyManager = lazy(() =>
  import('./AdminFacultyManager').then((m) => ({ default: m.AdminFacultyManager }))
);
const CloudStorageManager = lazy(() =>
  import('./CloudStorageManager').then((m) => ({ default: m.CloudStorageManager }))
);
const FinancialCalculator = lazy(() =>
  import('./FinancialCalculator').then((m) => ({ default: m.FinancialCalculator }))
);
const NotificationManager = lazy(() =>
  import('./NotificationManager').then((m) => ({ default: m.NotificationManager }))
);

function SubPanelLoader() {
  return (
    <div className="flex items-center justify-center py-16 text-sm text-slate-500 dark:text-slate-400 gap-2">
      <Loader2 className="w-4 h-4 animate-spin" />
      <span>Loading panel…</span>
    </div>
  );
}

interface OwnerDashboardProps {
  token: string;
  ownerUsername: string;
  language: Language;
  onSelectLanguage: (lang: Language) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLogout: () => void;
  onSettingsUpdated: (instituteName: string) => void;
  onCredentialsUpdated?: (token: string, username: string) => void;
}

type OwnerTab =
  | 'overview'
  | 'students'
  | 'verification'
  | 'payments'
  | 'attendance'
  | 'reports'
  | 'calculator'
  | 'aivoice'
  | 'announcements'
  | 'faculty'
  | 'storage'
  | 'audit'
  | 'settings';

export function OwnerDashboard({
  token,
  ownerUsername,
  language,
  onSelectLanguage,
  darkMode,
  onToggleDarkMode,
  onLogout,
  onSettingsUpdated,
  onCredentialsUpdated,
}: OwnerDashboardProps) {
  const [tab, setTab] = useState<OwnerTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [settings, setSettings] = useState<InstituteSettings | null>(null);
  const [students, setStudents] = useState<StudentWithSummary[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationStats, setNotificationStats] = useState<NotificationDashboardStats | null>(null);
  const [smsGatewayStatus, setSmsGatewayStatus] = useState<SmsGatewayStatus | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [report, setReport] = useState<MonthlyReportData | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [studentStatusFilter, setStudentStatusFilter] = useState<'all' | 'active' | 'inactive' | 'pending_fees'>('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | 'pending' | 'verified' | 'rejected'>('all');

  const [reportMonth, setReportMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [attendanceDate, setAttendanceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attendanceClassFilter, setAttendanceClassFilter] = useState<string>('all');
  const [attendanceMap, setAttendanceMap] = useState<Record<number, 'present' | 'absent' | 'late'>>({});
  const [attendanceStreaks, setAttendanceStreaks] = useState<Record<number, AttendanceStreakSummary>>({});
  const [recentAbsenceAlerts, setRecentAbsenceAlerts] = useState<NotificationItem[]>([]);
  const [triggeredAbsenceAlerts, setTriggeredAbsenceAlerts] = useState<TriggeredAbsenceAlert[]>([]);
  const [savingAttendance, setSavingAttendance] = useState(false);

  // Modals & action feedback
  const [showAdmissionModal, setShowAdmissionModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentWithSummary | null>(null);
  const [adjustingStudent, setAdjustingStudent] = useState<StudentWithSummary | null>(null);
  const [idCardStudent, setIdCardStudent] = useState<StudentWithSummary | null>(null);
  const [qrStudent, setQrStudent] = useState<StudentWithSummary | null>(null);
  const [directPayStudent, setDirectPayStudent] = useState<StudentWithSummary | null>(null);
  const [ledgerStudent, setLedgerStudent] = useState<StudentWithSummary | null>(null);
  const [profileStudent, setProfileStudent] = useState<StudentWithSummary | null>(null);
  const [deletingStudent, setDeletingStudent] = useState<StudentWithSummary | null>(null);
  const [ledgerRefreshTick, setLedgerRefreshTick] = useState(0);
  const [activeReceipt, setActiveReceipt] = useState<PaymentItem | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [smsPreviewModal, setSmsPreviewModal] = useState<string | null>(null);
  const [smsPreviewTitle, setSmsPreviewTitle] = useState<string>('Payment Verified — Parent SMS Notification');

  // Non-blocking background admission photo upload + SMS delivery status tracker
  const [admissionBgTask, setAdmissionBgTask] = useState<{
    studentId: number;
    studentName: string;
    studentCode: string;
    parentMobile: string;
    photoStatus: 'idle' | 'uploading' | 'uploaded' | 'failed';
    photoError?: string | null;
    pendingPhotoDataUrl?: string | null;
    smsStatus: 'idle' | 'queued' | 'sent' | 'failed';
    smsDetail?: string | null;
  } | null>(null);
  const smsPollTimerRef = useRef<number | null>(null);

  // Direct partial payment form state
  const [directAmount, setDirectAmount] = useState('');
  const [directDate, setDirectDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [directMethod, setDirectMethod] = useState('Cash');
  const [directUtr, setDirectUtr] = useState('');
  const [directNotes, setDirectNotes] = useState('');
  const [directIdempotencyKey, setDirectIdempotencyKey] = useState(() => createClientIdempotencyKey('owner'));
  const [directBusy, setDirectBusy] = useState(false);

  // Pending QR payment verification modal state (Owner must confirm actual received amount from Bank / PhonePe)
  const [verifyingPayment, setVerifyingPayment] = useState<PaymentItem | null>(null);
  const [verifyAmountInput, setVerifyAmountInput] = useState('');
  const [verifyNoteInput, setVerifyNoteInput] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);

  // Payment history search & pagination state (handles hundreds/thousands of records smoothly)
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentPage, setPaymentPage] = useState(1);
  const [paymentPageSize, setPaymentPageSize] = useState(25);

  // Announcement form state
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annCategory, setAnnCategory] = useState<'holiday' | 'exam' | 'notice' | 'fee'>('holiday');
  const [annDate, setAnnDate] = useState('');
  const [annBroadcast, setAnnBroadcast] = useState(false);

  // AI Voice preview state
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [previewScript, setPreviewScript] = useState<string | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<Partial<InstituteSettings>>({});

  const flash = useCallback((type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
  }, []);

  const loadCore = useCallback(async () => {
    try {
      const [dash, studRes, payRes] = await Promise.all([
        apiRequest<{ stats: DashboardStats; settings: InstituteSettings }>('/api/owner/dashboard', { token }),
        apiRequest<{ students: StudentWithSummary[] }>('/api/owner/students', { token }),
        apiRequest<{ payments: PaymentItem[] }>('/api/owner/payments', { token }),
      ]);
      setStats(dash.stats);
      setSettings(dash.settings);
      setSettingsForm(dash.settings);
      onSettingsUpdated(dash.settings.instituteName);
      setStudents(studRes.students);
      setPayments(payRes.payments);
    } catch (err: any) {
      flash('error', err?.message || 'Failed to load dashboard data.');
    }
  }, [token, flash, onSettingsUpdated]);

  useEffect(() => {
    loadCore();
  }, [loadCore]);

  useEffect(() => {
    if (tab === 'attendance') {
      apiRequest<{
        date: string;
        records: Array<{ studentId: number; status: 'present' | 'absent' | 'late' }>;
        streaks?: Record<number, AttendanceStreakSummary>;
        recentAlerts?: NotificationItem[];
      }>(`/api/owner/attendance?date=${attendanceDate}`, { token })
        .then((res) => {
          const map: Record<number, 'present' | 'absent' | 'late'> = {};
          for (const r of res.records) map[r.studentId] = r.status;
          setAttendanceMap(map);
          setAttendanceStreaks(res.streaks || {});
          setRecentAbsenceAlerts(res.recentAlerts || []);
          setTriggeredAbsenceAlerts([]);
        })
        .catch(() => {});
    }
    if (tab === 'reports') {
      apiRequest<MonthlyReportData>(`/api/owner/reports/monthly?month=${reportMonth}`, { token })
        .then(setReport)
        .catch(() => {});
    }
    if (tab === 'announcements') {
      apiRequest<{ announcements: AnnouncementItem[] }>('/api/owner/announcements', { token })
        .then((res) => setAnnouncements(res.announcements))
        .catch(() => {});
    }
    if (tab === 'aivoice') {
      apiRequest<{
        notifications: NotificationItem[];
        stats?: NotificationDashboardStats;
        gatewayStatus?: SmsGatewayStatus;
      }>('/api/owner/notifications', { token })
        .then((res) => {
          setNotifications(res.notifications);
          if (res.stats) setNotificationStats(res.stats);
          if (res.gatewayStatus) setSmsGatewayStatus(res.gatewayStatus);
        })
        .catch(() => {});
    }
    if (tab === 'audit') {
      apiRequest<{ logs: AuditLogItem[] }>('/api/owner/audit-logs', { token })
        .then((res) => setAuditLogs(res.logs))
        .catch(() => {});
    }
  }, [tab, attendanceDate, reportMonth, token]);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await apiRequest<{
        notifications: NotificationItem[];
        stats?: NotificationDashboardStats;
        gatewayStatus?: SmsGatewayStatus;
      }>('/api/owner/notifications', { token });
      setNotifications(res.notifications);
      if (res.stats) setNotificationStats(res.stats);
      if (res.gatewayStatus) setSmsGatewayStatus(res.gatewayStatus);
    } catch {
      // ignore transient error
    }
  }, [token]);

  useEffect(() => {
    return () => {
      if (smsPollTimerRef.current !== null) {
        window.clearTimeout(smsPollTimerRef.current);
      }
    };
  }, []);

  const uploadStudentPhotoAsync = useCallback(
    async (studentId: number, photoDataUrl: string) => {
      setAdmissionBgTask((prev) =>
        prev && prev.studentId === studentId
          ? { ...prev, photoStatus: 'uploading', photoError: null, pendingPhotoDataUrl: photoDataUrl }
          : prev
      );
      try {
        const res = await apiRequest<{ studentId: number; photoUrl: string | null }>(
          `/api/owner/students/${studentId}/photo`,
          {
            method: 'PATCH',
            token,
            body: { photoUrl: photoDataUrl },
            timeoutMs: 20_000,
          }
        );
        setStudents((prev) =>
          prev.map((s) => (s.id === studentId ? { ...s, photoUrl: res.photoUrl } : s))
        );
        setAdmissionBgTask((prev) =>
          prev && prev.studentId === studentId
            ? { ...prev, photoStatus: 'uploaded', photoError: null, pendingPhotoDataUrl: null }
            : prev
        );
      } catch (err: any) {
        setAdmissionBgTask((prev) =>
          prev && prev.studentId === studentId
            ? {
                ...prev,
                photoStatus: 'failed',
                photoError: err?.message || 'Photo upload failed. Student admission is safely saved.',
                pendingPhotoDataUrl: photoDataUrl,
              }
            : prev
        );
      }
    },
    [token]
  );

  const pollAdmissionSmsStatus = useCallback(
    (studentId: number, attempt = 0) => {
      if (smsPollTimerRef.current !== null) {
        window.clearTimeout(smsPollTimerRef.current);
        smsPollTimerRef.current = null;
      }
      if (attempt >= 8) {
        setAdmissionBgTask((prev) =>
          prev && prev.studentId === studentId && prev.smsStatus === 'queued'
            ? { ...prev, smsDetail: 'Still processing in background — check SMS & AI Voice tab for delivery log.' }
            : prev
        );
        return;
      }
      smsPollTimerRef.current = window.setTimeout(async () => {
        try {
          const res = await apiRequest<{
            studentId: number;
            notification: {
              id: number;
              status: string;
              recipientMobile: string;
              errorMessage: string | null;
            } | null;
          }>(`/api/owner/students/${studentId}/sms-status`, {
            token,
            timeoutMs: 8_000,
          });
          const notif = res.notification;
          if (notif && (notif.status === 'sent' || notif.status === 'delivered')) {
            setAdmissionBgTask((prev) =>
              prev && prev.studentId === studentId
                ? {
                    ...prev,
                    smsStatus: 'sent',
                    smsDetail: `Delivered to +91 ${notif.recipientMobile}`,
                  }
                : prev
            );
            return;
          }
          if (notif && notif.status === 'failed') {
            setAdmissionBgTask((prev) =>
              prev && prev.studentId === studentId
                ? {
                    ...prev,
                    smsStatus: 'failed',
                    smsDetail: notif.errorMessage || 'SMS gateway rejected or unavailable.',
                  }
                : prev
            );
            return;
          }
        } catch {
          // transient poll miss — retry gently
        }
        pollAdmissionSmsStatus(studentId, attempt + 1);
      }, attempt === 0 ? 700 : 1400);
    },
    [token]
  );

  const handleAdmissionSaved = useCallback(
    (result: StudentAdmissionSaveResult) => {
      const { isEdit, student, admissionSms, admissionSmsQueued, pendingPhotoDataUrl } = result;

      // 1. Update dashboard state in-place immediately (0ms, no full DB reload)
      setStudents((prev) => upsertStudentInList(prev, student));
      setStats((prev) => applyAdmissionToDashboardStats(prev, student, isEdit));

      if (isEdit) {
        flash('success', `Student details updated for ${student.studentName} (${student.studentCode}).`);
      } else {
        flash(
          'success',
          `Admission saved for ${student.studentName} (${student.studentCode})! Monthly fee cycle created.`
        );
        setTab('students');
      }

      // 2. Run photo upload & admission SMS tracking asynchronously in the background
      const hasPhotoTask = Boolean(pendingPhotoDataUrl);
      const hasSmsTask = !isEdit && (Boolean(admissionSmsQueued) || Boolean(admissionSms));

      if (hasPhotoTask || hasSmsTask) {
        const initialSmsStatus: 'idle' | 'queued' | 'sent' | 'failed' = !hasSmsTask
          ? 'idle'
          : admissionSms?.status === 'sent' || admissionSms?.status === 'delivered'
          ? 'sent'
          : admissionSms?.status === 'failed'
          ? 'failed'
          : 'queued';

        setAdmissionBgTask({
          studentId: student.id,
          studentName: student.studentName,
          studentCode: student.studentCode,
          parentMobile: student.parentMobile,
          photoStatus: hasPhotoTask ? 'uploading' : 'idle',
          photoError: null,
          pendingPhotoDataUrl: pendingPhotoDataUrl || null,
          smsStatus: initialSmsStatus,
          smsDetail:
            initialSmsStatus === 'sent'
              ? `Delivered to +91 ${admissionSms?.recipientMobile || student.parentMobile}`
              : initialSmsStatus === 'failed'
              ? admissionSms?.errorMessage || 'SMS delivery failed.'
              : initialSmsStatus === 'queued'
              ? `Sending to +91 ${student.parentMobile}...`
              : null,
        });

        if (pendingPhotoDataUrl) {
          void uploadStudentPhotoAsync(student.id, pendingPhotoDataUrl);
        }
        if (admissionSmsQueued && initialSmsStatus === 'queued') {
          pollAdmissionSmsStatus(student.id, 0);
        }
      }
    },
    [flash, pollAdmissionSmsStatus, uploadStudentPhotoAsync]
  );

  function openVerifyPaymentModal(payment: PaymentItem) {
    setVerifyingPayment(payment);
    // CRITICAL: Leave actual received amount blank so Owner explicitly confirms
    // the exact amount credited in Bank / PhonePe (never auto-approving a wrong/default value).
    setVerifyAmountInput('');
    setVerifyNoteInput('');
  }

  async function handleConfirmVerifyPayment(e: FormEvent) {
    e.preventDefault();
    if (!verifyingPayment || verifyBusy) return;

    const matchCheck = validateVerifiedAmountMatchesRequest({
      requestedAmount: verifyingPayment.amount,
      verifiedAmountInput: verifyAmountInput,
    });
    if (!matchCheck.ok || !matchCheck.amount) {
      flash('error', matchCheck.error || 'Verified amount must exactly match the requested payment amount.');
      return;
    }

    const targetStudent = students.find((s) => s.id === verifyingPayment.studentId);
    const validation = validatePartialPaymentRequest({
      amount: matchCheck.amount,
      totalCourseFee: targetStudent?.feeSummary.totalFeeDue ?? 0,
      currentTotalPaid: targetStudent?.feeSummary.totalFeePaid ?? 0,
      allowExcess: false,
    });
    if (!validation.ok || !validation.amount) {
      flash('error', validation.error || 'Payment amount exceeds remaining fee.');
      return;
    }

    setVerifyBusy(true);
    try {
      const res = await apiRequest<{ payment: PaymentItem; smsBody: string }>(
        `/api/owner/payments/${verifyingPayment.id}/verify`,
        {
          method: 'POST',
          token,
          body: {
            verifiedAmount: validation.amount,
            verificationNote: verifyNoteInput.trim() || undefined,
          },
        }
      );
      setVerifyingPayment(null);
      setVerifyAmountInput('');
      setVerifyNoteInput('');
      flash(
        'success',
        `Payment verified for ₹${res.payment.amount.toLocaleString('en-IN')}! Paid fee, remaining balance, receipt, and SMS updated.`
      );
      setSmsPreviewTitle('Payment Verified — Parent SMS Notification');
      setSmsPreviewModal(res.smsBody);
      await loadCore();
      setLedgerRefreshTick((n) => n + 1);
    } catch (err: any) {
      flash('error', err?.message || 'Verification failed.');
    } finally {
      setVerifyBusy(false);
    }
  }

  async function handleRejectPayment(paymentId: number) {
    try {
      await apiRequest(`/api/owner/payments/${paymentId}/reject`, {
        method: 'POST',
        token,
        body: { reason: 'UTR could not be matched in PhonePe statement' },
      });
      flash('success', 'Payment marked as Rejected. Student remaining fee unchanged.');
      await loadCore();
    } catch (err: any) {
      flash('error', err?.message || 'Rejection failed.');
    }
  }

  async function handleStudentDeleted(result: StudentDeleteResultResponse) {
    // Immediately remove student from local list & close any modals referencing that student
    setStudents((prev) => prev.filter((s) => s.id !== result.deletedStudentId));
    setDeletingStudent(null);
    if (profileStudent?.id === result.deletedStudentId) setProfileStudent(null);
    if (editingStudent?.id === result.deletedStudentId) {
      setEditingStudent(null);
      setShowAdmissionModal(false);
    }
    if (ledgerStudent?.id === result.deletedStudentId) setLedgerStudent(null);
    if (directPayStudent?.id === result.deletedStudentId) setDirectPayStudent(null);
    if (adjustingStudent?.id === result.deletedStudentId) setAdjustingStudent(null);
    if (idCardStudent?.id === result.deletedStudentId) setIdCardStudent(null);
    if (qrStudent?.id === result.deletedStudentId) setQrStudent(null);

    flash('success', result.message);
    await loadCore();
  }

  function openDirectPaymentModal(student: StudentWithSummary) {
    setDirectPayStudent(student);
    // CRITICAL: Never pre-fill a default or hardcoded amount.
    setDirectAmount('');
    setDirectDate(new Date().toISOString().slice(0, 10));
    setDirectMethod('Cash');
    setDirectUtr('');
    setDirectNotes('');
    setDirectIdempotencyKey(createClientIdempotencyKey('owner'));
  }

  async function handleDirectPayment(e: FormEvent) {
    e.preventDefault();
    if (!directPayStudent || directBusy) return;

    const validation = validatePartialPaymentRequest({
      amount: directAmount,
      totalCourseFee: directPayStudent.feeSummary.totalFeeDue,
      currentTotalPaid: directPayStudent.feeSummary.totalFeePaid,
      paymentDate: directDate,
      allowExcess: true,
    });
    if (!validation.ok) {
      flash('error', validation.error || 'Please enter a valid payment amount.');
      return;
    }

    setDirectBusy(true);
    try {
      const res = await apiRequest<{ smsPreview: string }>('/api/owner/payments/direct', {
        method: 'POST',
        token,
        body: {
          studentId: directPayStudent.id,
          amount: validation.amount,
          paymentDate: directDate,
          paymentMethod: directMethod,
          utrNumber: directUtr || undefined,
          idempotencyKey: directIdempotencyKey,
          notes: directNotes,
        },
      });
      setDirectPayStudent(null);
      setDirectAmount('');
      setDirectUtr('');
      setDirectNotes('');
      setDirectIdempotencyKey(createClientIdempotencyKey('owner'));
      setSmsPreviewTitle('Payment Verified — Parent SMS Notification');
      setSmsPreviewModal(res.smsPreview);
      flash('success', 'Verified partial payment recorded, balances updated, and receipt generated.');
      await loadCore();
      setLedgerRefreshTick((n) => n + 1);
    } catch (err: any) {
      flash('error', err?.message || 'Could not record payment.');
    } finally {
      setDirectBusy(false);
    }
  }

  async function handleSaveAttendance() {
    const { records } = buildBulkAttendancePayload(students, attendanceClassFilter, 'present');
    if (records.length === 0) return;
    const targetRecords = records.map((r) => ({
      studentId: r.studentId,
      status: attendanceMap[r.studentId] || 'present',
    }));
    const scopeLabel =
      attendanceClassFilter === 'all' ? `${targetRecords.length} active students` : `${attendanceClassFilter} (${targetRecords.length} students)`;

    setSavingAttendance(true);
    try {
      const res = await apiRequest<{
        date: string;
        records: Array<{ studentId: number; status: 'present' | 'absent' | 'late' }>;
        streaks?: Record<number, AttendanceStreakSummary>;
        triggeredAlerts?: TriggeredAbsenceAlert[];
        recentAlerts?: NotificationItem[];
      }>('/api/owner/attendance', {
        method: 'POST',
        token,
        body: {
          date: attendanceDate,
          records: targetRecords,
        },
      });
      if (res.streaks) setAttendanceStreaks(res.streaks);
      if (res.recentAlerts) setRecentAbsenceAlerts(res.recentAlerts);
      const alerts = res.triggeredAlerts || [];
      setTriggeredAbsenceAlerts(alerts);

      if (alerts.length > 0) {
        const names = alerts.map((a) => a.studentName).join(', ');
        flash(
          'success',
          `Attendance saved for ${scopeLabel} (${attendanceDate}). Auto-triggered 3-day consecutive absence SMS alert for ${alerts.length} student(s): ${names}.`
        );
        apiRequest<{ notifications: NotificationItem[] }>('/api/owner/notifications', { token })
          .then((nRes) => setNotifications(nRes.notifications))
          .catch(() => {});
      } else {
        flash('success', `Attendance saved for ${scopeLabel} (${attendanceDate}).`);
      }
    } catch (err: any) {
      flash('error', err?.message || 'Failed to save attendance.');
    } finally {
      setSavingAttendance(false);
    }
  }

  async function handleBulkAttendance(targetStatus: 'present' | 'absent') {
    const { targetIds, records } = buildBulkAttendancePayload(
      students,
      attendanceClassFilter,
      targetStatus
    );
    if (records.length === 0) return;

    const scopeLabel =
      attendanceClassFilter === 'all'
        ? `all ${records.length} active students`
        : `${attendanceClassFilter} (${records.length} student${records.length === 1 ? '' : 's'})`;

    // Optimistically update the roster toggle buttons immediately
    setAttendanceMap((prev) => {
      const next = { ...prev };
      for (const id of targetIds) {
        next[id] = targetStatus;
      }
      return next;
    });

    setSavingAttendance(true);
    try {
      const res = await apiRequest<{
        date: string;
        records: Array<{ studentId: number; status: 'present' | 'absent' | 'late' }>;
        streaks?: Record<number, AttendanceStreakSummary>;
        triggeredAlerts?: TriggeredAbsenceAlert[];
        recentAlerts?: NotificationItem[];
      }>('/api/owner/attendance', {
        method: 'POST',
        token,
        body: {
          date: attendanceDate,
          records,
          bulkStatus: targetStatus,
          bulkClass: attendanceClassFilter,
        },
      });

      const savedMap: Record<number, 'present' | 'absent' | 'late'> = {};
      for (const r of res.records) savedMap[r.studentId] = r.status;
      setAttendanceMap((prev) => ({ ...prev, ...savedMap }));
      if (res.streaks) setAttendanceStreaks(res.streaks);
      if (res.recentAlerts) setRecentAbsenceAlerts(res.recentAlerts);
      const alerts = res.triggeredAlerts || [];
      setTriggeredAbsenceAlerts(alerts);

      if (alerts.length > 0) {
        const names = alerts.map((a) => a.studentName).join(', ');
        flash(
          'success',
          `Bulk marked ${scopeLabel} as ${targetStatus.toUpperCase()} (${attendanceDate}). Auto-triggered 3-day consecutive absence SMS alert for ${alerts.length} student(s): ${names}.`
        );
        apiRequest<{ notifications: NotificationItem[] }>('/api/owner/notifications', { token })
          .then((nRes) => setNotifications(nRes.notifications))
          .catch(() => {});
      } else {
        flash(
          'success',
          `Bulk marked ${scopeLabel} as ${targetStatus.toUpperCase()} for ${attendanceDate}.`
        );
      }
    } catch (err: any) {
      flash('error', err?.message || `Failed to bulk mark ${scopeLabel} as ${targetStatus}.`);
    } finally {
      setSavingAttendance(false);
    }
  }

  async function handleSendAbsenceWhatsapp(alert: TriggeredAbsenceAlert) {
    try {
      await apiRequest('/api/owner/notifications/send', {
        method: 'POST',
        token,
        body: {
          studentId: alert.studentId,
          channel: 'whatsapp',
          eventType: 'consecutive_absence_alert',
          message: alert.messageBody,
        },
      });
      flash('success', `WhatsApp absence alert logged for ${alert.studentName} (+91 ${alert.parentMobile}).`);
      const [attRes, nRes] = await Promise.all([
        apiRequest<{ recentAlerts?: NotificationItem[] }>(`/api/owner/attendance?date=${attendanceDate}`, { token }),
        apiRequest<{ notifications: NotificationItem[] }>('/api/owner/notifications', { token }),
      ]);
      if (attRes.recentAlerts) setRecentAbsenceAlerts(attRes.recentAlerts);
      setNotifications(nRes.notifications);
    } catch (err: any) {
      flash('error', err?.message || 'Failed to send WhatsApp absence alert.');
    }
  }

  async function handleCreateAnnouncement(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/owner/announcements', {
        method: 'POST',
        token,
        body: {
          title: annTitle,
          message: annMessage,
          category: annCategory,
          eventDate: annDate || undefined,
          broadcastSms: annBroadcast,
        },
      });
      setAnnTitle('');
      setAnnMessage('');
      setAnnDate('');
      setAnnBroadcast(false);
      flash('success', 'Announcement published.');
      const res = await apiRequest<{ announcements: AnnouncementItem[] }>('/api/owner/announcements', { token });
      setAnnouncements(res.announcements);
    } catch (err: any) {
      flash('error', err?.message || 'Failed to publish announcement.');
    }
  }

  async function handleDeleteAnnouncement(id: number) {
    try {
      await apiRequest(`/api/owner/announcements/${id}`, { method: 'DELETE', token });
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    } catch (err: any) {
      flash('error', err?.message || 'Failed to delete announcement.');
    }
  }

  async function handleRunAiCalling(forceNow = false) {
    setVoiceBusy(true);
    try {
      const res = await apiRequest<{ processedCount: number; skippedRecentlyCalled: number }>(
        '/api/owner/ai-calling/run',
        { method: 'POST', token, body: { forceNow } }
      );
      flash(
        'success',
        `AI Voice Calling processed ${res.processedCount} due student(s) (skipped ${res.skippedRecentlyCalled} called in last 24h).`
      );
      await refreshNotifications();
    } catch (err: any) {
      flash('error', err?.message || 'Could not run AI voice calling.');
    } finally {
      setVoiceBusy(false);
    }
  }

  async function handlePreviewAiVoice(student?: StudentWithSummary) {
    setVoiceBusy(true);
    setPreviewAudioUrl(null);
    try {
      const res = await apiRequest<{
        script: string;
        audio: { base64Wav: string; mimeType: string };
      }>('/api/owner/ai-calling/preview-voice', {
        method: 'POST',
        token,
        body: {
          studentName: student?.studentName || 'आरव कुमार',
          remainingFee: student?.feeSummary.remainingFee || 500,
          language: student?.preferredLanguage || language,
        },
      });
      setPreviewScript(res.script);
      setPreviewAudioUrl(`data:${res.audio.mimeType};base64,${res.audio.base64Wav}`);
    } catch (err: any) {
      flash('error', err?.message || 'AI Voice TTS preview failed.');
    } finally {
      setVoiceBusy(false);
    }
  }

  async function handleSendManualReminder(student: StudentWithSummary, channel: 'sms' | 'whatsapp') {
    try {
      await apiRequest('/api/owner/notifications/send', {
        method: 'POST',
        token,
        body: { studentId: student.id, channel },
      });
      flash('success', `${channel.toUpperCase()} reminder processed for ${student.studentName}.`);
      await refreshNotifications();
    } catch (err: any) {
      flash('error', err?.message || 'Failed to send reminder.');
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<{ settings: InstituteSettings }>('/api/owner/settings', {
        method: 'PUT',
        token,
        body: settingsForm,
      });
      setSettings(res.settings);
      setSettingsForm(res.settings);
      onSettingsUpdated(res.settings.instituteName);
      flash('success', 'Institute & AI Voice settings saved.');
    } catch (err: any) {
      flash('error', err?.message || 'Failed to update settings.');
    }
  }

  async function handleDownloadBackup() {
    try {
      const backup = await apiRequest<unknown>('/api/owner/backup', { token });
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const filename = buildDocumentFilename({
        schoolName: settings?.instituteName,
        documentType: 'Database Backup',
        date: new Date(),
        extension: 'json',
      });
      triggerBlobDownload(blob, filename);
      flash('success', `Backup downloaded: ${filename}`);
    } catch (err: any) {
      flash('error', err?.message || 'Backup export failed.');
    }
  }

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (studentStatusFilter === 'active' && s.status !== 'active') return false;
      if (studentStatusFilter === 'inactive' && s.status !== 'inactive') return false;
      if (studentStatusFilter === 'pending_fees' && s.feeSummary.remainingFee <= 0) return false;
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
  }, [students, studentStatusFilter, searchQuery]);

  const pendingPayments = useMemo(
    () => payments.filter((p) => p.status === 'pending'),
    [payments]
  );

  const filteredPayments = useMemo(
    () =>
      paymentStatusFilter === 'all'
        ? payments
        : payments.filter((p) => p.status === paymentStatusFilter),
    [payments, paymentStatusFilter]
  );

  const navItems = useMemo<
    Array<{ id: OwnerTab; label: string; icon: typeof LayoutDashboard; count?: number }>
  >(
    () => [
      { id: 'overview', label: t(language, 'navOverview'), icon: LayoutDashboard },
      { id: 'students', label: t(language, 'navStudents'), icon: Users, count: students.length },
      { id: 'verification', label: t(language, 'navVerification'), icon: ShieldCheck, count: pendingPayments.length },
      { id: 'payments', label: t(language, 'navPayments'), icon: History },
      { id: 'attendance', label: t(language, 'navAttendance'), icon: CalendarCheck },
      { id: 'reports', label: t(language, 'navReports'), icon: BarChart3 },
      { id: 'calculator', label: t(language, 'navCalculator'), icon: Calculator },
      { id: 'aivoice', label: t(language, 'navAiVoice'), icon: PhoneCall },
      { id: 'announcements', label: t(language, 'navAnnouncements'), icon: Bell },
      { id: 'faculty', label: 'Director & Teachers', icon: GraduationCap },
      { id: 'storage', label: 'Cloud Storage', icon: Cloud },
      { id: 'audit', label: t(language, 'navAudit'), icon: Database },
      { id: 'settings', label: t(language, 'navSettings'), icon: Settings },
    ],
    [language, students.length, pendingPayments.length]
  );

  return (
    <div className="min-h-screen bg-[#F6F7FB] dark:bg-[#050811] dashboard-brand-bg text-slate-900 dark:text-slate-100 flex">
      {/* Precision Obsidian Desktop Sidebar */}
      <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-screen w-64 shrink-0 flex-col bg-[#080C18] dark:bg-[#060A15]/95 backdrop-blur-xl text-slate-200 border-r border-slate-800/80 dark:border-white/[0.08]">
        <div className="h-16 px-4 flex items-center gap-3 border-b border-white/[0.08]">
          <img
            src={BRAND_LOGO_URL}
            alt={settings?.instituteName || t(language, 'brandName')}
            className="w-10 h-10 rounded-xl object-cover object-top bg-black ring-1 ring-sky-400/50 shadow-[0_0_18px_-4px_rgba(56,189,248,0.45)] shrink-0"
          />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-white truncate tracking-tight">
              {settings?.instituteName || t(language, 'brandName')}
            </p>
            <p className="text-xs text-sky-300/75 truncate">Owner: {ownerUsername}</p>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Owner dashboard navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-between gap-2 transition-all duration-150 cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-sky-500/20 via-sky-500/12 to-transparent text-white ring-1 ring-sky-400/45 shadow-[0_0_20px_-8px_rgba(56,189,248,0.55)]'
                    : 'text-slate-300/90 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-sky-300' : 'text-slate-400'}`} aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && item.count > 0 && (
                  <span
                    className={`text-xs font-mono-num font-bold ${
                      active ? 'text-amber-300' : item.id === 'verification' ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={onLogout}
            className="w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold text-rose-300 hover:bg-rose-500/15 hover:text-rose-200 flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t(language, 'logoutBtn')}</span>
          </button>
        </div>
      </aside>

      {/* Animated Liquid Glass Mobile Slide-Out Drawer */}
      <MobileSideDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title={settings?.instituteName || t(language, 'brandName')}
        subtitle={`Owner: ${ownerUsername}`}
        language={language}
        onSelectLanguage={onSelectLanguage}
        darkMode={darkMode}
        onToggleDarkMode={onToggleDarkMode}
        onLogout={onLogout}
        hideClassName="lg:hidden"
        topSlot={
          <button
            type="button"
            data-ref-btn="none"
            onClick={() => {
              setMobileMenuOpen(false);
              setEditingStudent(null);
              setShowAdmissionModal(true);
            }}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-[0_8px_22px_-8px_rgba(56,189,248,0.65)] active:scale-[0.98] transition-transform cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{t(language, 'addNewStudent')}</span>
          </button>
        }
        sections={OWNER_DRAWER_GROUPS.map<MobileDrawerSection>((group) => ({
          id: group.id,
          title: language === 'en' ? group.labelEn : group.labelHi,
          items: group.items
            .map((tabId) => navItems.find((n) => n.id === tabId))
            .filter((item): item is NonNullable<typeof item> => Boolean(item))
            .map((item) => ({
              id: item.id,
              label: item.label,
              icon: item.icon,
              active: tab === item.id,
              count: item.count,
              accent: item.id === 'verification' ? 'amber' : undefined,
              onClick: () => setTab(item.id),
            })),
        }))}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 sm:h-16 px-3 sm:px-6 bg-[#F6F7FB]/82 dark:bg-[#050811]/82 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2.5 sm:gap-4 pt-safe">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              data-ref-btn="none"
              data-testid="owner-mobile-menu-trigger"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] -ml-1 rounded-xl border border-slate-300/70 dark:border-white/[0.15] bg-white/80 dark:bg-white/[0.06] text-slate-800 dark:text-slate-100 active:scale-[0.94] transition-all shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-sm sm:text-lg font-bold tracking-tight text-slate-950 dark:text-white truncate">
              <span className="hidden sm:inline">{t(language, 'ownerDashboard')} / </span>
              {navItems.find((n) => n.id === tab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <select
              aria-label={t(language, 'selectLanguageLabel')}
              value={language}
              onChange={(e) => onSelectLanguage(e.target.value as Language)}
              className="hidden sm:block px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white/85 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code} className="bg-white dark:bg-slate-900">
                  {opt.nativeLabel}
                </option>
              ))}
            </select>

            <button
              type="button"
              data-ref-btn="none"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? t(language, 'lightMode') : t(language, 'darkMode')}
              className="min-w-[42px] min-h-[42px] sm:min-w-0 sm:min-h-0 sm:p-2 inline-flex items-center justify-center rounded-xl sm:rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white/85 dark:bg-white/[0.05] hover:border-sky-400/60 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-sky-700" />}
            </button>

            <button
              type="button"
              data-ref-btn="none"
              onClick={() => {
                setEditingStudent(null);
                setShowAdmissionModal(true);
              }}
              aria-label={t(language, 'addNewStudent')}
              className="min-h-[42px] sm:min-h-0 px-3 sm:px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm dark:shadow-[0_0_20px_-6px_rgba(56,189,248,0.5)] active:scale-[0.96] transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">{t(language, 'addNewStudent')}</span>
              <span className="sm:hidden">{language === 'en' ? 'Add' : 'जोड़ें'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-3.5 pt-4 pb-24 sm:p-6 sm:pb-24 lg:pb-6 max-w-7xl w-full mx-auto space-y-5 sm:space-y-6">
          {banner && (
            <div
              role="status"
              className={`p-4 rounded-xl border flex items-center justify-between gap-4 text-sm font-medium ${
                banner.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-900 dark:text-red-200'
              }`}
            >
              <span>{banner.text}</span>
              <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss" className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {admissionBgTask && (
            <div
              role="status"
              aria-live="polite"
              className="p-3.5 rounded-xl border border-slate-200/90 dark:border-white/[0.1] bg-white/95 dark:bg-slate-900/90 flex items-start justify-between gap-3 text-xs"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0 flex-1">
                <span className="font-bold text-slate-900 dark:text-white">
                  {admissionBgTask.studentName} ({admissionBgTask.studentCode})
                </span>

                {admissionBgTask.photoStatus !== 'idle' && (
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      admissionBgTask.photoStatus === 'uploaded'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : admissionBgTask.photoStatus === 'failed'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    {admissionBgTask.photoStatus === 'uploading' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                    ) : admissionBgTask.photoStatus === 'uploaded' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {admissionBgTask.photoStatus === 'uploading'
                        ? 'Uploading student photo...'
                        : admissionBgTask.photoStatus === 'uploaded'
                        ? 'Student photo saved'
                        : admissionBgTask.photoError || 'Photo upload failed (admission saved)'}
                    </span>
                    {admissionBgTask.photoStatus === 'failed' && admissionBgTask.pendingPhotoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          void uploadStudentPhotoAsync(
                            admissionBgTask.studentId,
                            admissionBgTask.pendingPhotoDataUrl!
                          )
                        }
                        className="ml-1 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" aria-hidden="true" />
                        <span>Retry Photo</span>
                      </button>
                    )}
                  </span>
                )}

                {admissionBgTask.smsStatus !== 'idle' && (
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      admissionBgTask.smsStatus === 'sent'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : admissionBgTask.smsStatus === 'failed'
                        ? 'text-amber-800 dark:text-amber-300'
                        : 'text-indigo-700 dark:text-indigo-300'
                    }`}
                  >
                    {admissionBgTask.smsStatus === 'queued' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                    ) : admissionBgTask.smsStatus === 'sent' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <MessageSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      Admission SMS:{' '}
                      {admissionBgTask.smsStatus === 'queued'
                        ? admissionBgTask.smsDetail || `Sending to +91 ${admissionBgTask.parentMobile}...`
                        : admissionBgTask.smsStatus === 'sent'
                        ? admissionBgTask.smsDetail || 'Sent'
                        : admissionBgTask.smsDetail || 'Failed (check SMS logs)'}
                    </span>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setAdmissionBgTask(null)}
                aria-label="Dismiss background status"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* TAB 1: OVERVIEW (All 8 Required Live Statistics + Real Collection Progress) */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {[
                  { label: t(language, 'totalStudents'), value: String(stats?.totalStudents ?? 0), accent: 'text-slate-950 dark:text-white' },
                  { label: t(language, 'activeStudents'), value: String(stats?.activeStudents ?? 0), accent: 'text-sky-700 dark:text-sky-300' },
                  { label: t(language, 'totalFees'), value: `₹${(stats?.totalFees ?? 0).toLocaleString('en-IN')}`, accent: 'text-slate-950 dark:text-white' },
                  { label: t(language, 'feesReceived'), value: `₹${(stats?.feesReceived ?? 0).toLocaleString('en-IN')}`, accent: 'text-emerald-700 dark:text-emerald-400' },
                  { label: t(language, 'remainingFees'), value: `₹${(stats?.remainingFees ?? 0).toLocaleString('en-IN')}`, accent: 'text-rose-700 dark:text-rose-400' },
                  { label: t(language, 'todaysPayments'), value: `₹${(stats?.todaysPayments ?? 0).toLocaleString('en-IN')}`, accent: 'text-emerald-700 dark:text-emerald-400' },
                  {
                    label: t(language, 'pendingPayments'),
                    value: `${stats?.pendingPaymentsCount ?? 0} (₹${(stats?.pendingPaymentsAmount ?? 0).toLocaleString('en-IN')})`,
                    accent: 'text-amber-700 dark:text-amber-300',
                  },
                  { label: t(language, 'newAdmissions'), value: String(stats?.newAdmissionsThisMonth ?? 0), accent: 'text-sky-700 dark:text-sky-300' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="glass-panel border border-slate-200/90 dark:border-white/[0.09] rounded-2xl p-3.5 sm:p-5 card-elevated transition-transform duration-150 hover:-translate-y-0.5"
                  >
                    <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-snug">{stat.label}</p>
                    <p className={`text-lg sm:text-2xl font-mono-num font-extrabold mt-1.5 sm:mt-2 break-words ${stat.accent}`}>
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Real Fee Collection Progress Bar */}
              {(() => {
                const total = stats?.totalFees ?? 0;
                const received = stats?.feesReceived ?? 0;
                const pct = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0;
                return (
                  <div className="glass-panel border border-slate-200/90 dark:border-white/[0.09] rounded-2xl p-5 sm:p-6 card-elevated space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                          {t(language, 'feesReceived')} vs {t(language, 'totalFees')}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num">
                          ₹{received.toLocaleString('en-IN')} / ₹{total.toLocaleString('en-IN')} collected
                        </p>
                      </div>
                      <span className="text-lg font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-200/80 dark:bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 via-emerald-400 to-amber-400 transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Pending PhonePe QR Verification Quick Panel */}
              <div className="glass-panel border border-slate-200/90 dark:border-white/[0.09] rounded-2xl p-5 sm:p-6 card-elevated space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white tracking-tight">
                      {t(language, 'navVerification')} ({pendingPayments.length})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      PhonePe QR payments awaiting manual UTR confirmation
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('verification')}
                    className="text-xs font-bold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                  >
                    View Queue →
                  </button>
                </div>

                {pendingPayments.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No pending UTR payments waiting for verification.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {pendingPayments.slice(0, 5).map((p) => (
                      <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="text-sm">
                          <span className="font-bold text-slate-950 dark:text-white">{p.studentName}</span>
                          {' · '}
                          <span className="text-slate-600 dark:text-slate-300">{p.fatherName}</span>
                          {' · '}
                          <span className="font-mono-num font-bold text-indigo-700 dark:text-indigo-400">
                            ₹{p.amount.toLocaleString('en-IN')}
                          </span>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                            UTR: {p.utrNumber || 'N/A'} · {formatDateDDMMYYYY(p.paymentDate)} · {p.paymentTime} · +91 {p.parentMobile}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openVerifyPaymentModal(p)}
                            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{t(language, 'verifyBtn')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRejectPayment(p.id)}
                            className="px-3.5 py-2 rounded-xl border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{t(language, 'rejectBtn')}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: STUDENTS LIST, LIVE SEARCH, ADMISSION, EDIT, DISCOUNT, DIRECT PAY */}
          {tab === 'students' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col md:flex-row gap-3 justify-between">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t(language, 'searchPlaceholder')}
                    aria-label={t(language, 'searchPlaceholder')}
                    className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0">
                  {(
                    [
                      ['all', 'All'],
                      ['active', 'Active'],
                      ['pending_fees', 'Due Fees'],
                      ['inactive', 'Inactive'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setStudentStatusFilter(val)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        studentStatusFilter === val
                          ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredStudents.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-sm text-slate-500 dark:text-slate-400">{t(language, 'noRecords')}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingStudent(null);
                      setShowAdmissionModal(true);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t(language, 'addNewStudent')}</span>
                  </button>
                </div>
              ) : (
                <>
                  {/* Mobile Stacked Student Cards */}
                  <div className="md:hidden space-y-3">
                    {filteredStudents.map((s) => (
                      <article
                        key={`mob-stu-${s.id}`}
                        className="rounded-2xl border border-slate-200/85 dark:border-white/[0.10] bg-white/80 dark:bg-white/[0.04] p-3.5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0">
                            <button
                              type="button"
                              data-ref-btn="none"
                              onClick={() => setProfileStudent(s)}
                              className="font-bold text-base text-slate-950 dark:text-white hover:text-sky-700 dark:hover:text-sky-300 text-left truncate block max-w-full cursor-pointer"
                            >
                              {s.studentName}
                            </button>
                            <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400 mt-0.5">
                              {s.studentCode} · {s.className} ·{' '}
                              <span
                                className={
                                  s.status === 'active'
                                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                    : 'text-slate-400'
                                }
                              >
                                {s.status}
                              </span>
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                              {s.fatherName} · +91 {s.parentMobile}
                            </p>
                          </div>
                          <div className="text-right shrink-0 font-mono-num">
                            <p
                              className={`text-sm font-extrabold ${
                                s.feeSummary.remainingFee > 0
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              Rem ₹{s.feeSummary.remainingFee.toLocaleString('en-IN')}
                            </p>
                            <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                              Paid ₹{s.feeSummary.totalFeePaid.toLocaleString('en-IN')}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              ₹{s.monthlyFee}/mo
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-5 gap-1.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                          <button
                            type="button"
                            data-ref-btn="none"
                            aria-label={`Generate exact-amount QR for ${s.studentName}`}
                            onClick={() => setQrStudent(s)}
                            className="min-h-[40px] rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 flex items-center justify-center cursor-pointer"
                          >
                            <QrCode className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            data-ref-btn="none"
                            aria-label={`Record payment for ${s.studentName}`}
                            onClick={() => openDirectPaymentModal(s)}
                            className="min-h-[40px] rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center cursor-pointer"
                          >
                            <CreditCard className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            data-ref-btn="none"
                            aria-label={`Payment ledger for ${s.studentName}`}
                            onClick={() => setLedgerStudent(s)}
                            className="min-h-[40px] rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 flex items-center justify-center cursor-pointer"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            data-ref-btn="none"
                            aria-label={`Discount for ${s.studentName}`}
                            onClick={() => setAdjustingStudent(s)}
                            className="min-h-[40px] rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center cursor-pointer"
                          >
                            <Percent className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            data-ref-btn="none"
                            aria-label={`ID Card for ${s.studentName}`}
                            onClick={() => setIdCardStudent(s)}
                            className="min-h-[40px] rounded-xl bg-slate-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                          >
                            <IdCard className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5">
                          <button
                            type="button"
                            data-ref-btn="none"
                            onClick={() => setProfileStudent(s)}
                            className="min-h-[38px] px-2 rounded-xl bg-slate-100 dark:bg-white/[0.07] text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <User className="w-3.5 h-3.5" />
                            <span>Profile</span>
                          </button>
                          <button
                            type="button"
                            data-ref-btn="none"
                            onClick={() =>
                              exportAdmissionFormPdf({
                                student: s,
                                instituteName: settings?.instituteName,
                                ownerName: settings?.ownerName,
                                contactPhone: settings?.contactPhone,
                                contactAddress: settings?.contactAddress,
                              })
                            }
                            className="min-h-[38px] px-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Form</span>
                          </button>
                          <button
                            type="button"
                            data-ref-btn="none"
                            onClick={() => {
                              setEditingStudent(s);
                              setShowAdmissionModal(true);
                            }}
                            className="min-h-[38px] px-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            data-ref-btn="none"
                            onClick={() => setDeletingStudent(s)}
                            className="min-h-[38px] px-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>

                  {/* Desktop Students Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-4">Student / ID</th>
                          <th className="py-2.5 pr-4">Father / Mobile</th>
                          <th className="py-2.5 pr-4">Class / Village</th>
                          <th className="py-2.5 pr-4">Admission / Cycle</th>
                          <th className="py-2.5 pr-4 text-right">Due / Paid / Remaining</th>
                          <th className="py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredStudents.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-3 pr-4">
                            <button
                              type="button"
                              onClick={() => setProfileStudent(s)}
                              className="font-bold text-slate-950 dark:text-white hover:text-sky-700 dark:hover:text-sky-300 hover:underline text-left cursor-pointer"
                            >
                              {s.studentName}
                            </button>
                            <div className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                              {s.studentCode} ·{' '}
                              <span className={s.status === 'active' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}>
                                {s.status}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 pr-4">
                            <div>{s.fatherName}</div>
                            <div className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                              +91 {s.parentMobile}
                            </div>
                          </td>
                          <td className="py-3 pr-4">
                            <div className="font-semibold">{s.className}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">{s.village}</div>
                          </td>
                          <td className="py-3 pr-4 font-mono-num text-xs">
                            <div>{formatDateDDMMYYYY(s.admissionDate)}</div>
                            <div className="text-slate-500 dark:text-slate-400">
                              ₹{s.monthlyFee}/mo · Next: {formatDateDDMMYYYY(s.feeSummary.nextDueDate)}
                            </div>
                          </td>
                          <td className="py-3 pr-4 text-right font-mono-num text-xs">
                            <div>Due: ₹{s.feeSummary.totalFeeDue.toLocaleString('en-IN')}</div>
                            <div className="text-emerald-700 dark:text-emerald-400">
                              Paid: ₹{s.feeSummary.totalFeePaid.toLocaleString('en-IN')} ({s.feeSummary.verifiedPaymentsCount ?? 0})
                            </div>
                            <div
                              className={`font-bold ${
                                s.feeSummary.remainingFee > 0
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              Rem: ₹{s.feeSummary.remainingFee.toLocaleString('en-IN')}
                            </div>
                            {(s.feeSummary.advanceCredit ?? 0) > 0 && (
                              <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                                Advance: ₹{(s.feeSummary.advanceCredit ?? 0).toLocaleString('en-IN')}
                              </div>
                            )}
                            {s.feeSummary.latestPayment && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                Last: ₹{s.feeSummary.latestPayment.amount.toLocaleString('en-IN')} ({formatDateDDMMYYYY(s.feeSummary.latestPayment.paymentDate)})
                              </div>
                            )}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                title="Generate Exact-Amount Fee QR"
                                aria-label={`Generate exact-amount QR for ${s.studentName}`}
                                onClick={() => setQrStudent(s)}
                                className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-100 cursor-pointer"
                              >
                                <QrCode className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Record Partial Payment"
                                aria-label={`Record payment for ${s.studentName}`}
                                onClick={() => openDirectPaymentModal(s)}
                                className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 cursor-pointer"
                              >
                                <CreditCard className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Complete Payment Ledger"
                                aria-label={`Payment ledger for ${s.studentName}`}
                                onClick={() => setLedgerStudent(s)}
                                className="p-2 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400 hover:bg-sky-100 cursor-pointer"
                              >
                                <History className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Discount / Fee Adjustment"
                                aria-label={`Discount for ${s.studentName}`}
                                onClick={() => setAdjustingStudent(s)}
                                className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 hover:bg-amber-100 cursor-pointer"
                              >
                                <Percent className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Digital ID Card"
                                aria-label={`ID Card for ${s.studentName}`}
                                onClick={() => setIdCardStudent(s)}
                                className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                              >
                                <IdCard className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Download Admission Form PDF"
                                aria-label={`Download Admission Form PDF for ${s.studentName}`}
                                onClick={() =>
                                  exportAdmissionFormPdf({
                                    student: s,
                                    instituteName: settings?.instituteName,
                                    ownerName: settings?.ownerName,
                                    contactPhone: settings?.contactPhone,
                                    contactAddress: settings?.contactAddress,
                                  })
                                }
                                className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 cursor-pointer"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Student Profile"
                                aria-label={`View profile for ${s.studentName} (${s.studentCode})`}
                                onClick={() => setProfileStudent(s)}
                                className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                              >
                                <User className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Edit Student"
                                aria-label={`Edit ${s.studentName}`}
                                onClick={() => {
                                  setEditingStudent(s);
                                  setShowAdmissionModal(true);
                                }}
                                className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-100 cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Delete Student"
                                aria-label={`Delete ${s.studentName} (${s.studentCode})`}
                                onClick={() => setDeletingStudent(s)}
                                className="p-2 rounded-lg bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950 border border-red-200/70 dark:border-red-900/60 cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 3: PAYMENT VERIFICATION QUEUE */}
          {tab === 'verification' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
              <div>
                <h2 className="text-lg font-extrabold text-slate-950 dark:text-white">
                  {t(language, 'navVerification')}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Verify parent PhonePe QR UTR transactions against GUDDU SIR bank statement before updating student balance.
                </p>
              </div>

              {pendingPayments.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                  All payments are processed. Zero pending verifications.
                </p>
              ) : (
                <>
                  {/* Mobile Stacked Payment Verification Cards */}
                  <div className="md:hidden space-y-3">
                    {pendingPayments.map((p) => (
                      <article
                        key={`mob-ver-${p.id}`}
                        className="rounded-2xl border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/45 dark:bg-amber-500/[0.06] p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-slate-950 dark:text-white truncate">{p.studentName}</p>
                            <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                              {p.studentCode} · +91 {p.parentMobile}
                            </p>
                          </div>
                          <p className="font-mono-num text-lg font-extrabold text-indigo-800 dark:text-indigo-300 shrink-0">
                            ₹{p.amount.toLocaleString('en-IN')}
                          </p>
                        </div>
                        <div className="text-xs font-mono-num text-slate-600 dark:text-slate-300 space-y-1">
                          <div>UTR: <strong className="text-slate-900 dark:text-white">{p.utrNumber || 'N/A'}</strong></div>
                          <div>{formatDateDDMMYYYY(p.paymentDate)} · {p.paymentTime}</div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            data-ref-btn="none"
                            onClick={() => openVerifyPaymentModal(p)}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                          >
                            {t(language, 'verifyBtn')}
                          </button>
                          <button
                            type="button"
                            data-ref-btn="none"
                            onClick={() => handleRejectPayment(p.id)}
                            className="min-h-[44px] px-3 py-2 rounded-xl border border-red-300 dark:border-red-800 bg-white/75 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs font-bold cursor-pointer"
                          >
                            {t(language, 'rejectBtn')}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>

                  {/* Desktop Payment Verification Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-4">{t(language, 'studentName')}</th>
                          <th className="py-2.5 pr-4">{t(language, 'fatherName')} / Mobile</th>
                          <th className="py-2.5 pr-4 text-right">{t(language, 'amount')}</th>
                          <th className="py-2.5 pr-4">{t(language, 'date')} / {t(language, 'time')}</th>
                          <th className="py-2.5 pr-4">UPI Reference / UTR</th>
                          <th className="py-2.5 pr-4">{t(language, 'status')}</th>
                          <th className="py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pendingPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 pr-4">
                            <div className="font-bold">{p.studentName}</div>
                            <div className="text-xs font-mono-num text-slate-500">{p.studentCode}</div>
                          </td>
                          <td className="py-3 pr-4">
                            <div>{p.fatherName}</div>
                            <div className="text-xs font-mono-num text-slate-500">+91 {p.parentMobile}</div>
                          </td>
                          <td className="py-3 pr-4 text-right font-mono-num font-extrabold text-indigo-800 dark:text-indigo-300">
                            ₹{p.amount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 pr-4 font-mono-num text-xs">
                            {formatDateDDMMYYYY(p.paymentDate)} · {p.paymentTime}
                          </td>
                          <td className="py-3 pr-4 font-mono-num font-bold text-xs">
                            {p.utrNumber || 'N/A'}
                          </td>
                          <td className="py-3 pr-4 text-xs font-bold text-amber-700 dark:text-amber-400">
                            {t(language, 'statusPending')}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex gap-2">
                              <button
                                type="button"
                                onClick={() => openVerifyPaymentModal(p)}
                                className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                              >
                                {t(language, 'verifyBtn')}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRejectPayment(p.id)}
                                className="px-3.5 py-2 rounded-xl border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 text-xs font-bold cursor-pointer"
                              >
                                {t(language, 'rejectBtn')}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 4: COMPLETE PAYMENT HISTORY (Unlimited Partial Payments with Search & Pagination) */}
          {tab === 'payments' && (() => {
            const q = paymentSearch.trim().toLowerCase();
            const searchedPayments = q
              ? filteredPayments.filter(
                  (p) =>
                    p.receiptNo.toLowerCase().includes(q) ||
                    (p.studentName || '').toLowerCase().includes(q) ||
                    (p.studentCode || '').toLowerCase().includes(q) ||
                    (p.utrNumber || '').toLowerCase().includes(q) ||
                    p.paymentDate.includes(q) ||
                    p.paymentMethod.toLowerCase().includes(q) ||
                    String(p.amount).includes(q)
                )
              : filteredPayments;
            const totalPages = Math.max(1, Math.ceil(searchedPayments.length / paymentPageSize));
            const safePage = Math.min(paymentPage, totalPages);
            const pagedPayments = searchedPayments.slice(
              (safePage - 1) * paymentPageSize,
              safePage * paymentPageSize
            );

            return (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold">{t(language, 'paymentHistoryTitle')}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                      {searchedPayments.length} transactions shown (unlimited history supported)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={paymentSearch}
                        onChange={(e) => {
                          setPaymentSearch(e.target.value);
                          setPaymentPage(1);
                        }}
                        placeholder="Search student, TXN ID, UTR, date..."
                        className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                      {(['all', 'verified', 'pending', 'rejected'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            setPaymentStatusFilter(st);
                            setPaymentPage(1);
                          }}
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg capitalize cursor-pointer ${
                            paymentStatusFilter === st
                              ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                    <select
                      aria-label="Rows per page"
                      value={paymentPageSize}
                      onChange={(e) => {
                        setPaymentPageSize(Number(e.target.value));
                        setPaymentPage(1);
                      }}
                      className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value={25}>25 / page</option>
                      <option value={50}>50 / page</option>
                      <option value={100}>100 / page</option>
                    </select>
                  </div>
                </div>

                {searchedPayments.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                    {t(language, 'noRecords')}
                  </p>
                ) : (
                  <>
                    {/* Mobile Stacked Payment History Cards */}
                    <div className="md:hidden space-y-3">
                      {pagedPayments.map((p) => {
                        const matchedStudent = students.find((st) => st.id === p.studentId);
                        return (
                          <article
                            key={`mob-pay-${p.id}`}
                            className="rounded-2xl border border-slate-200/85 dark:border-white/[0.10] bg-white/80 dark:bg-white/[0.04] p-3.5 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-bold text-slate-950 dark:text-white truncate">
                                  {p.studentName}
                                </p>
                                <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400 truncate">
                                  {p.receiptNo} · {formatDateDDMMYYYY(p.paymentDate)}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="font-mono-num text-base font-extrabold text-slate-950 dark:text-white">
                                  ₹{p.amount.toLocaleString('en-IN')}
                                </p>
                                <span
                                  className={`text-[11px] font-bold capitalize ${
                                    p.status === 'verified'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : p.status === 'pending'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-red-700 dark:text-red-400'
                                  }`}
                                >
                                  {p.paymentMethod} · {p.status}
                                </span>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-200/70 dark:border-white/[0.08]">
                              <button
                                type="button"
                                data-ref-btn="none"
                                onClick={() => setActiveReceipt(p)}
                                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/[0.08] text-slate-800 dark:text-slate-100 text-xs font-bold cursor-pointer"
                              >
                                View Receipt
                              </button>
                              <button
                                type="button"
                                data-ref-btn="none"
                                onClick={() =>
                                  exportPaymentReceiptPdf({
                                    payment: p,
                                    studentName: p.studentName || matchedStudent?.studentName || '',
                                    fatherName: p.fatherName || matchedStudent?.fatherName || '—',
                                    studentCode: p.studentCode || matchedStudent?.studentCode || '—',
                                    className: p.className || matchedStudent?.className || '—',
                                    village: p.village || matchedStudent?.village || '—',
                                    instituteName: settings?.instituteName || 'Siddhant Mathematics Class',
                                    ownerName: settings?.ownerName || 'GUDDU SIR',
                                  })
                                }
                                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>PDF</span>
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>

                    {/* Desktop Payment History Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                            <th className="py-2.5 pr-4">{t(language, 'paymentId')}</th>
                            <th className="py-2.5 pr-4">{t(language, 'studentName')}</th>
                            <th className="py-2.5 pr-4">{t(language, 'date')} / {t(language, 'time')}</th>
                            <th className="py-2.5 pr-4 text-right">Current Payment</th>
                            <th className="py-2.5 pr-4 text-right">Total Paid</th>
                            <th className="py-2.5 pr-4 text-right">{t(language, 'balanceAfter')}</th>
                            <th className="py-2.5 pr-4">{t(language, 'method')} / {t(language, 'status')}</th>
                            <th className="py-2.5 text-right">Receipt</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {pagedPayments.map((p) => {
                            const matchedStudent = students.find((st) => st.id === p.studentId);
                            return (
                              <tr key={p.id}>
                                <td className="py-3 pr-4">
                                  <div className="flex items-center gap-1.5">
                                    {p.transactionIndex != null && (
                                      <span className="font-mono-num text-[11px] font-bold text-sky-700 dark:text-sky-400">
                                        #{p.transactionIndex}
                                      </span>
                                    )}
                                    <span className="font-mono-num text-xs font-semibold">{p.receiptNo}</span>
                                  </div>
                                  {p.utrNumber && (
                                    <div className="font-mono-num text-[11px] text-slate-500">{p.utrNumber}</div>
                                  )}
                                </td>
                                <td className="py-3 pr-4">
                                  {matchedStudent ? (
                                    <button
                                      type="button"
                                      onClick={() => setLedgerStudent(matchedStudent)}
                                      className="text-left hover:underline cursor-pointer"
                                    >
                                      <div className="font-bold text-sky-800 dark:text-sky-300">{p.studentName}</div>
                                      <div className="text-xs text-slate-500">{p.studentCode}</div>
                                    </button>
                                  ) : (
                                    <>
                                      <div className="font-bold">{p.studentName}</div>
                                      <div className="text-xs text-slate-500">{p.studentCode}</div>
                                    </>
                                  )}
                                </td>
                                <td className="py-3 pr-4 font-mono-num text-xs whitespace-nowrap">
                                  {formatDateDDMMYYYY(p.paymentDate)} · {p.paymentTime}
                                </td>
                                <td className="py-3 pr-4 text-right font-mono-num font-bold whitespace-nowrap">
                                  ₹{p.amount.toLocaleString('en-IN')}
                                </td>
                                <td className="py-3 pr-4 text-right font-mono-num font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                  {p.totalPaidAfter != null ? `₹${p.totalPaidAfter.toLocaleString('en-IN')}` : '—'}
                                </td>
                                <td className="py-3 pr-4 text-right font-mono-num whitespace-nowrap">
                                  {p.balanceAfter != null ? `₹${p.balanceAfter.toLocaleString('en-IN')}` : '—'}
                                </td>
                                <td className="py-3 pr-4 text-xs">
                                  <div>{p.paymentMethod}</div>
                                  <span
                                    className={`font-bold capitalize ${
                                      p.status === 'verified'
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : p.status === 'pending'
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-red-700 dark:text-red-400'
                                    }`}
                                  >
                                    {p.status}
                                  </span>
                                </td>
                                <td className="py-3 text-right">
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setActiveReceipt(p)}
                                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-950 cursor-pointer"
                                    >
                                      View
                                    </button>
                                    <button
                                      type="button"
                                      title="Download Fee Receipt PDF"
                                      aria-label={`Download Fee Receipt PDF for ${p.studentName || p.receiptNo}`}
                                      onClick={() =>
                                        exportPaymentReceiptPdf({
                                          payment: p,
                                          studentName: p.studentName || matchedStudent?.studentName || '',
                                          fatherName: p.fatherName || matchedStudent?.fatherName || '—',
                                          studentCode: p.studentCode || matchedStudent?.studentCode || '—',
                                          className: p.className || matchedStudent?.className || '—',
                                          village: p.village || matchedStudent?.village || '—',
                                          instituteName: settings?.instituteName || 'Siddhant Mathematics Class',
                                          ownerName: settings?.ownerName || 'GUDDU SIR',
                                        })
                                      }
                                      className="px-2.5 py-1.5 rounded-lg bg-indigo-900 dark:bg-indigo-600 hover:bg-indigo-800 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Download</span>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {totalPages > 1 && (
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                        <span className="font-mono-num">
                          Showing {(safePage - 1) * paymentPageSize + 1}–
                          {Math.min(safePage * paymentPageSize, searchedPayments.length)} of {searchedPayments.length}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={safePage <= 1}
                            onClick={() => setPaymentPage((p) => Math.max(1, p - 1))}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>Prev</span>
                          </button>
                          <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                            Page {safePage} / {totalPages}
                          </span>
                          <button
                            type="button"
                            disabled={safePage >= totalPages}
                            onClick={() => setPaymentPage((p) => Math.min(totalPages, p + 1))}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>Next</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })()}

          {/* TAB 5: ATTENDANCE MANAGEMENT */}
          {tab === 'attendance' && (() => {
            const activeStudents = students.filter((s) => s.status === 'active');
            const availableClasses = Array.from(
              new Set(activeStudents.map((s) => s.className).filter(Boolean))
            ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
            const effectiveClassFilter =
              attendanceClassFilter !== 'all' && !availableClasses.includes(attendanceClassFilter)
                ? 'all'
                : attendanceClassFilter;
            const visibleStudents =
              effectiveClassFilter === 'all'
                ? activeStudents
                : activeStudents.filter((s) => s.className === effectiveClassFilter);
            const bulkScopeName = effectiveClassFilter === 'all' ? 'All Classes' : effectiveClassFilter;

            let threeDayCount = 0;
            let twoDayWarningCount = 0;
            let presentCount = 0;
            let absentCount = 0;
            let lateCount = 0;
            for (const s of visibleStudents) {
              const info = attendanceStreaks[s.id];
              const current = attendanceMap[s.id] || 'present';
              if (current === 'present') presentCount += 1;
              else if (current === 'absent') absentCount += 1;
              else lateCount += 1;
              const projectedDays =
                current === 'absent'
                  ? Math.max(info?.streakDays ?? 0, (info?.priorStreakDays ?? 0) + 1)
                  : info?.streakDays ?? 0;
              if (projectedDays >= 3) {
                threeDayCount += 1;
              } else if (projectedDays === 2 || (info?.priorStreakDays ?? 0) >= 2) {
                twoDayWarningCount += 1;
              }
            }

            return (
              <div className="space-y-5">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-extrabold">{t(language, 'navAttendance')}</h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Mark daily or whole-class attendance · Automatic parent SMS triggers on 3 consecutive absent days
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="date"
                        value={attendanceDate}
                        onChange={(e) => setAttendanceDate(e.target.value)}
                        aria-label="Attendance Date"
                        className="px-3.5 py-2 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={handleSaveAttendance}
                        disabled={savingAttendance || visibleStudents.length === 0}
                        className="px-5 py-2 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                      >
                        {savingAttendance ? 'Saving...' : t(language, 'saveBtn')}
                      </button>
                    </div>
                  </div>

                  {/* Single-Click Bulk Class Attendance Toolbar */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="attendance-class-select"
                          className="text-xs font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                        >
                          Class:
                        </label>
                        <select
                          id="attendance-class-select"
                          value={effectiveClassFilter}
                          onChange={(e) => setAttendanceClassFilter(e.target.value)}
                          className="px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        >
                          <option value="all">All Classes ({activeStudents.length})</option>
                          {availableClasses.map((cls) => {
                            const count = activeStudents.filter((s) => s.className === cls).length;
                            return (
                              <option key={cls} value={cls}>
                                {cls} ({count})
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-mono-num">
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                          Present: {presentCount}
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-red-700 dark:text-red-400 font-bold">
                          Absent: {absentCount}
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-amber-700 dark:text-amber-400 font-bold">
                          Late: {lateCount}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingAttendance || visibleStudents.length === 0}
                        onClick={() => handleBulkAttendance('present')}
                        className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark {bulkScopeName} Present</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingAttendance || visibleStudents.length === 0}
                        onClick={() => handleBulkAttendance('absent')}
                        className="px-3.5 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Mark {bulkScopeName} Absent</span>
                      </button>
                    </div>
                  </div>

                  {/* 3-Day Consecutive Absence Auto-SMS Policy Strip */}
                  <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                          3-Day Consecutive Absence Auto-SMS Alert Active
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                          When a student is saved as Absent for 3 consecutive calendar days, a localized parent SMS notification is triggered automatically (deduplicated per student/day).
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs font-bold">
                      <span
                        className={`px-3 py-1.5 rounded-lg border font-mono-num ${
                          threeDayCount > 0
                            ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                            : 'bg-white/80 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        3+ Days Absent: {threeDayCount}
                      </span>
                      <span
                        className={`px-3 py-1.5 rounded-lg border font-mono-num ${
                          twoDayWarningCount > 0
                            ? 'bg-amber-100/80 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                            : 'bg-white/80 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        2-Day Warning: {twoDayWarningCount}
                      </span>
                      <span className="px-3 py-1.5 rounded-lg border bg-white/80 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-indigo-800 dark:text-indigo-300 font-mono-num">
                        Alerts Logged: {recentAbsenceAlerts.length}
                      </span>
                    </div>
                  </div>

                  {/* Newly Triggered Alerts Banner (after Save) */}
                  {triggeredAbsenceAlerts.length > 0 && (
                    <div
                      role="status"
                      className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50/80 dark:bg-red-950/30 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2 text-red-800 dark:text-red-300 font-extrabold text-sm">
                          <Bell className="w-4 h-4 shrink-0" />
                          <span>
                            Auto-Triggered {triggeredAbsenceAlerts.length} Consecutive Absence Parent SMS Alert
                            {triggeredAbsenceAlerts.length > 1 ? 's' : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTriggeredAbsenceAlerts([])}
                          aria-label="Dismiss triggered absence alerts"
                          className="text-red-700 dark:text-red-300 hover:opacity-75 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="space-y-2.5">
                        {triggeredAbsenceAlerts.map((alert) => {
                          const statusText =
                            alert.status === 'sent'
                              ? 'SMS Sent'
                              : alert.status === 'failed'
                              ? 'SMS Gateway Error'
                              : 'SMS Logged (Gateway Not Connected)';
                          return (
                            <div
                              key={`${alert.studentId}-${alert.notificationId ?? 'new'}`}
                              className="rounded-xl bg-white dark:bg-slate-900 border border-red-200/80 dark:border-red-900/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                                  <span>{alert.studentName}</span>
                                  <span className="text-xs font-mono-num text-slate-500">
                                    {alert.studentCode} · {alert.className} · +91 {alert.parentMobile}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className="font-bold text-red-700 dark:text-red-400">
                                    {alert.streakDays} consecutive days absent (
                                    {alert.streakDates.map(formatDateDDMMYYYY).join(', ')})
                                  </span>
                                  <span className="text-slate-400">·</span>
                                  <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                                    {statusText}
                                  </span>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSmsPreviewTitle(`3-Day Absence Alert — ${alert.studentName}`);
                                    setSmsPreviewModal(alert.messageBody);
                                  }}
                                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  View SMS
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSendAbsenceWhatsapp(alert)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>Also WhatsApp</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Active Students Daily Attendance Roster */}
                  {visibleStudents.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">{t(language, 'noRecords')}</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {visibleStudents.map((s) => {
                        const current = attendanceMap[s.id] || 'present';
                        const streak = attendanceStreaks[s.id];
                        const priorDays = streak?.priorStreakDays ?? 0;
                        const savedStreakDays = streak?.streakDays ?? 0;
                        const alertedOnDate = Boolean(streak?.alertedOnDate);
                        const willTriggerOnSave = current === 'absent' && priorDays >= 2 && !alertedOnDate;
                        const isTwoDayWarning =
                          !willTriggerOnSave &&
                          !alertedOnDate &&
                          ((current === 'absent' && priorDays === 1) ||
                            (current !== 'absent' && priorDays >= 2) ||
                            savedStreakDays === 2);

                        return (
                          <div key={s.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-sm">{s.studentName}</span>
                                {alertedOnDate && current === 'absent' && (
                                  <span className="px-2 py-0.5 rounded-md bg-red-100 dark:bg-red-950/70 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-900 text-[11px] font-bold">
                                    {Math.max(savedStreakDays, 3)} Days Absent · SMS Triggered
                                  </span>
                                )}
                                {willTriggerOnSave && (
                                  <span className="px-2 py-0.5 rounded-md bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-300 dark:border-red-800 text-[11px] font-bold">
                                    Day {priorDays + 1} Absent · Auto SMS on Save
                                  </span>
                                )}
                                {isTwoDayWarning && (
                                  <span className="px-2 py-0.5 rounded-md bg-amber-100/90 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-[11px] font-bold">
                                    {priorDays >= 2
                                      ? `${priorDays} Prior Absent Days`
                                      : '2 Consecutive Absent Days'}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500">
                                {s.studentCode} · {s.className} · {s.village} · +91 {s.parentMobile}
                              </div>
                              {(streak?.streakDates?.length ?? 0) >= 2 && (
                                <div className="text-[11px] font-mono-num text-red-700 dark:text-red-400">
                                  Absent streak: {streak!.streakDates.map(formatDateDDMMYYYY).join(' → ')}
                                </div>
                              )}
                              {(streak?.streakDates?.length ?? 0) < 2 && priorDays >= 2 && (
                                <div className="text-[11px] font-mono-num text-amber-700 dark:text-amber-400">
                                  Previous absent days: {streak!.priorStreakDates.map(formatDateDDMMYYYY).join(' → ')}
                                </div>
                              )}
                            </div>
                            <div className="w-full sm:w-auto grid grid-cols-3 sm:flex items-center gap-1.5">
                              {(['present', 'absent', 'late'] as const).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  data-ref-btn="none"
                                  aria-label={`Mark ${s.studentName} as ${st}`}
                                  onClick={() => setAttendanceMap((prev) => ({ ...prev, [s.id]: st }))}
                                  className={`min-h-[42px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-lg text-xs font-bold capitalize border active:scale-[0.96] transition-transform cursor-pointer ${
                                    current === st
                                      ? st === 'present'
                                        ? 'bg-emerald-700 border-emerald-700 text-white'
                                        : st === 'late'
                                        ? 'bg-amber-600 border-amber-600 text-white'
                                        : 'bg-red-700 border-red-700 text-white'
                                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {st}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Recent 3-Day Consecutive Absence Notifications Log */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-extrabold">Recent 3-Day Consecutive Absence Alerts</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Automatic parent SMS & WhatsApp alerts triggered from daily attendance records
                      </p>
                    </div>
                    <span className="text-xs font-mono-num text-slate-500">
                      {recentAbsenceAlerts.length} record{recentAbsenceAlerts.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  {recentAbsenceAlerts.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No consecutive 3-day absence alerts triggered yet. Alerts appear here automatically as soon as any student is marked absent for 3 days in a row.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {recentAbsenceAlerts.map((n) => {
                        const statusLabel =
                          n.status === 'sent'
                            ? 'Sent'
                            : n.status === 'failed'
                            ? 'Failed'
                            : 'Logged (Gateway Not Connected)';
                        return (
                          <div key={n.id} className="py-3 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                              <span>
                                <strong className="uppercase text-red-700 dark:text-red-400">
                                  {n.channel.replace('_', ' ')}
                                </strong>{' '}
                                · {n.studentName || 'Student'} · +91 {n.recipientMobile}
                              </span>
                              <div className="flex items-center gap-3">
                                <span className="font-mono-num">
                                  <strong
                                    className={
                                      n.status === 'sent'
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : n.status === 'failed'
                                        ? 'text-red-700 dark:text-red-400'
                                        : 'text-amber-700 dark:text-amber-400'
                                    }
                                  >
                                    {statusLabel}
                                  </strong>{' '}
                                  · {new Date(n.createdAt).toLocaleString()}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSmsPreviewTitle(`Absence Alert — ${n.studentName || 'Parent SMS'}`);
                                    setSmsPreviewModal(n.messageBody);
                                  }}
                                  className="text-indigo-700 dark:text-indigo-400 font-bold hover:underline cursor-pointer"
                                >
                                  Preview
                                </button>
                              </div>
                            </div>
                            <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line">
                              {n.messageBody}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* TAB 6: MONTHLY REPORTS WITH PDF & EXCEL EXPORT */}
          {tab === 'reports' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold">{t(language, 'navReports')}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Monthly fees generated, collected, remaining balance, and export
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="month"
                    value={reportMonth}
                    onChange={(e) => setReportMonth(e.target.value)}
                    aria-label="Report Month"
                    className="px-3.5 py-2 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  {report && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          exportMonthlyReportPdf(report, settings?.instituteName)
                        }
                        className="px-4 py-2 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-4 h-4" />
                        <span>Download PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => exportMonthlyReportExcel(report, settings?.instituteName)}
                        className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-4 h-4" />
                        <span>Download Excel</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {report && (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                      <p className="text-xs text-slate-500">Monthly Generated</p>
                      <p className="text-xl font-mono-num font-extrabold mt-1">
                        ₹{report.totalFeesGenerated.toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40">
                      <p className="text-xs text-emerald-700 dark:text-emerald-400">Monthly Collected</p>
                      <p className="text-xl font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">
                        ₹{report.totalFeesCollected.toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40">
                      <p className="text-xs text-red-700 dark:text-red-400">Remaining Fees</p>
                      <p className="text-xl font-mono-num font-extrabold text-red-700 dark:text-red-400 mt-1">
                        ₹{report.totalRemainingFees.toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                      <p className="text-xs text-slate-500">Paid Students</p>
                      <p className="text-xl font-mono-num font-extrabold mt-1">{report.paidStudentsCount}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40">
                      <p className="text-xs text-amber-700 dark:text-amber-400">Pending Students</p>
                      <p className="text-xl font-mono-num font-extrabold text-amber-700 dark:text-amber-400 mt-1">
                        {report.pendingStudentsCount}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                          <th className="py-2 pr-4">ID / Student</th>
                          <th className="py-2 pr-4">Class / Village</th>
                          <th className="py-2 pr-4 text-right">Monthly Fee</th>
                          <th className="py-2 pr-4 text-right">Total Due</th>
                          <th className="py-2 pr-4 text-right">Total Paid</th>
                          <th className="py-2 pr-4 text-right">Remaining</th>
                          <th className="py-2 text-right">Paid ({report.month})</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {report.students.map((row) => (
                          <tr key={row.studentCode}>
                            <td className="py-2.5 pr-4">
                              <div className="font-bold">{row.studentName}</div>
                              <div className="text-xs font-mono-num text-slate-500">{row.studentCode}</div>
                            </td>
                            <td className="py-2.5 pr-4 text-xs">
                              {row.className} · {row.village}
                            </td>
                            <td className="py-2.5 pr-4 text-right font-mono-num">₹{row.monthlyFee}</td>
                            <td className="py-2.5 pr-4 text-right font-mono-num">₹{row.totalDue}</td>
                            <td className="py-2.5 pr-4 text-right font-mono-num text-emerald-700 dark:text-emerald-400">
                              ₹{row.totalPaid}
                            </td>
                            <td className="py-2.5 pr-4 text-right font-mono-num font-bold text-red-700 dark:text-red-400">
                              ₹{row.remainingFee}
                            </td>
                            <td className="py-2.5 text-right font-mono-num font-semibold">
                              ₹{row.monthCollected}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 7: AUTOMATIC SMS, FEE REMINDERS & AI VOICE CALLING */}
          {tab === 'aivoice' && (
            <div className="space-y-6">
              <Suspense fallback={<SubPanelLoader />}>
                <NotificationManager
                  token={token}
                  students={students}
                  notifications={notifications}
                  stats={notificationStats}
                  gatewayStatus={smsGatewayStatus}
                  onRefreshNotifications={refreshNotifications}
                  onStudentUpdated={async () => {
                    await loadCore();
                    await refreshNotifications();
                  }}
                  onFlash={flash}
                />
              </Suspense>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-extrabold">AI Automatic Voice Calling & WhatsApp Reminders</h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                      Automatically calls parents with pending fees in their preferred language (respecting consent & 24h anti-spam cooldown).
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={voiceBusy}
                      onClick={() => handlePreviewAiVoice(students.find((s) => s.feeSummary.remainingFee > 0))}
                      className="px-4 py-2.5 rounded-xl border border-indigo-300 dark:border-indigo-700 text-indigo-800 dark:text-indigo-300 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4" />
                      <span>{voiceBusy ? 'Generating...' : 'Play Live AI Voice Preview'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={voiceBusy}
                      onClick={() => handleRunAiCalling(true)}
                      className="px-4 py-2.5 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <PhoneCall className="w-4 h-4" />
                      <span>Run Due-Fee Voice Calls</span>
                    </button>
                  </div>
                </div>

                {previewScript && (
                  <div className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-900 space-y-3">
                    <p className="text-xs font-bold text-indigo-800 dark:text-indigo-300">
                      AI Voice Call Script Preview
                    </p>
                    <p className="text-sm text-slate-900 dark:text-slate-100">{previewScript}</p>
                    {previewAudioUrl && (
                      <audio controls autoPlay src={previewAudioUrl} className="w-full h-10" />
                    )}
                  </div>
                )}

                {/* Students with pending fees ready for SMS / WhatsApp reminder */}
                <div className="space-y-2">
                  <h3 className="text-sm font-bold">Students with Pending Fees</h3>
                  {students.filter((s) => s.feeSummary.remainingFee > 0 && s.status === 'active').length === 0 ? (
                    <p className="text-sm text-slate-500">No students have pending fees right now.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {students
                        .filter((s) => s.feeSummary.remainingFee > 0 && s.status === 'active')
                        .map((s) => (
                          <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="text-sm">
                              <span className="font-bold">{s.studentName}</span> · +91 {s.parentMobile} ·{' '}
                              <span className="font-mono-num font-bold text-red-700 dark:text-red-400">
                                ₹{s.feeSummary.remainingFee} due
                              </span>{' '}
                              · Lang: {s.preferredLanguage.toUpperCase()} · Consent:{' '}
                              {s.callConsent ? 'Yes' : 'Opted Out'}
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleSendManualReminder(s, 'sms')}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>SMS</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSendManualReminder(s, 'whatsapp')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>WhatsApp</span>
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 8: COACHING HOLIDAYS & ANNOUNCEMENTS */}
          {tab === 'announcements' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleCreateAnnouncement}
                className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 h-fit"
              >
                <h2 className="text-lg font-extrabold">Post Holiday / Announcement</h2>
                <div>
                  <label htmlFor="ann-title" className="block text-xs font-bold mb-1">
                    Title
                  </label>
                  <input
                    id="ann-title"
                    type="text"
                    required
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="e.g. Holi Holiday Notice"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ann-cat" className="block text-xs font-bold mb-1">
                      Category
                    </label>
                    <select
                      id="ann-cat"
                      value={annCategory}
                      onChange={(e) => setAnnCategory(e.target.value as any)}
                      className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="holiday">Holiday</option>
                      <option value="notice">General Notice</option>
                      <option value="exam">Exam / Test</option>
                      <option value="fee">Fee Notice</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ann-date" className="block text-xs font-bold mb-1">
                      Event Date
                    </label>
                    <input
                      id="ann-date"
                      type="date"
                      value={annDate}
                      onChange={(e) => setAnnDate(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="ann-msg" className="block text-xs font-bold mb-1">
                    Message
                  </label>
                  <textarea
                    id="ann-msg"
                    rows={3}
                    required
                    value={annMessage}
                    onChange={(e) => setAnnMessage(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={annBroadcast}
                    onChange={(e) => setAnnBroadcast(e.target.checked)}
                    className="w-4 h-4 accent-indigo-700"
                  />
                  <span>Also queue SMS notification to all active parents</span>
                </label>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white text-sm font-bold cursor-pointer"
                >
                  Publish Announcement
                </button>
              </form>

              <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
                <h2 className="text-lg font-extrabold">Published Notices ({announcements.length})</h2>
                {announcements.length === 0 ? (
                  <p className="text-sm text-slate-500">{t(language, 'noRecords')}</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {announcements.map((a) => (
                      <div key={a.id} className="py-3 flex items-start justify-between gap-4">
                        <div>
                          <div className="text-xs text-slate-500">
                            <strong className="uppercase text-indigo-700 dark:text-indigo-400">{a.category}</strong>
                            {a.eventDate ? ` · ${formatDateDDMMYYYY(a.eventDate)}` : ''}
                          </div>
                          <h3 className="font-bold text-sm mt-0.5">{a.title}</h3>
                          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{a.message}</p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Delete ${a.title}`}
                          onClick={() => handleDeleteAnnouncement(a.id)}
                          className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 9: ADMIN ACTIVITY AUDIT HISTORY & SECURE DATABASE BACKUP */}
          {tab === 'audit' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold">Secure Database Backup</h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Download a full JSON snapshot of students, monthly fee cycles, adjustments, payments, attendance, and notifications from PostgreSQL.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="px-5 py-2.5 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Backup (.json)</span>
                </button>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
                <h2 className="text-lg font-extrabold">Admin Activity & Security Audit History</h2>
                {auditLogs.length === 0 ? (
                  <p className="text-sm text-slate-500">{t(language, 'noRecords')}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2 pr-4">Time</th>
                          <th className="py-2 pr-4">Actor</th>
                          <th className="py-2 pr-4">Action</th>
                          <th className="py-2">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2.5 pr-4 font-mono-num whitespace-nowrap text-slate-500">
                              {new Date(log.createdAt).toLocaleString()}
                            </td>
                            <td className="py-2.5 pr-4 font-semibold">
                              {log.actor} ({log.role})
                            </td>
                            <td className="py-2.5 pr-4 font-mono-num font-bold text-indigo-700 dark:text-indigo-400">
                              {log.action}
                            </td>
                            <td className="py-2.5 text-slate-700 dark:text-slate-300">{log.details}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: MANAGE DIRECTOR & TEACHERS */}
          {tab === 'faculty' && (
            <Suspense fallback={<SubPanelLoader />}>
              <AdminFacultyManager token={token} onFlash={flash} />
            </Suspense>
          )}

          {/* TAB 10: INSTITUTE, PHONEPE ACCOUNT, LOGIN CREDENTIALS & AI CALLING SETTINGS */}
          {tab === 'settings' && (
            <div className="space-y-6 max-w-2xl">
              <OwnerCredentialsCard
                token={token}
                currentUsername={
                  settings?.credentialsManagedByEnv
                    ? ownerUsername
                    : settings?.username || ownerUsername
                }
                credentialsManagedByEnv={settings?.credentialsManagedByEnv}
                onCredentialsUpdated={(nextToken, nextUsername) => {
                  setSettings((prev) => (prev ? { ...prev, username: nextUsername } : prev));
                  onCredentialsUpdated?.(nextToken, nextUsername);
                }}
                onFlash={flash}
              />

              <form
                onSubmit={handleSaveSettings}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5"
              >
                <h2 className="text-lg font-extrabold">Institute, PhonePe & AI Voice Calling Settings</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="set-inst" className="block text-xs font-bold mb-1">
                      Coaching Institute Name
                    </label>
                    <input
                      id="set-inst"
                      type="text"
                      value={settingsForm.instituteName || ''}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, instituteName: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-owner" className="block text-xs font-bold mb-1">
                      Owner / Director Name
                    </label>
                    <input
                      id="set-owner"
                      type="text"
                      value={settingsForm.ownerName || ''}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, ownerName: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-upi" className="block text-xs font-bold mb-1">
                      PhonePe QR Account Name
                    </label>
                    <input
                      id="set-upi"
                      type="text"
                      value={settingsForm.upiAccountName || 'GUDDU SIR'}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, upiAccountName: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-phone" className="block text-xs font-bold mb-1">
                      Contact Phone
                    </label>
                    <input
                      id="set-phone"
                      type="text"
                      value={settingsForm.contactPhone || ''}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, contactPhone: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-wa" className="block text-xs font-bold mb-1">
                      WhatsApp Support Number
                    </label>
                    <input
                      id="set-wa"
                      type="text"
                      value={settingsForm.contactWhatsapp || ''}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, contactWhatsapp: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-addr" className="block text-xs font-bold mb-1">
                      Coaching Address
                    </label>
                    <input
                      id="set-addr"
                      type="text"
                      value={settingsForm.contactAddress || ''}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, contactAddress: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <label className="inline-flex items-center gap-2.5 text-sm font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settingsForm.aiCallingEnabled)}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, aiCallingEnabled: e.target.checked }))}
                      className="w-4 h-4 accent-indigo-700"
                    />
                    <span>Enable Automatic AI Voice Calling Reminders</span>
                  </label>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="set-days" className="block text-xs font-bold mb-1">
                        Reminder Days Before
                      </label>
                      <input
                        id="set-days"
                        type="number"
                        min={0}
                        max={15}
                        value={settingsForm.reminderDaysBefore ?? 2}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, reminderDaysBefore: Number(e.target.value) }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label htmlFor="set-start" className="block text-xs font-bold mb-1">
                        Call Start Hour (IST)
                      </label>
                      <input
                        id="set-start"
                        type="number"
                        min={7}
                        max={20}
                        value={settingsForm.callingStartHour ?? 9}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, callingStartHour: Number(e.target.value) }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label htmlFor="set-end" className="block text-xs font-bold mb-1">
                        Call End Hour (IST)
                      </label>
                      <input
                        id="set-end"
                        type="number"
                        min={8}
                        max={21}
                        value={settingsForm.callingEndHour ?? 19}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, callingEndHour: Number(e.target.value) }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white text-sm font-bold cursor-pointer"
                >
                  {t(language, 'saveBtn')}
                </button>
              </form>
            </div>
          )}

          {tab === 'calculator' && (
            <Suspense fallback={<SubPanelLoader />}>
              <FinancialCalculator language={language} liveStats={stats} />
            </Suspense>
          )}

          {tab === 'storage' && (
            <Suspense fallback={<SubPanelLoader />}>
              <CloudStorageManager
                token={token}
                ownerUsername={ownerUsername}
                instituteName={settings?.instituteName}
                onFlash={flash}
              />
            </Suspense>
          )}
        </main>
      </div>

      {/* Modals */}
      {showAdmissionModal && (
        <StudentAdmissionModal
          token={token}
          language={language}
          editingStudent={editingStudent}
          onClose={() => {
            setShowAdmissionModal(false);
            setEditingStudent(null);
          }}
          onSaved={handleAdmissionSaved}
          onRequestDelete={(st) => setDeletingStudent(st)}
        />
      )}

      {profileStudent && (
        <StudentProfileModal
          student={students.find((s) => s.id === profileStudent.id) || profileStudent}
          language={language}
          instituteName={settings?.instituteName}
          ownerName={settings?.ownerName}
          contactPhone={settings?.contactPhone}
          contactAddress={settings?.contactAddress}
          onClose={() => setProfileStudent(null)}
          onEdit={(st) => {
            setProfileStudent(null);
            setEditingStudent(st);
            setShowAdmissionModal(true);
          }}
          onOpenLedger={(st) => {
            setProfileStudent(null);
            setLedgerStudent(st);
          }}
          onRecordPayment={(st) => {
            setProfileStudent(null);
            openDirectPaymentModal(st);
          }}
          onOpenIdCard={(st) => {
            setProfileStudent(null);
            setIdCardStudent(st);
          }}
          onRequestDelete={(st) => setDeletingStudent(st)}
        />
      )}

      {adjustingStudent && (
        <FeeAdjustmentModal
          token={token}
          student={adjustingStudent}
          onClose={() => setAdjustingStudent(null)}
          onSaved={() => {
            flash('success', 'Fee adjustment applied with audit record.');
            loadCore();
          }}
        />
      )}

      {idCardStudent && (
        <StudentIdCardModal
          student={idCardStudent}
          instituteName={settings?.instituteName || 'Siddhant Mathematics Class'}
          contactPhone={settings?.contactPhone || '+91 73720 35506'}
          language={language}
          onClose={() => setIdCardStudent(null)}
        />
      )}

      {ledgerStudent && (
        <StudentPaymentLedgerModal
          student={students.find((s) => s.id === ledgerStudent.id) || ledgerStudent}
          token={token}
          language={language}
          instituteName={settings?.instituteName}
          ownerName={settings?.ownerName}
          refreshTick={ledgerRefreshTick}
          onClose={() => setLedgerStudent(null)}
          onRecordPayment={(st) => openDirectPaymentModal(st)}
          onViewReceipt={(payment) => setActiveReceipt(payment)}
        />
      )}

      {deletingStudent && (
        <DeleteStudentModal
          student={students.find((s) => s.id === deletingStudent.id) || deletingStudent}
          token={token}
          onClose={() => setDeletingStudent(null)}
          onDeleted={handleStudentDeleted}
        />
      )}

      {qrStudent && (
        <OwnerFeeQrModal
          student={students.find((s) => s.id === qrStudent.id) || qrStudent}
          instituteName={settings?.instituteName || 'SIDDHANT MATHEMATICS CLASS'}
          token={token}
          onClose={() => setQrStudent(null)}
        />
      )}

      {verifyingPayment && (() => {
        const targetStudent = students.find((s) => s.id === verifyingPayment.studentId);
        const currentDue = targetStudent?.feeSummary.totalFeeDue ?? 0;
        const currentPaid = targetStudent?.feeSummary.totalFeePaid ?? 0;
        const currentRem = targetStudent ? Math.max(0, targetStudent.feeSummary.remainingFee) : 0;
        const liveMatchCheck = verifyAmountInput.trim()
          ? validateVerifiedAmountMatchesRequest({
              requestedAmount: verifyingPayment.amount,
              verifiedAmountInput: verifyAmountInput,
            })
          : null;
        const liveVerifyValidation =
          liveMatchCheck?.ok && liveMatchCheck.amount !== undefined
            ? validatePartialPaymentRequest({
                amount: liveMatchCheck.amount,
                totalCourseFee: currentDue,
                currentTotalPaid: currentPaid,
                allowExcess: false,
              })
            : null;
        const isReadyToVerify = Boolean(liveMatchCheck?.ok && liveVerifyValidation?.ok);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="verify-payment-modal-title"
            className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          >
            <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 my-auto">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 id="verify-payment-modal-title" className="text-lg font-extrabold text-slate-950 dark:text-white">
                    Verify Received Payment
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Check your Bank / PhonePe statement. Verified received amount must exactly match the requested amount.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => !verifyBusy && setVerifyingPayment(null)}
                  aria-label="Close verify dialog"
                  className="cursor-pointer shrink-0 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Student</span>
                  <span className="font-bold text-slate-950 dark:text-white text-right">
                    {verifyingPayment.studentName} ({verifyingPayment.studentCode})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">UPI Reference / UTR</span>
                  <span className="font-mono-num font-bold text-slate-950 dark:text-white">
                    {verifyingPayment.utrNumber || 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Requested QR Amount</span>
                  <span className="font-mono-num font-bold text-indigo-700 dark:text-indigo-400">
                    ₹{verifyingPayment.amount.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Current Remaining Fee</span>
                  <span className="font-mono-num font-bold text-red-700 dark:text-red-400">
                    ₹{currentRem.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <form onSubmit={handleConfirmVerifyPayment} className="space-y-4">
                <div>
                  <label htmlFor="verify-actual-amount" className="block text-xs font-bold mb-1.5 text-slate-800 dark:text-slate-200">
                    Actual Amount Received in Bank / PhonePe (₹)
                  </label>
                  <input
                    id="verify-actual-amount"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    required
                    placeholder="Enter exact ₹ received in Bank/PhonePe"
                    value={verifyAmountInput}
                    onChange={(e) => setVerifyAmountInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-lg rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num font-bold text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                {liveMatchCheck && !liveMatchCheck.ok && (
                  <div
                    role="alert"
                    className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                  >
                    {liveMatchCheck.error}
                  </div>
                )}

                {liveVerifyValidation && (
                  <div
                    className={`p-2.5 rounded-xl border text-xs font-mono-num ${
                      liveVerifyValidation.ok
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                        : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {liveVerifyValidation.ok ? (
                      <div>
                        Exact Match Verified: <strong>₹{liveVerifyValidation.amount?.toLocaleString('en-IN')}</strong> ·
                        New Total Paid: <strong>₹{liveVerifyValidation.projectedTotalPaid?.toLocaleString('en-IN')}</strong> ·
                        New Remaining: <strong>₹{liveVerifyValidation.projectedRemainingFee?.toLocaleString('en-IN')}</strong>
                      </div>
                    ) : (
                      <span>{liveVerifyValidation.error}</span>
                    )}
                  </div>
                )}

                <div>
                  <label htmlFor="verify-note" className="block text-xs font-bold mb-1">
                    Verification Note (Optional)
                  </label>
                  <input
                    id="verify-note"
                    type="text"
                    maxLength={140}
                    value={verifyNoteInput}
                    onChange={(e) => setVerifyNoteInput(e.target.value)}
                    placeholder="e.g. Matched in Bank of Baroda / PhonePe statement"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={verifyBusy}
                    onClick={() => setVerifyingPayment(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={verifyBusy || !isReadyToVerify}
                    className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
                  >
                    {verifyBusy ? 'Verifying...' : 'Confirm & Verify Payment'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {directPayStudent && (() => {
        const remaining = Math.max(0, directPayStudent.feeSummary.remainingFee);
        const liveValidation = directAmount.trim()
          ? validatePartialPaymentRequest({
              amount: directAmount,
              totalCourseFee: directPayStudent.feeSummary.totalFeeDue,
              currentTotalPaid: directPayStudent.feeSummary.totalFeePaid,
              paymentDate: directDate,
              allowExcess: true,
            })
          : null;

        return (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          >
            <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 my-auto">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-lg font-extrabold truncate">
                    Record Payment — {directPayStudent.studentName}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                    Course Fee: ₹{directPayStudent.feeSummary.totalFeeDue.toLocaleString('en-IN')} · Paid: ₹
                    {directPayStudent.feeSummary.totalFeePaid.toLocaleString('en-IN')} · Rem: ₹
                    {remaining.toLocaleString('en-IN')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDirectPayStudent(null)}
                  aria-label="Close"
                  className="cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleDirectPayment} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="dp-amt" className="block text-xs font-bold mb-1">
                      Actual Amount Received (₹)
                    </label>
                    <input
                      id="dp-amt"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      required
                      placeholder="Enter exact ₹ received"
                      value={directAmount}
                      onChange={(e) => {
                        setDirectAmount(e.target.value);
                        setDirectIdempotencyKey(createClientIdempotencyKey('owner'));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num font-bold"
                    />
                  </div>
                  <div>
                    <label htmlFor="dp-date" className="block text-xs font-bold mb-1">
                      Payment Date
                    </label>
                    <input
                      id="dp-date"
                      type="date"
                      required
                      value={directDate}
                      onChange={(e) => {
                        setDirectDate(e.target.value);
                        setDirectIdempotencyKey(createClientIdempotencyKey('owner'));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num text-sm"
                    />
                  </div>
                </div>

                {liveValidation && (
                  <div
                    className={`p-2.5 rounded-xl border text-xs font-mono-num ${
                      !liveValidation.ok
                        ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                        : (liveValidation.excessAmount ?? 0) > 0
                        ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
                        : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                    }`}
                  >
                    {liveValidation.ok ? (
                      <div className="space-y-1">
                        <div>
                          New Total Paid: <strong>₹{liveValidation.projectedTotalPaid?.toLocaleString('en-IN')}</strong> ·
                          New Remaining: <strong>₹{liveValidation.projectedRemainingFee?.toLocaleString('en-IN')}</strong>
                        </div>
                        {(liveValidation.excessAmount ?? 0) > 0 && (
                          <div className="font-sans">
                            Exceeds remaining balance by{' '}
                            <strong className="font-mono-num">₹{liveValidation.excessAmount?.toLocaleString('en-IN')}</strong>.
                            Actual amount (₹{liveValidation.amount?.toLocaleString('en-IN')}) will be saved; ₹{liveValidation.projectedAdvanceCredit?.toLocaleString('en-IN')} held as Advance Credit.
                          </div>
                        )}
                      </div>
                    ) : (
                      <span>{liveValidation.error}</span>
                    )}
                  </div>
                )}

                <div>
                  <label htmlFor="dp-method" className="block text-xs font-bold mb-1">
                    Payment Method
                  </label>
                  <select
                    id="dp-method"
                    value={directMethod}
                    onChange={(e) => setDirectMethod(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="Cash">Cash (नकद)</option>
                    <option value="PhonePe QR">PhonePe QR (Verified)</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="dp-utr" className="block text-xs font-bold mb-1">
                    UTR / Reference (Optional for Cash)
                  </label>
                  <input
                    id="dp-utr"
                    type="text"
                    value={directUtr}
                    onChange={(e) => setDirectUtr(e.target.value.toUpperCase())}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="dp-notes" className="block text-xs font-bold mb-1">
                    Notes
                  </label>
                  <input
                    id="dp-notes"
                    type="text"
                    value={directNotes}
                    onChange={(e) => setDirectNotes(e.target.value)}
                    placeholder="e.g. Partial installment"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDirectPayStudent(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={directBusy || !directAmount.trim() || (liveValidation != null && !liveValidation.ok)}
                    className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
                  >
                    {directBusy ? 'Saving...' : 'Save & Issue Receipt'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {activeReceipt && (
        <PaymentReceiptModal
          payment={activeReceipt}
          studentName={activeReceipt.studentName || 'Student'}
          fatherName={activeReceipt.fatherName || '—'}
          studentCode={activeReceipt.studentCode || '—'}
          className={activeReceipt.className || '—'}
          village={activeReceipt.village || '—'}
          instituteName={settings?.instituteName || 'Siddhant Mathematics Class'}
          ownerName={settings?.ownerName || 'GUDDU SIR'}
          language={language}
          onClose={() => setActiveReceipt(null)}
        />
      )}

      {smsPreviewModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-extrabold text-emerald-700 dark:text-emerald-400">
              {smsPreviewTitle}
            </h3>
            <pre className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm whitespace-pre-wrap font-sans leading-relaxed text-slate-900 dark:text-slate-100">
              {smsPreviewModal}
            </pre>
            <button
              type="button"
              onClick={() => setSmsPreviewModal(null)}
              className="w-full py-2.5 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white text-sm font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
      {/* Mobile Floating Liquid Glass Bottom Navigation */}
      <MobileBottomNav
        hideClassName="lg:hidden"
        layoutScope="owner-bottom-nav"
        items={[
          {
            id: 'overview',
            label: language === 'en' ? 'Home' : 'होम',
            icon: LayoutDashboard,
            active: tab === 'overview',
            onClick: () => setTab('overview'),
          },
          {
            id: 'students',
            label: language === 'en' ? 'Students' : 'छात्र',
            icon: Users,
            active: tab === 'students',
            onClick: () => setTab('students'),
          },
          {
            id: 'verification',
            label: language === 'en' ? 'Verify' : 'जाँच',
            icon: ShieldCheck,
            active: tab === 'verification',
            badge: pendingPayments.length,
            onClick: () => setTab('verification'),
          },
          {
            id: 'attendance',
            label: language === 'en' ? 'Attend' : 'उपस्थिति',
            icon: CalendarCheck,
            active: tab === 'attendance',
            onClick: () => setTab('attendance'),
          },
          {
            id: 'more',
            label: language === 'en' ? 'More' : 'अधिक',
            icon: Menu,
            active: mobileMenuOpen || isOwnerMoreMenuActive(tab),
            onClick: () => setMobileMenuOpen(true),
            ariaLabel: 'Open all owner dashboard sections',
          },
        ]}
      />
    </div>
  );
}
