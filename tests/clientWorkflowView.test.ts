import { describe, expect, it } from "vitest";
import { createInitialWorkflowRun } from "../src/shared/workflowSchema";
import {
  getWorkflowArtifactProgress,
  getImageAssetSummary,
  getProgressiveDeckFocusIndex,
  getRetryableWorkflowStages,
  getWorkflowDeck,
  getWorkflowGenerationStages,
  getWorkflowStageCards
} from "../src/client/workflowView";

describe("client workflow view helpers", () => {
  it("maps all workflow stages to visible cards", () => {
    const run = createInitialWorkflowRun({
      inputName: "demo.md",
      slideCount: 5,
      style: "product"
    });

    const cards = getWorkflowStageCards(run);

    expect(cards).toHaveLength(24);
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

  it("focuses the newest slide when a progressive deck preview grows", () => {
    const run = createInitialWorkflowRun({
      inputName: "demo.md",
      slideCount: 5,
      style: "product"
    });
    run.artifacts.deckSpec = {
      id: "deck_demo",
      title: "Demo",
      sourceSummary: "Demo",
      audience: "Team",
      style: "product",
      language: "zh",
      outline: ["One", "Two"],
      theme: {
        name: "Demo",
        background: "#FFFFFF",
        surface: "#FFFFFF",
        primary: "#111111",
        accent: "#222222",
        text: "#111111",
        mutedText: "#666666"
      },
      slides: [
        {
          id: "slide_1",
          title: "One",
          purpose: "One",
          layout: "cover",
          backgroundColor: "#FFFFFF",
          visualPrompt: "Prompt",
          speakerNotes: "",
          layerGroups: [],
          layers: []
        },
        {
          id: "slide_2",
          title: "Two",
          purpose: "Two",
          layout: "summary",
          backgroundColor: "#FFFFFF",
          visualPrompt: "Prompt",
          speakerNotes: "",
          layerGroups: [],
          layers: []
        }
      ],
      reviewChecklist: []
    };

    expect(getProgressiveDeckFocusIndex(run, 0, "deckSpec")).toBe(1);
    expect(getProgressiveDeckFocusIndex(run, 0, "generatedAssets")).toBe(0);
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

    expect(stages).toHaveLength(24);
    expect(stages[0]).toMatchObject({ title: "文件上传与解析", state: "done" });
    expect(stages[1]).toMatchObject({ title: "长文清洗与分块", state: "running" });
    expect(stages[2]).toMatchObject({ title: "主题与核心观点提炼", state: "error", detail: "解析后的主题不足" });
  });

  it("exposes retryable stages while avoiding pending and currently running stages", () => {
    const run = createInitialWorkflowRun({
      inputName: "demo.md",
      slideCount: 5,
      style: "product"
    });
    run.stages[0].status = "completed";
    run.stages[1].status = "running";
    run.stages[2].status = "failed";
    run.stages[3].status = "warning";

    const retryable = getRetryableWorkflowStages(run);
    const retryableIds = retryable.map((stage) => stage.id);

    expect(retryableIds).toContain("parse-source");
    expect(retryableIds).toContain("build-brief");
    expect(retryableIds).toContain("research-domain");
    expect(retryableIds).not.toContain("chunk-content");
    expect(retryableIds).not.toContain("create-outline");
  });

  it("summarizes required structured artifacts in delivery order", () => {
    const run = createInitialWorkflowRun({
      inputName: "demo.md",
      slideCount: 5,
      style: "product"
    });
    run.artifacts.sourceDocument = {
      id: "source_demo",
      fileName: "demo.md",
      kind: "markdown",
      text: "# Demo",
      charCount: 6,
      lineCount: 1,
      summary: "已解析 demo.md"
    };
    run.artifacts.contentChunks = [
      {
        id: "chunk_1",
        title: "主题块",
        summary: "第一个内容块",
        text: "内容",
        startOffset: 0,
        endOffset: 2,
        importance: "high"
      }
    ];
    run.artifacts.researchPack = {
      status: "failed",
      query: "demo",
      citations: [],
      notes: [],
      error: "network blocked"
    };
    run.artifacts.exportResult = {
      status: "ready",
      fileName: "demo.pptx",
      mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      byteLength: 2048
    };

    const artifacts = getWorkflowArtifactProgress(run);

    expect(artifacts).toHaveLength(25);
    expect(artifacts[1]).toMatchObject({
      key: "SourceDocument",
      stageId: "parse-source",
      status: "ready",
      summary: "已解析 demo.md"
    });
    expect(artifacts[2]).toMatchObject({
      key: "ContentChunks",
      status: "ready",
      summary: "1 个主题块"
    });
    expect(artifacts.find((artifact) => artifact.key === "ResearchPack")).toMatchObject({
      status: "attention",
      summary: "failed，0 条引用"
    });
    expect(artifacts.find((artifact) => artifact.key === "SlideVisualPrompt")).toMatchObject({
      stageId: "create-slide-visual-prompts",
      status: "pending"
    });
    expect(artifacts.find((artifact) => artifact.key === "SlideContentPrompt")).toMatchObject({
      stageId: "generate-slide-content",
      status: "pending"
    });
    expect(artifacts.find((artifact) => artifact.key === "SlideVisualReference")).toMatchObject({
      stageId: "generate-slide-visual-references",
      status: "pending"
    });
    expect(artifacts.find((artifact) => artifact.key === "VisualReferenceReview")).toMatchObject({
      stageId: "review-visual-references",
      status: "pending"
    });
    expect(artifacts.at(-1)).toMatchObject({
      key: "ExportResult",
      status: "ready",
      summary: "ready，demo.pptx"
    });
    expect(artifacts.find((artifact) => artifact.key === "DesignSystem")?.status).toBe("pending");
  });
});
