import OpenAI from "openai";
import sharp from "sharp";
import { GeneratedAsset, ImageLayerPrompt } from "../../shared/workflowSchema";
import { OpenAIConfig, readOpenAIConfig } from "../openai/config";

export type ImageProvider = (prompt: ImageLayerPrompt) => Promise<Pick<GeneratedAsset, "status" | "url" | "mimeType" | "error">>;
type OpenAIImageSize = `${number}x${number}`;

type OpenAIImageResponseObject = {
  data?: Array<{
    b64_json?: string | null;
    url?: string | null;
    image?: string | null;
    base64?: string | null;
    result?: string | null;
    content?: string | null;
  }>;
  output?: unknown;
};

type OpenAIImageClient = {
  images: {
    generate: (request: Record<string, unknown>) => Promise<unknown>;
  };
};

type OpenAIImageProviderOptions = {
  env?: NodeJS.ProcessEnv;
  createClient?: (config: OpenAIConfig) => OpenAIImageClient;
};

export function createOpenAIImageProvider(options: OpenAIImageProviderOptions = {}): ImageProvider {
  return async (prompt) => {
    const env = options.env ?? process.env;
    const baseConfig = readOpenAIConfig(env);
    const config = {
      ...baseConfig,
      timeoutMs: readImageTimeoutMs(env, baseConfig.timeoutMs)
    };

    if (!config.apiKey) {
      return {
        status: "error",
        error: "OPENAI_API_KEY is not configured; image generation cannot run."
      };
    }

    const client =
      options.createClient?.(config) ??
      (new OpenAI({
        apiKey: config.apiKey,
        baseURL: config.baseURL,
        timeout: config.timeoutMs
      }) as unknown as OpenAIImageClient);

    const models = getImageModelCandidates(env);
    const requestBase = {
      prompt: buildOpenAIImagePrompt(prompt),
      size: resolveConfiguredImageSize(env, prompt.aspectRatio),
      quality: env.OPENAI_IMAGE_QUALITY?.trim() || "medium",
      output_format: "png"
    };
    const errors: string[] = [];

    for (const model of models) {
      try {
        const response = await client.images.generate({
          ...requestBase,
          model
        });
        const imageUrl = extractImageUrl(response);
        if (imageUrl) {
          const normalizedUrl = await normalizeFullPageImageUrl(imageUrl, prompt);
          const finalUrl = normalizedUrl ?? imageUrl;
          return {
            status: "generated",
            url: finalUrl,
            mimeType: finalUrl.startsWith("data:image/webp")
              ? "image/webp"
              : finalUrl.startsWith("data:image/jpeg")
                ? "image/jpeg"
                : "image/png"
          };
        }
        throw new Error("Image API did not return a recognizable image field.");
      } catch (error) {
        const message = toErrorMessage(error);
        errors.push(`${model}: ${message}`);
        if (!shouldTryNextModel(message)) break;
      }
    }

    return {
      status: "error",
      error: `GPT image API failed (baseURL=${config.baseURL ?? "https://api.openai.com/v1"}, timeout=${Math.round(
        config.timeoutMs / 1000
      )}s): ${errors.join("; ") || "unknown error"}`
    };
  };
}

export const defaultImageProvider: ImageProvider = createOpenAIImageProvider();

export function getImageModelCandidates(env: NodeJS.ProcessEnv = process.env): string[] {
  const configured = env.OPENAI_IMAGE_MODEL?.trim();
  if (configured) return [configured];

  const fallbackList = env.OPENAI_IMAGE_MODEL_FALLBACKS?.trim();
  const candidates = fallbackList
    ? fallbackList.split(",").map((item) => item.trim())
    : ["gpt-image-2", "gpt-image-1.5", "gpt-image-1"];
  return [...new Set(candidates.filter(Boolean))];
}

export function buildOpenAIImagePrompt(prompt: ImageLayerPrompt): string {
  if (prompt.layerId === "layout-overview") {
    return [
      prompt.prompt,
      `Usage: ${prompt.usage}`,
      `Alt text: ${prompt.alt}`,
      `Style: ${prompt.style}`,
      `Negative prompt: ${prompt.negativePrompt}`,
      "Generate one full-deck 16:9 overview board for choosing the overall PPT direction before final slide generation.",
      "This must look like a polished deck direction board: one large cover/key slide, one enlarged content slide, and a thumbnail sequence showing the planned page rhythm.",
      "It is a single overview board image, not a reusable illustration asset, not app UI, not browser chrome, and not a partial background.",
      "Follow the candidate format, layout pattern, visual tone, palette, spacing rhythm, icon family and component system strongly so the six options feel structurally different.",
      "Keep any visible text short, readable and source-derived. Do not include prompt text, JSON, lorem ipsum, fake grey text bars, watermark, AGCPPT logo, random logos or model signatures."
    ].join("\n");
  }

  if (prompt.layerId === "visual-reference") {
    return [
      prompt.prompt,
      `Usage: ${prompt.usage}`,
      `Alt text: ${prompt.alt}`,
      `Style: ${prompt.style}`,
      `Negative prompt: ${prompt.negativePrompt}`,
      "Generate one complete full-page 16:9 PPT visual image for this slide. The app will insert this image into the PPT as the complete delivered slide page.",
      "Use a presentation-grade 16:9 canvas. The app will normalize the delivered page image to exact 1920x1080 before PPTX composition.",
      "Render the exact slide title and body text inside the image. Do not use placeholder text, fake text bars, lorem ipsum, random headings, watermarks, unrelated logos, UI chrome, or screenshot borders.",
      "Keep the typography legible and consistent across the deck. Do not rely on later text overlays to make the page understandable."
    ].join("\n");
  }

  return [
    prompt.prompt,
    `Usage: ${prompt.usage}`,
    `Alt text: ${prompt.alt}`,
    `Style: ${prompt.style}`,
    `Negative prompt: ${prompt.negativePrompt}`,
    "Generate only a reusable local illustration asset for this PPT layer. Do not create a full slide. Do not render presentation text. Do not add watermarks."
  ].join("\n");
}

export function resolveImageSize(aspectRatio: string): OpenAIImageSize {
  const normalized = aspectRatio.replace(/\s/g, "");
  if (normalized === "9:16" || normalized === "2:3" || normalized === "3:4") return "1024x1536";
  if (normalized === "16:9") return "2048x1152";
  if (normalized === "3:2" || normalized === "4:3") return "1536x1024";
  return "1024x1024";
}

function resolveConfiguredImageSize(env: NodeJS.ProcessEnv, aspectRatio: string): OpenAIImageSize {
  const configured = env.OPENAI_IMAGE_SIZE?.trim();
  if (configured) return normalizeImageSizeForGateway(configured) ?? resolveImageSize(aspectRatio);
  return resolveImageSize(aspectRatio);
}

function normalizeImageSizeForGateway(size: string): OpenAIImageSize | undefined {
  const match = /^(\d{3,5})x(\d{3,5})$/.exec(size);
  if (!match) return undefined;

  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!Number.isFinite(width) || !Number.isFinite(height)) return undefined;

  if (width === 1920 && height === 1080) return "2048x1152";
  if (width % 16 === 0 && height % 16 === 0) return `${width}x${height}`;
  return undefined;
}

async function normalizeFullPageImageUrl(imageUrl: string, prompt: ImageLayerPrompt): Promise<string | undefined> {
  if (!shouldNormalizeToFullHd(prompt)) return undefined;

  try {
    const inputBuffer = await imageUrlToBuffer(imageUrl);
    if (!inputBuffer) return undefined;
    const outputBuffer = await sharp(inputBuffer).resize(1920, 1080, { fit: "fill" }).png().toBuffer();
    return `data:image/png;base64,${outputBuffer.toString("base64")}`;
  } catch {
    return undefined;
  }
}

function shouldNormalizeToFullHd(prompt: ImageLayerPrompt): boolean {
  return prompt.aspectRatio.replace(/\s/g, "") === "16:9" && ["visual-reference", "layout-overview"].includes(prompt.layerId);
}

async function imageUrlToBuffer(imageUrl: string): Promise<Buffer | undefined> {
  if (imageUrl.startsWith("data:image/")) {
    const base64 = imageUrl.split(",", 2)[1];
    return base64 ? Buffer.from(base64, "base64") : undefined;
  }

  if (/^https?:\/\//i.test(imageUrl)) {
    const response = await fetch(imageUrl);
    if (!response.ok) return undefined;
    return Buffer.from(await response.arrayBuffer());
  }

  return undefined;
}

function readImageTimeoutMs(env: NodeJS.ProcessEnv, fallback: number): number {
  const parsed = Number(env.OPENAI_IMAGE_TIMEOUT_MS);
  if (Number.isFinite(parsed) && parsed >= 30_000 && parsed <= 180_000) {
    return Math.round(parsed);
  }
  return Math.max(fallback, 120_000);
}

function shouldTryNextModel(message: string): boolean {
  return /model|not found|unsupported|invalid|404|does not exist|not supported|no image|empty/i.test(message);
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Image generation failed.";
}

function extractImageUrl(response: unknown): string | undefined {
  if (typeof response === "string") {
    const parsed = parseMaybeJson(response);
    if (parsed !== response) return extractImageUrl(parsed);
    return normalizeImageString(response);
  }

  const responseObject = response as OpenAIImageResponseObject;
  const firstImage = responseObject.data?.[0];
  if (firstImage?.b64_json) return asDataUrl(firstImage.b64_json);
  if (firstImage?.url) return firstImage.url;
  if (firstImage?.image) return normalizeImageString(firstImage.image);
  if (firstImage?.base64) return normalizeImageString(firstImage.base64);
  if (firstImage?.result) return normalizeImageString(firstImage.result);
  if (firstImage?.content) return normalizeImageString(firstImage.content);

  const nested = findImageString(response);
  return nested ? normalizeImageString(nested) : undefined;
}

function parseMaybeJson(value: string): unknown {
  const trimmed = value.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return value;
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

function findImageString(value: unknown, depth = 0): string | undefined {
  if (depth > 5 || value == null) return undefined;
  if (typeof value === "string") {
    return looksLikeImageString(value) ? value : undefined;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findImageString(item, depth + 1);
      if (found) return found;
    }
    return undefined;
  }
  if (typeof value !== "object") return undefined;

  const record = value as Record<string, unknown>;
  const preferredKeys = ["b64_json", "image", "image_base64", "base64", "result", "url", "data"];
  for (const key of preferredKeys) {
    const found = findImageString(record[key], depth + 1);
    if (found) return found;
  }
  for (const item of Object.values(record)) {
    const found = findImageString(item, depth + 1);
    if (found) return found;
  }
  return undefined;
}

function normalizeImageString(value: string): string | undefined {
  if (value.startsWith("data:image/")) return value;
  if (/^https?:\/\//i.test(value)) return value;
  if (looksLikeBase64Image(value)) return asDataUrl(value);
  return undefined;
}

function asDataUrl(base64: string): string {
  return `data:image/png;base64,${base64.replace(/\s/g, "")}`;
}

function looksLikeImageString(value: string): boolean {
  return value.startsWith("data:image/") || /^https?:\/\//i.test(value) || looksLikeBase64Image(value);
}

function looksLikeBase64Image(value: string): boolean {
  const clean = value.replace(/\s/g, "");
  return clean.length > 48 && /^[A-Za-z0-9+/]+={0,2}$/.test(clean);
}
