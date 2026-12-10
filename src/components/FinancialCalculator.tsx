import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calculator,
  Check,
  Copy,
  Database,
  Delete,
  History,
  Menu,
  Moon,
  Percent,
  ReceiptIndianRupee,
  RotateCcw,
  Sun,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { MobileBottomNav } from './MobileBottomNav';
import { MobileSideDrawer } from './MobileSideDrawer';
import type { DashboardStats } from '../types';
import { BRAND_LOGO_URL } from '../utils/brand';
import {
  calculateDiscount,
  calculateGst,
  calculatePercentageOf,
  calculateProfitLoss,
  calculateTransactionLedger,
  createInitialKeypadState,
  formatExactIndianNumber,
  formatINR,
  reduceKeypadAction,
  type CalcOperator,
} from '../utils/financialCalculator';
import { LANGUAGE_OPTIONS, t, type Language } from '../utils/i18n';

interface FinancialCalculatorProps {
  language: Language;
  onSelectLanguage?: (lang: Language) => void;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  instituteName?: string;
  /** When true, renders full-page standalone shell with top header & Back button */
  standalone?: boolean;
  onBack?: () => void;
  /** Optional live coaching dashboard stats so owner can load real DB figures into the Transaction Calculator */
  liveStats?: DashboardStats | null;
}

type CalcModeTab = 'standard' | 'ledger' | 'tools';

const GST_SLABS = ['0', '5', '12', '18', '28'];

export function FinancialCalculator({
  language,
  onSelectLanguage,
  darkMode = true,
  onToggleDarkMode,
  instituteName,
  standalone = false,
  onBack,
  liveStats,
}: FinancialCalculatorProps) {
  const [activeTab, setActiveTab] = useState<CalcModeTab>('standard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // ── 1. Standard Precision Calculator State ──────────────────────────────────
  const [keypad, dispatch] = useReducer(reduceKeypadAction, undefined, createInitialKeypadState);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // ── 2. Financial Transaction Calculator (Ledger) State ──────────────────────
  const [openingBalance, setOpeningBalance] = useState('5000');
  const [totalIncome, setTotalIncome] = useState('10000');
  const [totalExpenses, setTotalExpenses] = useState('3000');
  const [amountReceived, setAmountReceived] = useState('10000');
  const [amountPaid, setAmountPaid] = useState('3000');
  const [loadedFromLive, setLoadedFromLive] = useState(false);

  // ── 3. Percentage, GST, Discount & Profit/Loss Tools State ──────────────────
  const [pctBase, setPctBase] = useState('10000');
  const [pctRate, setPctRate] = useState('18');

  const [gstAmount, setGstAmount] = useState('10000');
  const [gstRate, setGstRate] = useState('18');
  const [gstMode, setGstMode] = useState<'exclusive' | 'inclusive'>('exclusive');

  const [discOriginal, setDiscOriginal] = useState('2500');
  const [discPercent, setDiscPercent] = useState('10');

  const [plCost, setPlCost] = useState('8000');
  const [plSelling, setPlSelling] = useState('10000');

  // Derived Calculations (100% decimal.js, zero floating-point math)
  const ledgerResult = useMemo(
    () =>
      calculateTransactionLedger({
        openingBalance,
        totalIncome,
        totalExpenses,
        amountReceived,
        amountPaid,
      }),
    [openingBalance, totalIncome, totalExpenses, amountReceived, amountPaid]
  );

  const pctResult = useMemo(() => calculatePercentageOf(pctBase, pctRate), [pctBase, pctRate]);
  const gstResult = useMemo(() => calculateGst(gstAmount, gstRate, gstMode), [gstAmount, gstRate, gstMode]);
  const discResult = useMemo(() => calculateDiscount(discOriginal, discPercent), [discOriginal, discPercent]);
  const plResult = useMemo(() => calculateProfitLoss(plCost, plSelling), [plCost, plSelling]);

  // Display formatting for standard calculator
  const liveExpressionLine = useMemo(() => {
    if (keypad.justEvaluated && keypad.lastExpression) {
      return `${keypad.lastExpression} =`;
    }
    const parts = [...keypad.tokens];
    if (keypad.currentInput && keypad.tokens.length > 0) {
      parts.push(keypad.currentInput);
    }
    return parts.join(' ');
  }, [keypad]);

  const primaryDisplayValue = useMemo(() => {
    if (keypad.error) return 'Error';
    if (keypad.justEvaluated) {
      return formatINR(keypad.currentInput);
    }
    if (keypad.currentInput === '') {
      const lastNum = keypad.tokens.length >= 2 ? keypad.tokens[keypad.tokens.length - 2] : '0';
      return formatExactIndianNumber(lastNum);
    }
    if (keypad.currentInput.endsWith('.')) {
      return `${formatExactIndianNumber(keypad.currentInput.slice(0, -1))}.`;
    }
    if (keypad.currentInput.endsWith('%')) {
      return `${formatExactIndianNumber(keypad.currentInput.slice(0, -1))}%`;
    }
    return formatExactIndianNumber(keypad.currentInput);
  }, [keypad]);

  const exactUnroundedHint = useMemo(() => {
    if (!keypad.justEvaluated || keypad.error) return null;
    const exact = formatExactIndianNumber(keypad.lastExactValue, 10);
    const roundedTwo = formatExactIndianNumber(formatINR(keypad.lastExactValue, { withSymbol: false }), 2);
    if (exact !== roundedTwo) {
      return `Exact: ${exact}`;
    }
    return null;
  }, [keypad]);

  const handleCopy = useCallback(async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for restricted clipboard contexts
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1800);
  }, []);

  // Full keyboard support when Standard Calculator tab is active (never hijacks text inputs)
  useEffect(() => {
    if (activeTab !== 'standard') return;

    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        dispatch({ type: 'digit', digit: e.key });
      } else if (e.key === '.') {
        e.preventDefault();
        dispatch({ type: 'decimal' });
      } else if (e.key === '+') {
        e.preventDefault();
        dispatch({ type: 'operator', op: '+' });
      } else if (e.key === '-') {
        e.preventDefault();
        dispatch({ type: 'operator', op: '-' });
      } else if (e.key === '*') {
        e.preventDefault();
        dispatch({ type: 'operator', op: '×' });
      } else if (e.key === '/') {
        e.preventDefault();
        dispatch({ type: 'operator', op: '÷' });
      } else if (e.key === '%') {
        e.preventDefault();
        dispatch({ type: 'percent' });
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        dispatch({ type: 'evaluate' });
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        dispatch({ type: 'delete' });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        dispatch({ type: 'clearAll' });
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab]);

  function handleLoadLiveCoachingTotals() {
    if (!liveStats) return;
    setOpeningBalance('0');
    setTotalIncome(String(liveStats.totalFees));
    setAmountReceived(String(liveStats.feesReceived));
    setTotalExpenses('0');
    setAmountPaid('0');
    setLoadedFromLive(true);
  }

  function handleResetLedger() {
    setOpeningBalance('');
    setTotalIncome('');
    setTotalExpenses('');
    setAmountReceived('');
    setAmountPaid('');
    setLoadedFromLive(false);
  }

  const content = (
    <div className="space-y-6">
      {/* Section Header + Clean Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-[2px] bg-gradient-to-r from-sky-500 to-amber-400 rounded-full" aria-hidden="true" />
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
              {language === 'en' ? 'Precision Indian Rupee Engine' : 'सटीक वित्तीय गणना प्रणाली (₹)'}
            </p>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white mt-1">
            {t(language, 'navCalculator')}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {language === 'en'
              ? 'Exact decimal arithmetic for arithmetic, GST, discounts, profit & loss, and opening-to-closing balance sheets.'
              : 'बिना किसी राउंडिंग त्रुटि के जोड़-घटाव, प्रतिशत, GST, छूट, लाभ-हानि और ओपनिंग से क्लोजिंग बैलेंस हिसाब।'}
          </p>
        </div>

        {/* Mode Tabs (hidden on mobile standalone since modes live in the floating bottom dock) */}
        <div
          role="tablist"
          aria-label="Financial calculator modes"
          className={`${
            standalone ? 'hidden md:inline-flex' : 'inline-flex'
          } flex-wrap gap-1.5 p-1.5 rounded-2xl glass-panel border border-slate-200/90 dark:border-white/[0.10]`}
        >
          {[
            {
              id: 'standard' as const,
              label: language === 'en' ? 'Calculator' : 'कैलकुलेटर',
              icon: Calculator,
            },
            {
              id: 'ledger' as const,
              label: language === 'en' ? 'Balance & Transactions' : 'आय-व्यय व बैलेंस',
              icon: ReceiptIndianRupee,
            },
            {
              id: 'tools' as const,
              label: language === 'en' ? 'GST · % · Discount · P&L' : 'GST · % · छूट · लाभ-हानि',
              icon: Percent,
            },
          ].map((item) => {
            const Icon = item.icon;
            const selected = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(item.id)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                  selected
                    ? 'bg-slate-950 dark:bg-sky-500 text-white dark:text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: STANDARD PRECISION CALCULATOR + CALCULATION HISTORY            */}
      {/* ===================================================================== */}
      {activeTab === 'standard' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols: Calculator Display + Ergonomic Keypad */}
          <div className="lg:col-span-7 glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl overflow-hidden card-elevated">
            <div className="h-[2px] bg-gradient-to-r from-sky-500 via-amber-400 to-sky-400" />
            <div className="p-4 sm:p-6 space-y-5">
              {/* Large Clear High-Contrast Display */}
              <div
                data-testid="calculator-display"
                className="rounded-2xl bg-slate-950 dark:bg-[#03060F] border border-slate-800 dark:border-white/[0.10] p-4 sm:p-5 text-right space-y-2 shadow-inner"
              >
                <div className="flex items-center justify-between gap-2 min-h-[22px]">
                  <span className="text-[11px] font-mono-num uppercase tracking-wider text-sky-400/80">
                    INR (₹)
                  </span>
                  <span
                    data-testid="calculator-expression"
                    className="text-xs sm:text-sm font-mono-num text-slate-400 truncate max-w-[82%]"
                  >
                    {liveExpressionLine || '0'}
                  </span>
                </div>

                {keypad.error ? (
                  <div
                    role="alert"
                    data-testid="calculator-error"
                    className="flex items-center justify-end gap-2 text-rose-400 text-sm sm:text-base font-semibold py-2"
                  >
                    <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>{keypad.error}</span>
                  </div>
                ) : (
                  <div
                    data-testid="calculator-result"
                    className="text-3xl sm:text-4xl lg:text-[2.65rem] font-mono-num font-extrabold text-white tracking-tight break-all leading-tight"
                  >
                    {primaryDisplayValue}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
                  <span className="text-xs font-mono-num text-slate-400 truncate">
                    {exactUnroundedHint ||
                      (keypad.justEvaluated
                        ? 'Rounded to 2 decimals (ROUND_HALF_UP)'
                        : 'Keyboard enabled: 0–9, + − × ÷ % Enter')}
                  </span>

                  <button
                    type="button"
                    disabled={Boolean(keypad.error)}
                    onClick={() =>
                      handleCopy(
                        keypad.justEvaluated ? formatINR(keypad.currentInput) : primaryDisplayValue,
                        'display'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-40 text-xs font-semibold text-sky-200 transition-colors shrink-0 cursor-pointer"
                  >
                    {copiedId === 'display' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy Result</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Ergonomic 4-Column Keypad */}
              <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
                {/* Row 1: AC, DEL, %, ÷ */}
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'clearAll' })}
                  className="min-h-[58px] rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-400/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/25 font-display text-base sm:text-lg font-extrabold transition-all active:scale-[0.97] cursor-pointer"
                >
                  AC
                </button>
                <button
                  type="button"
                  aria-label="Delete"
                  onClick={() => dispatch({ type: 'delete' })}
                  className="min-h-[58px] rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.10] text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-white/[0.12] font-bold inline-flex items-center justify-center gap-1.5 text-sm sm:text-base transition-all active:scale-[0.97] cursor-pointer"
                >
                  <Delete className="w-4 h-4" aria-hidden="true" />
                  <span>DEL</span>
                </button>
                <button
                  type="button"
                  aria-label="Percentage"
                  onClick={() => dispatch({ type: 'percent' })}
                  className="min-h-[58px] rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.10] text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/15 font-mono-num text-xl font-bold transition-all active:scale-[0.97] cursor-pointer"
                >
                  %
                </button>
                <button
                  type="button"
                  aria-label="Divide"
                  onClick={() => dispatch({ type: 'operator', op: '÷' })}
                  className="min-h-[58px] rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-400/30 text-sky-800 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/25 font-mono-num text-2xl font-bold transition-all active:scale-[0.97] cursor-pointer"
                >
                  ÷
                </button>

                {/* Rows 2–4: Digits + ×, -, + */}
                {(
                  [
                    ['7', '8', '9', '×'],
                    ['4', '5', '6', '-'],
                    ['1', '2', '3', '+'],
                  ] as const
                ).map((row) =>
                  row.map((key) => {
                    const isOp = key === '×' || key === '-' || key === '+';
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-label={
                          key === '×'
                            ? 'Multiply'
                            : key === '-'
                            ? 'Subtract'
                            : key === '+'
                            ? 'Add'
                            : key
                        }
                        onClick={() =>
                          isOp
                            ? dispatch({ type: 'operator', op: key as CalcOperator })
                            : dispatch({ type: 'digit', digit: key })
                        }
                        className={
                          isOp
                            ? 'min-h-[58px] rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-400/30 text-sky-800 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/25 font-mono-num text-2xl font-bold transition-all active:scale-[0.97] cursor-pointer'
                            : 'min-h-[58px] rounded-xl bg-white dark:bg-white/[0.04] border border-slate-200/90 dark:border-white/[0.09] text-slate-950 dark:text-white hover:border-sky-400/60 hover:bg-slate-50 dark:hover:bg-white/[0.08] font-mono-num text-xl font-bold transition-all active:scale-[0.97] cursor-pointer'
                        }
                      >
                        {key}
                      </button>
                    );
                  })
                )}

                {/* Row 5: +/-, 0, ., = */}
                <button
                  type="button"
                  aria-label="Toggle Negative Sign"
                  onClick={() => dispatch({ type: 'toggleSign' })}
                  className="min-h-[58px] rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.10] text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-white/[0.12] font-mono-num text-lg font-bold transition-all active:scale-[0.97] cursor-pointer"
                >
                  +/−
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'digit', digit: '0' })}
                  className="min-h-[58px] rounded-xl bg-white dark:bg-white/[0.04] border border-slate-200/90 dark:border-white/[0.09] text-slate-950 dark:text-white hover:border-sky-400/60 hover:bg-slate-50 dark:hover:bg-white/[0.08] font-mono-num text-xl font-bold transition-all active:scale-[0.97] cursor-pointer"
                >
                  0
                </button>
                <button
                  type="button"
                  aria-label="Decimal Point"
                  onClick={() => dispatch({ type: 'decimal' })}
                  className="min-h-[58px] rounded-xl bg-white dark:bg-white/[0.04] border border-slate-200/90 dark:border-white/[0.09] text-slate-950 dark:text-white hover:border-sky-400/60 hover:bg-slate-50 dark:hover:bg-white/[0.08] font-mono-num text-2xl font-bold transition-all active:scale-[0.97] cursor-pointer"
                >
                  .
                </button>
                <button
                  type="button"
                  aria-label="Equals"
                  onClick={() => dispatch({ type: 'evaluate' })}
                  className="min-h-[58px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-500 text-slate-950 border border-amber-300/50 font-mono-num text-2xl font-extrabold shadow-[0_10px_24px_-8px_rgba(245,158,11,0.55)] transition-all active:scale-[0.97] cursor-pointer"
                >
                  =
                </button>
              </div>
            </div>
          </div>

          {/* Right 5 cols: Calculation History */}
          <div className="lg:col-span-5 glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl p-5 card-elevated space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-sky-600 dark:text-sky-300" aria-hidden="true" />
                <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                  {language === 'en' ? 'Calculation History' : 'गणना इतिहास (History)'}
                </h3>
              </div>
              {keypad.history.length > 0 && (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'clearHistory' })}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            {keypad.history.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  {language === 'en'
                    ? 'Your verified calculations will appear here.'
                    : 'आपकी सभी गणनाएँ यहाँ सहेजी जाएँगी।'}
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  {language === 'en'
                    ? 'Try 10000 × 18% = or 10000 - 1250.75 ='
                    : 'उदाहरण: 10000 × 18% = या 10000 - 1250.75 ='}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {keypad.history.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-white/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => dispatch({ type: 'loadValue', value: item.rawResult })}
                      className="text-left min-w-0 flex-1 cursor-pointer group"
                      title="Click to reuse this value"
                    >
                      <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400 truncate">
                        {item.expression} =
                      </p>
                      <p className="text-base sm:text-lg font-mono-num font-extrabold text-slate-950 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-300 transition-colors">
                        {item.formattedResult}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{item.timestamp}</p>
                    </button>

                    <button
                      type="button"
                      aria-label={`Copy ${item.formattedResult}`}
                      onClick={() => handleCopy(item.formattedResult, item.id)}
                      className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.10] hover:border-sky-400/60 text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                      ) : (
                        <Copy className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: FINANCIAL TRANSACTION CALCULATOR (OPENING -> CLOSING BALANCE)  */}
      {/* ===================================================================== */}
      {activeTab === 'ledger' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Input Panel */}
          <div className="lg:col-span-6 glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl overflow-hidden card-elevated">
            <div className="h-[2px] bg-gradient-to-r from-sky-500 via-emerald-400 to-amber-400" />
            <div className="p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                    {language === 'en' ? 'Financial Transaction Calculator' : 'वित्तीय लेन-देन कैलकुलेटर'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Closing Balance = Opening Balance + Total Income − Total Expenses
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {liveStats && (
                    <button
                      type="button"
                      onClick={handleLoadLiveCoachingTotals}
                      className="px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-400/30 text-xs font-bold text-sky-800 dark:text-sky-300 inline-flex items-center gap-1.5 hover:bg-sky-100 dark:hover:bg-sky-500/25 transition-colors cursor-pointer"
                    >
                      <Database className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Load Live Coaching Totals</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleResetLedger}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/[0.12] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              {loadedFromLive && (
                <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-400/25 text-xs text-sky-900 dark:text-sky-200">
                  Loaded live coaching figures: Total Fee Due ({formatINR(liveStats?.totalFees ?? 0)}) as Total Income and Verified Fees Received ({formatINR(liveStats?.feesReceived ?? 0)}) as Amount Received. Enter your expenses below to compute your exact Closing Balance.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="ledger-opening" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Opening Balance (₹) — negative allowed
                  </label>
                  <input
                    id="ledger-opening"
                    type="text"
                    inputMode="decimal"
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(e.target.value)}
                    placeholder="e.g. 5000"
                    className="w-full px-3.5 py-2.5 font-mono-num text-base rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400"
                  />
                </div>

                <div>
                  <label htmlFor="ledger-income" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Total Income (₹)
                  </label>
                  <input
                    id="ledger-income"
                    type="text"
                    inputMode="decimal"
                    value={totalIncome}
                    onChange={(e) => setTotalIncome(e.target.value)}
                    placeholder="e.g. 10000"
                    className="w-full px-3.5 py-2.5 font-mono-num text-base rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400"
                  />
                </div>

                <div>
                  <label htmlFor="ledger-expenses" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Total Expenses (₹)
                  </label>
                  <input
                    id="ledger-expenses"
                    type="text"
                    inputMode="decimal"
                    value={totalExpenses}
                    onChange={(e) => setTotalExpenses(e.target.value)}
                    placeholder="e.g. 3000"
                    className="w-full px-3.5 py-2.5 font-mono-num text-base rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400"
                  />
                </div>

                <div>
                  <label htmlFor="ledger-received" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Amount Received (₹)
                  </label>
                  <input
                    id="ledger-received"
                    type="text"
                    inputMode="decimal"
                    value={amountReceived}
                    onChange={(e) => setAmountReceived(e.target.value)}
                    placeholder="e.g. 8500"
                    className="w-full px-3.5 py-2.5 font-mono-num text-base rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400"
                  />
                </div>

                <div>
                  <label htmlFor="ledger-paid" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Amount Paid (₹)
                  </label>
                  <input
                    id="ledger-paid"
                    type="text"
                    inputMode="decimal"
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                    placeholder="e.g. 2500"
                    className="w-full px-3.5 py-2.5 font-mono-num text-base rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400"
                  />
                </div>
              </div>

              {!ledgerResult.ok && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/80 text-sm text-rose-800 dark:text-rose-200 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{ledgerResult.error}</span>
                </div>
              )}
            </div>
          </div>

          {/* Live Ledger Summary Output Panel */}
          <div className="lg:col-span-6 space-y-4">
            <div className="glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl p-5 sm:p-6 card-elevated space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                    Closing Balance
                  </p>
                  <p
                    data-testid="ledger-closing-balance"
                    className="text-3xl sm:text-4xl font-mono-num font-extrabold text-slate-950 dark:text-white mt-1"
                  >
                    {ledgerResult.ok && ledgerResult.formatted ? ledgerResult.formatted.closingBalance : '—'}
                  </p>
                  <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400 mt-1">
                    {ledgerResult.ok && ledgerResult.formatted
                      ? `${ledgerResult.formatted.openingBalance} + ${ledgerResult.formatted.totalIncome} − ${ledgerResult.formatted.totalExpenses}`
                      : 'Enter valid numbers to compute'}
                  </p>
                </div>

                {ledgerResult.ok && ledgerResult.formatted && (
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        `Opening Balance: ${ledgerResult.formatted!.openingBalance}\nTotal Income: ${ledgerResult.formatted!.totalIncome}\nTotal Expenses: ${ledgerResult.formatted!.totalExpenses}\nClosing Balance: ${ledgerResult.formatted!.closingBalance}\nAmount Received: ${ledgerResult.formatted!.amountReceived}\nAmount Paid: ${ledgerResult.formatted!.amountPaid}\nPending Receivable: ${ledgerResult.formatted!.pendingReceivable}\nRemaining Cash Balance: ${ledgerResult.formatted!.remainingBalance}`,
                        'ledger-summary'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.05] text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-sky-400/60 cursor-pointer shrink-0"
                  >
                    {copiedId === 'ledger-summary' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Summary</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {ledgerResult.ok && ledgerResult.formatted && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-slate-200/80 dark:border-white/[0.08]">
                  <div className="p-4 rounded-xl bg-white/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08]">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Net Profit / Loss (Income − Expenses)
                    </p>
                    <p
                      className={`text-xl font-mono-num font-extrabold mt-1 ${
                        ledgerResult.cashFlowStatus === 'profit'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : ledgerResult.cashFlowStatus === 'loss'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {ledgerResult.formatted.netCashFlow}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-white/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08]">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Remaining Balance (Cash in Hand)
                    </p>
                    <p
                      data-testid="ledger-remaining-balance"
                      className="text-xl font-mono-num font-extrabold text-sky-700 dark:text-sky-300 mt-1"
                    >
                      {ledgerResult.formatted.remainingBalance}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Opening + Received − Paid
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-400/25">
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                      Pending Receivable (Income − Received)
                    </p>
                    <p className="text-xl font-mono-num font-extrabold text-amber-800 dark:text-amber-300 mt-1">
                      {ledgerResult.formatted.pendingReceivable}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-white/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08]">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Pending Payable (Expenses − Paid)
                    </p>
                    <p className="text-xl font-mono-num font-extrabold text-slate-900 dark:text-white mt-1">
                      {ledgerResult.formatted.pendingPayable}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: PERCENTAGE, GST, DISCOUNT & PROFIT/LOSS CALCULATORS            */}
      {/* ===================================================================== */}
      {activeTab === 'tools' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Tool A: Percentage Calculator (X का Y%) */}
          <div className="glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl p-5 sm:p-6 card-elevated space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Percent className="w-4 h-4 text-sky-600 dark:text-sky-300" aria-hidden="true" />
                <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                  Percentage Calculator (X का Y%)
                </h3>
              </div>
              {pctResult.ok && pctResult.formattedPercentage && (
                <button
                  type="button"
                  onClick={() => handleCopy(pctResult.formattedPercentage!, 'pct')}
                  className="text-xs font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedId === 'pct' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === 'pct' ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pct-base" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Amount (₹)
                </label>
                <input
                  id="pct-base"
                  type="text"
                  inputMode="decimal"
                  value={pctBase}
                  onChange={(e) => setPctBase(e.target.value)}
                  className="w-full px-3 py-2 font-mono-num rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="pct-rate" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Percentage (%)
                </label>
                <input
                  id="pct-rate"
                  type="text"
                  inputMode="decimal"
                  value={pctRate}
                  onChange={(e) => setPctRate(e.target.value)}
                  className="w-full px-3 py-2 font-mono-num rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white"
                />
              </div>
            </div>

            {!pctResult.ok ? (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {pctResult.error}
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/80 dark:border-white/[0.08]">
                <div className="p-3 rounded-xl bg-sky-50/80 dark:bg-sky-500/10 border border-sky-200/80 dark:border-sky-400/20">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {pctRate || '0'}% Amount
                  </p>
                  <p data-testid="tool-pct-amount" className="text-base font-mono-num font-extrabold text-sky-800 dark:text-sky-300 mt-0.5">
                    {pctResult.formattedPercentage}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08]">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">+ Added</p>
                  <p className="text-base font-mono-num font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {pctResult.formattedAdded}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08]">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">− Subtracted</p>
                  <p className="text-base font-mono-num font-bold text-amber-700 dark:text-amber-300 mt-0.5">
                    {pctResult.formattedSubtracted}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Tool B: Indian GST Calculator */}
          <div className="glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl p-5 sm:p-6 card-elevated space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ReceiptIndianRupee className="w-4 h-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                  Indian GST Calculator
                </h3>
              </div>

              <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] overflow-hidden text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setGstMode('exclusive')}
                  className={`px-2.5 py-1 cursor-pointer ${
                    gstMode === 'exclusive'
                      ? 'bg-slate-950 dark:bg-sky-500 text-white dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Exclusive
                </button>
                <button
                  type="button"
                  onClick={() => setGstMode('inclusive')}
                  className={`px-2.5 py-1 cursor-pointer ${
                    gstMode === 'inclusive'
                      ? 'bg-slate-950 dark:bg-sky-500 text-white dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Inclusive
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="gst-amount" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {gstMode === 'exclusive' ? 'Base Amount (₹)' : 'Total Amount incl. GST (₹)'}
                </label>
                <input
                  id="gst-amount"
                  type="text"
                  inputMode="decimal"
                  value={gstAmount}
                  onChange={(e) => setGstAmount(e.target.value)}
                  className="w-full px-3 py-2 font-mono-num rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="gst-rate" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  GST Rate (%)
                </label>
                <input
                  id="gst-rate"
                  type="text"
                  inputMode="decimal"
                  value={gstRate}
                  onChange={(e) => setGstRate(e.target.value)}
                  className="w-full px-3 py-2 font-mono-num rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {GST_SLABS.map((slab) => (
                <button
                  key={slab}
                  type="button"
                  onClick={() => setGstRate(slab)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono-num font-bold border transition-colors cursor-pointer ${
                    gstRate === slab
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:border-sky-400/60'
                  }`}
                >
                  {slab}%
                </button>
              ))}
            </div>

            {!gstResult.ok ? (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {gstResult.error}
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-200/80 dark:border-white/[0.08]">
                <div className="p-2.5 rounded-xl bg-white/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08]">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Base</p>
                  <p className="text-sm font-mono-num font-bold text-slate-950 dark:text-white mt-0.5">
                    {gstResult.formattedBase}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-white/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08]">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">CGST / SGST</p>
                  <p className="text-sm font-mono-num font-bold text-sky-700 dark:text-sky-300 mt-0.5">
                    {gstResult.formattedCgst}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-400/25">
                  <p className="text-[11px] text-amber-800 dark:text-amber-300">Total GST</p>
                  <p className="text-sm font-mono-num font-extrabold text-amber-800 dark:text-amber-300 mt-0.5">
                    {gstResult.formattedGst}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-400/25">
                  <p className="text-[11px] text-emerald-800 dark:text-emerald-300">Final Total</p>
                  <p data-testid="tool-gst-total" className="text-sm font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {gstResult.formattedTotal}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Tool C: Discount Calculator */}
          <div className="glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl p-5 sm:p-6 card-elevated space-y-4">
            <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
              Discount Calculator (फीस छूट)
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="disc-original" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Original Price / Fee (₹)
                </label>
                <input
                  id="disc-original"
                  type="text"
                  inputMode="decimal"
                  value={discOriginal}
                  onChange={(e) => setDiscOriginal(e.target.value)}
                  className="w-full px-3 py-2 font-mono-num rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="disc-percent" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Discount (%)
                </label>
                <input
                  id="disc-percent"
                  type="text"
                  inputMode="decimal"
                  value={discPercent}
                  onChange={(e) => setDiscPercent(e.target.value)}
                  className="w-full px-3 py-2 font-mono-num rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white"
                />
              </div>
            </div>

            {!discResult.ok ? (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {discResult.error}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/80 dark:border-white/[0.08]">
                <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-400/25">
                  <p className="text-xs text-amber-800 dark:text-amber-300">Discount Saved</p>
                  <p className="text-lg font-mono-num font-extrabold text-amber-800 dark:text-amber-300 mt-0.5">
                    {discResult.formattedDiscount}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-400/25">
                  <p className="text-xs text-emerald-800 dark:text-emerald-300">Final Payable</p>
                  <p className="text-lg font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {discResult.formattedFinal}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Tool D: Profit & Loss Calculator */}
          <div className="glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl p-5 sm:p-6 card-elevated space-y-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                Profit &amp; Loss Calculator (लाभ-हानि)
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pl-cost" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Cost / Expense (₹)
                </label>
                <input
                  id="pl-cost"
                  type="text"
                  inputMode="decimal"
                  value={plCost}
                  onChange={(e) => setPlCost(e.target.value)}
                  className="w-full px-3 py-2 font-mono-num rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="pl-selling" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Selling / Revenue (₹)
                </label>
                <input
                  id="pl-selling"
                  type="text"
                  inputMode="decimal"
                  value={plSelling}
                  onChange={(e) => setPlSelling(e.target.value)}
                  className="w-full px-3 py-2 font-mono-num rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white"
                />
              </div>
            </div>

            {!plResult.ok ? (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {plResult.error}
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/80 dark:border-white/[0.08]">
                <div
                  className={`p-3 rounded-xl border ${
                    plResult.status === 'profit'
                      ? 'bg-emerald-50/80 dark:bg-emerald-500/10 border-emerald-200/80 dark:border-emerald-400/25'
                      : plResult.status === 'loss'
                      ? 'bg-rose-50/80 dark:bg-rose-500/10 border-rose-200/80 dark:border-rose-400/25'
                      : 'bg-white/80 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/[0.08]'
                  }`}
                >
                  <p className="text-[11px] uppercase font-bold text-slate-500 dark:text-slate-400">
                    {plResult.status === 'profit'
                      ? 'Profit'
                      : plResult.status === 'loss'
                      ? 'Loss'
                      : 'Breakeven'}
                  </p>
                  <p
                    className={`text-base font-mono-num font-extrabold mt-0.5 ${
                      plResult.status === 'profit'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : plResult.status === 'loss'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-950 dark:text-white'
                    }`}
                  >
                    {plResult.formattedDifference}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08]">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Margin %</p>
                  <p className="text-base font-mono-num font-bold text-slate-950 dark:text-white mt-0.5">
                    {plResult.marginPercent}%
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08]">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Markup %</p>
                  <p className="text-base font-mono-num font-bold text-sky-700 dark:text-sky-300 mt-0.5">
                    {plResult.markupPercent}%
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (!standalone) {
    return content;
  }

  return (
    <div className="min-h-screen bg-[#F6F7FB] dark:bg-[#050811] hero-atmosphere text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 bg-[#F6F7FB]/82 dark:bg-[#050811]/82 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/[0.08] pt-safe">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              data-ref-btn="none"
              data-testid="calc-mobile-menu-trigger"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open calculator navigation menu"
              className="md:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] -ml-1 rounded-xl border border-slate-300/70 dark:border-white/15 bg-white/70 dark:bg-white/[0.06] text-slate-800 dark:text-slate-100 active:scale-[0.94] transition-all shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            {onBack && (
              <button
                type="button"
                data-ref-btn="none"
                onClick={onBack}
                aria-label={t(language, 'backToWelcome')}
                className="inline-flex items-center justify-center sm:justify-start gap-2 min-w-[40px] min-h-[40px] px-2 sm:px-3 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/[0.08] hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">{t(language, 'backToWelcome')}</span>
              </button>
            )}
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <img
                src={BRAND_LOGO_URL}
                alt={instituteName || t(language, 'brandName')}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover object-top bg-black ring-1 ring-sky-400/50 shrink-0"
              />
              <span className="font-display text-sm sm:text-base font-bold text-slate-950 dark:text-white truncate">
                {instituteName || t(language, 'brandName')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onSelectLanguage && (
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
            )}

            {onToggleDarkMode && (
              <button
                type="button"
                data-ref-btn="none"
                onClick={onToggleDarkMode}
                aria-label={darkMode ? t(language, 'lightMode') : t(language, 'darkMode')}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white/85 dark:bg-white/[0.05] hover:border-sky-400/60 transition-colors cursor-pointer"
              >
                {darkMode ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-sky-700" />}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 pb-24 md:py-8">
        {content}
      </main>

      <MobileBottomNav
        hideClassName="md:hidden"
        layoutScope="calc-bottom-nav"
        items={[
          {
            id: 'standard',
            label: language === 'en' ? 'Calc' : 'कैलकुलेटर',
            icon: Calculator,
            active: activeTab === 'standard',
            onClick: () => setActiveTab('standard'),
          },
          {
            id: 'ledger',
            label: language === 'en' ? 'Ledger' : 'बैलेंस',
            icon: ReceiptIndianRupee,
            active: activeTab === 'ledger',
            onClick: () => setActiveTab('ledger'),
          },
          {
            id: 'tools',
            label: language === 'en' ? 'GST & %' : 'GST / %',
            icon: Percent,
            active: activeTab === 'tools',
            onClick: () => setActiveTab('tools'),
          },
          {
            id: 'menu',
            label: language === 'en' ? 'Menu' : 'मेनू',
            icon: Menu,
            active: mobileMenuOpen,
            onClick: () => setMobileMenuOpen(true),
          },
        ]}
      />

      <MobileSideDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title={t(language, 'navCalculator')}
        subtitle={instituteName || t(language, 'brandName')}
        language={language}
        onSelectLanguage={onSelectLanguage}
        darkMode={darkMode}
        onToggleDarkMode={onToggleDarkMode}
        hideClassName="md:hidden"
        sections={[
          {
            id: 'modes',
            title: language === 'en' ? 'Calculator Modes' : 'कैलकुलेटर मोड',
            items: [
              {
                id: 'standard',
                label: language === 'en' ? 'Standard Calculator' : 'सामान्य कैलकुलेटर',
                icon: Calculator,
                active: activeTab === 'standard',
                onClick: () => setActiveTab('standard'),
              },
              {
                id: 'ledger',
                label: language === 'en' ? 'Transaction Ledger' : 'लेनदेन और बैलेंस',
                icon: ReceiptIndianRupee,
                active: activeTab === 'ledger',
                onClick: () => setActiveTab('ledger'),
              },
              {
                id: 'tools',
                label: language === 'en' ? 'GST, Discount & Profit' : 'GST, छूट और लाभ-हानि',
                icon: Percent,
                active: activeTab === 'tools',
                onClick: () => setActiveTab('tools'),
              },
              ...(onBack
                ? [
                    {
                      id: 'back',
                      label: t(language, 'backToWelcome'),
                      icon: ArrowLeft,
                      onClick: onBack,
                    },
                  ]
                : []),
            ],
          },
        ]}
      />
    </div>
  );
}
