import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRANSLATIONS,
  LANGUAGE_OPTIONS,
  buildPaymentSuccessSms,
  buildAiVoiceReminderScript,
  buildConsecutiveAbsenceSms,
  formatDateDDMMYYYY,
} from './i18n';

test('all four languages contain complete translation keys', () => {
  const baseKeys = Object.keys(TRANSLATIONS.hi);
  assert.equal(LANGUAGE_OPTIONS.length, 4);
  for (const lang of ['hi', 'en', 'bho', 'mai'] as const) {
    for (const key of baseKeys) {
      assert.ok(TRANSLATIONS[lang][key], `Missing translation for ${lang}.${key}`);
    }
  }
  assert.equal(TRANSLATIONS.hi.welcomeHeading, 'आपका स्वागत है');
  assert.equal(TRANSLATIONS.hi.welcomeQuote, 'ज्ञान ही सफलता की कुंजी है');
});

test('formats Hindi payment success SMS with actual database amounts and date/time', () => {
  const sms = buildPaymentSuccessSms({
    studentName: 'Aarav Kumar',
    paidNow: 200,
    totalFee: 500,
    totalPaid: 200,
    remainingFee: 300,
    paymentDate: '2026-11-21',
    paymentTime: '10:30 AM',
    instituteName: 'आपकी कोचिंग संस्था',
    language: 'hi',
  });

  assert.match(sms, /₹200 फीस सफलतापूर्वक जमा हो गई है/);
  assert.match(sms, /कुल फीस: ₹500/);
  assert.match(sms, /जमा फीस: ₹200/);
  assert.match(sms, /बाकी फीस: ₹300/);
  assert.match(sms, /भुगतान की तारीख: 21\/11\/2026/);
  assert.match(sms, /भुगतान का समय: 10:30 AM/);
});

test('generates AI voice reminder script in all 4 supported languages', () => {
  for (const lang of ['hi', 'en', 'bho', 'mai'] as const) {
    const script = buildAiVoiceReminderScript({
      studentName: 'Rohan',
      remainingFee: 500,
      instituteName: 'विद्यासेतु कोचिंग',
      language: lang,
    });
    assert.ok(script.includes('Rohan'));
    assert.ok(script.includes('500'));
  }
  assert.equal(formatDateDDMMYYYY('2026-11-21'), '21/11/2026');
});

test('generates 3-day consecutive absence SMS alert in all 4 supported languages', () => {
  for (const lang of ['hi', 'en', 'bho', 'mai'] as const) {
    const sms = buildConsecutiveAbsenceSms({
      studentName: 'Priya Kumari',
      className: 'Class 10',
      streakDays: 3,
      streakDates: ['2026-11-19', '2026-11-20', '2026-11-21'],
      instituteName: 'SIDDHANT MATHEMATICS CLASS',
      contactPhone: '+91 7372035506',
      language: lang,
    });
    assert.ok(sms.includes('Priya Kumari'));
    assert.ok(sms.includes('Class 10'));
    assert.ok(sms.includes('3'));
    assert.ok(sms.includes('19/11/2026, 20/11/2026, 21/11/2026'));
    assert.ok(sms.includes('SIDDHANT MATHEMATICS CLASS'));
  }
});
