import { DesignSystem, ImageLayerPrompt, ImageLayerPromptSchema, SlideLayerPlan } from "../../shared/workflowSchema";

export function createImagePrompts(layerPlans: SlideLayerPlan[], designSystem: DesignSystem): ImageLayerPrompt[] {
  return layerPlans.flatMap((slide) =>
    slide.layers
      .filter((layer) => layer.type === "image" && layer.id !== "page-visual" && layer.visible !== false)
      .filter((layer) => !isDirectImageLayer(layer.content))
      .map((layer) =>
        ImageLayerPromptSchema.parse({
          id: `prompt_${slide.slideId}_${layer.id}`,
          slideId: slide.slideId,
          layerId: layer.id,
          prompt: [
            `Create a clean local presentation illustration for "${slide.title}".`,
            `Visual intent: ${layer.content}.`,
            `Style: ${designSystem.imageStyle}.`,
            "no text, no watermark, no logo, no full slide screenshot"
          ].join(" "),
          negativePrompt: "text, watermark, logo, full slide screenshot, blurry, cluttered, distorted typography",
          style: designSystem.imageStyle,
          aspectRatio: "4:3",
          alt: `用于呈现“${slide.title}”的局部图片素材`,
          usage: "作为 PPT 页面的独立 image 图层，可替换，不承载正文文字。"
        })
      )
  );
}

function isDirectImageLayer(content: string): boolean {
  return /^data:image\/[a-z0-9.+-]+;base64,/i.test(content) || /^https?:\/\/\S+/i.test(content);
}
