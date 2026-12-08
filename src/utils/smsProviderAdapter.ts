import { isValidIndianMobile, normalizeMobile } from './feeEngine.ts';

export type SmsProviderKind = 'fast2sms' | 'msg91' | 'twilio' | 'custom';

export interface ResolvedSmsProviderConfig {
  configured: boolean;
  providerKind: SmsProviderKind | null;
  providerLabel: string;
  providerHost: string | null;
  endpointUrl: string | null;
  apiKey: string | null;
  secondarySecret: string | null; // Twilio Auth Token
  senderId: string; // Sender ID or Twilio From Number
  dltEntityId: string | null;
  dltConfigured: boolean;
  configError: string | null;
}

export interface BuiltSmsHttpRequest {
  url: string;
  method: 'POST';
  headers: Record<string, string>;
  body: string;
  providerKind: SmsProviderKind;
}

export interface ParsedSmsProviderResponse {
  ok: boolean;
  status: 'sent' | 'failed';
  providerRef: string | null;
  errorMessage: string | null;
}

export function isBlockedPrivateHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower === '169.254.169.254' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(lower)) {
    return true;
  }
  return false;
}

function validateExternalHttpUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'Configured SMS_PROVIDER_URL is not a valid URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Configured SMS_PROVIDER_URL must use https:// or http://.' };
  }
  if (isBlockedPrivateHost(parsed.hostname)) {
    return { ok: false, error: 'Configured SMS_PROVIDER_URL host is blocked by security policy.' };
  }
  return { ok: true, url: parsed };
}

/**
 * Resolves live SMS provider configuration from server environment variables.
 * Supports:
 *   1. Explicit SMS_PROVIDER_URL + SMS_PROVIDER_API_KEY (auto-detects Fast2SMS, MSG91, Twilio, or Custom REST)
 *   2. Fast2SMS shortcut: FAST2SMS_API_KEY
 *   3. MSG91 shortcut: MSG91_AUTH_KEY
 *   4. Twilio shortcut: TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM_NUMBER
 */
export function resolveSmsProviderConfig(
  env: Record<string, string | undefined>
): ResolvedSmsProviderConfig {
  const dltEntityId = (env.SMS_DLT_ENTITY_ID || '').trim() || null;
  const dltAnyTemplate = Boolean(
    (env.SMS_DLT_TEMPLATE_ADMISSION || '').trim() ||
      (env.SMS_DLT_TEMPLATE_FEE_REMINDER || '').trim() ||
      (env.SMS_DLT_TEMPLATE_PAYMENT_CONFIRMED || '').trim()
  );
  const dltConfigured = Boolean(dltEntityId && dltAnyTemplate);
  const defaultSender = (env.SMS_SENDER_ID || 'SIDMTH').trim() || 'SIDMTH';

  // 1. Explicit SMS_PROVIDER_URL + SMS_PROVIDER_API_KEY
  const explicitUrl = (env.SMS_PROVIDER_URL || '').trim();
  const explicitKey = (env.SMS_PROVIDER_API_KEY || '').trim();
  if (explicitUrl || explicitKey) {
    if (!explicitUrl) {
      return {
        configured: false,
        providerKind: null,
        providerLabel: 'Not Configured',
        providerHost: null,
        endpointUrl: null,
        apiKey: null,
        secondarySecret: null,
        senderId: defaultSender,
        dltEntityId,
        dltConfigured,
        configError:
          'SMS_PROVIDER_API_KEY is set, but SMS_PROVIDER_URL is missing. Add SMS_PROVIDER_URL (or use FAST2SMS_API_KEY / MSG91_AUTH_KEY / TWILIO_*).',
      };
    }
    if (!explicitKey) {
      return {
        configured: false,
        providerKind: null,
        providerLabel: 'Not Configured',
        providerHost: null,
        endpointUrl: null,
        apiKey: null,
        secondarySecret: null,
        senderId: defaultSender,
        dltEntityId,
        dltConfigured,
        configError:
          'SMS_PROVIDER_URL is set, but SMS_PROVIDER_API_KEY is missing. Add SMS_PROVIDER_API_KEY in Settings -> Secrets.',
      };
    }

    const urlCheck = validateExternalHttpUrl(explicitUrl);
    if (!urlCheck.ok) {
      return {
        configured: false,
        providerKind: null,
        providerLabel: 'Invalid Configuration',
        providerHost: null,
        endpointUrl: null,
        apiKey: null,
        secondarySecret: null,
        senderId: defaultSender,
        dltEntityId,
        dltConfigured,
        configError: urlCheck.error,
      };
    }

    const hostLower = urlCheck.url.hostname.toLowerCase();
    let providerKind: SmsProviderKind = 'custom';
    let providerLabel = 'Custom REST SMS API';
    if (hostLower.includes('fast2sms.com')) {
      providerKind = 'fast2sms';
      providerLabel = 'Fast2SMS';
    } else if (hostLower.includes('msg91.com')) {
      providerKind = 'msg91';
      providerLabel = 'MSG91';
    } else if (hostLower.includes('twilio.com')) {
      providerKind = 'twilio';
      providerLabel = 'Twilio';
    }

    return {
      configured: true,
      providerKind,
      providerLabel,
      providerHost: urlCheck.url.hostname,
      endpointUrl: urlCheck.url.toString(),
      apiKey: explicitKey,
      secondarySecret: (env.TWILIO_AUTH_TOKEN || '').trim() || null,
      senderId:
        providerKind === 'twilio'
          ? (env.TWILIO_FROM_NUMBER || env.SMS_SENDER_ID || '').trim() || defaultSender
          : defaultSender,
      dltEntityId,
      dltConfigured,
      configError: null,
    };
  }

  // 2. Fast2SMS shortcut
  const fast2smsKey = (env.FAST2SMS_API_KEY || '').trim();
  if (fast2smsKey) {
    return {
      configured: true,
      providerKind: 'fast2sms',
      providerLabel: 'Fast2SMS',
      providerHost: 'www.fast2sms.com',
      endpointUrl: 'https://www.fast2sms.com/dev/bulkV2',
      apiKey: fast2smsKey,
      secondarySecret: null,
      senderId: defaultSender,
      dltEntityId,
      dltConfigured,
      configError: null,
    };
  }

  // 3. MSG91 shortcut
  const msg91Key = (env.MSG91_AUTH_KEY || '').trim();
  if (msg91Key) {
    return {
      configured: true,
      providerKind: 'msg91',
      providerLabel: 'MSG91',
      providerHost: 'control.msg91.com',
      endpointUrl: 'https://control.msg91.com/api/v5/flow/',
      apiKey: msg91Key,
      secondarySecret: null,
      senderId: defaultSender,
      dltEntityId,
      dltConfigured,
      configError: null,
    };
  }

  // 4. Twilio shortcut
  const twilioSid = (env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = (env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFrom = (env.TWILIO_FROM_NUMBER || '').trim();
  if (twilioSid || twilioToken || twilioFrom) {
    if (!twilioSid || !twilioToken || !twilioFrom) {
      return {
        configured: false,
        providerKind: 'twilio',
        providerLabel: 'Twilio (Incomplete)',
        providerHost: 'api.twilio.com',
        endpointUrl: null,
        apiKey: null,
        secondarySecret: null,
        senderId: twilioFrom || defaultSender,
        dltEntityId,
        dltConfigured,
        configError:
          'Twilio SMS is partially configured. Set all three secrets: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER.',
      };
    }
    if (!/^AC[a-zA-Z0-9]{10,}$/.test(twilioSid)) {
      return {
        configured: false,
        providerKind: 'twilio',
        providerLabel: 'Twilio (Invalid SID)',
        providerHost: 'api.twilio.com',
        endpointUrl: null,
        apiKey: null,
        secondarySecret: null,
        senderId: twilioFrom,
        dltEntityId,
        dltConfigured,
        configError: 'TWILIO_ACCOUNT_SID format is invalid (expected AC...).',
      };
    }
    return {
      configured: true,
      providerKind: 'twilio',
      providerLabel: 'Twilio',
      providerHost: 'api.twilio.com',
      endpointUrl: `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
      apiKey: twilioSid,
      secondarySecret: twilioToken,
      senderId: twilioFrom,
      dltEntityId,
      dltConfigured,
      configError: null,
    };
  }

  return {
    configured: false,
    providerKind: null,
    providerLabel: 'Not Configured',
    providerHost: null,
    endpointUrl: null,
    apiKey: null,
    secondarySecret: null,
    senderId: defaultSender,
    dltEntityId,
    dltConfigured,
    configError:
      'SMS gateway credentials are not configured on the server. Add FAST2SMS_API_KEY, MSG91_AUTH_KEY, TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM_NUMBER, or SMS_PROVIDER_URL + SMS_PROVIDER_API_KEY in Settings -> Secrets.',
  };
}

/**
 * Builds the exact HTTP request required by the configured SMS provider.
 */
export function buildSmsProviderRequest(params: {
  config: ResolvedSmsProviderConfig;
  mobile: string;
  messageBody: string;
  dltTemplateId?: string | null;
}): BuiltSmsHttpRequest {
  if (!params.config.configured || !params.config.endpointUrl || !params.config.apiKey || !params.config.providerKind) {
    throw new Error(params.config.configError || 'SMS provider is not configured.');
  }

  const normalized = normalizeMobile(params.mobile);
  if (!isValidIndianMobile(normalized)) {
    throw new Error('Invalid 10-digit Indian mobile number.');
  }

  const providerKind = params.config.providerKind;
  const dltTemplateId = params.dltTemplateId?.trim() || undefined;

  if (providerKind === 'twilio') {
    const authToken = params.config.secondarySecret || params.config.apiKey;
    const basicCreds = Buffer.from(`${params.config.apiKey}:${authToken}`, 'utf8').toString('base64');
    const form = new URLSearchParams();
    form.set('To', `+91${normalized}`);
    form.set('From', params.config.senderId);
    form.set('Body', params.messageBody);

    return {
      url: params.config.endpointUrl,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${basicCreds}`,
      },
      body: form.toString(),
      providerKind: 'twilio',
    };
  }

  if (providerKind === 'fast2sms') {
    const payload = dltTemplateId
      ? {
          route: 'dlt',
          sender_id: params.config.senderId,
          message: dltTemplateId,
          variables_values: params.messageBody.replace(/\r?\n+/g, ' ').slice(0, 500),
          flash: 0,
          numbers: normalized,
        }
      : {
          route: 'q',
          message: params.messageBody,
          language: 'unicode',
          flash: 0,
          numbers: normalized,
        };

    return {
      url: params.config.endpointUrl,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authorization: params.config.apiKey,
      },
      body: JSON.stringify(payload),
      providerKind: 'fast2sms',
    };
  }

  if (providerKind === 'msg91') {
    const payload = {
      template_id: dltTemplateId || undefined,
      sender: params.config.senderId,
      short_url: '0',
      recipients: [
        {
          mobiles: `91${normalized}`,
          message: params.messageBody,
        },
      ],
    };

    return {
      url: params.config.endpointUrl,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authkey: params.config.apiKey,
      },
      body: JSON.stringify(payload),
      providerKind: 'msg91',
    };
  }

  const genericPayload: Record<string, unknown> = {
    sender_id: params.config.senderId,
    to: `+91${normalized}`,
    numbers: normalized,
    message: params.messageBody,
  };
  if (params.config.dltEntityId) genericPayload.dlt_entity_id = params.config.dltEntityId;
  if (dltTemplateId) genericPayload.dlt_template_id = dltTemplateId;

  return {
    url: params.config.endpointUrl,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.config.apiKey}`,
    },
    body: JSON.stringify(genericPayload),
    providerKind: 'custom',
  };
}

/**
 * Parses provider HTTP responses accurately — catches HTTP 200 logical rejections
 * (e.g. Fast2SMS `return: false`, MSG91 `type: "error"`, Twilio `error_code`)
 * so failed deliveries are NEVER falsely marked as Sent.
 */
export function parseSmsProviderResponse(params: {
  providerKind: SmsProviderKind;
  httpStatus: number;
  httpOk: boolean;
  responseText: string;
}): ParsedSmsProviderResponse {
  const rawText = (params.responseText || '').trim();
  let parsed: Record<string, unknown> | null = null;
  if (rawText) {
    try {
      const candidate = JSON.parse(rawText);
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsed = candidate as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }
  }

  const extractRef = (): string | null => {
    if (!parsed) return params.httpOk ? `sms_http_${params.httpStatus}` : null;
    const refCandidate =
      parsed.request_id ??
      parsed.message_id ??
      parsed.sid ??
      parsed.id ??
      (parsed.type === 'success' && typeof parsed.message === 'string' ? parsed.message : null);
    if (typeof refCandidate === 'string' && refCandidate.trim()) {
      return refCandidate.trim().slice(0, 120);
    }
    return params.httpOk ? `sms_http_${params.httpStatus}` : null;
  };

  const extractError = (): string => {
    if (parsed) {
      if (typeof parsed.error_message === 'string' && parsed.error_message.trim()) {
        return parsed.error_message.trim();
      }
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        return parsed.message.trim();
      }
      if (Array.isArray(parsed.message) && parsed.message.length > 0) {
        return parsed.message.map(String).join('; ');
      }
    }
    if (rawText) return rawText.slice(0, 180);
    return `HTTP ${params.httpStatus}`;
  };

  // Non-2xx HTTP status is always a failure
  if (!params.httpOk) {
    return {
      ok: false,
      status: 'failed',
      providerRef: extractRef(),
      errorMessage: `SMS provider rejected request (HTTP ${params.httpStatus}): ${extractError()}`,
    };
  }

  // Provider-specific body validation even on HTTP 200
  if (params.providerKind === 'fast2sms' && parsed) {
    if (parsed.return === false || String(parsed.return).toLowerCase() === 'false') {
      return {
        ok: false,
        status: 'failed',
        providerRef: null,
        errorMessage: `Fast2SMS rejected SMS: ${extractError()}`,
      };
    }
  }

  if (params.providerKind === 'msg91' && parsed) {
    if (typeof parsed.type === 'string' && parsed.type.toLowerCase() === 'error') {
      return {
        ok: false,
        status: 'failed',
        providerRef: null,
        errorMessage: `MSG91 rejected SMS: ${extractError()}`,
      };
    }
  }

  if (params.providerKind === 'twilio' && parsed) {
    if (parsed.error_code != null || parsed.status === 'failed' || parsed.status === 'undelivered') {
      return {
        ok: false,
        status: 'failed',
        providerRef: typeof parsed.sid === 'string' ? parsed.sid : null,
        errorMessage: `Twilio rejected SMS: ${extractError()}`,
      };
    }
  }

  if (parsed) {
    if (
      parsed.success === false ||
      parsed.ok === false ||
      (typeof parsed.status === 'string' && ['failed', 'error', 'rejected'].includes(parsed.status.toLowerCase()))
    ) {
      return {
        ok: false,
        status: 'failed',
        providerRef: null,
        errorMessage: `SMS provider rejected SMS: ${extractError()}`,
      };
    }
  }

  return {
    ok: true,
    status: 'sent',
    providerRef: extractRef(),
    errorMessage: null,
  };
}
