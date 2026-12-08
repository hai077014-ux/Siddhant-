import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  FileText,
  History,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import type { PaymentItem, StudentWithSummary } from '../types';
import { apiRequest } from '../utils/api';
import { exportPaymentReceiptPdf, exportStudentLedgerPdf } from '../utils/exporters';
import { formatDateDDMMYYYY, t, type Language } from '../utils/i18n';

interface StudentLedgerResponse {
  student: {
    id: number;
    studentCode: string;
    studentName: string;
    fatherName: string;
    className: string;
    village: string;
    parentMobile: string;
    monthlyFee: number;
    admissionDate: string;
    status: string;
  };
  summary: {
    totalCourseFee: number;
    totalPaid: number;
    remainingFee: number;
    advanceCredit?: number;
    pendingAmount: number;
    verifiedPaymentsCount: number;
    totalTransactionsCount: number;
    latestPayment: {
      id: number;
      receiptNo: string;
      amount: number;
      paymentDate: string;
      paymentTime: string;
      paymentMethod: string;
      totalPaidAfter: number;
      balanceAfter: number;
    } | null;
  };
  payments: PaymentItem[];
}

interface StudentPaymentLedgerModalProps {
  student: StudentWithSummary;
  token: string;
  language: Language;
  instituteName?: string;
  ownerName?: string;
  onClose: () => void;
  onRecordPayment: (student: StudentWithSummary) => void;
  onViewReceipt: (payment: PaymentItem) => void;
  refreshTick?: number;
}

export function StudentPaymentLedgerModal({
  student,
  token,
  language,
  instituteName = 'Siddhant Mathematics Class',
  ownerName = 'GUDDU SIR',
  onClose,
  onRecordPayment,
  onViewReceipt,
  refreshTick = 0,
}: StudentPaymentLedgerModalProps) {
  const [data, setData] = useState<StudentLedgerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'pending' | 'rejected'>('all');
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState<number>(1);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiRequest<StudentLedgerResponse>(`/api/owner/students/${student.id}/payments`, { token })
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err: any) => {
        if (active) setError(err?.message || 'Failed to load student payment ledger.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [student.id, token, refreshTick]);

  const filteredPayments = useMemo(() => {
    const rows = data?.payments ?? [];
    const q = search.trim().toLowerCase();
    return rows.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.receiptNo.toLowerCase().includes(q) ||
        (p.utrNumber || '').toLowerCase().includes(q) ||
        p.paymentMethod.toLowerCase().includes(q) ||
        p.paymentDate.includes(q) ||
        String(p.amount).includes(q)
      );
    });
  }, [data?.payments, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPayments.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedPayments = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredPayments.slice(start, start + pageSize);
  }, [filteredPayments, safePage, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, pageSize]);

  const summary = data?.summary;
  const totalCourseFee = summary?.totalCourseFee ?? student.feeSummary.totalFeeDue;
  const totalPaid = summary?.totalPaid ?? student.feeSummary.totalFeePaid;
  const remainingFee = summary?.remainingFee ?? student.feeSummary.remainingFee;
  const advanceCredit = summary?.advanceCredit ?? student.feeSummary.advanceCredit ?? 0;
  const verifiedCount = summary?.verifiedPaymentsCount ?? student.feeSummary.verifiedPaymentsCount ?? 0;
  const latestPayment = summary?.latestPayment ?? student.feeSummary.latestPayment ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-ledger-title"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-5xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#070E22] via-[#0B1736] to-[#0D2149] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
              <History className="w-5 h-5 text-sky-300" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="student-ledger-title" className="text-base sm:text-lg font-extrabold truncate">
                {student.studentName} — Payment Ledger
              </h2>
              <p className="text-xs text-slate-300 truncate">
                {student.studentCode} · {student.className} · {student.village} · Unlimited Partial Payments
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportStudentLedgerPdf({
                  student,
                  summary: { totalCourseFee, totalPaid, remainingFee },
                  payments: data?.payments ?? [],
                  instituteName,
                })
              }
              className="px-3.5 py-2 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => onRecordPayment(student)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CreditCard className="w-4 h-4" aria-hidden="true" />
              <span>Record Partial Payment</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close ledger"
              className="p-2 rounded-lg hover:bg-white/10 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {/* 4-Card Summary Strip: Total Course Fee, Total Paid, Latest Payment, Remaining Fee */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Total Course Fee
              </p>
              <p className="text-xl sm:text-2xl font-mono-num font-extrabold text-slate-950 dark:text-white mt-1">
                ₹{totalCourseFee.toLocaleString('en-IN')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Monthly: ₹{student.monthlyFee.toLocaleString('en-IN')}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60">
              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                Total Paid Amount
              </p>
              <p className="text-xl sm:text-2xl font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">
                ₹{totalPaid.toLocaleString('en-IN')}
              </p>
              <p className="text-xs text-emerald-700/80 dark:text-emerald-300/80 mt-1 font-mono-num">
                {verifiedCount} verified {verifiedCount === 1 ? 'payment' : 'payments'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/60">
              <p className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                Latest Payment
              </p>
              <p className="text-xl sm:text-2xl font-mono-num font-extrabold text-sky-800 dark:text-sky-300 mt-1">
                {latestPayment ? `₹${latestPayment.amount.toLocaleString('en-IN')}` : '—'}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 truncate">
                {latestPayment
                  ? `${formatDateDDMMYYYY(latestPayment.paymentDate)}${latestPayment.paymentMethod ? ` · ${latestPayment.paymentMethod}` : ''}`
                  : 'No verified payments yet'}
              </p>
            </div>

            <div
              className={`p-4 rounded-xl border ${
                remainingFee > 0
                  ? 'bg-rose-50/85 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60'
                  : 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60'
              }`}
            >
              <p
                className={`text-xs font-semibold ${
                  remainingFee > 0
                    ? 'text-rose-800 dark:text-rose-300'
                    : 'text-emerald-800 dark:text-emerald-300'
                }`}
              >
                Remaining Fee
              </p>
              <p
                className={`text-xl sm:text-2xl font-mono-num font-extrabold mt-1 ${
                  remainingFee > 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                ₹{remainingFee.toLocaleString('en-IN')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {remainingFee > 0
                  ? 'Balance Due'
                  : advanceCredit > 0
                  ? `Fully Settled · Advance Credit: ₹${advanceCredit.toLocaleString('en-IN')}`
                  : 'Fully Settled'}
              </p>
            </div>
          </div>

          {/* Search, Status Filter & Page Size Controls */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Transaction ID, UTR, date, amount..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                {(['all', 'verified', 'pending', 'rejected'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg capitalize cursor-pointer ${
                      statusFilter === st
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
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
              >
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
              </select>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading complete payment history...</span>
            </div>
          ) : filteredPayments.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {t(language, 'noRecords')}
            </p>
          ) : (
            <>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3">Transaction ID</th>
                      <th className="py-2.5 px-3">Date &amp; Time</th>
                      <th className="py-2.5 px-3 text-right">Current Payment</th>
                      <th className="py-2.5 px-3 text-right">Total Paid</th>
                      <th className="py-2.5 px-3 text-right">Remaining Fee</th>
                      <th className="py-2.5 px-3">Method &amp; Status</th>
                      <th className="py-2.5 px-3 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            {p.transactionIndex != null && (
                              <span className="font-mono-num text-[11px] font-bold text-sky-700 dark:text-sky-400">
                                #{p.transactionIndex}
                              </span>
                            )}
                            <span className="font-mono-num text-xs font-semibold text-slate-900 dark:text-white">
                              {p.receiptNo}
                            </span>
                          </div>
                          {p.utrNumber && (
                            <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                              UTR: {p.utrNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-xs whitespace-nowrap">
                          <div>{formatDateDDMMYYYY(p.paymentDate)}</div>
                          <div className="text-slate-500 dark:text-slate-400">{p.paymentTime}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold text-slate-950 dark:text-white whitespace-nowrap">
                          ₹{p.amount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {p.totalPaidAfter != null ? `₹${p.totalPaidAfter.toLocaleString('en-IN')}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {p.balanceAfter != null ? `₹${p.balanceAfter.toLocaleString('en-IN')}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">{p.paymentMethod}</div>
                          <div
                            className={`font-bold capitalize ${
                              p.status === 'verified'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : p.status === 'pending'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {p.status}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onViewReceipt(p)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-indigo-950 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Receipt</span>
                            </button>
                            <button
                              type="button"
                              title="Download Fee Receipt PDF"
                              aria-label={`Download receipt ${p.receiptNo}`}
                              onClick={() =>
                                exportPaymentReceiptPdf({
                                  payment: p,
                                  studentName: student.studentName,
                                  fatherName: student.fatherName,
                                  studentCode: student.studentCode,
                                  className: student.className,
                                  village: student.village,
                                  instituteName,
                                  ownerName,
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
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
                <span className="font-mono-num">
                  Showing {(safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, filteredPayments.length)} of {filteredPayments.length}{' '}
                  transactions
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 inline-flex items-center gap-1 font-semibold cursor-pointer"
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
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 inline-flex items-center gap-1 font-semibold cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
