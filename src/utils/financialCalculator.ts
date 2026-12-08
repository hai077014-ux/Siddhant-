import Decimal from 'decimal.js';

/**
 * High-precision Decimal configuration for financial calculations.
 * - 40 significant digits prevents silent intermediate rounding errors.
 * - ROUND_HALF_UP matches standard Indian commercial & accounting currency rules.
 */
export const MoneyDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -20,
  toExpPos: 30,
});

export type MoneyValue = InstanceType<typeof MoneyDecimal>;

export type CalcOperator = '+' | '-' | '×' | '÷';

export interface ParseResult {
  ok: boolean;
  value?: MoneyValue;
  error?: string;
}

export interface ExpressionResult {
  ok: boolean;
  /** Exact full-precision decimal string (never silently rounded mid-calculation) */
  raw?: string;
  /** Final currency value rounded strictly to 2 decimal places (ROUND_HALF_UP) */
  currency?: string;
  /** Formatted Indian Rupee string, e.g., ₹1,00,000.00 */
  formatted?: string;
  error?: string;
}

export interface PercentageResult {
  ok: boolean;
  baseAmount?: string;
  percentRate?: string;
  percentageAmount?: string;
  addedTotal?: string;
  subtractedTotal?: string;
  formattedBase?: string;
  formattedPercentage?: string;
  formattedAdded?: string;
  formattedSubtracted?: string;
  error?: string;
}

export interface DiscountResult {
  ok: boolean;
  originalAmount?: string;
  discountPercent?: string;
  discountAmount?: string;
  finalAmount?: string;
  formattedOriginal?: string;
  formattedDiscount?: string;
  formattedFinal?: string;
  error?: string;
}

export interface GstResult {
  ok: boolean;
  mode?: 'exclusive' | 'inclusive';
  rate?: string;
  baseAmount?: string;
  gstAmount?: string;
  cgstAmount?: string;
  sgstAmount?: string;
  totalAmount?: string;
  formattedBase?: string;
  formattedGst?: string;
  formattedCgst?: string;
  formattedSgst?: string;
  formattedTotal?: string;
  error?: string;
}

export interface ProfitLossResult {
  ok: boolean;
  costPrice?: string;
  sellingPrice?: string;
  difference?: string;
  absoluteDifference?: string;
  status?: 'profit' | 'loss' | 'breakeven';
  marginPercent?: string;
  markupPercent?: string;
  formattedCost?: string;
  formattedSelling?: string;
  formattedDifference?: string;
  error?: string;
}

export interface TransactionLedgerInput {
  openingBalance: string | number;
  totalIncome: string | number;
  totalExpenses: string | number;
  amountReceived: string | number;
  amountPaid: string | number;
}

export interface TransactionLedgerResult {
  ok: boolean;
  openingBalance?: string;
  totalIncome?: string;
  totalExpenses?: string;
  amountReceived?: string;
  amountPaid?: string;
  /** Closing Balance = Opening Balance + Total Income - Total Expenses */
  closingBalance?: string;
  /** Net Profit/Loss = Total Income - Total Expenses */
  netCashFlow?: string;
  cashFlowStatus?: 'profit' | 'loss' | 'breakeven';
  /** Pending Receivable = Total Income - Amount Received */
  pendingReceivable?: string;
  /** Pending Payable = Total Expenses - Amount Paid */
  pendingPayable?: string;
  /** Net Pending = Pending Receivable - Pending Payable */
  netPendingAmount?: string;
  /** Remaining Cash Balance = Opening Balance + Amount Received - Amount Paid */
  remainingBalance?: string;
  formatted?: {
    openingBalance: string;
    totalIncome: string;
    totalExpenses: string;
    amountReceived: string;
    amountPaid: string;
    closingBalance: string;
    netCashFlow: string;
    pendingReceivable: string;
    pendingPayable: string;
    netPendingAmount: string;
    remainingBalance: string;
  };
  error?: string;
}

export interface HistoryEntry {
  id: string;
  expression: string;
  rawResult: string;
  currencyResult: string;
  formattedResult: string;
  timestamp: string;
}

export interface KeypadState {
  /** Completed tokens before the current number (e.g. ["1000", "+"]) */
  tokens: string[];
  /** Current number being typed (e.g. "250.50") */
  currentInput: string;
  /** Whether the display currently shows an evaluated result */
  justEvaluated: boolean;
  /** Last full evaluated expression string for display */
  lastExpression: string;
  /** Exact full-precision value of the last evaluated result */
  lastExactValue: string;
  /** Error message if an invalid operation (like division by zero) occurred */
  error: string | null;
  /** Calculation history (newest first) */
  history: HistoryEntry[];
}

/**
 * Safely parses a user-supplied financial input into a high-precision MoneyDecimal.
 * Strips currency symbols (₹), commas, and spaces. Rejects NaN, Infinity, malformed decimals.
 */
export function parseFinancialInput(
  raw: string | number | null | undefined,
  options: { allowEmpty?: boolean; allowNegative?: boolean; fieldName?: string } = {}
): ParseResult {
  const { allowEmpty = true, allowNegative = true, fieldName = 'Amount' } = options;

  if (raw === null || raw === undefined) {
    if (allowEmpty) return { ok: true, value: new MoneyDecimal(0) };
    return { ok: false, error: `${fieldName} is required.` };
  }

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return { ok: false, error: `${fieldName} must be a valid finite number.` };
    }
    const dec = new MoneyDecimal(raw);
    if (!allowNegative && dec.isNegative()) {
      return { ok: false, error: `${fieldName} cannot be negative.` };
    }
    return { ok: true, value: dec };
  }

  const cleaned = raw.replace(/[₹,\s]/g, '').trim();
  if (cleaned === '') {
    if (allowEmpty) return { ok: true, value: new MoneyDecimal(0) };
    return { ok: false, error: `${fieldName} is required.` };
  }

  // Strict decimal numeric pattern (no scientific garbage, no double decimals, no letters)
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) {
    return { ok: false, error: `${fieldName} contains an invalid number format.` };
  }

  try {
    const dec = new MoneyDecimal(cleaned);
    if (!dec.isFinite()) {
      return { ok: false, error: `${fieldName} must be a finite number.` };
    }
    if (!allowNegative && dec.isNegative()) {
      return { ok: false, error: `${fieldName} cannot be negative.` };
    }
    return { ok: true, value: dec };
  } catch {
    return { ok: false, error: `${fieldName} could not be parsed.` };
  }
}

/**
 * Applies the clearly defined final currency rounding rule (2 decimal places, ROUND_HALF_UP).
 * Never called on intermediate values — only for final currency outputs.
 */
export function roundCurrency(value: MoneyValue | string | number): string {
  const dec = value instanceof MoneyDecimal ? value : new MoneyDecimal(value);
  const rounded = dec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  // Normalize -0.00 to 0.00
  if (rounded.isZero()) return '0.00';
  return rounded.toFixed(2);
}

/**
 * Formats any exact Decimal or numeric value into Indian Rupee numbering format
 * with exactly 2 decimal places, working safely for arbitrarily large numbers.
 *
 * Examples:
 * - 1000        -> ₹1,000.00
 * - 10000       -> ₹10,000.00
 * - 100000      -> ₹1,00,000.00
 * - 1000000     -> ₹10,00,000.00
 * - 10000000    -> ₹1,00,00,000.00
 * - -1250.75    -> -₹1,250.75
 */
export function formatINR(
  value: MoneyValue | string | number,
  options: { withSymbol?: boolean; decimals?: number } = {}
): string {
  const { withSymbol = true, decimals = 2 } = options;
  let dec: MoneyValue;
  try {
    dec = value instanceof MoneyDecimal ? value : new MoneyDecimal(value);
    if (!dec.isFinite()) return withSymbol ? '₹0.00' : '0.00';
  } catch {
    return withSymbol ? '₹0.00' : '0.00';
  }

  const rounded = dec.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  const isNeg = rounded.isNegative() && !rounded.isZero();
  const absStr = rounded.abs().toFixed(decimals);
  const [intPart, fracPart] = absStr.split('.');

  const groupedInt = formatIndianIntegerGrouping(intPart);
  const formattedNumber = decimals > 0 ? `${groupedInt}.${fracPart}` : groupedInt;
  const symbol = withSymbol ? '₹' : '';
  return `${isNeg ? '-' : ''}${symbol}${formattedNumber}`;
}

/**
 * Applies Indian numbering comma grouping directly on an integer digit string:
 * rightmost 3 digits, then every 2 digits moving left.
 */
export function formatIndianIntegerGrouping(digits: string): string {
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const leading = digits.slice(0, -3);
  const groupedLeading = leading.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedLeading},${lastThree}`;
}

/**
 * Formats an exact raw decimal string with Indian grouping while preserving
 * significant fractional digits (up to maxDecimals) without premature rounding.
 */
export function formatExactIndianNumber(raw: string, maxDecimals = 8): string {
  const parsed = parseFinancialInput(raw, { allowEmpty: false, allowNegative: true });
  if (!parsed.ok || !parsed.value) return raw;
  const dec = parsed.value;
  const isNeg = dec.isNegative() && !dec.isZero();
  const absFixed = dec.abs().toDecimalPlaces(maxDecimals, Decimal.ROUND_HALF_UP).toFixed();
  const [intPart, fracPart] = absFixed.split('.');
  const groupedInt = formatIndianIntegerGrouping(intPart);
  if (!fracPart) return `${isNeg ? '-' : ''}${groupedInt}`;
  const trimmedFrac = fracPart.replace(/0+$/, '');
  return `${isNeg ? '-' : ''}${groupedInt}${trimmedFrac ? `.${trimmedFrac}` : ''}`;
}

// ============================================================================
// DETERMINISTIC ARBITRARY-PRECISION EXPRESSION EVALUATOR
// ============================================================================

type ExprToken =
  | { type: 'number'; value: MoneyValue }
  | { type: 'op'; op: CalcOperator }
  | { type: 'percent' }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenizeExpression(input: string): { ok: true; tokens: ExprToken[] } | { ok: false; error: string } {
  const normalized = input
    .replace(/₹/g, '')
    .replace(/,/g, '')
    .replace(/\*/g, '×')
    .replace(/\//g, '÷')
    .replace(/−/g, '-')
    .trim();

  if (!normalized) {
    return { ok: false, error: 'Please enter a calculation expression.' };
  }

  const tokens: ExprToken[] = [];
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }

    if (ch === '%') {
      tokens.push({ type: 'percent' });
      i += 1;
      continue;
    }

    // Handle unary + / - when at start or immediately after an operator or '('
    const prev = tokens[tokens.length - 1];
    const expectsValue = !prev || prev.type === 'op' || prev.type === 'lparen';

    if ((ch === '-' || ch === '+') && expectsValue) {
      // Check if followed by digits or decimal point
      let j = i + 1;
      while (j < normalized.length && /\s/.test(normalized[j])) j += 1;
      if (j < normalized.length && (/\d/.test(normalized[j]) || normalized[j] === '.')) {
        const sign = ch;
        i = j;
        let numStr = sign;
        let dotCount = 0;
        while (i < normalized.length && (/\d/.test(normalized[i]) || normalized[i] === '.')) {
          if (normalized[i] === '.') dotCount += 1;
          if (dotCount > 1) {
            return { ok: false, error: 'Invalid decimal number format.' };
          }
          numStr += normalized[i];
          i += 1;
        }
        if (numStr === '+' || numStr === '-' || numStr === '+.' || numStr === '-.') {
          return { ok: false, error: 'Invalid number in expression.' };
        }
        tokens.push({ type: 'number', value: new MoneyDecimal(numStr) });
        continue;
      }
      // Unary minus before parentheses: convert to 0 - (...)
      if (j < normalized.length && normalized[j] === '(') {
        tokens.push({ type: 'number', value: new MoneyDecimal(0) });
        tokens.push({ type: 'op', op: ch });
        i = j;
        continue;
      }
      return { ok: false, error: 'Incomplete operator in expression.' };
    }

    if (ch === '+' || ch === '-' || ch === '×' || ch === '÷') {
      if (expectsValue) {
        return { ok: false, error: 'Invalid operator sequence.' };
      }
      tokens.push({ type: 'op', op: ch });
      i += 1;
      continue;
    }

    if (/\d/.test(ch) || ch === '.') {
      let numStr = '';
      let dotCount = 0;
      while (i < normalized.length && (/\d/.test(normalized[i]) || normalized[i] === '.')) {
        if (normalized[i] === '.') dotCount += 1;
        if (dotCount > 1) {
          return { ok: false, error: 'Invalid decimal number (multiple decimal points).' };
        }
        numStr += normalized[i];
        i += 1;
      }
      if (numStr === '.') {
        return { ok: false, error: 'Standalone decimal point is not a valid number.' };
      }
      tokens.push({ type: 'number', value: new MoneyDecimal(numStr) });
      continue;
    }

    return { ok: false, error: `Unsupported character "${ch}" in expression.` };
  }

  return { ok: true, tokens };
}

/**
 * Evaluates a financial arithmetic expression using exact MoneyDecimal arithmetic
 * with true mathematical operator precedence (×, ÷ before +, -), parentheses,
 * financial percentage semantics, and strict division-by-zero protection.
 */
export function evaluateFinancialExpression(expression: string): ExpressionResult {
  const tokenized = tokenizeExpression(expression);
  if (!tokenized.ok) {
    return { ok: false, error: tokenized.error };
  }

  const tokens = tokenized.tokens;
  let pos = 0;

  function peek(): ExprToken | undefined {
    return tokens[pos];
  }

  function consume(): ExprToken {
    return tokens[pos++];
  }

  // Grammar:
  // Expr   := Term ( ('+' | '-') Term [with financial % on additive term] )*
  // Term   := Factor ( ('×' | '÷') Factor )*
  // Factor := Primary ('%')*
  // Primary:= number | '(' Expr ')'
  function parseExpr(): MoneyValue {
    let left = parseTerm();

    while (true) {
      const next = peek();
      if (!next || next.type !== 'op' || (next.op !== '+' && next.op !== '-')) {
        break;
      }
      const op = next.op;
      consume();

      // Check for financial additive percentage pattern: e.g. `10000 + 18%` or `10000 - 10%`
      // Only applies when the RHS is a standalone percentage term (number followed by '%' and not followed by ×/÷)
      const rhsStart = pos;
      const rhsTok = tokens[rhsStart];
      const afterRhs = tokens[rhsStart + 1];
      const afterPercent = tokens[rhsStart + 2];
      const isAdditivePercent =
        rhsTok?.type === 'number' &&
        afterRhs?.type === 'percent' &&
        (!afterPercent ||
          (afterPercent.type === 'op' && (afterPercent.op === '+' || afterPercent.op === '-')) ||
          afterPercent.type === 'rparen');

      let right: MoneyValue;
      if (isAdditivePercent) {
        consume(); // number
        consume(); // percent
        right = left.times(rhsTok.value).dividedBy(100);
      } else {
        right = parseTerm();
      }

      left = op === '+' ? left.plus(right) : left.minus(right);
    }

    return left;
  }

  function parseTerm(): MoneyValue {
    let left = parseFactor();

    while (true) {
      const next = peek();
      if (!next || next.type !== 'op' || (next.op !== '×' && next.op !== '÷')) {
        break;
      }
      const op = next.op;
      consume();
      const right = parseFactor();

      if (op === '÷') {
        if (right.isZero()) {
          throw new Error('Division by zero is not allowed.');
        }
        left = left.dividedBy(right);
      } else {
        left = left.times(right);
      }
    }

    return left;
  }

  function parseFactor(): MoneyValue {
    let val = parsePrimary();
    while (peek()?.type === 'percent') {
      consume();
      val = val.dividedBy(100);
    }
    return val;
  }

  function parsePrimary(): MoneyValue {
    const tok = peek();
    if (!tok) {
      throw new Error('Incomplete expression.');
    }

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'lparen') {
      consume();
      const inner = parseExpr();
      const closing = peek();
      if (!closing || closing.type !== 'rparen') {
        throw new Error('Missing closing parenthesis.');
      }
      consume();
      return inner;
    }

    throw new Error('Unexpected token in expression.');
  }

  try {
    const result = parseExpr();
    if (pos < tokens.length) {
      return { ok: false, error: 'Invalid expression syntax.' };
    }
    if (!result.isFinite()) {
      return { ok: false, error: 'Calculation result is out of valid range.' };
    }

    const normalizedZero = result.isZero() ? new MoneyDecimal(0) : result;
    const raw = normalizedZero.toFixed();
    const currency = roundCurrency(normalizedZero);
    const formatted = formatINR(normalizedZero);

    return {
      ok: true,
      raw,
      currency,
      formatted,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Could not evaluate expression.',
    };
  }
}

// ============================================================================
// DEDICATED FINANCIAL CALCULATORS (PERCENTAGE, DISCOUNT, GST, PROFIT/LOSS, LEDGER)
// ============================================================================

/**
 * Calculates "base का percent%" using exact decimal arithmetic.
 * Example: calculatePercentageOf(10000, 18) -> percentageAmount = "1800.00"
 */
export function calculatePercentageOf(
  baseInput: string | number,
  percentInput: string | number
): PercentageResult {
  const baseRes = parseFinancialInput(baseInput, { allowEmpty: true, allowNegative: true, fieldName: 'Base amount' });
  if (!baseRes.ok || !baseRes.value) return { ok: false, error: baseRes.error };

  const pctRes = parseFinancialInput(percentInput, { allowEmpty: true, allowNegative: true, fieldName: 'Percentage' });
  if (!pctRes.ok || !pctRes.value) return { ok: false, error: pctRes.error };

  const percentageVal = baseRes.value.times(pctRes.value).dividedBy(100);
  const addedVal = baseRes.value.plus(percentageVal);
  const subtractedVal = baseRes.value.minus(percentageVal);

  return {
    ok: true,
    baseAmount: roundCurrency(baseRes.value),
    percentRate: pctRes.value.toFixed(),
    percentageAmount: roundCurrency(percentageVal),
    addedTotal: roundCurrency(addedVal),
    subtractedTotal: roundCurrency(subtractedVal),
    formattedBase: formatINR(baseRes.value),
    formattedPercentage: formatINR(percentageVal),
    formattedAdded: formatINR(addedVal),
    formattedSubtracted: formatINR(subtractedVal),
  };
}

/**
 * Calculates discount savings and net payable amount with exact decimal arithmetic.
 */
export function calculateDiscount(
  originalInput: string | number,
  discountPercentInput: string | number
): DiscountResult {
  const origRes = parseFinancialInput(originalInput, {
    allowEmpty: true,
    allowNegative: false,
    fieldName: 'Original amount',
  });
  if (!origRes.ok || !origRes.value) return { ok: false, error: origRes.error };

  const pctRes = parseFinancialInput(discountPercentInput, {
    allowEmpty: true,
    allowNegative: false,
    fieldName: 'Discount percentage',
  });
  if (!pctRes.ok || !pctRes.value) return { ok: false, error: pctRes.error };

  if (pctRes.value.greaterThan(100)) {
    return { ok: false, error: 'Discount percentage cannot exceed 100%.' };
  }

  const discountVal = origRes.value.times(pctRes.value).dividedBy(100);
  const finalVal = origRes.value.minus(discountVal);

  return {
    ok: true,
    originalAmount: roundCurrency(origRes.value),
    discountPercent: pctRes.value.toFixed(),
    discountAmount: roundCurrency(discountVal),
    finalAmount: roundCurrency(finalVal),
    formattedOriginal: formatINR(origRes.value),
    formattedDiscount: formatINR(discountVal),
    formattedFinal: formatINR(finalVal),
  };
}

/**
 * Calculates Indian GST (Exclusive or Inclusive) with exact CGST + SGST breakdown.
 * Never rounds intermediate steps.
 */
export function calculateGst(
  amountInput: string | number,
  gstRateInput: string | number,
  mode: 'exclusive' | 'inclusive' = 'exclusive'
): GstResult {
  const amtRes = parseFinancialInput(amountInput, {
    allowEmpty: true,
    allowNegative: false,
    fieldName: 'Amount',
  });
  if (!amtRes.ok || !amtRes.value) return { ok: false, error: amtRes.error };

  const rateRes = parseFinancialInput(gstRateInput, {
    allowEmpty: true,
    allowNegative: false,
    fieldName: 'GST rate',
  });
  if (!rateRes.ok || !rateRes.value) return { ok: false, error: rateRes.error };

  if (rateRes.value.greaterThan(100)) {
    return { ok: false, error: 'GST rate cannot exceed 100%.' };
  }

  let baseVal: MoneyValue;
  let gstVal: MoneyValue;
  let totalVal: MoneyValue;

  if (mode === 'exclusive') {
    baseVal = amtRes.value;
    gstVal = baseVal.times(rateRes.value).dividedBy(100);
    totalVal = baseVal.plus(gstVal);
  } else {
    // Inclusive: Total = Base * (1 + rate/100) => Base = Total * 100 / (100 + rate)
    totalVal = amtRes.value;
    const divisor = new MoneyDecimal(100).plus(rateRes.value);
    baseVal = totalVal.times(100).dividedBy(divisor);
    gstVal = totalVal.minus(baseVal);
  }

  const halfGst = gstVal.dividedBy(2);

  return {
    ok: true,
    mode,
    rate: rateRes.value.toFixed(),
    baseAmount: roundCurrency(baseVal),
    gstAmount: roundCurrency(gstVal),
    cgstAmount: roundCurrency(halfGst),
    sgstAmount: roundCurrency(halfGst),
    totalAmount: roundCurrency(totalVal),
    formattedBase: formatINR(baseVal),
    formattedGst: formatINR(gstVal),
    formattedCgst: formatINR(halfGst),
    formattedSgst: formatINR(halfGst),
    formattedTotal: formatINR(totalVal),
  };
}

/**
 * Calculates Profit or Loss, profit margin %, and markup % accurately.
 */
export function calculateProfitLoss(
  costInput: string | number,
  sellingInput: string | number
): ProfitLossResult {
  const costRes = parseFinancialInput(costInput, {
    allowEmpty: true,
    allowNegative: false,
    fieldName: 'Cost price / Expense',
  });
  if (!costRes.ok || !costRes.value) return { ok: false, error: costRes.error };

  const sellRes = parseFinancialInput(sellingInput, {
    allowEmpty: true,
    allowNegative: false,
    fieldName: 'Selling price / Revenue',
  });
  if (!sellRes.ok || !sellRes.value) return { ok: false, error: sellRes.error };

  const diff = sellRes.value.minus(costRes.value);
  const status: 'profit' | 'loss' | 'breakeven' = diff.isZero()
    ? 'breakeven'
    : diff.isPositive()
    ? 'profit'
    : 'loss';

  const markupPct = costRes.value.isZero()
    ? new MoneyDecimal(0)
    : diff.abs().dividedBy(costRes.value).times(100);

  const marginPct = sellRes.value.isZero()
    ? new MoneyDecimal(0)
    : diff.abs().dividedBy(sellRes.value).times(100);

  return {
    ok: true,
    costPrice: roundCurrency(costRes.value),
    sellingPrice: roundCurrency(sellRes.value),
    difference: roundCurrency(diff),
    absoluteDifference: roundCurrency(diff.abs()),
    status,
    marginPercent: marginPct.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    markupPercent: markupPct.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    formattedCost: formatINR(costRes.value),
    formattedSelling: formatINR(sellRes.value),
    formattedDifference: formatINR(diff),
  };
}

/**
 * Financial Transaction & Balance Sheet Calculator.
 * Core Accounting Formula:
 *   Closing Balance = Opening Balance + Total Income - Total Expenses
 * Additional Cash & Pending Breakdown:
 *   Net Cash Flow       = Total Income - Total Expenses
 *   Pending Receivable  = Total Income - Amount Received
 *   Pending Payable     = Total Expenses - Amount Paid
 *   Net Pending Amount  = Pending Receivable - Pending Payable
 *   Remaining Balance   = Opening Balance + Amount Received - Amount Paid
 */
export function calculateTransactionLedger(input: TransactionLedgerInput): TransactionLedgerResult {
  const openRes = parseFinancialInput(input.openingBalance, {
    allowEmpty: true,
    allowNegative: true,
    fieldName: 'Opening Balance',
  });
  if (!openRes.ok || !openRes.value) return { ok: false, error: openRes.error };

  const incRes = parseFinancialInput(input.totalIncome, {
    allowEmpty: true,
    allowNegative: false,
    fieldName: 'Total Income',
  });
  if (!incRes.ok || !incRes.value) return { ok: false, error: incRes.error };

  const expRes = parseFinancialInput(input.totalExpenses, {
    allowEmpty: true,
    allowNegative: false,
    fieldName: 'Total Expenses',
  });
  if (!expRes.ok || !expRes.value) return { ok: false, error: expRes.error };

  const recRes = parseFinancialInput(input.amountReceived, {
    allowEmpty: true,
    allowNegative: false,
    fieldName: 'Amount Received',
  });
  if (!recRes.ok || !recRes.value) return { ok: false, error: recRes.error };

  const paidRes = parseFinancialInput(input.amountPaid, {
    allowEmpty: true,
    allowNegative: false,
    fieldName: 'Amount Paid',
  });
  if (!paidRes.ok || !paidRes.value) return { ok: false, error: paidRes.error };

  const opening = openRes.value;
  const income = incRes.value;
  const expenses = expRes.value;
  const received = recRes.value;
  const paid = paidRes.value;

  const closing = opening.plus(income).minus(expenses);
  const netCashFlow = income.minus(expenses);
  const pendingReceivable = income.minus(received);
  const pendingPayable = expenses.minus(paid);
  const netPending = pendingReceivable.minus(pendingPayable);
  const remainingCash = opening.plus(received).minus(paid);

  const cashFlowStatus: 'profit' | 'loss' | 'breakeven' = netCashFlow.isZero()
    ? 'breakeven'
    : netCashFlow.isPositive()
    ? 'profit'
    : 'loss';

  return {
    ok: true,
    openingBalance: roundCurrency(opening),
    totalIncome: roundCurrency(income),
    totalExpenses: roundCurrency(expenses),
    amountReceived: roundCurrency(received),
    amountPaid: roundCurrency(paid),
    closingBalance: roundCurrency(closing),
    netCashFlow: roundCurrency(netCashFlow),
    cashFlowStatus,
    pendingReceivable: roundCurrency(pendingReceivable),
    pendingPayable: roundCurrency(pendingPayable),
    netPendingAmount: roundCurrency(netPending),
    remainingBalance: roundCurrency(remainingCash),
    formatted: {
      openingBalance: formatINR(opening),
      totalIncome: formatINR(income),
      totalExpenses: formatINR(expenses),
      amountReceived: formatINR(received),
      amountPaid: formatINR(paid),
      closingBalance: formatINR(closing),
      netCashFlow: formatINR(netCashFlow),
      pendingReceivable: formatINR(pendingReceivable),
      pendingPayable: formatINR(pendingPayable),
      netPendingAmount: formatINR(netPending),
      remainingBalance: formatINR(remainingCash),
    },
  };
}

// ============================================================================
// DETERMINISTIC KEYPAD STATE MACHINE (Prevents double-equals & double-operators)
// ============================================================================

export type KeypadAction =
  | { type: 'digit'; digit: string }
  | { type: 'decimal' }
  | { type: 'operator'; op: CalcOperator }
  | { type: 'percent' }
  | { type: 'toggleSign' }
  | { type: 'delete' }
  | { type: 'clearAll' }
  | { type: 'evaluate'; timestamp?: string }
  | { type: 'loadValue'; value: string }
  | { type: 'clearHistory' };

export function createInitialKeypadState(): KeypadState {
  return {
    tokens: [],
    currentInput: '0',
    justEvaluated: false,
    lastExpression: '',
    lastExactValue: '0',
    error: null,
    history: [],
  };
}

const MAX_INPUT_DIGITS = 18;

export function reduceKeypadAction(state: KeypadState, action: KeypadAction): KeypadState {
  switch (action.type) {
    case 'clearAll':
      return {
        ...state,
        tokens: [],
        currentInput: '0',
        justEvaluated: false,
        lastExpression: '',
        lastExactValue: '0',
        error: null,
      };

    case 'clearHistory':
      return {
        ...state,
        history: [],
      };

    case 'loadValue': {
      const parsed = parseFinancialInput(action.value, { allowEmpty: false, allowNegative: true });
      if (!parsed.ok || !parsed.value) return state;
      const clean = parsed.value.toFixed();
      return {
        ...state,
        tokens: [],
        currentInput: clean,
        justEvaluated: false,
        lastExpression: '',
        lastExactValue: clean,
        error: null,
      };
    }

    case 'digit': {
      if (!/^[0-9]$/.test(action.digit)) return state;
      if (state.error || state.justEvaluated) {
        return {
          ...state,
          tokens: [],
          currentInput: action.digit,
          justEvaluated: false,
          lastExpression: '',
          error: null,
        };
      }

      if (state.currentInput.endsWith('%')) {
        // Ignore raw digit appended directly after %; user should pick an operator or clear
        return state;
      }

      const digitCount = state.currentInput.replace(/[^0-9]/g, '').length;
      if (digitCount >= MAX_INPUT_DIGITS) return state;

      let nextInput: string;
      if (state.currentInput === '0' || state.currentInput === '') {
        nextInput = action.digit;
      } else if (state.currentInput === '-0') {
        nextInput = `-${action.digit}`;
      } else {
        nextInput = state.currentInput + action.digit;
      }

      return {
        ...state,
        currentInput: nextInput,
        error: null,
      };
    }

    case 'decimal': {
      if (state.error || state.justEvaluated) {
        return {
          ...state,
          tokens: [],
          currentInput: '0.',
          justEvaluated: false,
          lastExpression: '',
          error: null,
        };
      }
      if (state.currentInput.endsWith('%') || state.currentInput.includes('.')) {
        return state;
      }
      const base = state.currentInput === '' ? '0' : state.currentInput;
      return {
        ...state,
        currentInput: `${base}.`,
        error: null,
      };
    }

    case 'toggleSign': {
      if (state.error) return state;
      const source = state.currentInput === '' ? '0' : state.currentInput;
      if (source === '0' || source === '0.') return state;
      const toggled = source.startsWith('-') ? source.slice(1) : `-${source}`;
      return {
        ...state,
        currentInput: toggled,
        justEvaluated: false,
      };
    }

    case 'percent': {
      if (state.error) return state;
      if (state.currentInput === '' || state.currentInput.endsWith('%')) return state;
      const trimmed = state.currentInput.endsWith('.')
        ? state.currentInput.slice(0, -1)
        : state.currentInput;
      if (!trimmed || trimmed === '-') return state;
      return {
        ...state,
        currentInput: `${trimmed}%`,
        justEvaluated: false,
      };
    }

    case 'operator': {
      if (state.error) {
        return {
          ...state,
          tokens: ['0', action.op],
          currentInput: '',
          justEvaluated: false,
          lastExpression: '',
          error: null,
        };
      }

      // Chaining from an evaluated result uses its exact full-precision value!
      if (state.justEvaluated) {
        return {
          ...state,
          tokens: [state.lastExactValue, action.op],
          currentInput: '',
          justEvaluated: false,
          lastExpression: '',
          error: null,
        };
      }

      // Prevent accidental double operators: replace trailing operator cleanly
      if (state.currentInput === '' && state.tokens.length > 0) {
        const updatedTokens = state.tokens.slice(0, -1).concat(action.op);
        return {
          ...state,
          tokens: updatedTokens,
          error: null,
        };
      }

      const cleanCurrent = state.currentInput.endsWith('.')
        ? state.currentInput.slice(0, -1)
        : state.currentInput || '0';

      return {
        ...state,
        tokens: [...state.tokens, cleanCurrent, action.op],
        currentInput: '',
        error: null,
      };
    }

    case 'delete': {
      if (state.error) {
        return {
          ...state,
          tokens: [],
          currentInput: '0',
          justEvaluated: false,
          lastExpression: '',
          error: null,
        };
      }
      if (state.justEvaluated) {
        return {
          ...state,
          tokens: [],
          currentInput: '0',
          justEvaluated: false,
          lastExpression: '',
        };
      }

      if (state.currentInput.length > 0) {
        const sliced = state.currentInput.slice(0, -1);
        const nextVal = sliced === '' || sliced === '-' ? (state.tokens.length > 0 ? '' : '0') : sliced;
        return {
          ...state,
          currentInput: nextVal,
        };
      }

      // If currentInput is empty, pop the trailing operator so user can edit previous operand
      if (state.tokens.length >= 2) {
        const prevOperand = state.tokens[state.tokens.length - 2];
        return {
          ...state,
          tokens: state.tokens.slice(0, -2),
          currentInput: prevOperand,
        };
      }

      return {
        ...state,
        tokens: [],
        currentInput: '0',
      };
    }

    case 'evaluate': {
      // Prevent accidental double calculations when '=' is pressed repeatedly
      if (state.justEvaluated || state.error) {
        return state;
      }

      const rawTokens = [...state.tokens];
      if (state.currentInput !== '') {
        const cleanCurrent = state.currentInput.endsWith('.')
          ? state.currentInput.slice(0, -1)
          : state.currentInput;
        rawTokens.push(cleanCurrent);
      } else if (rawTokens.length > 0) {
        // Trailing operator with no RHS — remove trailing operator safely instead of throwing cryptic crash
        const last = rawTokens[rawTokens.length - 1];
        if (last === '+' || last === '-' || last === '×' || last === '÷') {
          rawTokens.pop();
        }
      }

      if (rawTokens.length === 0) return state;

      const expr = rawTokens.join(' ');
      const evaluated = evaluateFinancialExpression(expr);

      if (!evaluated.ok || !evaluated.raw || !evaluated.currency || !evaluated.formatted) {
        return {
          ...state,
          error: evaluated.error || 'Invalid calculation.',
          justEvaluated: false,
        };
      }

      const entry: HistoryEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        expression: expr,
        rawResult: evaluated.raw,
        currencyResult: evaluated.currency,
        formattedResult: evaluated.formatted,
        timestamp: action.timestamp || new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      };

      // Only push to history if it was an actual operation (not pressing '=' on a bare number)
      const hasOperation = rawTokens.length > 1 || expr.includes('%');
      const nextHistory = hasOperation ? [entry, ...state.history].slice(0, 30) : state.history;

      return {
        ...state,
        tokens: [],
        currentInput: evaluated.raw,
        justEvaluated: true,
        lastExpression: expr,
        lastExactValue: evaluated.raw,
        error: null,
        history: nextHistory,
      };
    }

    default:
      return state;
  }
}
