import { z } from "zod";
import { DeckSpec, DeckSpecSchema, GenerateDeckOptions, ImageLayer, TextLayer } from "../../shared/schema";
import { OpenAIConfig } from "./config";

type RefinementInput = {
  text: string;
  options?: Partial<GenerateDeckOptions>;
};

const SlideRefinementSchema = z.object({
  id: z.string().optional(),
  title: z.string().optional(),
  purpose: z.string().optional(),
  bullets: z.array(z.string()).optional(),
  visualPrompt: z.string().optional(),
  reviewNotes: z.array(z.string()).optional()
});

export const DeckRefinementSchema = z.object({
  title: z.string().optional(),
  sourceSummary: z.string().optional(),
  outline: z.array(z.string()).optional(),
  slides: z.array(SlideRefinementSchema).optional(),
  reviewChecklist: z.array(z.string()).optional()
});

export type DeckRefinement = z.infer<typeof DeckRefinementSchema>;

export function buildDeckRefinementRequest(input: RefinementInput, seedDeck: DeckSpec, config: OpenAIConfig) {
  return {
    model: config.model,
    reasoning: {
      effort: "low" as const
    },
    instructions: [
      "你是资深 PPT 内容策划和视觉导演。",
      "只输出一个 JSON 对象，不要 Markdown，不要解释。",
      "不要生成完整 PPTX，不要输出整页图片。",
      "只返回轻量补丁字段：title、sourceSummary、outline、slides、reviewChecklist。",
      "slides 每项只允许包含 id、title、purpose、bullets、visualPrompt、reviewNotes。",
      "visualPrompt 用于单独的局部图片素材，必须明确 no text / no watermark / no full slide screenshot。"
    ].join("\n"),
    input: JSON.stringify({
      options: input.options ?? {},
      currentDeck: compactDeck(seedDeck),
      sourceText: truncate(input.text, 12_000),
      outputExample: {
        title: "优化后的演示标题",
        sourceSummary: "100 字以内摘要",
        outline: ["第一页主题", "第二页主题"],
        slides: [
          {
            id: "slide_1",
            title: "页面标题",
            purpose: "本页目的",
            bullets: ["要点一", "要点二", "要点三"],
            visualPrompt: "clean editorial product illustration, no text, no watermark, no full slide screenshot",
            reviewNotes: ["逻辑一致", "风格统一"]
          }
        ],
        reviewChecklist: ["全篇逻辑一致", "素材不烘焙整页"]
      }
    }),
    max_output_tokens: 2400
  };
}

export function parseJsonObjectFromText(text: string): unknown {
  const clean = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(clean);
  } catch {
    const start = clean.indexOf("{");
    const end = clean.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(clean.slice(start, end + 1));
    }
    throw new Error("GPT 返回内容不是可解析的 JSON。");
  }
}

export function applyDeckRefinement(seedDeck: DeckSpec, rawRefinement: unknown): DeckSpec {
  const refinement = DeckRefinementSchema.parse(rawRefinement);
  const slidePatches = refinement.slides ?? [];
  const nextSlides = seedDeck.slides.map((slide, index) => {
    const patch = slidePatches.find((item) => item.id === slide.id) ?? slidePatches[index];
    if (!patch) return slide;

    const nextTitle = cleanText(patch.title) ?? slide.title;
    const nextPurpose = cleanText(patch.purpose) ?? slide.purpose;
    const nextVisualPrompt = cleanText(patch.visualPrompt) ?? slide.visualPrompt;
    const nextBullets = patch.bullets?.map((item) => cleanText(item)).filter((item): item is string => Boolean(item));

    return {
      ...slide,
      title: nextTitle,
      purpose: nextPurpose,
      visualPrompt: nextVisualPrompt,
      speakerNotes: patch.reviewNotes?.length ? `审查建议：${patch.reviewNotes.join("；")}` : slide.speakerNotes,
      layers: slide.layers.map((layer) => {
        if (layer.kind === "text" && layer.role === "title") {
          return {
            ...layer,
            text: nextTitle,
            layerPrompt: updateTextLayerPrompt(layer, nextTitle)
          };
        }
        if (layer.kind === "text" && layer.role === "body" && nextBullets?.length) {
          const bodyText = nextBullets.map((item) => `• ${item}`).join("\n");
          return {
            ...layer,
            text: bodyText,
            layerPrompt: updateTextLayerPrompt(layer, bodyText)
          };
        }
        if (layer.kind === "image") {
          return {
            ...layer,
            prompt: nextVisualPrompt,
            layerPrompt: updateImageLayerPrompt(layer, nextVisualPrompt)
          };
        }
        return layer;
      })
    };
  });

  return DeckSpecSchema.parse({
    ...seedDeck,
    title: cleanText(refinement.title) ?? seedDeck.title,
    sourceSummary: cleanText(refinement.sourceSummary) ?? seedDeck.sourceSummary,
    outline: refinement.outline?.map((item) => cleanText(item)).filter((item): item is string => Boolean(item)) ?? seedDeck.outline,
    slides: nextSlides,
    reviewChecklist: refinement.reviewChecklist?.length ? refinement.reviewChecklist : seedDeck.reviewChecklist
  });
}

function compactDeck(deck: DeckSpec) {
  return {
    title: deck.title,
    sourceSummary: deck.sourceSummary,
    outline: deck.outline,
    style: deck.style,
    theme: deck.theme.name,
    slides: deck.slides.map((slide) => ({
      id: slide.id,
      title: slide.title,
      purpose: slide.purpose,
      layout: slide.layout,
      body: slide.layers
        .filter((layer): layer is TextLayer => layer.kind === "text" && (layer.role === "title" || layer.role === "body"))
        .map((layer) => ({ role: layer.role, text: layer.text })),
      visualPrompt: slide.visualPrompt
    }))
  };
}

function updateTextLayerPrompt(layer: TextLayer, text: string): string {
  return `图层类型：文本。图层名称：${layer.name}。用途：保留为可编辑文字，内容为“${truncate(text, 42)}”。保持为独立可编辑图层。`;
}

function updateImageLayerPrompt(layer: ImageLayer, prompt: string): string {
  return `图层类型：图片素材。图层名称：${layer.name}。用途：根据 prompt 生成局部可替换素材，不要合并成整页图片。Prompt：${truncate(prompt, 96)}`;
}

function cleanText(value: string | undefined): string | undefined {
  const clean = value?.replace(/\s+/g, " ").trim();
  return clean || undefined;
}

function truncate(value: string, maxLength: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > maxLength ? `${clean.slice(0, maxLength - 1)}…` : clean;
}
