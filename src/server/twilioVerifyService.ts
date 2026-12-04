// Server-side Twilio Verify API v2 integration for Indian (+91) mobile OTP authentication.
// Reads credentials exclusively from process.env — NEVER exposed to frontend code.

const TWILIO_VERIFY_BASE = 'https://verify.twilio.com/v2';

export interface TwilioVerifyConfig {
  accountSid: string;
  apiKeySid: string;
  apiKeySecret: string;
  verifyServiceSid: string;
}

export function getTwilioVerifyConfig(): TwilioVerifyConfig | null {
  const accountSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const apiKeySid = (process.env.TWILIO_API_KEY_SID || '').trim();
  const apiKeySecret = (process.env.TWILIO_API_KEY_SECRET || '').trim();
  const verifyServiceSid = (process.env.TWILIO_VERIFY_SERVICE_SID || '').trim();

  if (!accountSid || !apiKeySid || !apiKeySecret || !verifyServiceSid) {
    return null;
  }
  return { accountSid, apiKeySid, apiKeySecret, verifyServiceSid };
}

export function isTwilioVerifyConfigured(): boolean {
  return getTwilioVerifyConfig() !== null;
}

/**
 * Normalizes Indian mobile input (+919876543210, 919876543210, 09876543210, 9876543210)
 * into a 10-digit national number and E.164 (+91XXXXXXXXXX) format.
 */
export function normalizeIndianMobile(raw: unknown): {
  valid: boolean;
  national10: string;
  e164: string;
} {
  if (typeof raw !== 'string') {
    return { valid: false, national10: '', e164: '' };
  }
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  const valid = /^[6-9]\d{9}$/.test(digits);
  return {
    valid,
    national10: valid ? digits : '',
    e164: valid ? `+91${digits}` : '',
  };
}

export class TwilioVerifyError extends Error {
  status: number;
  code?: number | string;
  constructor(message: string, status: number, code?: number | string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

interface TwilioErrorBody {
  code?: number;
  message?: string;
  status?: number | string;
}

function buildBasicAuthHeader(cfg: TwilioVerifyConfig): string {
  // Twilio API Key authentication uses Basic base64(API_KEY_SID:API_KEY_SECRET)
  return `Basic ${Buffer.from(`${cfg.apiKeySid}:${cfg.apiKeySecret}`, 'utf8').toString('base64')}`;
}

function mapTwilioError(status: number, body: TwilioErrorBody, phase: 'send' | 'check'): TwilioVerifyError {
  const code = body.code;
  if (code === 60203 || status === 429) {
    return new TwilioVerifyError(
      'Too many OTP requests for this number. Please wait before requesting another code.',
      429,
      code
    );
  }
  if (code === 60202) {
    return new TwilioVerifyError(
      'Maximum OTP verification attempts exceeded. Please request a new OTP.',
      429,
      code
    );
  }
  if (code === 20404) {
    return new TwilioVerifyError(
      'OTP has expired or was already used. Please request a fresh OTP.',
      400,
      code
    );
  }
  if (code === 60200 || code === 60205) {
    return new TwilioVerifyError(
      'Please enter a valid 10-digit Indian (+91) mobile number.',
      400,
      code
    );
  }
  if (code === 20003 || status === 401 || status === 403) {
    return new TwilioVerifyError(
      'SMS verification service authentication failed. Please check Twilio Verify credentials in Secrets.',
      502,
      code
    );
  }
  return new TwilioVerifyError(
    phase === 'send'
      ? 'Unable to send verification OTP right now. Please try again shortly.'
      : 'Unable to verify OTP right now. Please check the code and try again.',
    status >= 400 && status < 600 ? status : 502,
    code
  );
}

export async function sendTwilioVerifyOtp(e164Phone: string): Promise<{
  sid: string;
  status: string;
  channel: string;
}> {
  const cfg = getTwilioVerifyConfig();
  if (!cfg) {
    throw new TwilioVerifyError('Twilio Verify is not configured.', 503, 'NOT_CONFIGURED');
  }

  const endpoint = `${TWILIO_VERIFY_BASE}/Services/${encodeURIComponent(cfg.verifyServiceSid)}/Verifications`;
  const formBody = new URLSearchParams({
    To: e164Phone,
    Channel: 'sms',
    Locale: 'en',
  });

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: buildBasicAuthHeader(cfg),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: formBody.toString(),
  });

  const data = (await response.json().catch(() => ({}))) as {
    sid?: string;
    status?: string;
    channel?: string;
    code?: number;
    message?: string;
  };

  if (!response.ok) {
    throw mapTwilioError(response.status, data, 'send');
  }

  return {
    sid: data.sid || '',
    status: data.status || 'pending',
    channel: data.channel || 'sms',
  };
}

export async function checkTwilioVerifyOtp(
  e164Phone: string,
  code: string
): Promise<{
  approved: boolean;
  status: string;
}> {
  const cfg = getTwilioVerifyConfig();
  if (!cfg) {
    throw new TwilioVerifyError('Twilio Verify is not configured.', 503, 'NOT_CONFIGURED');
  }

  const endpoint = `${TWILIO_VERIFY_BASE}/Services/${encodeURIComponent(cfg.verifyServiceSid)}/VerificationCheck`;
  const formBody = new URLSearchParams({
    To: e164Phone,
    Code: code,
  });

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: buildBasicAuthHeader(cfg),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: formBody.toString(),
  });

  const data = (await response.json().catch(() => ({}))) as {
    status?: string;
    valid?: boolean;
    code?: number;
    message?: string;
  };

  if (!response.ok) {
    throw mapTwilioError(response.status, data, 'check');
  }

  const approved = data.status === 'approved' || data.valid === true;
  return {
    approved,
    status: data.status || 'pending',
  };
}
