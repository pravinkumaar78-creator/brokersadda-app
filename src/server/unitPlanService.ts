import crypto from 'crypto';
import fs from 'fs';
import net from 'net';
import path from 'path';
import sharp from 'sharp';
import type {
  SiteSettings,
  UnitPlanItem,
  UnitPlanPreviewItem,
  UnitPlanWhatsAppAvailability,
} from '../types/domain.ts';
import type { InternalListingRecord, InternalRealtorRecord } from './seedData.ts';
import { maskReraInText } from '../lib/reraMask.ts';

const WORKSPACE_ROOT = path.resolve(process.cwd());
const PREVIEW_CACHE_DIR = path.resolve(WORKSPACE_ROOT, '.data', 'unit-plan-previews');
const ALLOWED_LOCAL_ROOTS = [
  path.resolve(WORKSPACE_ROOT, 'src', 'assets'),
  path.resolve(WORKSPACE_ROOT, 'public'),
  path.resolve(WORKSPACE_ROOT, '.data'),
];

// Ephemeral per-boot fallback signing key when SESSION_SECRET is unset
const UNIT_PLAN_SIGNING_KEY = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export interface ResolvedUnitPlanSource {
  id: string;
  index: number;
  configuration: string;
  carpetArea?: string;
  originalImageUrl: string;
}

export interface WhatsAppEnquiryResolution {
  available: boolean;
  realtorAssigned: boolean;
  assignedRealtorId?: string;
  internationalPhone?: string;
  whatsappUrl: string | null;
  message: string;
  projectName: string;
  configuration: string;
  propertyId: string;
  location: string;
  fallbackMessage?: string;
  fallbackContactEmail?: string;
  fallbackContactPhone?: string;
}

export function signUnitPlanToken(listingId: string, index: number, expMs: number): string {
  const payload = `${listingId}:${index}:${expMs}`;
  return crypto.createHmac('sha256', UNIT_PLAN_SIGNING_KEY).update(payload).digest('hex').slice(0, 32);
}

export function verifyUnitPlanToken(
  listingId: string,
  index: number,
  expRaw: string | undefined,
  sigRaw: string | undefined
): boolean {
  if (!expRaw || !sigRaw) return false;
  const expMs = Number(expRaw);
  if (!Number.isFinite(expMs) || Date.now() > expMs) return false;
  const expected = signUnitPlanToken(listingId, index, expMs);
  const a = Buffer.from(sigRaw, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function cleanConfigLabel(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function inferPlanConfigurationFromSource(
  sourceUrl: string,
  listing: InternalListingRecord,
  nonMasterOrdinal: number
): { configuration: string; carpetArea?: string; isMaster: boolean } {
  const configs = listing.configurations || [];
  // Only inspect the filename / URL path on the server — NEVER expose URL or brand names!
  let decodedPath = '';
  if (!sourceUrl.startsWith('data:')) {
    try {
      decodedPath = decodeURIComponent(sourceUrl);
    } catch {
      decodedPath = sourceUrl;
    }
  }
  const lower = decodedPath.toLowerCase();

  // 1. Master Plan / Master Layout detection
  if (/master[-_ ]?plan/i.test(lower)) {
    return { configuration: 'Master Plan', isMaster: true };
  }
  if (/master[-_ ]?layout/i.test(lower) || /site[-_ ]?plan/i.test(lower)) {
    return { configuration: 'Master Layout', isMaster: true };
  }

  // 2. Villa plot size + floor level detection (e.g. 250 / 350 / 450 sq. yds. Ground / First Floor)
  const plotMatch = lower.match(/(?:^|[^0-9])(250|350|450)(?:[^0-9]|$)/);
  if (plotMatch && /villa|floor[-_ ]?plan/i.test(lower)) {
    const plotNum = plotMatch[1];
    const matchedCfg = configs.find((c) => c.configuration.includes(plotNum));
    const floorPart = /ground[-_ ]?floor/i.test(lower)
      ? 'Ground Floor Plan'
      : /first[-_ ]?floor/i.test(lower)
      ? 'First Floor Plan'
      : /second[-_ ]?floor/i.test(lower)
      ? 'Second Floor Plan'
      : 'Unit Plan';
    const baseLabel = matchedCfg
      ? matchedCfg.configuration.replace(/\s*\(Select Floor Plans\)/i, '').replace(/\s*Plot Plan\)/i, ' Plot)')
      : `${plotNum} sq. yds. Villa`;
    return {
      configuration: `${baseLabel} — ${floorPart}`,
      carpetArea: matchedCfg?.carpetArea,
      isMaster: false,
    };
  }

  // 3. Explicit BHK / BED detection (e.g., 1BHK, 2-BHK, 2.5 BHK, 3-BED, 4-BED, 5-bed)
  const bhkMatch = lower.match(/(?:^|[^0-9.])([1-6](?:\.5)?)\s*[-_ ]?(?:bhk|bed|rk)\b/i);
  if (bhkMatch) {
    const bhkNum = bhkMatch[1];
    const isRk = /rk\b/i.test(bhkMatch[0]);
    const token = isRk ? `${bhkNum} RK` : `${bhkNum} BHK`;

    // Check if area/sqft in filename disambiguates multiple variants of the same BHK (e.g. 345sqft vs 395sqft)
    const sqftMatch = lower.match(/(\d{3,4})\s*sq\.?ft/i);
    const matchingConfigs = configs.filter((c) => {
      const cfgLower = c.configuration.toLowerCase();
      return cfgLower.includes(`${bhkNum} bhk`) || cfgLower.includes(`${bhkNum}bhk`) || (isRk && cfgLower.includes(`${bhkNum} rk`));
    });

    if (sqftMatch && matchingConfigs.length > 0) {
      const sqftVal = sqftMatch[1];
      const areaExact = matchingConfigs.find((c) => (c.carpetArea || '').replace(/,/g, '').includes(sqftVal));
      if (areaExact) {
        return {
          configuration: cleanConfigLabel(areaExact.configuration),
          carpetArea: areaExact.carpetArea,
          isMaster: false,
        };
      }
    }

    if (matchingConfigs.length === 1) {
      return {
        configuration: cleanConfigLabel(matchingConfigs[0].configuration.replace(/\s*\(Select Floor Plans\)/i, '')),
        carpetArea: matchingConfigs[0].carpetArea,
        isMaster: false,
      };
    }

    if (matchingConfigs.length > 1) {
      const picked = matchingConfigs[nonMasterOrdinal % matchingConfigs.length];
      return {
        configuration: cleanConfigLabel(picked.configuration.replace(/\s*\(Select Floor Plans\)/i, '')),
        carpetArea: picked.carpetArea,
        isMaster: false,
      };
    }

    return { configuration: token, isMaster: false };
  }

  // 4. Sequential mapping to listing configurations when filename is generic (e.g. 01.jpg, 02.jpg, or uploaded data URL)
  if (configs.length > 0 && nonMasterOrdinal < configs.length) {
    const cfg = configs[nonMasterOrdinal];
    return {
      configuration: cleanConfigLabel(cfg.configuration.replace(/\s*\(Select Floor Plans\)/i, '')),
      carpetArea: cfg.carpetArea,
      isMaster: false,
    };
  }
  if (configs.length > 0) {
    const cfg = configs[nonMasterOrdinal % configs.length];
    const variantNum = Math.floor(nonMasterOrdinal / configs.length) + 1;
    const baseCfg = cleanConfigLabel(cfg.configuration.replace(/\s*\(Select Floor Plans\)/i, ''));
    return {
      configuration: variantNum > 1 ? `${baseCfg} (Layout ${variantNum})` : baseCfg,
      carpetArea: cfg.carpetArea,
      isMaster: false,
    };
  }

  return { configuration: `Unit Plan ${nonMasterOrdinal + 1}`, isMaster: false };
}

/**
 * Resolves all actual uploaded/stored unit plans for a listing without modifying original records.
 * Never invents dummy plans if a property has no floor plans.
 */
export function resolveListingUnitPlans(listing: InternalListingRecord): ResolvedUnitPlanSource[] {
  const explicit = Array.isArray(listing.unitPlans)
    ? listing.unitPlans.filter((p) => p && typeof p.imageUrl === 'string' && p.imageUrl.trim().length > 0)
    : [];

  if (explicit.length > 0) {
    return explicit.map((p, idx) => {
      const matchedCfg = (listing.configurations || []).find(
        (c) => c.configuration.toLowerCase() === (p.configuration || '').toLowerCase()
      );
      const fallbackCfg =
        p.configuration && p.configuration.trim().length > 0
          ? cleanConfigLabel(p.configuration)
          : inferPlanConfigurationFromSource(p.imageUrl, listing, idx).configuration;
      return {
        id: p.id || `plan-${listing.id}-${idx}`,
        index: idx,
        configuration: fallbackCfg,
        carpetArea: p.carpetArea || matchedCfg?.carpetArea,
        originalImageUrl: p.imageUrl.trim(),
      };
    });
  }

  const rawList = Array.isArray(listing.floorPlanImages)
    ? listing.floorPlanImages.filter((u) => typeof u === 'string' && u.trim().length > 0)
    : [];

  let nonMasterOrdinal = 0;
  return rawList.map((url, idx) => {
    const inferred = inferPlanConfigurationFromSource(url.trim(), listing, nonMasterOrdinal);
    if (!inferred.isMaster) {
      nonMasterOrdinal += 1;
    }
    return {
      id: `plan-${listing.id}-${idx}`,
      index: idx,
      configuration: inferred.configuration,
      carpetArea: inferred.carpetArea,
      originalImageUrl: url.trim(),
    };
  });
}

/**
 * Validates and converts a Realtor's WhatsApp / mobile phone number into international format
 * suitable for https://wa.me/<digits> (digits only, no leading '+', no spaces).
 */
export function validateWhatsAppInternationalNumber(raw: string | undefined | null): {
  valid: boolean;
  internationalDigits: string;
} {
  if (!raw || typeof raw !== 'string') {
    return { valid: false, internationalDigits: '' };
  }
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return { valid: false, internationalDigits: '' };

  // 10-digit Indian mobile (6–9 prefix)
  if (/^[6-9]\d{9}$/.test(digits)) {
    return { valid: true, internationalDigits: `91${digits}` };
  }
  // 11-digit Indian mobile with leading 0
  if (/^0[6-9]\d{9}$/.test(digits)) {
    return { valid: true, internationalDigits: `91${digits.slice(1)}` };
  }
  // 12-digit Indian mobile with 91 prefix
  if (/^91[6-9]\d{9}$/.test(digits)) {
    return { valid: true, internationalDigits: digits };
  }
  // General E.164 international format when explicitly prefixed with '+' (10 to 15 digits, country code 1-9)
  if (trimmed.startsWith('+') && /^[1-9]\d{9,14}$/.test(digits)) {
    return { valid: true, internationalDigits: digits };
  }
  return { valid: false, internationalDigits: '' };
}

export function buildListingLocationLabel(listing: InternalListingRecord): string {
  const parts = [listing.subLocationName || listing.area, listing.cityName, listing.stateName]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  // Deduplicate adjacent identical segments (case-insensitive)
  const deduped: string[] = [];
  for (const part of parts) {
    if (!deduped.some((existing) => existing.toLowerCase() === part.toLowerCase())) {
      deduped.push(part);
    }
  }
  return deduped.join(', ') || listing.cityName || 'India';
}

export function buildUnitPlanWhatsAppMessage(params: {
  projectName: string;
  configuration: string;
  propertyId: string;
  location: string;
}): string {
  return [
    'Hello, I am interested in viewing the detailed unit plan for:',
    '',
    `Project: ${params.projectName}`,
    `Configuration: ${params.configuration}`,
    `Property ID: ${params.propertyId}`,
    `Location: ${params.location}`,
    '',
    'Please share the complete floor plan and further details.',
    '',
    'Thank you.',
    'Enquiry via BrokersAdda.in',
  ].join('\n');
}

/**
 * Dynamically resolves the assigned Approved Realtor's validated WhatsApp enquiry link for a listing & plan.
 * Always reads live database relationships — never uses hardcoded numbers or unrelated realtors.
 */
export function resolveUnitPlanWhatsAppEnquiry(params: {
  listing: InternalListingRecord;
  realtors: InternalRealtorRecord[];
  siteSettings: SiteSettings;
  configuration: string;
}): WhatsAppEnquiryResolution {
  const { listing, realtors, siteSettings, configuration } = params;
  const rawReraList = listing.privateAdminData?.reraNumbers || [];
  const projectName = maskReraInText(listing.title, rawReraList);
  const propertyId = listing.id;
  const location = buildListingLocationLabel(listing);
  const message = buildUnitPlanWhatsAppMessage({
    projectName,
    configuration,
    propertyId,
    location,
  });

  const assignedRealtorId = (listing.privateAdminData?.assignedRealtorId || '').trim();
  const assignedRealtor = assignedRealtorId
    ? realtors.find((r) => r.id === assignedRealtorId)
    : undefined;

  // Respect Realtor approval and account status strictly
  if (!assignedRealtor || assignedRealtor.status !== 'Approved') {
    return {
      available: false,
      realtorAssigned: Boolean(assignedRealtor),
      assignedRealtorId: assignedRealtor?.id,
      whatsappUrl: null,
      message,
      projectName,
      configuration,
      propertyId,
      location,
      fallbackMessage:
        'An approved realtor WhatsApp contact is not currently assigned to this property. Please contact the BrokersAdda.in platform desk or submit a site visit enquiry below so our team can share the detailed unit plan.',
      fallbackContactEmail: siteSettings.adminEmail,
      fallbackContactPhone: undefined,
    };
  }

  // Prefer assigned Realtor's WhatsApp number, fall back to their verified mobile number
  const waCheck = validateWhatsAppInternationalNumber(assignedRealtor.whatsappNumber);
  const phoneCheck = waCheck.valid
    ? waCheck
    : validateWhatsAppInternationalNumber(assignedRealtor.mobile);

  if (!phoneCheck.valid) {
    return {
      available: false,
      realtorAssigned: true,
      assignedRealtorId: assignedRealtor.id,
      whatsappUrl: null,
      message,
      projectName,
      configuration,
      propertyId,
      location,
      fallbackMessage:
        'The assigned realtor does not currently have a verified WhatsApp number on file. Please reach out via the BrokersAdda.in platform desk or submit a site visit enquiry below.',
      fallbackContactEmail: siteSettings.adminEmail,
      fallbackContactPhone: undefined,
    };
  }

  const whatsappUrl = `https://wa.me/${phoneCheck.internationalDigits}?text=${encodeURIComponent(message)}`;

  return {
    available: true,
    realtorAssigned: true,
    assignedRealtorId: assignedRealtor.id,
    internationalPhone: phoneCheck.internationalDigits,
    whatsappUrl,
    message,
    projectName,
    configuration,
    propertyId,
    location,
  };
}

/**
 * Builds public/buyer-safe blurred unit plan previews & WhatsApp availability metadata for GET /api/listings/:id.
 * NEVER includes original high-res floor plan URLs or private realtor details.
 */
export function buildUnitPlanPreviewsForResponse(params: {
  listing: InternalListingRecord;
  realtors: InternalRealtorRecord[];
  siteSettings: SiteSettings;
  signForNonLive: boolean;
}): {
  unitPlanPreviews: UnitPlanPreviewItem[];
  unitPlanWhatsApp: UnitPlanWhatsAppAvailability;
} {
  const { listing, realtors, siteSettings, signForNonLive } = params;
  const resolvedPlans = resolveListingUnitPlans(listing);
  const expMs = Date.now() + 1000 * 60 * 60 * 6; // 6-hour signed preview window for Admin/Owner Realtor non-live inspection

  const firstEnquiry = resolveUnitPlanWhatsAppEnquiry({
    listing,
    realtors,
    siteSettings,
    configuration: resolvedPlans[0]?.configuration || 'Unit Plan',
  });

  const unitPlanWhatsApp: UnitPlanWhatsAppAvailability = {
    available: firstEnquiry.available,
    realtorAssigned: firstEnquiry.realtorAssigned,
    fallbackMessage: firstEnquiry.fallbackMessage,
    fallbackContactEmail: firstEnquiry.fallbackContactEmail,
    fallbackContactPhone: firstEnquiry.fallbackContactPhone,
  };

  const unitPlanPreviews: UnitPlanPreviewItem[] = resolvedPlans.map((plan) => {
    const querySuffix = signForNonLive
      ? `?exp=${expMs}&sig=${signUnitPlanToken(listing.id, plan.index, expMs)}`
      : '';
    const encodedId = encodeURIComponent(listing.id);
    return {
      id: plan.id,
      index: plan.index,
      configuration: plan.configuration,
      carpetArea: plan.carpetArea,
      previewUrl: `/api/listings/${encodedId}/unit-plans/${plan.index}/preview${querySuffix}`,
      whatsappRedirectUrl: unitPlanWhatsApp.available
        ? `/api/listings/${encodedId}/unit-plans/${plan.index}/whatsapp${querySuffix}`
        : undefined,
    };
  });

  return { unitPlanPreviews, unitPlanWhatsApp };
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    return true;
  }
  const ipType = net.isIP(host);
  if (ipType === 4) {
    const parts = host.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  } else if (ipType === 6) {
    if (host === '::1' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
      return true;
    }
  }
  return false;
}

async function loadOriginalPlanBuffer(sourceUrl: string): Promise<Buffer | null> {
  // 1. Base64 data URL (uploaded by Admin/Realtor)
  if (sourceUrl.startsWith('data:image/')) {
    const commaIdx = sourceUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const meta = sourceUrl.slice(0, commaIdx);
    const body = sourceUrl.slice(commaIdx + 1);
    if (!meta.includes(';base64')) return null;
    const buf = Buffer.from(body, 'base64');
    return buf.length > 0 && buf.length <= 12 * 1024 * 1024 ? buf : null;
  }

  // 2. Local project asset path (strictly confined inside allowed asset directories)
  if (sourceUrl.startsWith('/')) {
    const stripped = sourceUrl.split('?')[0].replace(/^\/+/, '');
    const resolved = path.resolve(WORKSPACE_ROOT, stripped);
    const insideAllowed = ALLOWED_LOCAL_ROOTS.some(
      (root) => resolved === root || resolved.startsWith(root + path.sep)
    );
    if (!insideAllowed) return null;
    if (!fs.existsSync(resolved)) return null;
    const stat = fs.statSync(resolved);
    if (!stat.isFile() || stat.size > 12 * 1024 * 1024) return null;
    return fs.readFileSync(resolved);
  }

  // 3. Remote http/https URL (SSRF-hardened fetch)
  let parsed: URL;
  try {
    parsed = new URL(sourceUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (isPrivateOrBlockedHost(parsed.hostname)) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(parsed.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'BrokersAdda-Preview-Renderer/1.0',
        Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8',
      },
    });
    if (!resp.ok) return null;
    const finalUrl = new URL(resp.url || parsed.toString());
    if (isPrivateOrBlockedHost(finalUrl.hostname)) return null;
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.startsWith('image/')) return null;
    const arrayBuf = await resp.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 12 * 1024 * 1024) return null;
    return Buffer.from(arrayBuf);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function buildArchitecturalFallbackBlueprintSvg(configuration: string): Buffer {
  const lower = configuration.toLowerCase();
  const isMaster = lower.includes('master');
  const roomCount = lower.includes('5')
    ? 5
    : lower.includes('4') || lower.includes('villa')
    ? 4
    : lower.includes('3')
    ? 3
    : lower.includes('2')
    ? 2
    : 1;

  const roomsMarkup = isMaster
    ? `
      <rect x="70" y="60" width="210" height="145" fill="#DCE5EE" stroke="#263B59" stroke-width="5"/>
      <rect x="315" y="60" width="210" height="145" fill="#E6ECF2" stroke="#263B59" stroke-width="5"/>
      <rect x="560" y="60" width="170" height="310" fill="#DCE5EE" stroke="#263B59" stroke-width="5"/>
      <circle cx="300" cy="305" r="78" fill="#D2E6DA" stroke="#26845B" stroke-width="5"/>
      <rect x="70" y="245" width="145" height="125" fill="#EAE3D2" stroke="#C8A96B" stroke-width="5"/>
      <line x1="295" y1="45" x2="295" y2="405" stroke="#8295A9" stroke-width="8" stroke-dasharray="16 10"/>
    `
    : `
      <rect x="65" y="55" width="670" height="340" fill="#F4F6F9" stroke="#263B59" stroke-width="7"/>
      <rect x="65" y="55" width="290" height="190" fill="#E3EAF2" stroke="#263B59" stroke-width="5"/>
      <rect x="355" y="55" width="185" height="150" fill="#ECE6D8" stroke="#263B59" stroke-width="5"/>
      <rect x="540" y="55" width="195" height="150" fill="#DCE4EE" stroke="#263B59" stroke-width="5"/>
      <rect x="65" y="245" width="180" height="150" fill="#E8EEF4" stroke="#263B59" stroke-width="5"/>
      <rect x="245" y="245" width="245" height="150" fill="#F0EFE9" stroke="#263B59" stroke-width="5"/>
      ${roomCount >= 2 ? '<rect x="490" y="205" width="245" height="190" fill="#DFE7F0" stroke="#263B59" stroke-width="5"/>' : ''}
      ${roomCount >= 3 ? '<line x1="610" y1="205" x2="610" y2="395" stroke="#263B59" stroke-width="5"/>' : ''}
      ${roomCount >= 4 ? '<line x1="205" y1="55" x2="205" y2="245" stroke="#263B59" stroke-width="5"/>' : ''}
      <rect x="95" y="90" width="110" height="75" fill="#C7D3E0"/>
      <rect x="385" y="85" width="120" height="80" fill="#D9C7A3"/>
      <rect x="570" y="85" width="130" height="80" fill="#C7D3E0"/>
      <rect x="295" y="280" width="145" height="75" fill="#D5DEE8"/>
    `;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
    <rect width="800" height="450" fill="#FFFFFF"/>
    <g opacity="0.22">
      <line x1="0" y1="90" x2="800" y2="90" stroke="#9FB0C2" stroke-width="1"/>
      <line x1="0" y1="180" x2="800" y2="180" stroke="#9FB0C2" stroke-width="1"/>
      <line x1="0" y1="270" x2="800" y2="270" stroke="#9FB0C2" stroke-width="1"/>
      <line x1="0" y1="360" x2="800" y2="360" stroke="#9FB0C2" stroke-width="1"/>
      <line x1="160" y1="0" x2="160" y2="450" stroke="#9FB0C2" stroke-width="1"/>
      <line x1="320" y1="0" x2="320" y2="450" stroke="#9FB0C2" stroke-width="1"/>
      <line x1="480" y1="0" x2="480" y2="450" stroke="#9FB0C2" stroke-width="1"/>
      <line x1="640" y1="0" x2="640" y2="450" stroke="#9FB0C2" stroke-width="1"/>
    </g>
    ${roomsMarkup}
  </svg>`;

  return Buffer.from(svg, 'utf8');
}

/**
 * Generates a genuinely server-blurred WebP preview of the original unit plan image.
 * - Preserves the original uploaded/stored floor plan completely untouched.
 * - Keeps room outlines/layout recognizable while making readable dimensions and text illegible.
 * - Caches blurred previews on disk by content hash for fast repeat responses.
 */
export async function generateBlurredUnitPlanPreview(
  originalImageUrl: string,
  configuration: string
): Promise<{ buffer: Buffer; contentType: string; fromOriginal: boolean }> {
  const cacheKey = crypto
    .createHash('sha256')
    .update(`v1:${originalImageUrl}:${configuration}`)
    .digest('hex')
    .slice(0, 32);

  if (!fs.existsSync(PREVIEW_CACHE_DIR)) {
    fs.mkdirSync(PREVIEW_CACHE_DIR, { recursive: true });
  }
  const cacheFile = path.resolve(PREVIEW_CACHE_DIR, `${cacheKey}.webp`);
  if (cacheFile.startsWith(PREVIEW_CACHE_DIR + path.sep) && fs.existsSync(cacheFile)) {
    return {
      buffer: fs.readFileSync(cacheFile),
      contentType: 'image/webp',
      fromOriginal: true,
    };
  }

  const originalBuf = await loadOriginalPlanBuffer(originalImageUrl);
  if (originalBuf) {
    try {
      const blurredBuf = await sharp(originalBuf)
        .rotate()
        .resize({ width: 720, height: 480, fit: 'inside', withoutEnlargement: true })
        .blur(13)
        .webp({ quality: 74 })
        .toBuffer();

      try {
        fs.writeFileSync(cacheFile, blurredBuf);
      } catch {
        // Non-fatal cache write error
      }
      return {
        buffer: blurredBuf,
        contentType: 'image/webp',
        fromOriginal: true,
      };
    } catch {
      // Fall through to blurred blueprint fallback if input bytes are corrupted/unsupported
    }
  }

  // Fallback when remote third-party URL is unreachable: render blurred architectural blueprint
  const fallbackSvg = buildArchitecturalFallbackBlueprintSvg(configuration);
  const fallbackWebp = await sharp(fallbackSvg)
    .resize(720, 450)
    .blur(11)
    .webp({ quality: 74 })
    .toBuffer();

  return {
    buffer: fallbackWebp,
    contentType: 'image/webp',
    fromOriginal: false,
  };
}

export function sanitizeUnitPlansInput(raw: unknown, isSafeMediaRef: (val: string) => boolean): UnitPlanItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: UnitPlanItem[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const imageUrl = typeof rec.imageUrl === 'string' ? rec.imageUrl.trim() : '';
    if (!isSafeMediaRef(imageUrl)) continue;
    const configuration =
      typeof rec.configuration === 'string' ? rec.configuration.replace(/\s+/g, ' ').trim().slice(0, 100) : '';
    const carpetArea =
      typeof rec.carpetArea === 'string' ? rec.carpetArea.replace(/\s+/g, ' ').trim().slice(0, 60) : undefined;
    const id =
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id.trim().slice(0, 60)
        : `plan-${Date.now()}-${i}`;
    cleaned.push({
      id,
      configuration: configuration || `Unit Plan ${i + 1}`,
      imageUrl,
      carpetArea: carpetArea || undefined,
    });
  }
  return cleaned;
}
