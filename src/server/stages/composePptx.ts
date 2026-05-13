import { nanoid } from "nanoid";
import {
  DeckOutline,
  DesignSystem,
  ExportResult,
  ExportResultSchema,
  GeneratedAsset,
  ImageLayerPrompt,
  SlideLayerPlan
} from "../../shared/workflowSchema";
import { DeckSpec, DeckSpecSchema, Layer } from "../../shared/schema";
import { exportDeckToPptxBuffer } from "../pptx/exportDeck";

export async function composePptx(input: {
  outline: DeckOutline;
  designSystem: DesignSystem;
  layerPlans: SlideLayerPlan[];
  imagePrompts: ImageLayerPrompt[];
  generatedAssets: GeneratedAsset[];
  style: DeckSpec["style"];
}): Promise<{ deckSpec: DeckSpec; exportResult: ExportResult }> {
  const deckSpec = buildDeckSpec(input);
  const buffer = await exportDeckToPptxBuffer(deckSpec);
  return {
    deckSpec,
    exportResult: ExportResultSchema.parse({
      status: "ready",
      fileName: `${sanitizeFileName(deckSpec.title)}.pptx`,
      mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      byteLength: buffer.length
    })
  };
}

function buildDeckSpec(input: {
  outline: DeckOutline;
  designSystem: DesignSystem;
  layerPlans: SlideLayerPlan[];
  imagePrompts: ImageLayerPrompt[];
  generatedAssets: GeneratedAsset[];
  style: DeckSpec["style"];
}): DeckSpec {
  const slides = input.layerPlans.map((plan, index) => {
    const notes = plan.layers.find((layer) => layer.type === "note")?.content ?? "";
    const visibleLayers = plan.layers.filter((layer) => layer.type !== "note");
    return {
      id: plan.slideId,
      title: plan.title,
      purpose: input.outline.slides[index]?.purpose ?? plan.title,
      layout: index === 0 ? "cover" : index === input.layerPlans.length - 1 ? "summary" : "split",
      backgroundColor: plan.backgroundColor,
      visualPrompt:
        input.imagePrompts.find((prompt) => prompt.slideId === plan.slideId)?.prompt ??
        `clean local visual for ${plan.title}, no text, no watermark, no full slide screenshot`,
      speakerNotes: notes,
      layerGroups: [
        {
          id: `${plan.slideId}_layout`,
          name: "可编辑页面图层",
          purpose: "标题、正文、形状、图片和页脚全部保留为可编辑或可替换图层。",
          layerIds: visibleLayers.map((layer) => `${plan.slideId}_${layer.id}`)
        }
      ],
      layers: visibleLayers.map((layer) => toDeckLayer(plan.slideId, layer, input))
    };
  });

  return DeckSpecSchema.parse({
    id: `deck_${nanoid(8)}`,
    title: input.outline.title,
    sourceSummary: input.outline.thesis,
    audience: input.outline.audience,
    style: input.style,
    language: "zh",
    outline: input.outline.slides.map((slide) => slide.title),
    theme: {
      name: input.designSystem.name,
      background: input.designSystem.colors.background,
      surface: input.designSystem.colors.surface,
      primary: input.designSystem.colors.primary,
      accent: input.designSystem.colors.accent,
      text: input.designSystem.colors.text,
      mutedText: input.designSystem.colors.muted
    },
    slides,
    reviewChecklist: [
      "文本、形状和图片素材均保留为独立图层。",
      "图片素材不承载正文，不生成整页截图。",
      "PPTX 已通过原生对象合成，可继续编辑。"
    ]
  });
}

function toDeckLayer(
  slideId: string,
  layer: SlideLayerPlan["layers"][number],
  input: {
    designSystem: DesignSystem;
    imagePrompts: ImageLayerPrompt[];
    generatedAssets: GeneratedAsset[];
  }
): Layer {
  const base = {
    id: `${slideId}_${layer.id}`,
    name: layer.name,
    x: layer.x,
    y: layer.y,
    w: layer.w,
    h: layer.h,
    order: layer.zIndex,
    layerPrompt: layer.editHint,
    opacity: 1
  };

  if (layer.type === "shape") {
    return {
      ...base,
      kind: "shape",
      shape: layer.id === "accent" || layer.id === "caption-rule" ? "rect" : "roundRect",
      fill: isHexColor(layer.content) ? layer.content : input.designSystem.colors.surface
    };
  }

  if (layer.type === "image") {
    const prompt = input.imagePrompts.find((item) => item.slideId === slideId && item.layerId === layer.id);
    const asset = input.generatedAssets.find((item) => item.slideId === slideId && item.layerId === layer.id);
    return {
      ...base,
      kind: "image",
      prompt: prompt?.prompt ?? `${layer.content}, no text, no watermark, no full slide screenshot`,
      negativePrompt: prompt?.negativePrompt,
      alt: prompt?.alt ?? layer.name,
      assetUrl: asset?.status === "generated" ? asset.url : undefined,
      assetStatus: asset?.status === "generated" ? "generated" : asset?.status === "error" ? "error" : "prompt-only",
      fit: "cover"
    };
  }

  return {
    ...base,
    kind: "text",
    role: layer.type === "footer" ? "footer" : layer.id === "title" ? "title" : layer.id === "kicker" ? "kicker" : "body",
    text: layer.content,
    fontSize: layer.id === "title" ? input.designSystem.titleSize : input.designSystem.bodySize,
    fontFace: input.designSystem.fontFamily,
    color: layer.type === "footer" || layer.id === "caption" || layer.id === "kicker" ? input.designSystem.colors.muted : input.designSystem.colors.text,
    bold: layer.id === "title",
    align: "left",
    valign: "top"
  };
}

function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

function sanitizeFileName(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, "_").trim() || "AGCPPT";
}
