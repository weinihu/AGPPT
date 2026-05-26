import { describe, expect, it } from "vitest";
import {
  createSkippedImageAsset,
  isFinalDeckRefinerEnabled,
  isLayerPlannerEnabled,
  readWorkflowImageConcurrency,
  readWorkflowImageRetries,
  resolveLocalImageAssetBudget,
  splitImagePromptsByBudget
} from "../src/server/workflow/performancePolicy";
import type { ImageLayerPrompt } from "../src/shared/workflowSchema";

describe("workflow performance policy", () => {
  it("does not run the final whole-deck GPT refiner unless explicitly enabled", () => {
    expect(isFinalDeckRefinerEnabled({})).toBe(false);
    expect(isFinalDeckRefinerEnabled({ OPENAI_ENABLE_FINAL_REFINER: "true" })).toBe(true);
    expect(isFinalDeckRefinerEnabled({ OPENAI_ENABLE_FINAL_REFINER: "1" })).toBe(true);
  });

  it("does not block delivery on remote GPT layer planning unless explicitly enabled", () => {
    expect(isLayerPlannerEnabled({})).toBe(false);
    expect(isLayerPlannerEnabled({ OPENAI_ENABLE_LAYER_PLANNER: "true" })).toBe(true);
  });

  it("defaults image retries to zero so slow gateways fail fast with visible status", () => {
    expect(readWorkflowImageRetries({})).toBe(0);
    expect(readWorkflowImageRetries({ OPENAI_IMAGE_RETRIES: "2" })).toBe(2);
  });

  it("uses a safer standard image concurrency by default while allowing explicit override", () => {
    expect(readWorkflowImageConcurrency({ env: {} })).toBe(3);
    expect(readWorkflowImageConcurrency({ generationMode: "full", env: {} })).toBe(4);
    expect(readWorkflowImageConcurrency({ env: { OPENAI_IMAGE_CONCURRENCY: "1" } })).toBe(1);
    expect(readWorkflowImageConcurrency({ env: { OPENAI_IMAGE_CONCURRENCY: "8" } })).toBe(6);
  });

  it("skips local image asset generation by default after full-page image2 delivery is enabled", () => {
    expect(resolveLocalImageAssetBudget({ promptCount: 3, slideCount: 3, env: {} })).toBe(0);
    expect(resolveLocalImageAssetBudget({ promptCount: 5, slideCount: 5, env: {} })).toBe(0);
    expect(resolveLocalImageAssetBudget({ promptCount: 8, slideCount: 10, env: {} })).toBe(0);
    expect(resolveLocalImageAssetBudget({ promptCount: 8, slideCount: 10, env: { OPENAI_LOCAL_IMAGE_ASSET_BUDGET: "2" } })).toBe(2);
  });

  it("keeps skipped over-budget image layers as retryable prompt-only assets", () => {
    const prompts = [basePrompt("slide_1"), basePrompt("slide_2"), basePrompt("slide_3"), basePrompt("slide_4")];
    const split = splitImagePromptsByBudget(prompts, 2);

    expect(split.scheduledPrompts.map((item) => item.slideId)).toEqual(["slide_1", "slide_2"]);
    expect(split.scheduledIndexes).toEqual([0, 1]);
    expect(split.skippedPrompts.map((item) => item.slideId)).toEqual(["slide_3", "slide_4"]);
    expect(createSkippedImageAsset(prompts[3])).toMatchObject({
      slideId: "slide_4",
      layerId: "visual",
      status: "skipped"
    });
  });
});

function basePrompt(slideId: string): ImageLayerPrompt {
  return {
    id: `prompt_${slideId}_visual`,
    slideId,
    layerId: "visual",
    prompt: "Create a clean local presentation illustration, no text, no watermark, no full slide screenshot",
    negativePrompt: "text, watermark, logo, full slide screenshot",
    style: "premium product UI illustration",
    aspectRatio: "4:3",
    alt: "local image asset",
    usage: "insert as an independent editable PPT image layer"
  };
}
