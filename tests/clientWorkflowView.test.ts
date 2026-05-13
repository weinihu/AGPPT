import { describe, expect, it } from "vitest";
import { createInitialWorkflowRun } from "../src/shared/workflowSchema";
import { getImageAssetSummary, getWorkflowDeck, getWorkflowGenerationStages, getWorkflowStageCards } from "../src/client/workflowView";

describe("client workflow view helpers", () => {
  it("maps all workflow stages to visible cards", () => {
    const run = createInitialWorkflowRun({
      inputName: "demo.md",
      slideCount: 5,
      style: "product"
    });

    const cards = getWorkflowStageCards(run);

    expect(cards).toHaveLength(17);
    expect(cards[0].title).toBe("文件上传与解析");
    expect(cards.at(-1)?.title).toBe("下载交付");
  });

  it("extracts the generated deck and image status summary", () => {
    const run = createInitialWorkflowRun({
      inputName: "demo.md",
      slideCount: 5,
      style: "product"
    });
    run.artifacts.generatedAssets = [
      { id: "a1", slideId: "s1", layerId: "image", status: "generated", url: "data:image/png;base64,AA" },
      { id: "a2", slideId: "s2", layerId: "image", status: "error", error: "timeout" }
    ];

    expect(getWorkflowDeck(run)).toBeNull();
    expect(getImageAssetSummary(run)).toEqual({
      total: 2,
      generated: 1,
      error: 1,
      skipped: 0
    });
  });

  it("turns workflow stage statuses into visible generation states", () => {
    const run = createInitialWorkflowRun({
      inputName: "demo.md",
      slideCount: 5,
      style: "product"
    });
    run.stages[0].status = "completed";
    run.stages[1].status = "running";
    run.stages[2].status = "failed";
    run.stages[2].summary = "解析后的主题不足";

    const stages = getWorkflowGenerationStages(run);

    expect(stages).toHaveLength(17);
    expect(stages[0]).toMatchObject({ title: "文件上传与解析", state: "done" });
    expect(stages[1]).toMatchObject({ title: "长文清洗与分块", state: "running" });
    expect(stages[2]).toMatchObject({ title: "主题与核心观点提炼", state: "error", detail: "解析后的主题不足" });
  });
});
