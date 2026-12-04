/**
 * Centralized, reusable dynamic RERA registration number masking utility for BrokersAdda.in.
 *
 * Mandatory public masking rule:
 * - Show ONLY the first 2 characters of the original RERA registration number.
 * - Show ONLY the last 1 digit (character).
 * - Replace every character in between with an asterisk (*).
 * - Preserve the original registration number's exact total character length.
 *
 * Examples:
 * - "P51700077356" (12 chars)          -> "P5*********6" (12 chars)
 * - "PR1330002502340" (15 chars)       -> "PR************0" (15 chars)
 * - "Phase I - P51700035191"           -> "Phase I - P5*********1"
 * - "PRM/KA/RERA/1251/446/PR/180101/001234" -> "PR**********************************4"
 */

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Masks a single bare RERA registration code while strictly preserving its exact character length.
 */
export function maskReraCode(rawCode: string): string {
  const trimmed = String(rawCode || '').trim();
  const len = trimmed.length;
  if (len === 0) return '';
  if (len <= 2) return '*'.repeat(len);
  if (len === 3) return `${trimmed[0]}*${trimmed[2]}`;
  return `${trimmed.slice(0, 2)}${'*'.repeat(len - 3)}${trimmed.slice(-1)}`;
}

/**
 * Extracts the bare RERA registration code token from either a bare code or a labeled entry
 * such as "Phase I - P51700035191" or "Palm - P51700079096".
 */
export function extractReraCodeToken(entry: string): string {
  const trimmed = String(entry || '').trim();
  if (!trimmed) return '';
  const labeledMatch = trimmed.match(/^(.+?(?:\s+[-–—]\s+|:\s+))(\S+)$/);
  if (labeledMatch && labeledMatch[2] && labeledMatch[2].length >= 4 && /\d/.test(labeledMatch[2])) {
    return labeledMatch[2];
  }
  return trimmed;
}

/**
 * Masks a RERA registration entry (supports bare codes of any length/format as well as
 * phase/wing-labeled entries like "Phase I - P51700035191" or "Commercial - P51700080118").
 */
export function maskReraNumber(rawEntry: string): string {
  const trimmed = String(rawEntry || '').trim();
  if (!trimmed) return '';

  // Preserve optional wing/phase prefix such as "Phase I - " or "Palm - " while masking the code itself
  const labeledMatch = trimmed.match(/^(.+?(?:\s+[-–—]\s+|:\s+))(\S+)$/);
  if (labeledMatch && labeledMatch[2] && labeledMatch[2].length >= 4 && /\d/.test(labeledMatch[2])) {
    return `${labeledMatch[1]}${maskReraCode(labeledMatch[2])}`;
  }

  return maskReraCode(trimmed);
}

/**
 * Masks an array of RERA registration numbers dynamically.
 */
export function maskReraNumbersList(entries?: string[]): string[] | undefined {
  if (!Array.isArray(entries) || entries.length === 0) return undefined;
  const masked = entries.map((item) => maskReraNumber(item)).filter(Boolean);
  return masked.length > 0 ? masked : undefined;
}

/**
 * Sanitizes any free-form public text (descriptions, cross-verification notes, SEO tags,
 * highlights, articles, etc.) so complete RERA registration numbers are NEVER exposed.
 *
 * Masks both:
 * 1. Any explicit known RERA numbers associated with the project.
 * 2. Any Indian RERA registration patterns (MahaRERA P/PR/A codes and slash-delimited state RERA IDs)
 *    detected dynamically inside the text.
 */
export function maskReraInText(text: string | undefined, knownReraNumbers?: string[]): string {
  if (!text) return '';
  let output = String(text);

  // 1. Mask all known project RERA tokens first (longest-first to prevent partial collisions)
  if (Array.isArray(knownReraNumbers) && knownReraNumbers.length > 0) {
    const tokens = Array.from(
      new Set(
        knownReraNumbers
          .map((entry) => extractReraCodeToken(entry))
          .filter((token) => token.length >= 4)
      )
    ).sort((a, b) => b.length - a.length);

    for (const token of tokens) {
      const pattern = new RegExp(escapeRegExp(token), 'gi');
      output = output.replace(pattern, (matched) => maskReraCode(matched));
    }
  }

  // 2. Mask slash-delimited Indian State RERA registration formats (e.g., PRM/KA/RERA/..., AG/GJ/...)
  output = output.replace(
    /\b[A-Z]{2,6}\/[A-Z]{2}\/(?:RERA\/)?[A-Z0-9\/-]{6,48}\d\b/gi,
    (matched) => maskReraCode(matched)
  );

  // 3. Mask MahaRERA & alphanumeric State RERA registration numbers (e.g., P51700077356, PR1330002502340, A51700026634, UPRERAPRJ123456)
  output = output.replace(
    /\b(?:PR|P|A|UPRERA[A-Z]{0,4}|DLRERA|HRERA|WBRERA|TSRERA|BRERA|RERA[-/]?)\d{5,}[A-Z0-9]*\b/gi,
    (matched) => maskReraCode(matched)
  );

  return output;
}
