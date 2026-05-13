import { describe, expect, it } from "vitest";
import { runWorkflow } from "../src/server/workflow/orchestrator";

describe("workflow orchestrator", () => {
  it("runs the structured workflow and preserves non-fake image generation status", async () => {
    const events: string[] = [];
    const run = await runWorkflow(
      {
        text: "# AGCPPT 产品方案\n\n上传资料后需要解析、分块、研究、生成大纲、规划每页图层，并导出可编辑 PPTX。",
        fileName: "input.md",
        kind: "markdown",
        options: {
          slideCount: 5,
          style: "product",
          generateImages: true
        }
      },
      {
        onEvent: (event) => events.push(event.type),
        researchProvider: async () => ({
          status: "completed",
          query: "AGCPPT PPT automation",
          citations: [
            {
              id: "citation_1",
              title: "AI presentation workflow",
              url: "https://example.com/ai-ppt",
              source: "Example",
              summary: "AI PPT tools should keep generated slides editable.",
              usablePoint: "Editable output is a core differentiator."
            }
          ],
          notes: ["测试研究资料"]
        }),
        imageProvider: async ({ prompt }) => ({
          status: "error",
          error: `image unavailable for ${prompt.slice(0, 12)}`
        })
      }
    );

    expect(run.status).toBe("completed");
    expect(run.stages).toHaveLength(17);
    expect(events).toContain("stage.started");
    expect(events).toContain("stage.completed");
    expect(run.artifacts.sourceDocument?.fileName).toBe("input.md");
    expect(run.artifacts.contentChunks?.length).toBeGreaterThan(0);
    expect(run.artifacts.contentBrief?.coreClaims.length).toBeGreaterThan(0);
    expect(run.artifacts.researchPack?.citations).toHaveLength(1);
    expect(run.artifacts.deckOutline?.slides).toHaveLength(5);
    expect(run.artifacts.storyboards).toHaveLength(5);
    expect(run.artifacts.slideContents).toHaveLength(5);
    expect(run.artifacts.designSystem?.name).toBeTruthy();
    expect(run.artifacts.slideLayerPlans).toHaveLength(5);
    expect(run.artifacts.imagePrompts?.every((item) => item.prompt.includes("no full slide screenshot"))).toBe(true);
    expect(run.artifacts.generatedAssets?.every((asset) => asset.status === "error")).toBe(true);
    expect(run.artifacts.deckSpec?.slides).toHaveLength(5);
    expect(run.artifacts.logicReview?.issues.length).toBeGreaterThanOrEqual(0);
    expect(run.artifacts.visualReview?.issues.length).toBeGreaterThanOrEqual(0);
    expect(run.artifacts.repairPatches).toBeDefined();
    expect(run.artifacts.exportResult?.status).toBe("ready");
  });

  it("keeps failed research and skipped image generation visible while still exporting editable PPTX", async () => {
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\n正式汇报需要把资料拆成可编辑图层，并在研究失败时显示失败状态。",
        fileName: "research-failed.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "executive",
          generateImages: false
        }
      },
      {
        researchProvider: async (query) => ({
          status: "failed",
          query,
          citations: [],
          notes: [],
          error: "network blocked in test"
        })
      }
    );

    const researchStage = run.stages.find((stage) => stage.id === "research-domain");
    const imageStage = run.stages.find((stage) => stage.id === "generate-image-assets");

    expect(run.status).toBe("completed");
    expect(researchStage?.status).toBe("failed");
    expect(researchStage?.error).toContain("network blocked");
    expect(imageStage?.status).toBe("warning");
    expect(run.artifacts.researchPack?.status).toBe("failed");
    expect(run.artifacts.generatedAssets?.every((asset) => asset.status === "skipped")).toBe(true);
    expect(run.artifacts.deckSpec?.slides).toHaveLength(3);
    expect(run.artifacts.exportResult?.status).toBe("ready");
  });

  it("applies optional GPT refinement through the orchestrator without losing editable output", async () => {
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\n调用 GPT 时只能优化可编辑 deck，不能把页面烘焙成图片。",
        fileName: "refine.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "product",
          generateImages: false,
          refineWithOpenAI: true
        }
      },
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [],
          notes: []
        }),
        deckRefiner: async ({ seedDeck }) => ({
          ...seedDeck,
          title: "GPT 优化后的 AGCPPT",
          slides: seedDeck.slides.map((slide) => ({
            ...slide,
            title: `${slide.title} · refined`
          }))
        })
      }
    );

    const composeStage = run.stages.find((stage) => stage.id === "compose-pptx");

    expect(composeStage?.status).toBe("completed");
    expect(run.artifacts.deckSpec?.title).toBe("GPT 优化后的 AGCPPT");
    expect(run.artifacts.deckSpec?.slides[0].title).toContain("refined");
    expect(run.artifacts.exportResult?.status).toBe("ready");
  });

  it("keeps the local editable deck when optional GPT refinement fails", async () => {
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\nGPT 上游失败时不能卡死整个流程。",
        fileName: "refine-failed.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "product",
          generateImages: false,
          refineWithOpenAI: true
        }
      },
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [],
          notes: []
        }),
        deckRefiner: async () => {
          throw new Error("OpenAI timeout in test");
        }
      }
    );

    const composeStage = run.stages.find((stage) => stage.id === "compose-pptx");

    expect(run.status).toBe("completed");
    expect(composeStage?.status).toBe("warning");
    expect(composeStage?.error).toContain("OpenAI timeout");
    expect(run.artifacts.deckSpec?.slides).toHaveLength(3);
    expect(run.artifacts.exportResult?.status).toBe("ready");
  });
});
