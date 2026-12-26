import { STORAGE_KEYS } from './contracts.js';

export const API_BASE_URL = 'https://nitin-ecom-otp-panel.adminnnn.workers.dev';

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32 unambiguous chars
const DEVICE_PREFIX = 'NE';
const VERIFY_INTERVAL_MS = 5 * 60 * 1000; // Re-verify remotely every 5 minutes
const BG_VERIFY_INTERVAL_MS = 15 * 60 * 1000;
const OFFLINE_GRACE_MS = 48 * 60 * 60 * 1000; // 48h grace if internet blips
const REQUEST_TIMEOUT_MS = 12000;

const textEncoder = new TextEncoder();

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function bytesToBase32(bytes, count) {
  let out = '';
  for (let i = 0; i < count; i++) {
    out += ALPHABET[bytes[i] & 31];
  }
  return out;
}

function groupByFour(str) {
  const parts = [];
  for (let i = 0; i < str.length; i += 4) {
    parts.push(str.slice(i, i + 4));
  }
  return parts.join('-');
}

export function normalizeCode(input) {
  return String(input || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(message) {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(message));
  return bytesToHex(new Uint8Array(digest));
}

async function sha256Bytes(message) {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(message));
  return new Uint8Array(digest);
}

function getWebGlInfo() {
  if (typeof document === 'undefined') {
    return { vendor: '', renderer: '' };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) {
      return { vendor: '', renderer: '' };
    }
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      return {
        vendor: String(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || ''),
        renderer: String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || ''),
      };
    }
    return {
      vendor: String(gl.getParameter(gl.VENDOR) || ''),
      renderer: String(gl.getParameter(gl.RENDERER) || ''),
    };
  } catch {
    return { vendor: '', renderer: '' };
  }
}

export async function computeHardwareFingerprint() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  let timeZone = '';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    timeZone = '';
  }

  const webgl = getWebGlInfo();
  const parts = [
    'HW_CLOUD_V1',
    String(nav.platform || ''),
    String(nav.hardwareConcurrency || ''),
    String(nav.deviceMemory || ''),
    timeZone,
    String(nav.language || ''),
    webgl.vendor,
    webgl.renderer,
  ];
  return sha256Hex(parts.join('|'));
}

export async function getOrCreateInstallId() {
  const existing = await chrome.storage.local.get({ [STORAGE_KEYS.licenseInstallId]: '' });
  const current = existing[STORAGE_KEYS.licenseInstallId];
  if (typeof current === 'string' && current.length >= 24) {
    return current;
  }

  const randomBytes = new Uint8Array(16);
  crypto.getRandomValues(randomBytes);
  const nextId = bytesToHex(randomBytes);
  await chrome.storage.local.set({ [STORAGE_KEYS.licenseInstallId]: nextId });
  return nextId;
}

export async function computeDeviceCode(installId, hwHash) {
  const bytes = await sha256Bytes(`DEV_CLOUD_V1|${installId}|${hwHash}`);
  const body = bytesToBase32(bytes, 12);
  return `${DEVICE_PREFIX}-${groupByFour(body)}`;
}

export async function getCurrentDeviceInfo() {
  const [installId, hwHash] = await Promise.all([getOrCreateInstallId(), computeHardwareFingerprint()]);
  const deviceCode = await computeDeviceCode(installId, hwHash);
  return { installId, hwHash, deviceCode };
}

async function postJson(path, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    return { status: response.status, ok: response.ok, data };
  } finally {
    clearTimeout(timer);
  }
}

async function clearLicenseRecord() {
  await chrome.storage.local.set({ [STORAGE_KEYS.licenseRecord]: null });
}

function mapServerReason(code) {
  switch (code) {
    case 'REVOKED':
      return 'revoked';
    case 'EXPIRED':
      return 'expired';
    case 'DEVICE_MISMATCH':
    case 'ALREADY_USED':
    case 'WRONG_DEVICE':
      return 'device_mismatch';
    case 'RESET':
      return 'reset';
    default:
      return 'invalid_record';
  }
}

export async function activateWithOtp(inputOtp) {
  const cleanOtp = normalizeCode(inputOtp);
  if (cleanOtp.length < 6 || cleanOtp.length > 20) {
    return { success: false, message: 'Enter the full OTP from your admin (e.g. 6-digit PIN or XXXX-XXXX).' };
  }

  const deviceInfo = await getCurrentDeviceInfo();
  let result;
  try {
    result = await postJson('/api/activate', {
      otp: cleanOtp,
      deviceId: deviceInfo.deviceCode,
      hwHash: deviceInfo.hwHash,
    });
  } catch {
    return {
      success: false,
      message: 'Could not reach the activation server. Check your internet connection and try again.',
    };
  }

  if (!result.ok || !result.data?.ok || !result.data?.token) {
    return {
      success: false,
      message: result.data?.error || 'Invalid or already used OTP.',
      code: result.data?.code || 'ERROR',
    };
  }

  const now = Date.now();
  await chrome.storage.local.set({
    [STORAGE_KEYS.licenseRecord]: {
      token: result.data.token,
      deviceCode: deviceInfo.deviceCode,
      hwHash: deviceInfo.hwHash,
      plan: result.data.plan || 'Lifetime',
      expiresAt: typeof result.data.expiresAt === 'number' ? result.data.expiresAt : null,
      activatedAt: now,
      lastVerifiedAt: now,
    },
  });

  return {
    success: true,
    deviceCode: deviceInfo.deviceCode,
    plan: result.data.plan || 'Lifetime',
    expiresAt: result.data.expiresAt ?? null,
  };
}

export async function getLicenseStatus(options = {}) {
  const forceRemote = Boolean(options.forceRemote);
  const [deviceInfo, stored] = await Promise.all([
    getCurrentDeviceInfo(),
    chrome.storage.local.get({ [STORAGE_KEYS.licenseRecord]: null }),
  ]);

  const record = stored[STORAGE_KEYS.licenseRecord];
  if (!record || typeof record !== 'object' || typeof record.token !== 'string') {
    return { valid: false, reason: 'not_activated', deviceCode: deviceInfo.deviceCode };
  }

  if (typeof record.hwHash !== 'string' || !timingSafeEqual(record.hwHash, deviceInfo.hwHash)) {
    return { valid: false, reason: 'device_mismatch', deviceCode: deviceInfo.deviceCode };
  }

  if (typeof record.deviceCode !== 'string' || !timingSafeEqual(record.deviceCode, deviceInfo.deviceCode)) {
    return { valid: false, reason: 'device_mismatch', deviceCode: deviceInfo.deviceCode };
  }

  const now = Date.now();
  if (typeof record.expiresAt === 'number' && record.expiresAt <= now) {
    await clearLicenseRecord();
    return { valid: false, reason: 'expired', deviceCode: deviceInfo.deviceCode };
  }

  const shouldVerifyRemotely = forceRemote || typeof record.lastVerifiedAt !== 'number' || now - record.lastVerifiedAt > VERIFY_INTERVAL_MS;
  if (shouldVerifyRemotely) {
    try {
      const result = await postJson('/api/verify', {
        token: record.token,
        deviceId: deviceInfo.deviceCode,
        hwHash: deviceInfo.hwHash,
      });

      if (result.ok && result.data?.valid) {
        const updatedRecord = {
          ...record,
          plan: result.data.plan || record.plan || 'Lifetime',
          expiresAt: typeof result.data.expiresAt === 'number' ? result.data.expiresAt : null,
          lastVerifiedAt: now,
        };
        await chrome.storage.local.set({ [STORAGE_KEYS.licenseRecord]: updatedRecord });
        return {
          valid: true,
          reason: 'active',
          deviceCode: deviceInfo.deviceCode,
          plan: updatedRecord.plan,
          expiresAt: updatedRecord.expiresAt,
          activatedAt: record.activatedAt ?? null,
        };
      }

      if (result.status === 401 || result.status === 403 || result.status === 404) {
        const reason = mapServerReason(result.data?.code);
        await clearLicenseRecord();
        return {
          valid: false,
          reason,
          message: result.data?.error || '',
          deviceCode: deviceInfo.deviceCode,
        };
      }
    } catch {
      // Network error: allow temporary offline grace window if verified recently
      if (typeof record.lastVerifiedAt === 'number' && now - record.lastVerifiedAt <= OFFLINE_GRACE_MS) {
        return {
          valid: true,
          reason: 'active_offline_grace',
          deviceCode: deviceInfo.deviceCode,
          plan: record.plan || 'Lifetime',
          expiresAt: record.expiresAt ?? null,
          activatedAt: record.activatedAt ?? null,
        };
      }
      return {
        valid: false,
        reason: 'network_error',
        message: 'Internet required to verify your license. Please reconnect and try again.',
        deviceCode: deviceInfo.deviceCode,
      };
    }
  }

  return {
    valid: true,
    reason: 'active',
    deviceCode: deviceInfo.deviceCode,
    plan: record.plan || 'Lifetime',
    expiresAt: record.expiresAt ?? null,
    activatedAt: record.activatedAt ?? null,
  };
}

export async function isLicenseValidInBackground() {
  const stored = await chrome.storage.local.get({
    [STORAGE_KEYS.licenseInstallId]: '',
    [STORAGE_KEYS.licenseRecord]: null,
  });

  const installId = stored[STORAGE_KEYS.licenseInstallId];
  const record = stored[STORAGE_KEYS.licenseRecord];

  if (typeof installId !== 'string' || installId.length < 24) {
    return false;
  }
  if (!record || typeof record !== 'object' || typeof record.token !== 'string') {
    return false;
  }
  if (typeof record.hwHash !== 'string' || typeof record.deviceCode !== 'string') {
    return false;
  }

  const expectedDeviceCode = await computeDeviceCode(installId, record.hwHash);
  if (!timingSafeEqual(record.deviceCode, expectedDeviceCode)) {
    return false;
  }

  const now = Date.now();
  if (typeof record.expiresAt === 'number' && record.expiresAt <= now) {
    await clearLicenseRecord();
    return false;
  }

  if (typeof record.lastVerifiedAt !== 'number' || now - record.lastVerifiedAt > BG_VERIFY_INTERVAL_MS) {
    try {
      const result = await postJson('/api/verify', {
        token: record.token,
        deviceId: record.deviceCode,
        hwHash: record.hwHash,
      });

      if (result.ok && result.data?.valid) {
        await chrome.storage.local.set({
          [STORAGE_KEYS.licenseRecord]: {
            ...record,
            plan: result.data.plan || record.plan || 'Lifetime',
            expiresAt: typeof result.data.expiresAt === 'number' ? result.data.expiresAt : null,
            lastVerifiedAt: now,
          },
        });
        return true;
      }

      if (result.status === 401 || result.status === 403 || result.status === 404) {
        await clearLicenseRecord();
        return false;
      }
    } catch {
      return typeof record.lastVerifiedAt === 'number' && now - record.lastVerifiedAt <= OFFLINE_GRACE_MS;
    }
  }

  return true;
}
