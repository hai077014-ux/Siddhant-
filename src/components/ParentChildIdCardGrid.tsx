import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  GraduationCap,
  IdCard,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { StudentWithSummary } from '../types';
import { BRAND_LOGO_URL } from '../utils/brand';
import { exportStudentIdCardPdf } from '../utils/exporters';
import { formatDateDDMMYYYY, t, type Language } from '../utils/i18n';
import { sortChildrenForIdCards, summarizeParentFamily } from '../utils/parentFamily';

interface ParentChildIdCardGridProps {
  childrenList: StudentWithSummary[];
  parentMobile: string;
  institute: {
    instituteName: string;
    ownerName: string;
    contactPhone: string;
    contactWhatsapp: string;
    contactAddress: string;
  };
  language: Language;
  syncing: boolean;
  onRefresh: () => void;
  onSelectChild: (studentId: number) => void;
}

export function ParentChildIdCardGrid({
  childrenList,
  parentMobile,
  institute,
  language,
  syncing,
  onRefresh,
  onSelectChild,
}: ParentChildIdCardGridProps) {
  const sortedChildren = sortChildrenForIdCards(childrenList);
  const familySummary = summarizeParentFamily(sortedChildren);

  if (sortedChildren.length === 0) {
    return (
      <section
        data-testid="parent-no-children-state"
        className="glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl p-6 sm:p-8 card-elevated text-center space-y-5 max-w-2xl mx-auto"
      >
        <div className="w-16 h-16 mx-auto rounded-2xl bg-sky-100 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-400/30 flex items-center justify-center">
          <Users className="w-8 h-8 text-sky-700 dark:text-sky-300" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'en'
              ? 'No Registered Children Linked Yet'
              : 'इस मोबाइल नंबर से कोई छात्र पंजीकृत नहीं है'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto leading-relaxed">
            {language === 'en'
              ? `No student admission records are currently linked to +91 ${parentMobile}. Once ${institute.instituteName} admits your child under this mobile number, their Student ID card will automatically appear here.`
              : `मोबाइल नंबर +91 ${parentMobile} से अभी कोई छात्र रिकॉर्ड जुड़ा नहीं है। जैसे ही ${institute.instituteName} आपके बच्चे का प्रवेश इस नंबर से दर्ज करेगा, उनका स्टूडेंट आईडी कार्ड यहाँ अपने आप दिखाई देगा।`}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={syncing}
            className="min-h-[46px] px-5 py-2.5 rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-white/[0.05] text-slate-900 dark:text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{syncing ? 'Checking...' : 'Check Again'}</span>
          </button>
          <a
            href={`tel:${institute.contactPhone.replace(/\s/g, '')}`}
            className="min-h-[46px] px-5 py-2.5 rounded-xl bg-slate-950 dark:bg-sky-500 text-white dark:text-slate-950 text-sm font-bold inline-flex items-center gap-2"
          >
            <Phone className="w-4 h-4" aria-hidden="true" />
            <span>Call {institute.contactPhone}</span>
          </a>
          <a
            href={`https://wa.me/${institute.contactWhatsapp.replace(/\D/g, '')}`}
            target="_blank"
            rel="noreferrer"
            className="min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold inline-flex items-center gap-2"
          >
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
            <span>WhatsApp</span>
          </a>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-5" aria-label="Registered Student ID Cards">
      {/* Parent Family Header & Summary Strip */}
      <div className="glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl overflow-hidden card-elevated">
        <div className="h-[2px] bg-gradient-to-r from-sky-500 via-amber-400 to-sky-400" />
        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-300">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Verified Parent Account · +91 {parentMobile}</span>
              </span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-950 dark:text-white tracking-tight">
              {language === 'en'
                ? `Registered Student ID Cards (${familySummary.totalChildren})`
                : `पंजीकृत छात्र आईडी कार्ड (${familySummary.totalChildren})`}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              {language === 'en'
                ? 'Tap any child’s ID card below to open their individual fees, payment history, and UPI payment options.'
                : 'किसी भी बच्चे के आईडी कार्ड पर टैप करें और उनकी अलग फीस, भुगतान इतिहास और ऑनलाइन पेमेंट विकल्प देखें।'}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="px-3.5 py-2 rounded-xl bg-slate-100/90 dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/[0.08] text-right">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Combined Balance
              </p>
              <p
                className={`text-base sm:text-lg font-mono-num font-extrabold ${
                  familySummary.totalRemainingFee > 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                ₹{familySummary.totalRemainingFee.toLocaleString('en-IN')}
              </p>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              disabled={syncing}
              aria-label="Refresh student ID cards"
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white/90 dark:bg-white/[0.05] hover:border-sky-400/70 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{syncing ? 'Syncing' : 'Refresh'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Individual Student ID Cards (1 card per child, stacked cleanly on Android mobile, multi-column on desktop) */}
      <div
        data-testid="student-id-cards-grid"
        className={`grid gap-5 ${
          sortedChildren.length === 1
            ? 'grid-cols-1 max-w-xl mx-auto'
            : sortedChildren.length === 2
            ? 'grid-cols-1 md:grid-cols-2'
            : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {sortedChildren.map((child, idx) => {
          const remaining = Math.max(0, child.feeSummary.remainingFee);
          const pendingAmt = Math.max(0, child.feeSummary.pendingVerificationAmount);
          const isActive = child.status === 'active';

          return (
            <article
              key={child.id}
              data-student-code={child.studentCode}
              className="group w-full rounded-2xl overflow-hidden border border-slate-200/95 dark:border-white/[0.12] bg-white dark:bg-[#0D1326] shadow-[0_14px_34px_-18px_rgba(15,23,42,0.32)] dark:shadow-[0_18px_40px_-18px_rgba(0,0,0,0.7)] hover:border-sky-500/80 dark:hover:border-sky-400/70 hover:-translate-y-0.5 transition-all duration-150 flex flex-col"
            >
              <button
                type="button"
                data-ref-btn="none"
                data-testid={`student-id-card-${child.id}`}
                data-student-code={child.studentCode}
                onClick={() => onSelectChild(child.id)}
                aria-label={`Open dashboard for ${child.studentName}, ID ${child.studentCode}, ${child.className}, remaining fee ₹${remaining}`}
                className="w-full text-left flex-1 flex flex-col focus:outline-none focus:ring-2 focus:ring-inset focus:ring-sky-500 cursor-pointer"
              >
              {/* Top ID Card Institutional Band */}
              <div className="w-full bg-gradient-to-br from-[#080E1F] via-[#0F1B3D] to-[#080F24] text-white px-4 py-3.5 border-b border-white/[0.10] relative">
                <div className="h-[2px] absolute top-0 inset-x-0 bg-gradient-to-r from-sky-400 via-amber-400 to-sky-400" />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={BRAND_LOGO_URL}
                      alt=""
                      aria-hidden="true"
                      className="w-7 h-7 rounded-lg object-cover object-top bg-black ring-1 ring-sky-400/50 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-extrabold tracking-wide uppercase text-sky-200 truncate">
                        {institute.instituteName}
                      </p>
                      <p className="text-[10px] text-slate-300/85 font-semibold inline-flex items-center gap-1">
                        <IdCard className="w-3 h-3 text-amber-300" aria-hidden="true" />
                        <span>STUDENT ID CARD #{idx + 1}</span>
                      </p>
                    </div>
                  </div>

                  {/* Admission Status Indicator */}
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wide shrink-0 ${
                      isActive
                        ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                        : 'bg-slate-500/25 text-slate-300 ring-1 ring-slate-400/30'
                    }`}
                  >
                    {isActive ? t(language, 'statusActive') : t(language, 'statusInactive')}
                  </span>
                </div>
              </div>

              {/* Student Photo + Identity Block */}
              <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-4">
                <div className="flex items-center gap-3.5">
                  {child.photoUrl ? (
                    <img
                      src={child.photoUrl}
                      alt={child.studentName}
                      loading="lazy"
                      decoding="async"
                      className="w-16 h-16 rounded-2xl object-cover ring-2 ring-sky-500/35 dark:ring-sky-400/45 shadow-sm shrink-0 bg-slate-100 dark:bg-slate-800"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-sky-100 to-indigo-100 dark:from-sky-500/20 dark:to-indigo-500/20 ring-1 ring-sky-300/70 dark:ring-sky-400/35 text-sky-900 dark:text-sky-200 text-xl font-extrabold flex items-center justify-center shrink-0">
                      {child.studentName.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="font-display text-lg font-extrabold text-slate-950 dark:text-white leading-tight truncate group-hover:text-sky-700 dark:group-hover:text-sky-300 transition-colors">
                      {child.studentName}
                    </h3>
                    <p className="font-mono-num text-xs font-bold text-indigo-700 dark:text-amber-300">
                      ID: {child.studentCode}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <GraduationCap className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                        <span>{child.className}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-num text-slate-500 dark:text-slate-400">
                        <Calendar className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{formatDateDDMMYYYY(child.admissionDate)}</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Structured Fee & Admission Meta Grid */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08]">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {t(language, 'monthlyFee')}
                    </p>
                    <p className="text-base font-mono-num font-extrabold text-slate-950 dark:text-white mt-0.5">
                      ₹{child.monthlyFee.toLocaleString('en-IN')}
                      <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">/mo</span>
                    </p>
                  </div>

                  <div
                    className={`p-3 rounded-xl border ${
                      remaining > 0
                        ? 'bg-rose-50/90 dark:bg-rose-500/10 border-rose-200/80 dark:border-rose-400/25'
                        : 'bg-emerald-50/90 dark:bg-emerald-500/10 border-emerald-200/80 dark:border-emerald-400/25'
                    }`}
                  >
                    <p
                      className={`text-[11px] font-semibold ${
                        remaining > 0
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {t(language, 'remainingFee')}
                    </p>
                    <p
                      className={`text-base font-mono-num font-extrabold mt-0.5 ${
                        remaining > 0
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      ₹{remaining.toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>

                {pendingAmt > 0 && (
                  <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-200/90 dark:border-amber-400/30 text-[11px] font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                    <span>
                      Awaiting Verification: ₹{pendingAmt.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}

                {remaining === 0 && pendingAmt === 0 && (
                  <div className="px-3 py-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-500/10 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>All Fees Paid · Up to Date</span>
                  </div>
                )}
                </div>
              </div>
              </button>

              {/* Card Footer Tap Action + Direct ID Card PDF Download */}
              <div className="px-4 sm:px-5 py-3 border-t border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2 bg-slate-50/60 dark:bg-white/[0.02]">
                <button
                  type="button"
                  data-ref-btn="get-started"
                  onClick={() => onSelectChild(child.id)}
                  className="px-3.5 py-1.5 inline-flex items-center gap-1.5 text-xs font-extrabold text-white cursor-pointer"
                >
                  <span>
                    {language === 'en' ? 'Open Student Dashboard' : 'छात्र डैशबोर्ड खोलें'}
                  </span>
                  <ChevronRight
                    className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  data-ref-btn="subscribe"
                  onClick={() =>
                    exportStudentIdCardPdf({
                      student: child,
                      instituteName: institute.instituteName,
                      contactPhone: institute.contactPhone,
                    })
                  }
                  aria-label={`Download Student ID Card PDF for ${child.studentName}`}
                  className="px-3.5 py-1.5 rounded-lg text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
