import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSmsProviderRequest,
  parseSmsProviderResponse,
  resolveSmsProviderConfig,
} from './smsProviderAdapter.ts';

test('resolveSmsProviderConfig reports unconfigured when no provider env vars exist', () => {
  const cfg = resolveSmsProviderConfig({});
  assert.equal(cfg.configured, false);
  assert.equal(cfg.providerKind, null);
  assert.ok(cfg.configError && cfg.configError.includes('FAST2SMS_API_KEY'));
});

test('resolveSmsProviderConfig supports Fast2SMS, MSG91, Twilio, and Custom REST while blocking private SSRF hosts', () => {
  const f2s = resolveSmsProviderConfig({ FAST2SMS_API_KEY: 'test-fast2sms-key', SMS_SENDER_ID: 'SIDMTH' });
  assert.equal(f2s.configured, true);
  assert.equal(f2s.providerKind, 'fast2sms');
  assert.equal(f2s.endpointUrl, 'https://www.fast2sms.com/dev/bulkV2');

  const msg91 = resolveSmsProviderConfig({ MSG91_AUTH_KEY: 'test-msg91-key' });
  assert.equal(msg91.configured, true);
  assert.equal(msg91.providerKind, 'msg91');
  assert.equal(msg91.providerHost, 'control.msg91.com');

  const twilio = resolveSmsProviderConfig({
    TWILIO_ACCOUNT_SID: 'AC1234567890abcdef',
    TWILIO_AUTH_TOKEN: 'secret-token',
    TWILIO_FROM_NUMBER: '+15551234567',
  });
  assert.equal(twilio.configured, true);
  assert.equal(twilio.providerKind, 'twilio');
  assert.ok(twilio.endpointUrl?.includes('AC1234567890abcdef/Messages.json'));

  const blocked = resolveSmsProviderConfig({
    SMS_PROVIDER_URL: 'http://169.254.169.254/latest/meta-data',
    SMS_PROVIDER_API_KEY: 'key',
  });
  assert.equal(blocked.configured, false);
  assert.ok(blocked.configError?.includes('blocked'));
});

test('buildSmsProviderRequest builds exact Fast2SMS, MSG91, and Twilio payloads', () => {
  const twilioCfg = resolveSmsProviderConfig({
    TWILIO_ACCOUNT_SID: 'AC1234567890abcdef',
    TWILIO_AUTH_TOKEN: 'auth-tok',
    TWILIO_FROM_NUMBER: '+15550001111',
  });
  const twilioReq = buildSmsProviderRequest({
    config: twilioCfg,
    mobile: '7372035506',
    messageBody: 'Admission confirmed at Siddhant Mathematics Class',
  });
  assert.equal(twilioReq.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.ok(twilioReq.headers.Authorization.startsWith('Basic '));
  assert.ok(twilioReq.body.includes('To=%2B917372035506'));
  assert.ok(twilioReq.body.includes('From=%2B15550001111'));

  const f2sCfg = resolveSmsProviderConfig({ FAST2SMS_API_KEY: 'f2s-key' });
  const f2sReq = buildSmsProviderRequest({
    config: f2sCfg,
    mobile: '+91 73720 35506',
    messageBody: 'Fee reminder ₹500',
  });
  assert.equal(f2sReq.headers.authorization, 'f2s-key');
  const f2sBody = JSON.parse(f2sReq.body);
  assert.equal(f2sBody.route, 'q');
  assert.equal(f2sBody.numbers, '7372035506');
});

test('parseSmsProviderResponse catches HTTP 200 logical rejections from Fast2SMS and MSG91 and confirms valid deliveries', () => {
  // Fast2SMS HTTP 200 failure (must NEVER be falsely marked as sent!)
  const f2sFail = parseSmsProviderResponse({
    providerKind: 'fast2sms',
    httpStatus: 200,
    httpOk: true,
    responseText: JSON.stringify({ return: false, status_code: 411, message: 'Insufficient balance' }),
  });
  assert.equal(f2sFail.ok, false);
  assert.equal(f2sFail.status, 'failed');
  assert.ok(f2sFail.errorMessage?.includes('Insufficient balance'));

  // Fast2SMS HTTP 200 success
  const f2sOk = parseSmsProviderResponse({
    providerKind: 'fast2sms',
    httpStatus: 200,
    httpOk: true,
    responseText: JSON.stringify({ return: true, request_id: 'f2s-req-9988', message: ['SMS sent successfully.'] }),
  });
  assert.equal(f2sOk.ok, true);
  assert.equal(f2sOk.status, 'sent');
  assert.equal(f2sOk.providerRef, 'f2s-req-9988');

  // MSG91 HTTP 200 failure
  const msg91Fail = parseSmsProviderResponse({
    providerKind: 'msg91',
    httpStatus: 200,
    httpOk: true,
    responseText: JSON.stringify({ type: 'error', message: 'Authentication failure' }),
  });
  assert.equal(msg91Fail.ok, false);
  assert.equal(msg91Fail.status, 'failed');
  assert.ok(msg91Fail.errorMessage?.includes('Authentication failure'));

  // MSG91 HTTP 200 success
  const msg91Ok = parseSmsProviderResponse({
    providerKind: 'msg91',
    httpStatus: 200,
    httpOk: true,
    responseText: JSON.stringify({ type: 'success', message: '346a76696f73393632353937' }),
  });
  assert.equal(msg91Ok.ok, true);
  assert.equal(msg91Ok.status, 'sent');
  assert.equal(msg91Ok.providerRef, '346a76696f73393632353937');

  // Twilio HTTP 201 queued/sent
  const twilioOk = parseSmsProviderResponse({
    providerKind: 'twilio',
    httpStatus: 201,
    httpOk: true,
    responseText: JSON.stringify({ sid: 'SM998877665544332211', status: 'queued', error_code: null }),
  });
  assert.equal(twilioOk.ok, true);
  assert.equal(twilioOk.status, 'sent');
  assert.equal(twilioOk.providerRef, 'SM998877665544332211');
});
