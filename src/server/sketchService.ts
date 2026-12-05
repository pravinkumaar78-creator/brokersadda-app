import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

export const SKETCH_MODEL_ID = 'gemini-3.1-flash-lite-image';
export const SKETCHES_DIR = path.resolve(process.cwd(), '.data', 'sketches');

export class SketchServiceError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'SKETCH_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const inFlightConversions = new Set<string>();

export function isGeminiSketchConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 10);
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new SketchServiceError(
      'Gemini API key is not configured yet. Please select a paid Gemini API key in Settings > Secrets to enable 2D architectural sketch conversion.',
      503,
      'GEMINI_NOT_CONFIGURED'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function inferMimeTypeFromPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

async function loadImageAsBase64(imageUrl: string): Promise<{ data: string; mimeType: string }> {
  const trimmed = String(imageUrl || '').trim();
  if (!trimmed) {
    throw new SketchServiceError('Source image URL is empty.', 400, 'INVALID_IMAGE');
  }

  // 1. Data URL
  const dataMatch = trimmed.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (dataMatch) {
    return {
      mimeType: dataMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataMatch[1].toLowerCase(),
      data: dataMatch[2],
    };
  }

  // 2. Local project asset path (e.g. /src/assets/images/... or /assets/...)
  if (trimmed.startsWith('/')) {
    const cleanRel = trimmed.replace(/^\/+/, '');
    const candidates = [
      path.resolve(process.cwd(), cleanRel),
      path.resolve(process.cwd(), 'public', cleanRel),
    ];
    for (const candidate of candidates) {
      if (candidate.startsWith(process.cwd() + path.sep) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        const buf = fs.readFileSync(candidate);
        return {
          data: buf.toString('base64'),
          mimeType: inferMimeTypeFromPath(candidate),
        };
      }
    }
    throw new SketchServiceError('Local source image file could not be found on server.', 404, 'IMAGE_NOT_FOUND');
  }

  // 3. External HTTPS/HTTP URL (with SSRF guard & timeout)
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    throw new SketchServiceError('Invalid source image URL.', 400, 'INVALID_IMAGE');
  }

  if ((parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') || isBlockedHost(parsedUrl.hostname)) {
    throw new SketchServiceError('Unsupported or restricted image URL host.', 400, 'BLOCKED_URL');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const resp = await fetch(parsedUrl.toString(), {
      signal: controller.signal,
      headers: {
        Accept: 'image/*,*/*;q=0.8',
        'User-Agent': 'BrokersAdda-SketchService/1.0',
      },
    });
    if (!resp.ok) {
      throw new SketchServiceError(
        `Unable to download source image (HTTP ${resp.status}).`,
        502,
        'IMAGE_FETCH_FAILED'
      );
    }
    const contentType = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const mimeType = contentType.startsWith('image/') ? contentType : inferMimeTypeFromPath(parsedUrl.pathname);
    const arrayBuf = await resp.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 12 * 1024 * 1024) {
      throw new SketchServiceError('Source image is empty or exceeds the 12 MB processing limit.', 400, 'IMAGE_SIZE_INVALID');
    }
    return {
      data: Buffer.from(arrayBuf).toString('base64'),
      mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
    };
  } catch (err) {
    if (err instanceof SketchServiceError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new SketchServiceError('Timed out while fetching the source property image.', 504, 'FETCH_TIMEOUT');
    }
    throw new SketchServiceError('Failed to fetch source property image from remote host.', 502, 'IMAGE_FETCH_FAILED');
  } finally {
    clearTimeout(timer);
  }
}

export type SketchStyleOption = 'pencil_sketch' | 'line_drawing' | 'blueprint';

export function normalizeSketchStyle(input: unknown): SketchStyleOption {
  if (input === 'line_drawing' || input === 'blueprint' || input === 'pencil_sketch') {
    return input;
  }
  return 'pencil_sketch';
}

const STRICT_STRUCTURE_RULES = [
  'Strict structural fidelity rules (CRITICAL):',
  '- Preserve the EXACT building structure, silhouette, massing, and proportions from the source photograph.',
  '- Preserve the EXACT number of floors, towers, balconies, windows, facade grid, roofline, and architectural details.',
  '- Preserve the EXACT camera angle and perspective of the original photograph.',
  '- Remove distracting people, vehicles, watermarks, developer logos, and messy photographic clutter.',
  '- Do NOT redesign, invent, add, or remove any building structures, floors, or architectural elements.',
  '- Do NOT add any text, labels, watermarks, or logos.',
].join('\n');

const SKETCH_PROMPTS_BY_STYLE: Record<SketchStyleOption, string> = {
  pencil_sketch: [
    'Convert this exact real estate photograph into a museum-grade architectural pencil sketch illustration.',
    'Style requirements:',
    '- Hand-drawn architectural graphite pencil sketch on crisp clean off-white drafting paper.',
    '- Expressive fine-lead outlines, refined architectural cross-hatching for facade depth and shadows, and clean minimal landscaping outlines.',
    '- Subtle tonal shading suitable for a luxury Indian real estate brochure.',
    STRICT_STRUCTURE_RULES,
  ].join('\n'),
  line_drawing: [
    'Convert this exact real estate photograph into a clean 2D architectural technical ink line drawing.',
    'Style requirements:',
    '- Crisp black ink technical drafting lines on a pure white background with zero heavy shading or photographic gradients.',
    '- Ultra-clean architectural elevation and perspective linework highlighting window mullions, balcony railings, and facade geometry.',
    '- Minimal, uncluttered linework suitable for editorial architectural folios.',
    STRICT_STRUCTURE_RULES,
  ].join('\n'),
  blueprint: [
    'Convert this exact real estate photograph into a crisp technical architectural blueprint drawing.',
    'Style requirements:',
    '- Classic Prussian navy-blue architectural blueprint background with razor-sharp white technical drafting lines and subtle drafting grid cues.',
    '- Technical architectural elevation/perspective linework clearly depicting every floor, balcony, window bay, and roofline.',
    '- Clean engineering precision with no photographic color remnants or messy sky gradients.',
    STRICT_STRUCTURE_RULES,
  ].join('\n'),
};

export async function generateArchitecturalSketch(params: {
  listingId: string;
  sourceImageUrl: string;
  listingTitle?: string;
  style?: SketchStyleOption;
}): Promise<{ sketchId: string; sketchUrl: string; modelUsed: string; style: SketchStyleOption }> {
  const style = normalizeSketchStyle(params.style);
  const dedupeKey = `${params.listingId}::${style}::${params.sourceImageUrl}`;
  if (inFlightConversions.has(dedupeKey)) {
    throw new SketchServiceError(
      'A sketch conversion for this image is already in progress. Please wait for it to finish.',
      409,
      'CONVERSION_IN_PROGRESS'
    );
  }

  inFlightConversions.add(dedupeKey);
  try {
    const ai = getGeminiClient();
    const { data: base64ImageData, mimeType } = await loadImageAsBase64(params.sourceImageUrl);
    const promptText = SKETCH_PROMPTS_BY_STYLE[style];

    const callModel = async () => {
      const response = await ai.models.generateContent({
        model: SKETCH_MODEL_ID,
        contents: {
          parts: [
            {
              inlineData: {
                data: base64ImageData,
                mimeType,
              },
            },
            {
              text: promptText,
            },
          ],
        },
        config: {
          imageConfig: {
            aspectRatio: '4:3',
          },
        },
      });
      return response;
    };

    let response;
    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await Promise.race([
          callModel(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new SketchServiceError('2D sketch generation timed out. Please retry.', 504, 'GENERATION_TIMEOUT')), 65000)
          ),
        ]);
        break;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        // Do not retry auth/quota/config errors
        if (
          err instanceof SketchServiceError ||
          msg.includes('API_KEY_INVALID') ||
          msg.includes('PERMISSION_DENIED') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('403') ||
          msg.includes('429')
        ) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }

    if (!response) {
      throw lastErr instanceof Error ? lastErr : new SketchServiceError('Unable to generate sketch.', 502);
    }

    let outputBase64: string | null = null;
    let outputMime = 'image/png';
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        outputBase64 = part.inlineData.data;
        outputMime = part.inlineData.mimeType || 'image/png';
        break;
      }
    }

    if (!outputBase64) {
      throw new SketchServiceError(
        'The image model did not return a sketch image. Please retry or choose a clearer building photograph.',
        502,
        'NO_IMAGE_OUTPUT'
      );
    }

    if (!fs.existsSync(SKETCHES_DIR)) {
      fs.mkdirSync(SKETCHES_DIR, { recursive: true });
    }

    const sketchId = `skt-${crypto.randomBytes(6).toString('hex')}`;
    const ext = outputMime.includes('jpeg') || outputMime.includes('jpg') ? 'jpg' : outputMime.includes('webp') ? 'webp' : 'png';
    const filename = `${sketchId}.${ext}`;
    const targetPath = path.join(SKETCHES_DIR, filename);
    fs.writeFileSync(targetPath, Buffer.from(outputBase64, 'base64'));

    return {
      sketchId,
      sketchUrl: `/api/sketches/${filename}`,
      modelUsed: SKETCH_MODEL_ID,
      style,
    };
  } catch (err) {
    if (err instanceof SketchServiceError) throw err;
    const msg = err instanceof Error ? err.message : 'Unexpected sketch generation failure.';
    if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
      throw new SketchServiceError(
        'Gemini API key was rejected or lacks permission. Please verify your paid Gemini API key in Settings > Secrets.',
        403,
        'GEMINI_AUTH_ERROR'
      );
    }
    if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
      throw new SketchServiceError(
        'Gemini image generation quota exceeded. Please check your billing-enabled API key in Settings > Secrets.',
        429,
        'GEMINI_QUOTA_EXCEEDED'
      );
    }
    throw new SketchServiceError(`2D sketch conversion failed: ${msg}`, 502, 'SKETCH_GENERATION_FAILED');
  } finally {
    inFlightConversions.delete(dedupeKey);
  }
}

export function deleteSketchFileIfPresent(sketchUrl: string): void {
  if (!sketchUrl.startsWith('/api/sketches/')) return;
  const filename = path.basename(sketchUrl);
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return;
  const fullPath = path.resolve(SKETCHES_DIR, filename);
  if (fullPath.startsWith(SKETCHES_DIR + path.sep) && fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // Ignore cleanup error
    }
  }
}
