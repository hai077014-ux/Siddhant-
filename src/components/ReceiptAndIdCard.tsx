import { Download, Printer, ShieldCheck, X } from 'lucide-react';
import type { PaymentItem, StudentWithSummary } from '../types';
import { BRAND_LOGO_URL } from '../utils/brand';
import { exportPaymentReceiptPdf, exportStudentIdCardPdf } from '../utils/exporters';
import { formatDateDDMMYYYY, t, type Language } from '../utils/i18n';

interface ReceiptModalProps {
  payment: PaymentItem;
  studentName: string;
  fatherName: string;
  studentCode: string;
  className: string;
  village: string;
  instituteName: string;
  ownerName: string;
  language: Language;
  onClose: () => void;
}

export function PaymentReceiptModal({
  payment,
  studentName,
  fatherName,
  studentCode,
  className,
  village,
  instituteName,
  ownerName,
  language,
  onClose,
}: ReceiptModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden my-auto">
        <div className="px-6 py-5 bg-indigo-950 text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={BRAND_LOGO_URL}
              alt={instituteName}
              className="w-11 h-11 rounded-xl object-cover object-top bg-black ring-1 ring-amber-400/50 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-indigo-200 truncate">{instituteName}</p>
              <h2 id="receipt-modal-title" className="text-lg font-extrabold mt-0.5">
                Fee Payment Receipt · फीस रसीद
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, 'cancelBtn')}
            className="no-print p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t(language, 'paymentId')}</p>
              <p className="text-sm font-mono-num font-bold text-slate-950 dark:text-white">
                {payment.receiptNo}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t(language, 'status')}</p>
              <p
                className={`text-sm font-bold inline-flex items-center gap-1 ${
                  payment.status === 'verified'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : payment.status === 'rejected'
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {payment.status === 'verified' && <ShieldCheck className="w-4 h-4" aria-hidden="true" />}
                <span>
                  {payment.status === 'verified'
                    ? t(language, 'statusVerified')
                    : payment.status === 'rejected'
                    ? t(language, 'statusRejected')
                    : t(language, 'statusPending')}
                </span>
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{t(language, 'studentName')}</dt>
              <dd className="font-bold text-slate-950 dark:text-white">{studentName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{t(language, 'studentId')}</dt>
              <dd className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">{studentCode}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{t(language, 'fatherName')}</dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100">{fatherName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {t(language, 'classLabel')} / {t(language, 'village')}
              </dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100">
                {className} · {village}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {t(language, 'date')} & {t(language, 'time')}
              </dt>
              <dd className="font-mono-num text-slate-900 dark:text-slate-100">
                {formatDateDDMMYYYY(payment.paymentDate)} · {payment.paymentTime}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{t(language, 'method')}</dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100">{payment.paymentMethod}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-slate-500 dark:text-slate-400">UPI Transaction ID / UTR</dt>
              <dd className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                {payment.utrNumber || '—'}
              </dd>
            </div>
          </dl>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Current Payment</p>
              <p className="text-xl font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400">
                ₹{payment.amount.toLocaleString('en-IN')}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t(language, 'totalFeePaid')}</p>
              <p className="text-lg font-mono-num font-bold text-slate-900 dark:text-white">
                {payment.totalPaidAfter != null ? `₹${payment.totalPaidAfter.toLocaleString('en-IN')}` : '—'}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t(language, 'balanceAfter')}</p>
              <p className="text-lg font-mono-num font-bold text-slate-900 dark:text-white">
                {payment.balanceAfter != null ? `₹${payment.balanceAfter.toLocaleString('en-IN')}` : '—'}
              </p>
            </div>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
            <span>Verified By: {payment.verifiedBy || ownerName}</span>
            <span>{instituteName}</span>
          </div>

          <div className="no-print flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              onClick={() =>
                exportPaymentReceiptPdf({
                  payment,
                  studentName,
                  fatherName,
                  studentCode,
                  className,
                  village,
                  instituteName,
                  ownerName,
                })
              }
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{t(language, 'printReceipt')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface StudentIdCardModalProps {
  student: StudentWithSummary;
  instituteName: string;
  contactPhone: string;
  language: Language;
  onClose: () => void;
}

export function StudentIdCardModal({
  student,
  instituteName,
  contactPhone,
  language,
  onClose,
}: StudentIdCardModalProps) {
  const initials = student.studentName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="idcard-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-lg">
        <div className="px-5 py-4 bg-indigo-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={BRAND_LOGO_URL}
              alt={instituteName}
              className="w-10 h-10 rounded-xl object-cover object-top bg-black ring-1 ring-amber-400/50 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[11px] text-amber-300 font-semibold">DIGITAL STUDENT ID CARD</p>
              <h2 id="idcard-modal-title" className="text-base font-extrabold leading-tight mt-0.5 truncate">
                {instituteName}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, 'cancelBtn')}
            className="no-print p-1 rounded-lg hover:bg-white/10 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex flex-col items-center text-center space-y-4">
          {student.photoUrl ? (
            <img
              src={student.photoUrl}
              alt={student.studentName}
              className="w-24 h-24 rounded-2xl object-cover border-2 border-indigo-200 dark:border-indigo-700"
            />
          ) : (
            <div className="w-24 h-24 rounded-2xl bg-indigo-100 dark:bg-indigo-950 text-indigo-900 dark:text-indigo-200 text-2xl font-extrabold flex items-center justify-center border border-indigo-200 dark:border-indigo-800">
              {initials}
            </div>
          )}

          <div>
            <h3 className="text-xl font-extrabold text-slate-950 dark:text-white">
              {student.studentName}
            </h3>
            <p className="text-sm font-mono-num font-bold text-indigo-700 dark:text-indigo-400 mt-0.5">
              {student.studentCode}
            </p>
          </div>

          <dl className="w-full text-left text-sm divide-y divide-slate-100 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
            <div className="py-2 flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">{t(language, 'fatherName')}</dt>
              <dd className="font-semibold text-slate-900 dark:text-white">{student.fatherName}</dd>
            </div>
            <div className="py-2 flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">{t(language, 'classLabel')}</dt>
              <dd className="font-semibold text-slate-900 dark:text-white">{student.className}</dd>
            </div>
            <div className="py-2 flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">{t(language, 'village')}</dt>
              <dd className="font-semibold text-slate-900 dark:text-white">{student.village}</dd>
            </div>
            <div className="py-2 flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">{t(language, 'admissionDate')}</dt>
              <dd className="font-mono-num font-semibold text-slate-900 dark:text-white">
                {formatDateDDMMYYYY(student.admissionDate)}
              </dd>
            </div>
            <div className="py-2 flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">Mobile</dt>
              <dd className="font-mono-num font-semibold text-slate-900 dark:text-white">
                +91 {student.parentMobile}
              </dd>
            </div>
          </dl>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Helpline: {contactPhone} · Status:{' '}
            <strong className={student.status === 'active' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}>
              {student.status === 'active' ? t(language, 'statusActive') : t(language, 'statusInactive')}
            </strong>
          </p>

          <div className="no-print w-full flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() =>
                exportStudentIdCardPdf({
                  student,
                  instituteName,
                  contactPhone,
                })
              }
              className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print ID Card</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
