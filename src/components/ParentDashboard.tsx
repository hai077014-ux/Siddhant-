import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  FileText,
  History,
  IdCard,
  LogOut,
  Menu,
  MessageCircle,
  Mic,
  Moon,
  Phone,
  QrCode,
  RefreshCw,
  Search,
  Sun,
  UserCheck,
  Users,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import type { AnnouncementItem, PaymentItem, StudentWithSummary } from '../types';
import { apiRequest } from '../utils/api';
import { BRAND_LOGO_URL } from '../utils/brand';
import {
  exportAdmissionFormPdf,
  exportPaymentReceiptPdf,
  exportStudentIdCardPdf,
  exportStudentLedgerPdf,
} from '../utils/exporters';
import { buildSmartFeeCalendar } from '../utils/feeEngine';
import { formatDateDDMMYYYY, LANGUAGE_OPTIONS, t, type Language } from '../utils/i18n';
import { resolveParentViewState } from '../utils/parentFamily';
import {
  computeAutoRefreshIntervalMs,
  detectNewlyVerifiedPayments,
  getPaymentStatusDisplay,
  summarizePendingPayments,
} from '../utils/paymentStatusTracker';
import { isParentMoreMenuActive } from '../utils/mobileNav';
import { MobileBottomNav, type MobileBottomNavItem } from './MobileBottomNav';
import { MobileSideDrawer, type MobileDrawerSection } from './MobileSideDrawer';
import { ParentChildIdCardGrid } from './ParentChildIdCardGrid';
import { PhonePePaymentModal } from './PhonePePaymentModal';
import { PaymentReceiptModal, StudentIdCardModal } from './ReceiptAndIdCard';
import { StudentFacultySection } from './StudentFacultySection';

interface ParentDashboardProps {
  token: string;
  mobile: string;
  language: Language;
  onSelectLanguage: (lang: Language) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLogout: () => void;
}

type ParentSection = 'overview' | 'dues' | 'history' | 'attendance' | 'contact' | 'assistant';

export function ParentDashboard({
  token,
  mobile,
  language,
  onSelectLanguage,
  darkMode,
  onToggleDarkMode,
  onLogout,
}: ParentDashboardProps) {
  const [children, setChildren] = useState<StudentWithSummary[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<number | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [institute, setInstitute] = useState({
    instituteName: 'विद्यासेतु कोचिंग संस्थान',
    ownerName: 'GUDDU SIR',
    contactPhone: '+91 98765 43210',
    contactWhatsapp: '+91 98765 43210',
    contactAddress: '',
    upiAccountName: 'GUDDU SIR',
  });
  const [section, setSection] = useState<ParentSection>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showPhonePeModal, setShowPhonePeModal] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<PaymentItem | null>(null);
  const [showIdCard, setShowIdCard] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(25);

  // AI Voice Assistant state
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [aiAudioUrl, setAiAudioUrl] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Live payment verification status sync state
  const [syncingStatus, setSyncingStatus] = useState(false);
  const [newlyVerifiedBanner, setNewlyVerifiedBanner] = useState<PaymentItem | null>(null);
  const [newlyVerifiedIds, setNewlyVerifiedIds] = useState<Set<number>>(() => new Set());
  const [isDocVisible, setIsDocVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : !document.hidden
  );
  const previousPaymentsRef = useRef<PaymentItem[]>([]);

  const loadDashboard = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = Boolean(opts?.silent);
      if (!silent) {
        setError(null);
      } else {
        setSyncingStatus(true);
      }
      try {
        const data = await apiRequest<{
          mobile: string;
          children: StudentWithSummary[];
          announcements: AnnouncementItem[];
          institute: typeof institute;
        }>('/api/parent/dashboard', { token });

        // Detect any payments that just transitioned from 'pending' -> 'verified'
        const allIncomingPayments = data.children.flatMap((c) => c.payments || []);
        const justVerified = detectNewlyVerifiedPayments(
          previousPaymentsRef.current,
          allIncomingPayments
        );
        if (justVerified.length > 0) {
          setNewlyVerifiedBanner(justVerified[0]);
          setNewlyVerifiedIds((prev) => {
            const next = new Set(prev);
            for (const p of justVerified) next.add(p.id);
            return next;
          });
        }
        previousPaymentsRef.current = allIncomingPayments;

        setChildren(data.children);
        setAnnouncements(data.announcements);
        setInstitute(data.institute);
        // Preserve currently opened child dashboard if still linked; otherwise stay on the Student ID Cards list
        setSelectedChildId((prev) =>
          prev !== null && data.children.some((c) => c.id === prev) ? prev : null
        );
      } catch (err: any) {
        if (!silent) {
          setError(err?.message || 'डैशबोर्ड लोड करने में समस्या आई।');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        } else {
          setSyncingStatus(false);
        }
      }
    },
    [token]
  );

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const { mode: viewMode, activeChild } = useMemo(
    () => resolveParentViewState(children, selectedChildId),
    [children, selectedChildId]
  );

  const handleSelectChild = useCallback(
    (studentId: number) => {
      setSelectedChildId(studentId);
      setSection('overview');
      setHistorySearch('');
      setHistoryPage(1);
      setAiReply(null);
      setAiAudioUrl(null);
      setAiError(null);
      setShowIdCard(false);
      setShowPhonePeModal(false);
      setActiveReceipt(null);
      // Refresh this exact child's record directly from the parent-authorized per-student endpoint
      void apiRequest<{ student: StudentWithSummary }>(`/api/parent/students/${studentId}`, {
        token,
        timeoutMs: 12_000,
      })
        .then((res) => {
          if (res?.student) {
            setChildren((prev) =>
              prev.map((c) => (c.id === res.student.id ? res.student : c))
            );
          }
        })
        .catch(() => {
          // Existing dashboard data remains visible if background refresh misses
        });
    },
    [token]
  );

  const handleBackToChildren = useCallback(() => {
    setSelectedChildId(null);
    setSection('overview');
    setShowIdCard(false);
    setShowPhonePeModal(false);
    setActiveReceipt(null);
    setHistorySearch('');
    setHistoryPage(1);
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, [selectedChildId]);

  const activePendingSummary = useMemo(
    () => summarizePendingPayments(activeChild?.payments || []),
    [activeChild?.payments]
  );

  const anyChildHasPendingPayments = useMemo(
    () => children.some((c) => (c.payments || []).some((p) => p.status === 'pending')),
    [children]
  );

  // Track browser tab visibility and immediately sync when parent returns to tab
  useEffect(() => {
    function handleVisibilityChange() {
      const visible = !document.hidden;
      setIsDocVisible(visible);
      if (visible) {
        void loadDashboard({ silent: true });
      }
    }
    function handleWindowFocus() {
      if (!document.hidden) {
        void loadDashboard({ silent: true });
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [loadDashboard]);

  // Automatically poll for owner verification updates whenever payments are pending or history is open
  useEffect(() => {
    const intervalMs = computeAutoRefreshIntervalMs({
      hasPendingPayments: anyChildHasPendingPayments,
      isViewingHistory: section === 'history',
      isDocumentVisible: isDocVisible,
    });
    if (!intervalMs) return;

    const timer = window.setInterval(() => {
      void loadDashboard({ silent: true });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [anyChildHasPendingPayments, section, isDocVisible, loadDashboard]);

  async function handleAskAi(e: FormEvent, withAudio = true) {
    e.preventDefault();
    if (!aiQuestion.trim()) return;
    setAiLoading(true);
    setAiError(null);
    setAiAudioUrl(null);
    try {
      const res = await apiRequest<{
        replyText: string;
        audio: { base64Wav: string; mimeType: string } | null;
      }>('/api/parent/ai-assistant', {
        method: 'POST',
        token,
        body: { question: aiQuestion, language, withAudio, studentId: activeChild?.id },
      });
      setAiReply(res.replyText);
      if (res.audio?.base64Wav) {
        const url = `data:${res.audio.mimeType};base64,${res.audio.base64Wav}`;
        setAiAudioUrl(url);
      }
    } catch (err: any) {
      setAiError(err?.message || 'AI सहायक अभी उपलब्ध नहीं है।');
    } finally {
      setAiLoading(false);
    }
  }

  const latestVerifiedPayment =
    activeChild?.payments?.find((p) => p.status === 'verified') ?? null;

  const todayIso = new Date().toISOString().slice(0, 10);
  const feeCalendar = activeChild
    ? buildSmartFeeCalendar(
        activeChild.admissionDate,
        activeChild.monthlyFee,
        activeChild.cycles || [],
        todayIso,
        4
      )
    : [];

  const pendingPaymentsCount = activeChild
    ? (activeChild.payments || []).filter((p) => p.status === 'pending').length
    : 0;

  const mobileBottomItems: MobileBottomNavItem[] =
    viewMode === 'child_detail' && activeChild
      ? [
          {
            id: 'overview',
            label: language === 'en' ? 'Notices' : 'सूचना',
            icon: Bell,
            active: section === 'overview',
            onClick: () => setSection('overview'),
          },
          {
            id: 'dues',
            label: language === 'en' ? 'Fees' : 'फीस',
            icon: Calendar,
            active: section === 'dues',
            onClick: () => setSection('dues'),
          },
          {
            id: 'pay',
            label: language === 'en' ? 'Pay' : 'भुगतान',
            icon: QrCode,
            highlight: true,
            onClick: () => setShowPhonePeModal(true),
          },
          {
            id: 'history',
            label: language === 'en' ? 'History' : 'इतिहास',
            icon: History,
            active: section === 'history',
            badge: pendingPaymentsCount,
            onClick: () => setSection('history'),
          },
          {
            id: 'menu',
            label: language === 'en' ? 'Menu' : 'मेनू',
            icon: Menu,
            active: mobileMenuOpen || isParentMoreMenuActive(section),
            onClick: () => setMobileMenuOpen(true),
          },
        ]
      : [
          {
            id: 'cards',
            label: language === 'en' ? 'ID Cards' : 'आईडी कार्ड',
            icon: IdCard,
            active: true,
            onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
          },
          {
            id: 'faculty',
            label: language === 'en' ? 'Faculty' : 'शिक्षक',
            icon: Users,
            onClick: () => {
              document
                .getElementById('student-faculty-section')
                ?.scrollIntoView({ behavior: 'smooth' });
            },
          },
          {
            id: 'sync',
            label: language === 'en' ? 'Sync' : 'रिफ्रेश',
            icon: RefreshCw,
            onClick: () => void loadDashboard({ silent: true }),
          },
          {
            id: 'menu',
            label: language === 'en' ? 'Menu' : 'मेनू',
            icon: Menu,
            active: mobileMenuOpen,
            onClick: () => setMobileMenuOpen(true),
          },
        ];

  const mobileDrawerSections: MobileDrawerSection[] =
    viewMode === 'child_detail' && activeChild
      ? [
          {
            id: 'student-sections',
            title: language === 'en' ? 'Student Sections' : 'छात्र अनुभाग',
            items: [
              {
                id: 'overview',
                label: t(language, 'btnAnnouncements'),
                icon: Bell,
                active: section === 'overview',
                onClick: () => setSection('overview'),
              },
              {
                id: 'dues',
                label: t(language, 'btnFeeCalendar'),
                icon: Calendar,
                active: section === 'dues',
                onClick: () => setSection('dues'),
              },
              {
                id: 'history',
                label: t(language, 'paymentHistoryTitle'),
                icon: History,
                active: section === 'history',
                count: pendingPaymentsCount,
                accent: 'amber',
                onClick: () => setSection('history'),
              },
              {
                id: 'attendance',
                label: t(language, 'btnAttendance'),
                icon: UserCheck,
                active: section === 'attendance',
                onClick: () => setSection('attendance'),
              },
              {
                id: 'assistant',
                label: t(language, 'btnAiAssistant'),
                icon: Mic,
                active: section === 'assistant',
                onClick: () => setSection('assistant'),
              },
              {
                id: 'contact',
                label: t(language, 'btnContactCoaching'),
                icon: Phone,
                active: section === 'contact',
                onClick: () => setSection('contact'),
              },
            ],
          },
          {
            id: 'quick-actions',
            title: language === 'en' ? 'Quick Actions' : 'त्वरित कार्य',
            items: [
              {
                id: 'pay-now',
                label: t(language, 'btnPayFees'),
                icon: QrCode,
                onClick: () => setShowPhonePeModal(true),
              },
              {
                id: 'id-card',
                label: t(language, 'btnIdCard'),
                icon: IdCard,
                onClick: () => setShowIdCard(true),
              },
              {
                id: 'all-cards',
                label:
                  language === 'en' ? 'All Student ID Cards' : 'सभी छात्र आईडी कार्ड',
                icon: ArrowLeft,
                onClick: handleBackToChildren,
              },
            ],
          },
        ]
      : [
          {
            id: 'portal-overview',
            title: language === 'en' ? 'Student Portal' : 'छात्र पोर्टल',
            items: [
              {
                id: 'cards',
                label: language === 'en' ? 'Student ID Cards' : 'छात्र आईडी कार्ड',
                icon: IdCard,
                active: true,
                onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
              },
              {
                id: 'faculty',
                label: language === 'en' ? 'Director & Teachers' : 'निदेशक एवं शिक्षक',
                icon: Users,
                onClick: () => {
                  document
                    .getElementById('student-faculty-section')
                    ?.scrollIntoView({ behavior: 'smooth' });
                },
              },
              {
                id: 'refresh',
                label: language === 'en' ? 'Refresh Records' : 'डेटा रिफ्रेश करें',
                icon: RefreshCw,
                onClick: () => void loadDashboard({ silent: true }),
              },
            ],
          },
        ];

  return (
    <div className="min-h-screen bg-[#F6F7FB] dark:bg-[#050811] hero-atmosphere text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Compact Sticky Glass Header (under 15% mobile height) */}
      <header className="sticky top-0 z-30 bg-[#F6F7FB]/82 dark:bg-[#050811]/82 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/[0.08] pt-safe">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <button
              type="button"
              data-ref-btn="none"
              data-testid="parent-mobile-menu-trigger"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open student navigation menu"
              className="md:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] -ml-1 rounded-xl border border-slate-300/70 dark:border-white/15 bg-white/75 dark:bg-white/[0.06] text-slate-800 dark:text-slate-100 active:scale-[0.94] transition-all shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <img
              src={BRAND_LOGO_URL}
              alt={institute.instituteName}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover object-top bg-black ring-1 ring-sky-400/50 shadow-[0_0_16px_-4px_rgba(56,189,248,0.45)] shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-lg font-bold tracking-tight text-slate-950 dark:text-white truncate">
                {institute.instituteName}
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono-num whitespace-nowrap truncate">
                +91 {mobile}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <select
              aria-label={t(language, 'selectLanguageLabel')}
              value={language}
              onChange={(e) => onSelectLanguage(e.target.value as Language)}
              className="hidden sm:block px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white/85 dark:bg-white/[0.05] text-slate-900 dark:text-white"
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
              onClick={onLogout}
              className="hidden sm:inline-flex px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white/85 dark:bg-white/[0.05] hover:bg-red-50 dark:hover:bg-rose-500/15 text-slate-700 dark:text-slate-200 items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t(language, 'logoutBtn')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-3.5 sm:px-4 pt-4 pb-24 md:py-6 space-y-5 sm:space-y-6">
        {loading && (
          <div className="p-8 text-center text-slate-500 dark:text-slate-400">
            लोड हो रहा है... (Loading your records...)
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/80 text-sm text-red-800 dark:text-red-200"
          >
            {error}
          </div>
        )}

        {!loading && (viewMode === 'empty' || viewMode === 'cards') && (
          <ParentChildIdCardGrid
            childrenList={children}
            parentMobile={mobile}
            institute={institute}
            language={language}
            syncing={syncingStatus}
            onRefresh={() => void loadDashboard({ silent: true })}
            onSelectChild={handleSelectChild}
          />
        )}

        {!loading && viewMode === 'child_detail' && activeChild && (
          <>
            {/* Prominent Back Bar to Return to All Student ID Cards */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                data-testid="back-to-children-btn"
                onClick={handleBackToChildren}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300/90 dark:border-white/[0.14] bg-white/95 dark:bg-white/[0.06] hover:border-sky-500/70 hover:bg-sky-50/70 dark:hover:bg-sky-500/15 text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-sky-700 dark:text-sky-300 shrink-0" aria-hidden="true" />
                <span>
                  {children.length > 1
                    ? language === 'en'
                      ? `Back to All Children (${children.length})`
                      : `सभी बच्चों के कार्ड देखें (${children.length})`
                    : language === 'en'
                    ? 'Back to Student ID Card'
                    : 'स्टूडेंट आईडी कार्ड पर वापस जाएँ'}
                </span>
              </button>

              <span className="text-xs font-mono-num font-bold text-slate-600 dark:text-slate-300">
                {activeChild.studentName} · {activeChild.studentCode}
              </span>
            </div>

            {/* Precision Institutional Student Summary Card + Prominent PhonePe Payment CTA */}
            <section className="glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl overflow-hidden card-elevated">
              <div className="h-[2px] bg-gradient-to-r from-sky-500 via-amber-400 to-sky-400" />
              <div className="bg-gradient-to-br from-[#080E1F] via-[#0D1630] to-[#060B18] text-white p-5 sm:p-6 border-b border-white/[0.08]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    {activeChild.photoUrl ? (
                      <img
                        src={activeChild.photoUrl}
                        alt={activeChild.studentName}
                        className="w-16 h-16 rounded-2xl object-cover ring-1 ring-sky-400/60 shadow-[0_0_20px_-6px_rgba(56,189,248,0.5)] shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-sky-500/15 ring-1 ring-sky-400/40 text-sky-200 text-xl font-extrabold flex items-center justify-center shrink-0">
                        {activeChild.studentName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight">
                        {activeChild.studentName}
                      </h2>
                      <p className="text-sm text-slate-300 mt-0.5">
                        {t(language, 'fatherName')}: <strong className="text-white">{activeChild.fatherName}</strong> ·{' '}
                        {t(language, 'classLabel')}: <strong className="text-white">{activeChild.className}</strong>
                      </p>
                      <p className="text-xs text-slate-300/80 mt-1">
                        {t(language, 'studentId')}:{' '}
                        <span className="font-mono-num font-semibold text-amber-300">{activeChild.studentCode}</span> ·{' '}
                        {t(language, 'village')}: {activeChild.village} · {t(language, 'admissionDate')}:{' '}
                        <span className="font-mono-num">{formatDateDDMMYYYY(activeChild.admissionDate)}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowIdCard(true)}
                      className="px-3.5 py-2.5 rounded-xl border border-white/15 bg-white/[0.08] hover:bg-white/[0.15] text-xs sm:text-sm font-semibold text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                    >
                      <IdCard className="w-4 h-4 text-sky-300" />
                      <span>{t(language, 'btnIdCard')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportStudentIdCardPdf({
                          student: activeChild,
                          instituteName: institute.instituteName,
                          contactPhone: institute.contactPhone,
                        })
                      }
                      aria-label={`Download Student ID Card PDF for ${activeChild.studentName}`}
                      className="px-3 py-2.5 rounded-xl border border-sky-400/40 bg-sky-500/20 hover:bg-sky-500/30 text-xs font-bold text-sky-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>ID Card</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportAdmissionFormPdf({
                          student: activeChild,
                          instituteName: institute.instituteName,
                          ownerName: institute.ownerName,
                          contactPhone: institute.contactPhone,
                          contactAddress: institute.contactAddress,
                        })
                      }
                      aria-label={`Download Admission Form PDF for ${activeChild.studentName}`}
                      className="px-3 py-2.5 rounded-xl border border-emerald-400/40 bg-emerald-500/20 hover:bg-emerald-500/30 text-xs font-bold text-emerald-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Admission Form</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-5 sm:p-6 space-y-6">
              {/* 4-Column Financial KPI Strip: Total Course Fee, Total Paid, Latest Payment, Remaining Fee */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
                <div className="p-4 rounded-xl bg-white/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08]">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t(language, 'totalFeeDue')}
                  </p>
                  <p className="text-xl sm:text-2xl font-mono-num font-extrabold text-slate-950 dark:text-white mt-1">
                    ₹{activeChild.feeSummary.totalFeeDue.toLocaleString('en-IN')}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {t(language, 'monthlyFee')}: <span className="font-mono-num">₹{activeChild.monthlyFee.toLocaleString('en-IN')}</span> · {t(language, 'nextDueDate')}:{' '}
                    <span className="font-mono-num">{formatDateDDMMYYYY(activeChild.feeSummary.nextDueDate)}</span>
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-400/20">
                  <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                    {t(language, 'totalFeePaid')}
                  </p>
                  <p className="text-xl sm:text-2xl font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">
                    ₹{activeChild.feeSummary.totalFeePaid.toLocaleString('en-IN')}
                  </p>
                  <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80 mt-1 font-mono-num">
                    {activeChild.feeSummary.verifiedPaymentsCount ?? 0} verified payments
                  </p>
                  {activeChild.feeSummary.pendingVerificationAmount > 0 && (
                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 mt-0.5">
                      {t(language, 'pendingApproval')}: ₹
                      {activeChild.feeSummary.pendingVerificationAmount.toLocaleString('en-IN')}
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-sky-50/80 dark:bg-sky-500/10 border border-sky-200/80 dark:border-sky-400/20">
                  <p className="text-xs font-medium text-sky-800 dark:text-sky-300">
                    Latest Payment
                  </p>
                  <p className="text-xl sm:text-2xl font-mono-num font-extrabold text-sky-900 dark:text-sky-200 mt-1">
                    {activeChild.feeSummary.latestPayment
                      ? `₹${activeChild.feeSummary.latestPayment.amount.toLocaleString('en-IN')}`
                      : '—'}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 truncate">
                    {activeChild.feeSummary.latestPayment
                      ? `${formatDateDDMMYYYY(activeChild.feeSummary.latestPayment.paymentDate)}${
                          activeChild.feeSummary.latestPayment.paymentMethod
                            ? ` · ${activeChild.feeSummary.latestPayment.paymentMethod}`
                            : ''
                        }`
                      : 'No verified payments yet'}
                  </p>
                </div>

                <div
                  className={`p-4 rounded-xl border ${
                    activeChild.feeSummary.remainingFee > 0
                      ? 'bg-rose-50/85 dark:bg-rose-500/10 border-rose-200/80 dark:border-rose-400/25'
                      : 'bg-emerald-50/80 dark:bg-emerald-500/10 border-emerald-200/80 dark:border-emerald-400/20'
                  }`}
                >
                  <p
                    className={`text-xs font-medium ${
                      activeChild.feeSummary.remainingFee > 0
                        ? 'text-rose-800 dark:text-rose-300'
                        : 'text-emerald-800 dark:text-emerald-300'
                    }`}
                  >
                    {t(language, 'remainingFee')}
                  </p>
                  <p
                    className={`text-xl sm:text-2xl font-mono-num font-extrabold mt-1 ${
                      activeChild.feeSummary.remainingFee > 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    ₹{activeChild.feeSummary.remainingFee.toLocaleString('en-IN')}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {activeChild.feeSummary.remainingFee > 0
                      ? 'Pending Balance'
                      : (activeChild.feeSummary.advanceCredit ?? 0) > 0
                      ? `All Clear · Advance Credit: ₹${(activeChild.feeSummary.advanceCredit ?? 0).toLocaleString('en-IN')}`
                      : 'All Clear'}
                  </p>
                </div>
              </div>

              {/* LARGE Prominent Primary Button: Pay Fees Using PhonePe */}
              <button
                type="button"
                onClick={() => setShowPhonePeModal(true)}
                className="w-full min-h-[62px] px-6 py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-500 text-slate-950 text-lg sm:text-xl font-extrabold tracking-tight border border-amber-300/50 transition-all flex items-center justify-center gap-3 shadow-[0_12px_32px_-8px_rgba(245,158,11,0.48)] active:scale-[0.99] cursor-pointer"
              >
                <QrCode className="w-6 h-6 text-slate-950 shrink-0" aria-hidden="true" />
                <span>{t(language, 'btnPayPhonePe')}</span>
              </button>

              {/* 5 Simple Village-Friendly Big Action Buttons */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <button
                  type="button"
                  onClick={() => setShowPhonePeModal(true)}
                  className="min-h-[60px] p-3.5 rounded-xl border border-slate-200/90 dark:border-white/[0.09] bg-white/80 dark:bg-white/[0.03] hover:border-sky-400/70 transition-colors text-left flex flex-col justify-between gap-2 cursor-pointer"
                >
                  <CreditCard className="w-5 h-5 text-sky-700 dark:text-sky-300" aria-hidden="true" />
                  <span className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                    1. {t(language, 'btnPayFees')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSection('dues')}
                  className={`min-h-[60px] p-3.5 rounded-xl border text-left flex flex-col justify-between gap-2 transition-colors cursor-pointer ${
                    section === 'dues'
                      ? 'border-sky-500/80 bg-sky-50 dark:bg-sky-500/15'
                      : 'border-slate-200/90 dark:border-white/[0.09] bg-white/80 dark:bg-white/[0.03] hover:border-sky-400/70'
                  }`}
                >
                  <Calendar className="w-5 h-5 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                  <span className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                    2. {t(language, 'btnViewDue')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSection('history')}
                  className={`min-h-[60px] p-3.5 rounded-xl border text-left flex flex-col justify-between gap-2 transition-colors cursor-pointer ${
                    section === 'history'
                      ? 'border-sky-500/80 bg-sky-50 dark:bg-sky-500/15'
                      : 'border-slate-200/90 dark:border-white/[0.09] bg-white/80 dark:bg-white/[0.03] hover:border-sky-400/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <History className="w-5 h-5 text-sky-700 dark:text-sky-300" aria-hidden="true" />
                    {activePendingSummary.hasPending && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] font-bold font-mono-num">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        <span>{activePendingSummary.pendingCount} Pending</span>
                      </span>
                    )}
                  </div>
                  <span className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                    3. {t(language, 'btnPaymentHistory')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (latestVerifiedPayment) {
                      exportPaymentReceiptPdf({
                        payment: latestVerifiedPayment,
                        studentName: activeChild.studentName,
                        fatherName: activeChild.fatherName,
                        studentCode: activeChild.studentCode,
                        className: activeChild.className,
                        village: activeChild.village,
                        instituteName: institute.instituteName,
                        ownerName: institute.ownerName,
                      });
                    } else {
                      setSection('history');
                    }
                  }}
                  className="min-h-[60px] p-3.5 rounded-xl border border-slate-200/90 dark:border-white/[0.09] bg-white/80 dark:bg-white/[0.03] hover:border-sky-400/70 transition-colors text-left flex flex-col justify-between gap-2 cursor-pointer"
                >
                  <Download className="w-5 h-5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  <span className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                    4. {t(language, 'btnDownloadReceipt')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSection('contact')}
                  className={`min-h-[60px] p-3.5 rounded-xl border text-left flex flex-col justify-between gap-2 transition-colors cursor-pointer col-span-2 sm:col-span-1 ${
                    section === 'contact'
                      ? 'border-sky-500/80 bg-sky-50 dark:bg-sky-500/15'
                      : 'border-slate-200/90 dark:border-white/[0.09] bg-white/80 dark:bg-white/[0.03] hover:border-sky-400/70'
                  }`}
                >
                  <Phone className="w-5 h-5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  <span className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                    5. {t(language, 'btnContactCoaching')}
                  </span>
                </button>
              </div>

              {/* Secondary Utility Tabs: Attendance, Holidays, AI Voice Assistant */}
              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                {(
                  [
                    ['overview', t(language, 'btnAnnouncements'), Bell],
                    ['dues', t(language, 'btnFeeCalendar'), Calendar],
                    ['history', t(language, 'paymentHistoryTitle'), FileText],
                    ['attendance', t(language, 'btnAttendance'), UserCheck],
                    ['assistant', t(language, 'btnAiAssistant'), Mic],
                  ] as const
                ).map(([key, label, Icon]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSection(key)}
                    className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      section === key
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              </div>
            </section>

            {/* SECTION: Overview / Holidays & Notices */}
            {section === 'overview' && (
              <section className="bg-white dark:bg-[#11172A] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 sm:p-6 card-elevated space-y-4">
                <h3 className="text-lg font-extrabold text-slate-950 dark:text-white">
                  {t(language, 'btnAnnouncements')}
                </h3>
                {announcements.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">{t(language, 'noRecords')}</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {announcements.map((a) => (
                      <div key={a.id} className="py-3.5 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-indigo-700 dark:text-indigo-400 uppercase">
                            {a.category}
                          </span>
                          <span>{a.eventDate ? formatDateDDMMYYYY(a.eventDate) : ''}</span>
                        </div>
                        <h4 className="text-base font-bold text-slate-900 dark:text-white mt-1">
                          {a.title}
                        </h4>
                        <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{a.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* SECTION: Smart Fee Calendar & Remaining Fees Breakdown */}
            {section === 'dues' && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-950 dark:text-white">
                    {t(language, 'btnFeeCalendar')} & {t(language, 'remainingFee')}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    {t(language, 'admissionDate')}:{' '}
                    <strong className="font-mono-num">{formatDateDDMMYYYY(activeChild.admissionDate)}</strong> ·{' '}
                    {t(language, 'monthlyFee')}:{' '}
                    <strong className="font-mono-num">₹{activeChild.monthlyFee}</strong>
                  </p>
                </div>

                {/* Mobile Stacked Fee Calendar Cards */}
                <div className="sm:hidden space-y-2.5">
                  {feeCalendar.map((item) => (
                    <div
                      key={item.cycleMonth}
                      className="rounded-xl border border-slate-200/80 dark:border-white/[0.10] bg-white/75 dark:bg-white/[0.04] p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                          {item.cycleMonth}
                        </p>
                        <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Due: {formatDateDDMMYYYY(item.dueDate)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono-num text-sm font-extrabold text-slate-950 dark:text-white">
                          ₹{item.feeAmount.toLocaleString('en-IN')}
                        </p>
                        <span
                          className={`text-[11px] font-bold ${
                            item.state === 'generated'
                              ? 'text-indigo-700 dark:text-indigo-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {item.state === 'generated' ? 'Billed' : 'Upcoming'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Fee Calendar Table */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 pr-4">Cycle Month</th>
                        <th className="py-2.5 pr-4">Billing Due Date</th>
                        <th className="py-2.5 pr-4 text-right">Fee Amount</th>
                        <th className="py-2.5 text-right">State</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {feeCalendar.map((item) => (
                        <tr key={item.cycleMonth}>
                          <td className="py-3 pr-4 font-mono-num font-semibold">{item.cycleMonth}</td>
                          <td className="py-3 pr-4 font-mono-num">{formatDateDDMMYYYY(item.dueDate)}</td>
                          <td className="py-3 pr-4 text-right font-mono-num font-bold">
                            ₹{item.feeAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 text-right text-xs font-semibold">
                            {item.state === 'generated' ? (
                              <span className="text-indigo-700 dark:text-indigo-400">Billed</span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">Upcoming</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {activeChild.adjustments && activeChild.adjustments.length > 0 && (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Fee Discounts & Adjustments History
                    </h4>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                      {activeChild.adjustments.map((adj) => (
                        <div key={adj.id} className="py-2 flex items-center justify-between gap-4">
                          <div>
                            <span className="font-semibold capitalize">{adj.type.replace('_', ' ')}</span>
                            {' · '}
                            <span className="text-slate-600 dark:text-slate-400">{adj.reason}</span>
                          </div>
                          <span className="font-mono-num font-bold">
                            {adj.type === 'discount' ? `-₹${adj.amount}` : `₹${adj.amount}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* SECTION: Complete Payment History (Unlimited Partial Payments with Search & Pagination) */}
            {section === 'history' && (() => {
              const allChildPayments = activeChild.payments || [];
              const q = historySearch.trim().toLowerCase();
              const filtered = q
                ? allChildPayments.filter(
                    (p) =>
                      p.receiptNo.toLowerCase().includes(q) ||
                      (p.utrNumber || '').toLowerCase().includes(q) ||
                      p.paymentDate.includes(q) ||
                      p.paymentMethod.toLowerCase().includes(q) ||
                      String(p.amount).includes(q)
                  )
                : allChildPayments;
              const totalPages = Math.max(1, Math.ceil(filtered.length / historyPageSize));
              const safePage = Math.min(historyPage, totalPages);
              const paged = filtered.slice((safePage - 1) * historyPageSize, safePage * historyPageSize);

              return (
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-extrabold text-slate-950 dark:text-white">
                        {t(language, 'paymentHistoryTitle')}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num">
                        Total transactions: {allChildPayments.length} · Verified: {activeChild.feeSummary.verifiedPaymentsCount ?? 0}
                        {activePendingSummary.hasPending
                          ? ` · Awaiting Verification: ${activePendingSummary.pendingCount}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void loadDashboard({ silent: true })}
                        disabled={syncingStatus}
                        className="px-3 py-1.5 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingStatus ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>{syncingStatus ? 'Checking...' : 'Check Status'}</span>
                      </button>
                      {allChildPayments.length > 0 && (
                        <>
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="search"
                              value={historySearch}
                              onChange={(e) => {
                                setHistorySearch(e.target.value);
                                setHistoryPage(1);
                              }}
                              placeholder="Search ID, UTR, date..."
                              className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                            />
                          </div>
                          <select
                            aria-label="Rows per page"
                            value={historyPageSize}
                            onChange={(e) => {
                              setHistoryPageSize(Number(e.target.value));
                              setHistoryPage(1);
                            }}
                            className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          >
                            <option value={25}>25 / page</option>
                            <option value={50}>50 / page</option>
                            <option value={100}>100 / page</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              exportStudentLedgerPdf({
                                student: activeChild,
                                summary: {
                                  totalCourseFee: activeChild.feeSummary.totalFeeDue,
                                  totalPaid: activeChild.feeSummary.totalFeePaid,
                                  remainingFee: activeChild.feeSummary.remainingFee,
                                },
                                payments: allChildPayments,
                                instituteName: institute.instituteName,
                              })
                            }
                            className="px-3 py-1.5 text-xs font-bold rounded-xl bg-indigo-900 dark:bg-indigo-600 hover:bg-indigo-800 text-white inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Download PDF</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Awaiting Verification Status Indicator Banner */}
                  {activePendingSummary.hasPending && (
                    <div
                      role="status"
                      aria-live="polite"
                      data-testid="awaiting-verification-indicator"
                      className="rounded-xl border border-amber-300/90 dark:border-amber-500/40 bg-amber-50/90 dark:bg-amber-950/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-500/20 border border-amber-300/70 dark:border-amber-400/30 flex items-center justify-center shrink-0 mt-0.5">
                          <Clock className="w-4.5 h-4.5 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                        </div>
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-amber-950 dark:text-amber-200">
                              Awaiting Verification
                            </span>
                            <span className="font-mono-num text-xs font-bold text-amber-800 dark:text-amber-300">
                              · {activePendingSummary.pendingCount}{' '}
                              {activePendingSummary.pendingCount === 1 ? 'payment' : 'payments'} (₹
                              {activePendingSummary.pendingTotalAmount.toLocaleString('en-IN')}) pending owner approval
                            </span>
                          </div>
                          <p className="text-xs text-amber-900/85 dark:text-amber-200/80 leading-relaxed">
                            Your submitted payment is waiting for owner verification. The status badge and your remaining fee balance will update automatically once approved.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Automatic Live Verification Confirmation Notice */}
                  {newlyVerifiedBanner && newlyVerifiedBanner.studentId === activeChild.id && (
                    <div
                      role="status"
                      aria-live="polite"
                      data-testid="payment-auto-verified-banner"
                      className="rounded-xl border border-emerald-300/90 dark:border-emerald-500/40 bg-emerald-50/90 dark:bg-emerald-950/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-300/70 dark:border-emerald-400/30 flex items-center justify-center shrink-0 mt-0.5">
                          <CheckCircle2 className="w-4.5 h-4.5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                        </div>
                        <div className="space-y-0.5">
                          <p className="text-sm font-extrabold text-emerald-950 dark:text-emerald-200">
                            Payment Verified by Owner
                          </p>
                          <p className="text-xs text-emerald-900/85 dark:text-emerald-200/85">
                            ₹{newlyVerifiedBanner.amount.toLocaleString('en-IN')} ({newlyVerifiedBanner.receiptNo}) has been verified and credited to your remaining balance.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            exportPaymentReceiptPdf({
                              payment: newlyVerifiedBanner,
                              studentName: activeChild.studentName,
                              fatherName: activeChild.fatherName,
                              studentCode: activeChild.studentCode,
                              className: activeChild.className,
                              village: activeChild.village,
                              instituteName: institute.instituteName,
                              ownerName: institute.ownerName,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t(language, 'btnDownloadReceipt')}</span>
                        </button>
                        <button
                          type="button"
                          aria-label="Dismiss notification"
                          onClick={() => setNewlyVerifiedBanner(null)}
                          className="p-1.5 rounded-lg text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {filtered.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400">{t(language, 'noRecords')}</p>
                  ) : (
                    <>
                      {/* Mobile Stacked Transaction Cards (zero horizontal scroll, status badge immediately visible) */}
                      <div className="md:hidden space-y-3">
                        {paged.map((p) => {
                          const statusMeta = getPaymentStatusDisplay(p.status, language);
                          const isNewlyVerified = newlyVerifiedIds.has(p.id) && p.status === 'verified';
                          return (
                            <article
                              key={p.id}
                              data-payment-id={p.id}
                              data-payment-status={p.status}
                              className={`rounded-xl border p-4 space-y-3 ${
                                p.status === 'pending'
                                  ? 'border-amber-300/90 dark:border-amber-500/40 bg-amber-50/50 dark:bg-amber-500/[0.06]'
                                  : isNewlyVerified
                                  ? 'border-emerald-300/90 dark:border-emerald-500/40 bg-emerald-50/55 dark:bg-emerald-500/[0.07]'
                                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {p.transactionIndex != null && (
                                      <span className="font-mono-num text-xs font-bold text-sky-700 dark:text-sky-400">
                                        #{p.transactionIndex}
                                      </span>
                                    )}
                                    <span className="font-mono-num text-xs font-bold text-slate-900 dark:text-white truncate">
                                      {p.receiptNo}
                                    </span>
                                  </div>
                                  <p className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {formatDateDDMMYYYY(p.paymentDate)} · {p.paymentTime}
                                  </p>
                                </div>
                                <div className="shrink-0 flex flex-col items-end gap-1">
                                  {statusMeta.tone === 'verified' && (
                                    <span
                                      data-testid={`payment-status-badge-mobile-${p.id}`}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-300/80 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold whitespace-nowrap"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                      <span>{statusMeta.badgeLabel}</span>
                                    </span>
                                  )}
                                  {statusMeta.tone === 'pending' && (
                                    <span
                                      data-testid={`payment-status-badge-mobile-${p.id}`}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-amber-300/90 dark:border-amber-500/45 bg-amber-100/85 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 text-[11px] font-bold whitespace-nowrap"
                                    >
                                      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                      <span>{statusMeta.badgeLabel}</span>
                                    </span>
                                  )}
                                  {statusMeta.tone === 'rejected' && (
                                    <span
                                      data-testid={`payment-status-badge-mobile-${p.id}`}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-red-300/80 dark:border-red-500/40 bg-red-50 dark:bg-red-500/15 text-red-800 dark:text-red-300 text-[11px] font-bold whitespace-nowrap"
                                    >
                                      <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                      <span>{statusMeta.badgeLabel}</span>
                                    </span>
                                  )}
                                  {isNewlyVerified && (
                                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                      Just verified
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-baseline justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800/80">
                                <div>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {p.paymentMethod}
                                  </p>
                                  {p.utrNumber && (
                                    <p className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                                      UTR: {p.utrNumber}
                                    </p>
                                  )}
                                </div>
                                <p className="text-lg font-mono-num font-extrabold text-slate-950 dark:text-white whitespace-nowrap">
                                  ₹{p.amount.toLocaleString('en-IN')}
                                </p>
                              </div>

                              {(p.totalPaidAfter != null || p.balanceAfter != null) && (
                                <div className="grid grid-cols-2 gap-2 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-3 py-2 text-xs">
                                  <div>
                                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                                      {t(language, 'totalFeePaid')}
                                    </span>
                                    <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                                      {p.totalPaidAfter != null ? `₹${p.totalPaidAfter.toLocaleString('en-IN')}` : '—'}
                                    </span>
                                  </div>
                                  <div className="text-right">
                                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                                      {t(language, 'remainingFee')}
                                    </span>
                                    <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                                      {p.balanceAfter != null ? `₹${p.balanceAfter.toLocaleString('en-IN')}` : '—'}
                                    </span>
                                  </div>
                                </div>
                              )}

                              <div className="flex items-center justify-between gap-3 pt-1">
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                  {statusMeta.tone === 'rejected' && p.rejectionReason
                                    ? p.rejectionReason
                                    : statusMeta.helperText}
                                </p>
                                {p.status === 'verified' ? (
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => setActiveReceipt(p)}
                                      className="px-2.5 py-2 min-h-[38px] rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                                    >
                                      View
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        exportPaymentReceiptPdf({
                                          payment: p,
                                          studentName: activeChild.studentName,
                                          fatherName: activeChild.fatherName,
                                          studentCode: activeChild.studentCode,
                                          className: activeChild.className,
                                          village: activeChild.village,
                                          instituteName: institute.instituteName,
                                          ownerName: institute.ownerName,
                                        })
                                      }
                                      className="px-3 py-2 min-h-[38px] rounded-lg bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-800 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    >
                                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Download</span>
                                    </button>
                                  </div>
                                ) : p.status === 'pending' ? (
                                  <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 whitespace-nowrap shrink-0">
                                    Pending approval
                                  </span>
                                ) : null}
                              </div>
                            </article>
                          );
                        })}
                      </div>

                      {/* Desktop Full Payment History Table */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-sm text-left">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                              <th className="py-2.5 pr-4">{t(language, 'paymentId')}</th>
                              <th className="py-2.5 pr-4">
                                {t(language, 'date')} / {t(language, 'time')}
                              </th>
                              <th className="py-2.5 pr-4 text-right">Current Payment</th>
                              <th className="py-2.5 pr-4 text-right">{t(language, 'totalFeePaid')}</th>
                              <th className="py-2.5 pr-4 text-right">{t(language, 'remainingFee')}</th>
                              <th className="py-2.5 pr-4">{t(language, 'method')} / {t(language, 'status')}</th>
                              <th className="py-2.5 text-right">Receipt</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {paged.map((p) => {
                              const statusMeta = getPaymentStatusDisplay(p.status, language);
                              const isNewlyVerified = newlyVerifiedIds.has(p.id) && p.status === 'verified';
                              return (
                                <tr
                                  key={p.id}
                                  data-payment-id={p.id}
                                  data-payment-status={p.status}
                                  className={
                                    p.status === 'pending'
                                      ? 'bg-amber-50/45 dark:bg-amber-500/[0.05]'
                                      : isNewlyVerified
                                      ? 'bg-emerald-50/55 dark:bg-emerald-500/[0.06]'
                                      : undefined
                                  }
                                >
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
                                      <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                                        UTR: {p.utrNumber}
                                      </div>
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
                                    <div className="font-medium text-slate-700 dark:text-slate-300">
                                      {p.paymentMethod}
                                    </div>
                                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                      {statusMeta.tone === 'verified' && (
                                        <span
                                          data-testid={`payment-status-badge-${p.id}`}
                                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-emerald-300/80 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold whitespace-nowrap"
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                          <span>{statusMeta.badgeLabel}</span>
                                        </span>
                                      )}
                                      {statusMeta.tone === 'pending' && (
                                        <span
                                          data-testid={`payment-status-badge-${p.id}`}
                                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-amber-300/90 dark:border-amber-500/45 bg-amber-100/80 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 text-[11px] font-bold whitespace-nowrap"
                                        >
                                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                          <span>{statusMeta.badgeLabel}</span>
                                        </span>
                                      )}
                                      {statusMeta.tone === 'rejected' && (
                                        <span
                                          data-testid={`payment-status-badge-${p.id}`}
                                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-red-300/80 dark:border-red-500/40 bg-red-50 dark:bg-red-500/15 text-red-800 dark:text-red-300 text-[11px] font-bold whitespace-nowrap"
                                        >
                                          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                          <span>{statusMeta.badgeLabel}</span>
                                        </span>
                                      )}
                                      {isNewlyVerified && (
                                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                          · Just verified
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                                      {statusMeta.tone === 'rejected' && p.rejectionReason
                                        ? p.rejectionReason
                                        : statusMeta.helperText}
                                    </div>
                                  </td>
                                  <td className="py-3 text-right">
                                    {p.status === 'verified' ? (
                                      <div className="inline-flex items-center justify-end gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setActiveReceipt(p)}
                                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                                        >
                                          View
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            exportPaymentReceiptPdf({
                                              payment: p,
                                              studentName: activeChild.studentName,
                                              fatherName: activeChild.fatherName,
                                              studentCode: activeChild.studentCode,
                                              className: activeChild.className,
                                              village: activeChild.village,
                                              instituteName: institute.instituteName,
                                              ownerName: institute.ownerName,
                                            })
                                          }
                                          className="px-2.5 py-1.5 rounded-lg bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-800 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                        >
                                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                          <span>Download</span>
                                        </button>
                                      </div>
                                    ) : p.status === 'pending' ? (
                                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                                        Pending approval
                                      </span>
                                    ) : (
                                      <span className="text-xs text-slate-400">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {totalPages > 1 && (
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                          <span className="font-mono-num">
                            Showing {(safePage - 1) * historyPageSize + 1}–
                            {Math.min(safePage * historyPageSize, filtered.length)} of {filtered.length}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={safePage <= 1}
                              onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                              className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                              <span>Prev</span>
                            </button>
                            <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                              {safePage} / {totalPages}
                            </span>
                            <button
                              type="button"
                              disabled={safePage >= totalPages}
                              onClick={() => setHistoryPage((p) => Math.min(totalPages, p + 1))}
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
                </section>
              );
            })()}

            {/* SECTION: Attendance */}
            {section === 'attendance' && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
                <h3 className="text-lg font-extrabold text-slate-950 dark:text-white">
                  {t(language, 'btnAttendance')}
                </h3>
                {!activeChild.attendance || activeChild.attendance.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">{t(language, 'noRecords')}</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {activeChild.attendance.slice(0, 28).map((a) => (
                      <div
                        key={a.id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between text-sm"
                      >
                        <span className="font-mono-num">{formatDateDDMMYYYY(a.date)}</span>
                        <span
                          className={`text-xs font-bold uppercase ${
                            a.status === 'present'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : a.status === 'late'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {a.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* SECTION: Contact Coaching */}
            {section === 'contact' && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
                <h3 className="text-lg font-extrabold text-slate-950 dark:text-white">
                  {t(language, 'btnContactCoaching')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-1">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Institute & Director</p>
                    <p className="text-base font-bold text-slate-950 dark:text-white">
                      {institute.instituteName}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">{institute.ownerName}</p>
                    <p className="text-slate-600 dark:text-slate-300">{institute.contactAddress}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-3">
                    <a
                      href={`tel:${institute.contactPhone.replace(/\s/g, '')}`}
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white font-bold inline-flex items-center justify-center gap-2"
                    >
                      <Phone className="w-4 h-4" />
                      <span>Call: {institute.contactPhone}</span>
                    </a>
                    <a
                      href={`https://wa.me/${institute.contactWhatsapp.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center justify-center gap-2"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>WhatsApp: {institute.contactWhatsapp}</span>
                    </a>
                  </div>
                </div>
              </section>
            )}

            {/* SECTION: AI Voice Assistant */}
            {section === 'assistant' && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-950 dark:text-white">
                    {t(language, 'btnAiAssistant')}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    अपनी भाषा में फीस, अगली तारीख या PhonePe भुगतान के बारे में पूछें और आवाज़ में जवाब सुनें।
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[
                    'मेरी बाकी फीस कितनी है और अगली तारीख कब है?',
                    'PhonePe से फीस कैसे जमा करें?',
                    'How much fee is remaining for my child?',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setAiQuestion(prompt)}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>

                <form onSubmit={(e) => handleAskAi(e, true)} className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    placeholder="अपना प्रश्न लिखें..."
                    className="flex-1 px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                  <button
                    type="submit"
                    disabled={aiLoading}
                    className="min-h-[48px] px-5 py-3 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>{aiLoading ? '...' : 'पूछें व सुनें (Ask)'}</span>
                  </button>
                </form>

                {aiError && (
                  <p className="text-sm text-red-700 dark:text-red-400">{aiError}</p>
                )}

                {aiReply && (
                  <div className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-900 space-y-3">
                    <p className="text-sm sm:text-base text-slate-900 dark:text-slate-100 leading-relaxed">
                      {aiReply}
                    </p>
                    {aiAudioUrl && (
                      <audio controls autoPlay src={aiAudioUrl} className="w-full h-10" />
                    )}
                  </div>
                )}
              </section>
            )}
          </>
        )}

        {/* DIRECTOR & EXPERT FACULTY SECTION — Strictly at the bottom after all existing student information */}
        {!loading && (
          <div id="student-faculty-section">
            <StudentFacultySection token={token} instituteName={institute.instituteName} />
          </div>
        )}
      </main>

      {/* Mobile Floating Liquid Glass Bottom Navigation */}
      <MobileBottomNav
        items={mobileBottomItems}
        hideClassName="md:hidden"
        layoutScope="parent-bottom-nav"
      />

      {/* Animated Liquid Glass Slide-Out Mobile Drawer */}
      <MobileSideDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title={institute.instituteName}
        subtitle={`+91 ${mobile}`}
        sections={mobileDrawerSections}
        language={language}
        onSelectLanguage={onSelectLanguage}
        darkMode={darkMode}
        onToggleDarkMode={onToggleDarkMode}
        onLogout={onLogout}
        hideClassName="md:hidden"
        topSlot={
          children.length > 0 ? (
            <div className="space-y-1.5">
              <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {language === 'en' ? 'Linked Students' : 'जुड़े हुए छात्र'}
              </p>
              <div className="space-y-1">
                {children.map((child) => {
                  const isCurrent = activeChild?.id === child.id;
                  return (
                    <button
                      key={child.id}
                      type="button"
                      data-ref-btn="none"
                      onClick={() => {
                        handleSelectChild(child.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full min-h-[44px] px-3 py-2 rounded-2xl text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-sky-500/15 text-sky-900 dark:text-white ring-1 ring-sky-400/45'
                          : 'bg-slate-900/[0.04] dark:bg-white/[0.05] text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">{child.studentName}</p>
                        <p className="text-[11px] opacity-70 truncate">
                          {child.className} · {child.studentCode}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-mono-num font-bold shrink-0 ${
                          child.feeSummary.remainingFee > 0
                            ? 'text-amber-600 dark:text-amber-300'
                            : 'text-emerald-600 dark:text-emerald-300'
                        }`}
                      >
                        ₹{child.feeSummary.remainingFee.toLocaleString('en-IN')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : undefined
        }
      />

      {showPhonePeModal && activeChild && (
        <PhonePePaymentModal
          student={activeChild}
          upiAccountName={institute.upiAccountName}
          instituteName={institute.instituteName}
          language={language}
          token={token}
          onClose={() => setShowPhonePeModal(false)}
          onSubmitted={async () => {
            await loadDashboard({ silent: true });
            setSection('history');
          }}
        />
      )}

      {activeReceipt && activeChild && (
        <PaymentReceiptModal
          payment={activeReceipt}
          studentName={activeChild.studentName}
          fatherName={activeChild.fatherName}
          studentCode={activeChild.studentCode}
          className={activeChild.className}
          village={activeChild.village}
          instituteName={institute.instituteName}
          ownerName={institute.ownerName}
          language={language}
          onClose={() => setActiveReceipt(null)}
        />
      )}

      {showIdCard && activeChild && (
        <StudentIdCardModal
          student={activeChild}
          instituteName={institute.instituteName}
          contactPhone={institute.contactPhone}
          language={language}
          onClose={() => setShowIdCard(false)}
        />
      )}
    </div>
  );
}
