import { describe, expect, it } from "vitest";
import { retryImageAsset } from "../src/server/stages/retryImageAsset";
import { GeneratedAsset, ImageLayerPrompt } from "../src/shared/workflowSchema";

describe("retry image asset stage", () => {
  it("retries only the requested image layer and preserves other asset states", async () => {
    const prompts: ImageLayerPrompt[] = [
      basePrompt("slide_1", "visual"),
      basePrompt("slide_2", "visual")
    ];
    const assets: GeneratedAsset[] = [
      baseAsset("slide_1", "visual", "error"),
      baseAsset("slide_2", "visual", "skipped")
    ];

    const nextAssets = await retryImageAsset({
      prompts,
      assets,
      slideId: "slide_1",
      layerId: "visual",
      provider: async () => ({
        status: "generated",
        url: "data:image/png;base64,abc",
        mimeType: "image/png"
      })
    });

    expect(nextAssets.find((asset) => asset.slideId === "slide_1")?.status).toBe("generated");
    expect(nextAssets.find((asset) => asset.slideId === "slide_1")?.url).toBe("data:image/png;base64,abc");
    expect(nextAssets.find((asset) => asset.slideId === "slide_2")).toEqual(assets[1]);
  });

  it("throws a clear error when the requested image prompt does not exist", async () => {
    await expect(
      retryImageAsset({
        prompts: [basePrompt("slide_1", "visual")],
        assets: [],
        slideId: "slide_9",
        layerId: "visual",
        provider: async () => ({ status: "generated", url: "data:image/png;base64,abc" })
      })
    ).rejects.toThrow("找不到可重试的图片提示词");
  });
});

function basePrompt(slideId: string, layerId: string): ImageLayerPrompt {
  return {
    id: `prompt_${slideId}_${layerId}`,
    slideId,
    layerId,
    prompt: "clean modular illustration, no text, no watermark, no full slide screenshot",
    negativePrompt: "text, watermark, logo, full slide screenshot",
    style: "product",
    aspectRatio: "1:1",
    alt: "局部图片素材",
    usage: "作为独立图片层插入 PPTX"
  };
}

function baseAsset(slideId: string, layerId: string, status: GeneratedAsset["status"]): GeneratedAsset {
  return {
    id: `asset_${slideId}_${layerId}`,
    slideId,
    layerId,
    status,
    error: status === "error" ? "previous failure" : undefined
  };
}
