import OpenAI from "openai";
import {
  ContentChunk,
  ResearchPack,
  SlideContent,
  SlideContentPrompt,
  SlideContentSchema,
  SlideStoryboard
} from "../../shared/workflowSchema";
import { readOpenAIConfig } from "../openai/config";
import { parseJsonObjectFromText } from "../openai/refinement";

export type SlideContentGeneratorInput = {
  chunks: ContentChunk[];
  researchPack: ResearchPack;
  storyboards: SlideStoryboard[];
  contentPrompts?: SlideContentPrompt[];
  seedContents: SlideContent[];
};

export type SlideContentGenerator = (input: SlideContentGeneratorInput) => Promise<SlideContent[]>;

export async function generateSlideContentWithOpenAI(input: SlideContentGeneratorInput): Promise<SlideContent[]> {
  const config = readOpenAIConfig(process.env, "content");
  if (!config.apiKey) {
    throw new Error("未配置 OpenAI API Key，已保留本地每页内容。");
  }

  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    timeout: config.timeoutMs
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const response = await client.responses.create(buildSlideContentRequest(input, config.model), {
      signal: controller.signal
    });
    const text = response.output_text || extractResponseText(response);
    return normalizeSlideContentResponse(parseJsonObjectFromText(text), input);
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`OpenAI 每页内容生成超过 ${Math.round(config.timeoutMs / 1000)} 秒未返回，已保留本地每页内容。`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export function buildSlideContentRequest(input: SlideContentGeneratorInput, model: string) {
  return {
    model,
    reasoning: {
      effort: "low" as const
    },
    instructions: [
      "你是 AGCPPT 的内容生成代理，负责把资料改写成适合 PPT 展示的每页内容。",
      "只输出 JSON 数组，不要 Markdown，不要解释。",
      "数组长度必须等于 seedContents 长度，每项必须保留对应 slideId。",
      "必须优先遵循 contentPrompts 中的 reportPrompt；它是每页汇报内容提示词。",
      "每页 bullets 为 2-4 条，每条不超过 34 个中文字符。",
      "不要直接复制长文，不要写整段正文，不要把图片描述写进正文。",
      "citationIds 只能使用输入 citations 中存在的 id。"
    ].join("\n"),
    input: JSON.stringify({
      seedContents: input.seedContents,
      contentPrompts: input.contentPrompts ?? [],
      storyboards: input.storyboards,
      chunks: input.chunks.map((chunk) => ({
        id: chunk.id,
        title: chunk.title,
        summary: chunk.summary,
        importance: chunk.importance
      })),
      citations: input.researchPack.citations.map((citation) => ({
        id: citation.id,
        title: citation.title,
        usablePoint: citation.usablePoint
      })),
      outputShape: {
        slideId: "slide_1",
        title: "页面标题",
        bullets: ["短要点一", "短要点二", "短要点三"],
        chartSuggestion: "推荐图表或视觉表达",
        speakerNotes: "讲者备注",
        citationIds: ["citation_1"]
      }
    }),
    max_output_tokens: 2600
  };
}

export function normalizeSlideContentResponse(rawResponse: unknown, input: SlideContentGeneratorInput): SlideContent[] {
  const candidates = extractCandidateItems(rawResponse);
  const knownSlideIds = new Set(input.seedContents.map((item) => item.slideId));
  const allowedCitationIds = new Set(input.researchPack.citations.map((item) => item.id));
  const candidatesBySlideId = new Map<string, Record<string, unknown>>();

  for (const candidate of candidates) {
    if (!isRecord(candidate)) continue;
    const slideId = asCleanString(candidate.slideId);
    if (slideId && knownSlideIds.has(slideId) && !candidatesBySlideId.has(slideId)) {
      candidatesBySlideId.set(slideId, candidate);
    }
  }

  return input.seedContents.map((seed, index) => {
    const matched = candidatesBySlideId.get(seed.slideId);
    const indexed = isRecord(candidates[index]) ? candidates[index] : undefined;
    const indexedSlideId = indexed ? asCleanString(indexed.slideId) : undefined;
    const candidate = matched ?? (!indexedSlideId || !knownSlideIds.has(indexedSlideId) ? indexed : undefined);
    return normalizeSlideContentItem(candidate, seed, allowedCitationIds);
  });
}

function extractCandidateItems(rawResponse: unknown): unknown[] {
  if (Array.isArray(rawResponse)) return rawResponse;
  if (!isRecord(rawResponse)) return [];
  if (Array.isArray(rawResponse.slides)) return rawResponse.slides;
  if (Array.isArray(rawResponse.slideContents)) return rawResponse.slideContents;
  if (Array.isArray(rawResponse.items)) return rawResponse.items;
  return [];
}

function normalizeSlideContentItem(
  candidate: Record<string, unknown> | undefined,
  seed: SlideContent,
  allowedCitationIds: Set<string>
): SlideContent {
  const title = cleanText(candidate?.title, 64) ?? seed.title;
  const chartSuggestion = cleanText(candidate?.chartSuggestion, 80) ?? seed.chartSuggestion;
  const speakerNotes = cleanText(candidate?.speakerNotes, 240) ?? seed.speakerNotes;
  const candidateBullets = Array.isArray(candidate?.bullets)
    ? candidate.bullets.map((item) => cleanBullet(item)).filter((item): item is string => Boolean(item))
    : [];
  const seedBullets = seed.bullets.map((item) => cleanBullet(item)).filter((item): item is string => Boolean(item));
  const bullets = normalizeBullets(candidateBullets, seedBullets);
  const candidateCitationIds = Array.isArray(candidate?.citationIds)
    ? candidate.citationIds
        .map((item) => asCleanString(item))
        .filter((item): item is string => Boolean(item && allowedCitationIds.has(item)))
    : [];
  const seedCitationIds = seed.citationIds.filter((item) => allowedCitationIds.has(item));

  return SlideContentSchema.parse({
    slideId: seed.slideId,
    title,
    bullets,
    chartSuggestion,
    speakerNotes,
    citationIds: dedupe(candidateCitationIds.length ? candidateCitationIds : seedCitationIds)
  });
}

function normalizeBullets(candidateBullets: string[], seedBullets: string[]): string[] {
  if (!candidateBullets.length) return dedupe(seedBullets).slice(0, 4);
  const bullets = dedupe(candidateBullets);
  for (const fallback of seedBullets) {
    if (bullets.length >= 2) break;
    if (!bullets.includes(fallback)) bullets.push(fallback);
  }
  const normalized = bullets.length ? bullets : seedBullets;
  return dedupe(normalized).slice(0, 4);
}

function cleanBullet(value: unknown): string | undefined {
  const clean = cleanText(value, 42)?.replace(/^(?:[-*•]|[0-9]+[.、])\s*/u, "").trim();
  return clean || undefined;
}

function cleanText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const clean = normalizeMixedLanguageTerms(value.replace(/\s+/g, " ").trim());
  if (!clean) return undefined;
  return clean.length > maxLength ? clean.slice(0, maxLength) : clean;
}

const SPACED_TERMS = ["gpt-image-2", "Markdown", "AGCPPT", "image2", "PPTX", "Word", "PDF", "TXT", "PPT"];

function normalizeMixedLanguageTerms(value: string): string {
  let result = value;
  for (const term of SPACED_TERMS) {
    const escaped = escapeRegExp(term);
    result = result
      .replace(new RegExp(`([\\u4e00-\\u9fff])(${escaped})(?=[\\u4e00-\\u9fff])`, "gi"), "$1 $2 ")
      .replace(new RegExp(`([\\u4e00-\\u9fff])(${escaped})(?=$|[\\s、，。；：:,.])`, "gi"), "$1 $2")
      .replace(new RegExp(`(^|[\\s、，。；：:,.])(${escaped})([\\u4e00-\\u9fff])`, "gi"), "$1$2 $3");
  }
  return result
    .replace(/\s+([、，。；：:,.])/g, "$1")
    .replace(/([（(])\s+/g, "$1")
    .replace(/\s+([）)])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function asCleanString(value: unknown): string | undefined {
  return cleanText(value, 120);
}

function dedupe(items: string[]): string[] {
  return [...new Set(items.map((item) => item.trim()).filter(Boolean))];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractResponseText(response: OpenAI.Responses.Response): string {
  const output = response.output as Array<{ content?: Array<{ text?: string }> }>;
  return output
    .flatMap((item) => item.content ?? [])
    .map((content) => content.text ?? "")
    .filter(Boolean)
    .join("\n");
}
