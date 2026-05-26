import { describe, expect, it } from "vitest";
import { createOpenAIVisualReferenceInspector } from "../src/server/services/openaiVisualReferenceInspector";
import { SlideVisualPrompt, SlideVisualReference } from "../src/shared/workflowSchema";

describe("OpenAI visual reference inspector", () => {
  it("turns GPT visual inspection findings into slide-bound quality issues", async () => {
    const calls: Array<{ config: { baseURL?: string; model: string }; request: Record<string, unknown> }> = [];
    const inspector = createOpenAIVisualReferenceInspector({
      env: {
        OPENAI_API_KEY: "test-key",
        OPENAI_BASE_URL: "http://127.0.0.1:8317/v1",
        OPENAI_QUALITY_MODEL: "gpt-5.5",
        OPENAI_TIMEOUT_MS: "120000"
      },
      createClient: (config) => ({
        responses: {
          create: async (request) => {
            calls.push({ config, request });
            return {
              output_text: JSON.stringify({
                slides: [
                  {
                    slideId: "slide_2",
                    issues: [
                      {
                        id: "text_clipped",
                        severity: "error",
                        message: "Slide 2 title is clipped and cannot be read in the page image."
                      },
                      {
                        id: "placeholder_bars",
                        severity: "warning",
                        message: "A chart block still contains grey placeholder bars."
                      }
                    ]
                  }
                ]
              })
            };
          }
        }
      })
    });

    const inspected = await inspector(references(), { prompts: prompts(), run: minimalRun() });

    expect(calls).toHaveLength(1);
    expect(calls[0].config.baseURL).toBe("http://127.0.0.1:8317/v1");
    expect(calls[0].config.model).toBe("gpt-5.5");
    expect(JSON.stringify(calls[0].request)).toContain("no placeholder bars");
    expect(JSON.stringify(calls[0].request)).toContain("partial labels");
    expect(JSON.stringify(calls[0].request)).toContain("empty content panels");
    expect(JSON.stringify(calls[0].request)).toContain("large blank outlined containers");
    expect(JSON.stringify(calls[0].request)).toContain("decorative elements unrelated");
    expect(JSON.stringify(calls[0].request)).toContain("truncated Chinese phrases");
    expect(JSON.stringify(calls[0].request)).toContain("slide_2");
    expect(inspected[0].qualityIssues).toBeUndefined();
    expect(inspected[1].qualityIssues).toEqual([
      {
        id: "text_clipped",
        severity: "error",
        message: "Slide 2 title is clipped and cannot be read in the page image."
      },
      {
        id: "placeholder_bars",
        severity: "warning",
        message: "A chart block still contains grey placeholder bars."
      }
    ]);
  });

  it("inspects generated slide images in small batches so subtle page issues are not skipped", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const inspector = createOpenAIVisualReferenceInspector({
      env: {
        OPENAI_API_KEY: "test-key",
        OPENAI_BASE_URL: "http://127.0.0.1:8317/v1",
        OPENAI_QUALITY_MODEL: "gpt-5.5",
        OPENAI_TIMEOUT_MS: "120000"
      },
      createClient: () => ({
        responses: {
          create: async (request) => {
            calls.push(request);
            return {
              output_text: JSON.stringify({
                slides: []
              })
            };
          }
        }
      })
    });

    await inspector(references(7), { prompts: prompts(7), run: minimalRun() });

    expect(calls).toHaveLength(3);
    expect(JSON.stringify(calls[0])).toContain("slide_1");
    expect(JSON.stringify(calls[0])).toContain("slide_3");
    expect(JSON.stringify(calls[0])).not.toContain("slide_4");
    expect(JSON.stringify(calls[1])).toContain("slide_4");
    expect(JSON.stringify(calls[1])).toContain("slide_6");
    expect(JSON.stringify(calls[2])).toContain("slide_7");
  });

  it("uses an independent timeout signal for each visual inspection batch", async () => {
    const signals: Array<AbortSignal | undefined> = [];
    const inspector = createOpenAIVisualReferenceInspector({
      env: {
        OPENAI_API_KEY: "test-key",
        OPENAI_BASE_URL: "http://127.0.0.1:8317/v1",
        OPENAI_QUALITY_MODEL: "gpt-5.5",
        OPENAI_TIMEOUT_MS: "120000"
      },
      createClient: () => ({
        responses: {
          create: async (_request, options) => {
            signals.push(options?.signal);
            return {
              output_text: JSON.stringify({ slides: [] })
            };
          }
        }
      })
    });

    await inspector(references(7), { prompts: prompts(7), run: minimalRun() });

    expect(signals).toHaveLength(3);
    expect(new Set(signals).size).toBe(3);
  });

  it("returns the original references when no API key is configured", async () => {
    const original = references();
    const inspector = createOpenAIVisualReferenceInspector({
      env: {},
      createClient: () => {
        throw new Error("client should not be created");
      }
    });

    await expect(inspector(original, { prompts: prompts(), run: minimalRun() })).resolves.toBe(original);
  });
});

function references(count = 2): SlideVisualReference[] {
  return Array.from({ length: count }, (_, index) => {
    const slideNumber = index + 1;
    return {
      id: `reference_slide_${slideNumber}`,
      slideId: `slide_${slideNumber}`,
      layerId: "visual-reference",
      status: "generated",
      url: `data:image/png;base64,${Buffer.from(`slide-${slideNumber}`).toString("base64")}`,
      mimeType: "image/png"
    };
  });
}

function prompts(count = 2): SlideVisualPrompt[] {
  return Array.from({ length: count }, (_, index) => {
    const slideNumber = index + 1;
    return {
      id: `prompt_slide_${slideNumber}`,
      slideId: `slide_${slideNumber}`,
      layerId: "visual-reference",
      prompt: `Render complete report-ready slide ${slideNumber} with exact readable title and concise bullet points.`,
      negativePrompt: "watermark, fake text, clipped labels, placeholder bars",
      style: "warm editorial report style",
      aspectRatio: "16:9",
      alt: `slide ${slideNumber}`,
      usage: "Whole-page visual"
    };
  });
}

function minimalRun() {
  return {
    id: "run_test",
    title: "Test run",
    status: "running",
    inputName: "test.pdf",
    style: "research",
    options: {},
    stages: [],
    artifacts: {},
    events: [],
    createdAt: "2026-05-20T00:00:00.000Z",
    updatedAt: "2026-05-20T00:00:00.000Z"
  } as never;
}
