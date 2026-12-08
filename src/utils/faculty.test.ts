import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTelHref,
  buildWhatsAppHref,
  filterActiveTeachers,
  formatFacultyPhone,
  getInitials,
  isValidFacultyMobile,
  normalizeFacultyPhone,
  sanitizeFacultyPhotoUrl,
  validateDirectorInput,
  validateTeacherInput,
} from './faculty';
import { BRAND_LOGO_URL } from './brand';

test('normalizes and validates Indian mobile numbers', () => {
  assert.equal(normalizeFacultyPhone('+91 98765 43210'), '9876543210');
  assert.equal(normalizeFacultyPhone('09876543210'), '9876543210');
  assert.equal(normalizeFacultyPhone('98765-43210'), '9876543210');
  assert.equal(isValidFacultyMobile('+91 98765 43210'), true);
  assert.equal(isValidFacultyMobile('1234567890'), false);
  assert.equal(isValidFacultyMobile('98765'), false);
});

test('formats phone numbers and builds safe Call / WhatsApp links', () => {
  assert.equal(formatFacultyPhone('9876543210'), '+91 98765 43210');
  assert.equal(buildTelHref('+91 98765 43210'), 'tel:+919876543210');
  assert.equal(buildWhatsAppHref('9876543210'), 'https://wa.me/919876543210');
  assert.equal(
    buildWhatsAppHref('+91 98765 43210', 'Hello Sir'),
    'https://wa.me/919876543210?text=Hello%20Sir'
  );
  // Injection attempt in phone number is stripped to digits only
  assert.equal(buildTelHref('javascript:alert(1)9876543210'), 'tel:+19876543210');
});

test('sanitizes photo URLs and blocks XSS / unsafe schemes', () => {
  assert.deepEqual(sanitizeFacultyPhotoUrl(null), { ok: true, value: null });
  assert.deepEqual(sanitizeFacultyPhotoUrl(''), { ok: true, value: null });
  assert.deepEqual(sanitizeFacultyPhotoUrl(BRAND_LOGO_URL), { ok: true, value: BRAND_LOGO_URL });

  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  assert.deepEqual(sanitizeFacultyPhotoUrl(validPng), { ok: true, value: validPng });

  // Block XSS schemes & SVG
  assert.equal(sanitizeFacultyPhotoUrl('javascript:alert(1)').ok, false);
  assert.equal(sanitizeFacultyPhotoUrl('data:image/svg+xml;base64,PHN2Zz4=').ok, false);
  assert.equal(sanitizeFacultyPhotoUrl('/assets/../etc/passwd').ok, false);
  assert.equal(sanitizeFacultyPhotoUrl('https://evil.example.com/x.png').ok, false);
});

test('validates Director input cleanly', () => {
  const valid = validateDirectorInput({
    fullName: '  Siddhant Kumar  ',
    designation: 'Founder & Director',
    mobileNumber: '+91 98765 43210',
    shortIntro: 'Dedicated to building strong fundamentals in Mathematics.',
    photoUrl: BRAND_LOGO_URL,
    isActive: true,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.fullName, 'Siddhant Kumar');
    assert.equal(valid.data.mobileNumber, '9876543210');
    assert.equal(valid.data.isActive, true);
  }

  const badPhone = validateDirectorInput({
    fullName: 'Siddhant Kumar',
    designation: 'Founder & Director',
    mobileNumber: '12345',
    shortIntro: 'Hello',
  });
  assert.equal(badPhone.ok, false);
});

test('validates Teacher input cleanly and supports unlimited sorting/filtering', () => {
  const valid = validateTeacherInput({
    fullName: 'Ramesh Verma',
    designation: 'Senior Mathematics Faculty',
    subject: 'Calculus & Algebra',
    mobileNumber: '9123456789',
    isActive: true,
    displayOrder: 2,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.subject, 'Calculus & Algebra');
    assert.equal(valid.data.displayOrder, 2);
  }

  const missingSubject = validateTeacherInput({
    fullName: 'Ramesh Verma',
    designation: 'Faculty',
    subject: '',
    mobileNumber: '9123456789',
  });
  assert.equal(missingSubject.ok, false);

  const activeSorted = filterActiveTeachers([
    { id: 3, isActive: true, displayOrder: 2 },
    { id: 1, isActive: false, displayOrder: 0 },
    { id: 2, isActive: true, displayOrder: 1 },
    { id: 4, isActive: true, displayOrder: 1 },
  ]);
  assert.deepEqual(
    activeSorted.map((t) => t.id),
    [2, 4, 3]
  );
});

test('computes clean initials for fallback avatars', () => {
  assert.equal(getInitials('Siddhant Kumar'), 'SK');
  assert.equal(getInitials('Ananya'), 'AN');
  assert.equal(getInitials('Dr. Rajesh Kumar Sharma'), 'DS');
  assert.equal(getInitials(''), 'SM');
});
