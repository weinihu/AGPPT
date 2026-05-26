import { describe, expect, it } from "vitest";
import { generateImageAssets } from "../src/server/stages/generateImageAssets";
import { ImageLayerPrompt } from "../src/shared/workflowSchema";

describe("generate image assets stage", () => {
  it("reports per-layer generating and final states while preserving prompt order", async () => {
    const progress: string[] = [];
    const prompts = [basePrompt("slide_1"), basePrompt("slide_2"), basePrompt("slide_3")];

    const assets = await generateImageAssets(
      prompts,
      async (prompt) => ({
        status: "generated",
        url: `data:image/png;base64,${Buffer.from(prompt.slideId).toString("base64")}`,
        mimeType: "image/png"
      }),
      {
        concurrency: 2,
        onAssetProgress: (asset, index) => progress.push(`${index}:${asset.slideId}:${asset.status}`)
      }
    );

    expect(assets.map((asset) => asset.slideId)).toEqual(["slide_1", "slide_2", "slide_3"]);
    expect(assets.every((asset) => asset.status === "generated")).toBe(true);
    expect(progress).toContain("0:slide_1:generating");
    expect(progress).toContain("0:slide_1:generated");
    expect(progress).toContain("2:slide_3:generating");
    expect(progress).toContain("2:slide_3:generated");
  });

  it("retries transient image provider failures before marking an image layer as error", async () => {
    let attempts = 0;
    const assets = await generateImageAssets(
      [basePrompt("slide_1")],
      async () => {
        attempts += 1;
        if (attempts < 3) {
          return {
            status: "error",
            error: "500 unexpected EOF"
          };
        }
        return {
          status: "generated",
          url: `data:image/png;base64,${Buffer.from("ok").toString("base64")}`,
          mimeType: "image/png"
        };
      },
      {
        maxRetries: 2
      }
    );

    expect(attempts).toBe(3);
    expect(assets[0]).toMatchObject({
      status: "generated",
      slideId: "slide_1",
      layerId: "visual"
    });
  });

  it("keeps the final image error visible after retry budget is exhausted", async () => {
    let attempts = 0;
    const assets = await generateImageAssets(
      [basePrompt("slide_1")],
      async () => {
        attempts += 1;
        return {
          status: "error",
          error: `500 unexpected EOF attempt ${attempts}`
        };
      },
      {
        maxRetries: 1
      }
    );

    expect(attempts).toBe(2);
    expect(assets[0].status).toBe("error");
    expect(assets[0].error).toContain("attempt 2");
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
    alt: "局部图片素材",
    usage: "作为独立 image 图层插入 PPTX"
  };
}
