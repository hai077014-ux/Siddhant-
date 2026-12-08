import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDiscount,
  calculateGst,
  calculatePercentageOf,
  calculateProfitLoss,
  calculateTransactionLedger,
  createInitialKeypadState,
  evaluateFinancialExpression,
  formatINR,
  parseFinancialInput,
  reduceKeypadAction,
} from './financialCalculator';

test('Required Test 1–7: core arithmetic, decimal, and percentage examples', () => {
  // 1. 1000 + 2000 = 3000
  const r1 = evaluateFinancialExpression('1000 + 2000');
  assert.equal(r1.ok, true);
  assert.equal(r1.currency, '3000.00');
  assert.equal(r1.formatted, '₹3,000.00');

  // 2. 10000 - 2500 = 7500
  const r2 = evaluateFinancialExpression('10000 - 2500');
  assert.equal(r2.ok, true);
  assert.equal(r2.currency, '7500.00');
  assert.equal(r2.formatted, '₹7,500.00');

  // 3. 125 × 8 = 1000
  const r3 = evaluateFinancialExpression('125 × 8');
  assert.equal(r3.ok, true);
  assert.equal(r3.currency, '1000.00');
  assert.equal(r3.formatted, '₹1,000.00');

  // 4. 10000 ÷ 4 = 2500
  const r4 = evaluateFinancialExpression('10000 ÷ 4');
  assert.equal(r4.ok, true);
  assert.equal(r4.currency, '2500.00');
  assert.equal(r4.formatted, '₹2,500.00');

  // 5. 1500 + 250.50 = 1750.50
  const r5 = evaluateFinancialExpression('1500 + 250.50');
  assert.equal(r5.ok, true);
  assert.equal(r5.currency, '1750.50');
  assert.equal(r5.formatted, '₹1,750.50');

  // 6. 10000 - 1250.75 = 8749.25
  const r6 = evaluateFinancialExpression('10000 - 1250.75');
  assert.equal(r6.ok, true);
  assert.equal(r6.currency, '8749.25');
  assert.equal(r6.formatted, '₹8,749.25');

  // 7. 10000 का 18% = 1800
  const r7Expr = evaluateFinancialExpression('10000 × 18%');
  assert.equal(r7Expr.ok, true);
  assert.equal(r7Expr.currency, '1800.00');
  assert.equal(r7Expr.formatted, '₹1,800.00');

  const r7Pct = calculatePercentageOf('10000', '18');
  assert.equal(r7Pct.ok, true);
  assert.equal(r7Pct.percentageAmount, '1800.00');
  assert.equal(r7Pct.formattedPercentage, '₹1,800.00');
  assert.equal(r7Pct.addedTotal, '11800.00');
  assert.equal(r7Pct.subtractedTotal, '8200.00');
});

test('Required Test 8: Transaction Ledger Opening 5000 + Income 10000 - Expenses 3000 = Closing 12000', () => {
  const ledger = calculateTransactionLedger({
    openingBalance: '5000',
    totalIncome: '10000',
    totalExpenses: '3000',
    amountReceived: '8500',
    amountPaid: '2500',
  });

  assert.equal(ledger.ok, true);
  assert.equal(ledger.closingBalance, '12000.00');
  assert.equal(ledger.formatted?.closingBalance, '₹12,000.00');
  assert.equal(ledger.netCashFlow, '7000.00');
  assert.equal(ledger.cashFlowStatus, 'profit');
  assert.equal(ledger.pendingReceivable, '1500.00');
  assert.equal(ledger.pendingPayable, '500.00');
  assert.equal(ledger.remainingBalance, '11000.00');
  assert.equal(ledger.formatted?.remainingBalance, '₹11,000.00');
});

test('Professional Indian Rupee currency grouping handles lakhs, crores, large amounts & negatives', () => {
  assert.equal(formatINR(1000), '₹1,000.00');
  assert.equal(formatINR(10000), '₹10,000.00');
  assert.equal(formatINR(100000), '₹1,00,000.00');
  assert.equal(formatINR(1000000), '₹10,00,000.00');
  assert.equal(formatINR(10000000), '₹1,00,00,000.00');
  assert.equal(formatINR('999999999999.99'), '₹9,99,99,99,99,999.99');
  assert.equal(formatINR('-1250.75'), '-₹1,250.75');
  assert.equal(formatINR('-0.001'), '₹0.00');
});

test('Eliminates IEEE-754 floating-point drift and avoids silent intermediate rounding', () => {
  // Classic JS floating point failure: 0.1 + 0.2 === 0.30000000000000004
  const fp = evaluateFinancialExpression('0.1 + 0.2');
  assert.equal(fp.ok, true);
  assert.equal(fp.raw, '0.3');
  assert.equal(fp.currency, '0.30');

  // No silent intermediate rounding: (100 ÷ 3) × 3 must equal exactly 100.00, not 99.99
  const exact = evaluateFinancialExpression('(100 ÷ 3) × 3');
  assert.equal(exact.ok, true);
  assert.equal(exact.currency, '100.00');
  assert.equal(exact.formatted, '₹100.00');

  // Strict operator precedence: 1000 + 250 × 4 = 2000 (not 5000)
  const prec = evaluateFinancialExpression('1000 + 250 × 4');
  assert.equal(prec.ok, true);
  assert.equal(prec.currency, '2000.00');

  // Additive financial percentage: 10000 + 18% = 11800, 10000 - 10% = 9000
  const addPct = evaluateFinancialExpression('10000 + 18%');
  assert.equal(addPct.ok, true);
  assert.equal(addPct.currency, '11800.00');

  const subPct = evaluateFinancialExpression('10000 - 10%');
  assert.equal(subPct.ok, true);
  assert.equal(subPct.currency, '9000.00');
});

test('GST (Exclusive & Inclusive), Discount, and Profit/Loss accuracy', () => {
  const gstEx = calculateGst('10000', '18', 'exclusive');
  assert.equal(gstEx.ok, true);
  assert.equal(gstEx.baseAmount, '10000.00');
  assert.equal(gstEx.gstAmount, '1800.00');
  assert.equal(gstEx.cgstAmount, '900.00');
  assert.equal(gstEx.sgstAmount, '900.00');
  assert.equal(gstEx.totalAmount, '11800.00');

  const gstInc = calculateGst('11800', '18', 'inclusive');
  assert.equal(gstInc.ok, true);
  assert.equal(gstInc.baseAmount, '10000.00');
  assert.equal(gstInc.gstAmount, '1800.00');
  assert.equal(gstInc.totalAmount, '11800.00');

  const disc = calculateDiscount('2500', '15');
  assert.equal(disc.ok, true);
  assert.equal(disc.discountAmount, '375.00');
  assert.equal(disc.finalAmount, '2125.00');

  const plProfit = calculateProfitLoss('8000', '10000');
  assert.equal(plProfit.ok, true);
  assert.equal(plProfit.status, 'profit');
  assert.equal(plProfit.difference, '2000.00');
  assert.equal(plProfit.markupPercent, '25.00');
  assert.equal(plProfit.marginPercent, '20.00');

  const plLoss = calculateProfitLoss('10000', '8500');
  assert.equal(plLoss.ok, true);
  assert.equal(plLoss.status, 'loss');
  assert.equal(plLoss.difference, '-1500.00');
});

test('Error handling: division by zero, invalid inputs, empty values, negative balances', () => {
  const divZero = evaluateFinancialExpression('10000 ÷ 0');
  assert.equal(divZero.ok, false);
  assert.match(divZero.error || '', /division by zero/i);

  const divZeroExpr = evaluateFinancialExpression('500 ÷ (10 - 10)');
  assert.equal(divZeroExpr.ok, false);
  assert.match(divZeroExpr.error || '', /division by zero/i);

  const invalidNum = parseFinancialInput('12.3.4');
  assert.equal(invalidNum.ok, false);

  const invalidText = parseFinancialInput('abc');
  assert.equal(invalidText.ok, false);

  const emptyLedger = calculateTransactionLedger({
    openingBalance: '',
    totalIncome: '',
    totalExpenses: '',
    amountReceived: '',
    amountPaid: '',
  });
  assert.equal(emptyLedger.ok, true);
  assert.equal(emptyLedger.closingBalance, '0.00');

  const negativeOpening = calculateTransactionLedger({
    openingBalance: '-2000',
    totalIncome: '5000',
    totalExpenses: '1000',
    amountReceived: '5000',
    amountPaid: '1000',
  });
  assert.equal(negativeOpening.ok, true);
  assert.equal(negativeOpening.closingBalance, '2000.00');
});

test('Keypad state machine prevents accidental double calculations and double operators', () => {
  let state = createInitialKeypadState();
  // Enter 1000 + 2000 =
  for (const d of ['1', '0', '0', '0']) state = reduceKeypadAction(state, { type: 'digit', digit: d });
  // Press + then immediately press × then + (operator replacement, no double operator)
  state = reduceKeypadAction(state, { type: 'operator', op: '+' });
  state = reduceKeypadAction(state, { type: 'operator', op: '×' });
  state = reduceKeypadAction(state, { type: 'operator', op: '+' });
  assert.deepEqual(state.tokens, ['1000', '+']);

  for (const d of ['2', '0', '0', '0']) state = reduceKeypadAction(state, { type: 'digit', digit: d });
  state = reduceKeypadAction(state, { type: 'evaluate', timestamp: '10:00 AM' });
  assert.equal(state.currentInput, '3000');
  assert.equal(state.history.length, 1);

  // Pressing '=' a second time must NOT re-execute or duplicate history
  state = reduceKeypadAction(state, { type: 'evaluate', timestamp: '10:01 AM' });
  assert.equal(state.currentInput, '3000');
  assert.equal(state.history.length, 1);

  // Chaining preserves exact unrounded intermediate precision: 100 ÷ 3 = then × 3 = 100
  state = createInitialKeypadState();
  for (const d of ['1', '0', '0']) state = reduceKeypadAction(state, { type: 'digit', digit: d });
  state = reduceKeypadAction(state, { type: 'operator', op: '÷' });
  state = reduceKeypadAction(state, { type: 'digit', digit: '3' });
  state = reduceKeypadAction(state, { type: 'evaluate', timestamp: '10:02 AM' });
  state = reduceKeypadAction(state, { type: 'operator', op: '×' });
  state = reduceKeypadAction(state, { type: 'digit', digit: '3' });
  state = reduceKeypadAction(state, { type: 'evaluate', timestamp: '10:03 AM' });
  assert.equal(state.history[0].currencyResult, '100.00');
});
