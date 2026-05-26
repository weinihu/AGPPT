import { describe, expect, it } from "vitest";
import {
  buildOpenAIImagePrompt,
  createOpenAIImageProvider,
  getImageModelCandidates,
  resolveImageSize
} from "../src/server/services/openaiImage";
import { ImageLayerPrompt } from "../src/shared/workflowSchema";

describe("OpenAI image provider", () => {
  it("calls the image API when a key is configured without requiring a hidden env switch", async () => {
    const calls: Array<{ config: { baseURL?: string; timeoutMs: number }; request: Record<string, unknown> }> = [];
    const provider = createOpenAIImageProvider({
      env: {
        OPENAI_API_KEY: "test-key",
        OPENAI_BASE_URL: "https://example.test/v1",
        OPENAI_IMAGE_MODEL: "gpt-image-2",
        OPENAI_IMAGE_TIMEOUT_MS: "150000"
      },
      createClient: (config) => ({
        images: {
          generate: async (request) => {
            calls.push({ config, request });
            return { data: [{ b64_json: "abc123" }] };
          }
        }
      })
    });

    const result = await provider(basePrompt({ aspectRatio: "4:3" }));

    expect(result).toEqual({
      status: "generated",
      url: "data:image/png;base64,abc123",
      mimeType: "image/png"
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].config.baseURL).toBe("https://example.test/v1");
    expect(calls[0].config.timeoutMs).toBe(150000);
    expect(calls[0].request.model).toBe("gpt-image-2");
    expect(calls[0].request.size).toBe("1536x1024");
    expect(calls[0].request.prompt).toContain("no full slide screenshot");
  });

  it("returns a clear error state instead of pretending the image is complete when the key is missing", async () => {
    const provider = createOpenAIImageProvider({
      env: {},
      createClient: () => {
        throw new Error("should not create client");
      }
    });

    const result = await provider(basePrompt());

    expect(result.status).toBe("error");
    expect(result.error).toContain("OPENAI_API_KEY");
  });

  it("uses the current GPT Image default model chain and only falls back on model errors", async () => {
    const requestedModels: unknown[] = [];
    const provider = createOpenAIImageProvider({
      env: {
        OPENAI_API_KEY: "test-key",
        OPENAI_BASE_URL: "https://example.test/v1",
        OPENAI_IMAGE_MODEL_FALLBACKS: "gpt-image-2,gpt-image-1"
      },
      createClient: () => ({
        images: {
          generate: async (request) => {
            requestedModels.push(request.model);
            if (request.model === "gpt-image-2") throw new Error("model not found");
            return { data: [{ url: "https://example.test/generated.png" }] };
          }
        }
      })
    });

    const result = await provider(basePrompt());

    expect(requestedModels).toEqual(["gpt-image-2", "gpt-image-1"]);
    expect(result.status).toBe("generated");
    expect(result.url).toBe("https://example.test/generated.png");
  });

  it("accepts common OpenAI-compatible gateway image response shapes", async () => {
    const onePixelPng =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";
    const provider = createOpenAIImageProvider({
      env: {
        OPENAI_API_KEY: "test-key",
        OPENAI_BASE_URL: "https://example.test/v1",
        OPENAI_IMAGE_MODEL: "gpt-image-2"
      },
      createClient: () => ({
        images: {
          generate: async () => ({
            data: [
              {
                image: onePixelPng
              }
            ]
          })
        }
      })
    });

    const result = await provider(basePrompt());

    expect(result.status).toBe("generated");
    expect(result.url).toContain("data:image/png;base64,");
  });

  it("parses JSON-string image responses returned by OpenAI-compatible gateways", async () => {
    const onePixelPng =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";
    const provider = createOpenAIImageProvider({
      env: {
        OPENAI_API_KEY: "test-key",
        OPENAI_BASE_URL: "https://example.test/v1",
        OPENAI_IMAGE_MODEL: "gpt-image-2"
      },
      createClient: () => ({
        images: {
          generate: async () => JSON.stringify({ created: 1, data: [{ b64_json: onePixelPng }] })
        }
      })
    });

    const result = await provider(basePrompt());

    expect(result.status).toBe("generated");
    expect(result.url).toContain(onePixelPng);
  });

  it("formats layer prompts and aspect ratios for local PPT image assets", () => {
    const prompt = buildOpenAIImagePrompt(basePrompt({ aspectRatio: "9:16" }));

    expect(getImageModelCandidates({})).toEqual(["gpt-image-2", "gpt-image-1.5", "gpt-image-1"]);
    expect(resolveImageSize("9:16")).toBe("1024x1536");
    expect(resolveImageSize("1:1")).toBe("1024x1024");
    expect(resolveImageSize("16:9")).toBe("2048x1152");
    expect(prompt).toContain("Do not create a full slide");
    expect(prompt).toContain("Do not render presentation text");
  });

  it("builds full-slide visual prompts that ask image2 to render readable slide text in the page image", () => {
    const prompt = buildOpenAIImagePrompt(
      basePrompt({
        layerId: "visual-reference",
        aspectRatio: "16:9",
        prompt:
          "Create a complete full-page 16:9 PPT visual image for a premium business presentation page. Render exact readable slide text inside the page image.",
        usage: "Whole-page image2 visual inserted into PPT as the complete slide page image layer."
      })
    );

    expect(prompt).toContain("complete full-page 16:9 PPT visual image");
    expect(prompt).toContain("Render exact readable slide text inside the page image");
    expect(prompt).toContain("Do not use placeholder text");
    expect(prompt).not.toContain("editable PPT objects above it");
    expect(prompt).not.toContain("Do not include readable presentation text");
    expect(prompt).not.toContain("Generate only a reusable local illustration asset");
    expect(prompt).not.toContain("Do not create a full slide");
  });

  it("builds layout overview prompts as full-deck overview boards instead of local illustration assets", () => {
    const prompt = buildOpenAIImagePrompt(
      basePrompt({
        slideId: "deck_overview",
        layerId: "layout-overview",
        aspectRatio: "16:9",
        prompt:
          "Generate one 1920x1080 representative PPT style preview image for user selection. Palette: charcoal, cyan and violet. Layout pattern: dark lab mechanism map.",
        usage: "Style candidate preview image shown before final deck generation."
      })
    );

    expect(prompt).toContain("full-deck 16:9 overview board");
    expect(prompt).toContain("choosing the overall PPT direction");
    expect(prompt).toContain("cover/key slide");
    expect(prompt).toContain("thumbnail sequence");
    expect(prompt).toContain("structurally different");
    expect(prompt).not.toContain("not a collage");
    expect(prompt).not.toContain("Generate only a reusable local illustration asset");
    expect(prompt).not.toContain("Do not create a full slide");
    expect(prompt).not.toContain("Do not render presentation text");
  });

  it("allows deployments to force a smaller image size for unstable gateways", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const provider = createOpenAIImageProvider({
      env: {
        OPENAI_API_KEY: "test-key",
        OPENAI_BASE_URL: "https://example.test/v1",
        OPENAI_IMAGE_MODEL: "gpt-image-2",
        OPENAI_IMAGE_SIZE: "1024x1024"
      },
      createClient: () => ({
        images: {
          generate: async (request) => {
            calls.push(request);
            return { data: [{ b64_json: "abc123" }] };
          }
        }
      })
    });

    await provider(basePrompt({ aspectRatio: "4:3" }));

    expect(calls[0].size).toBe("1024x1024");
  });

  it("requests a gateway-compatible 16:9 image and normalizes delivered slide pages to 1920x1080", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const onePixelPng =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";
    const provider = createOpenAIImageProvider({
      env: {
        OPENAI_API_KEY: "test-key",
        OPENAI_BASE_URL: "http://127.0.0.1:8317/v1",
        OPENAI_IMAGE_MODEL: "gpt-image-2",
        OPENAI_IMAGE_SIZE: "1920x1080"
      },
      createClient: () => ({
        images: {
          generate: async (request) => {
            calls.push(request);
            return { data: [{ b64_json: onePixelPng }] };
          }
        }
      })
    });

    const result = await provider(basePrompt({ layerId: "visual-reference", aspectRatio: "16:9" }));

    expect(calls[0].size).toBe("2048x1152");
    expect(result.status).toBe("generated");
    const imageBuffer = Buffer.from(result.url!.split(",", 2)[1], "base64");
    expect(imageBuffer.readUInt32BE(16)).toBe(1920);
    expect(imageBuffer.readUInt32BE(20)).toBe(1080);
  });
});

function basePrompt(overrides: Partial<ImageLayerPrompt> = {}): ImageLayerPrompt {
  return {
    id: "prompt_slide_1_visual",
    slideId: "slide_1",
    layerId: "visual",
    prompt: "Create a clean local presentation illustration for a composable PPT workflow, no text, no watermark, no full slide screenshot",
    negativePrompt: "text, watermark, logo, full slide screenshot, blurry, cluttered",
    style: "premium product UI illustration",
    aspectRatio: "4:3",
    alt: "局部图片素材",
    usage: "作为 PPT 页面的独立 image 图层，可替换，不承载正文文字。",
    ...overrides
  };
}
