import { describe, expect, it } from "vitest";
import { runWorkflow } from "../src/server/workflow/orchestrator";

describe("workflow quality gates", () => {
  const onePixelPng =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";

  it("blocks PPTX delivery when full-page image2 generation fails in image mode", async () => {
    const run = await runWorkflow(
      {
        text: "# Demo\n\nThe final customer deck must use full-page image2 visuals before PPTX delivery.",
        fileName: "demo.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "product",
          generateImages: true
        }
      },
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [],
          notes: []
        }),
        imageProvider: async ({ layerId }) =>
          layerId === "layout-overview"
            ? {
                status: "generated",
                url: "data:image/png;base64,AA=="
              }
            : {
                status: "error",
                error: "image2 gateway unavailable"
              }
      }
    );

    expect(run.status).toBe("failed");
    expect(run.artifacts.slideVisualReferences?.every((asset) => asset.status === "error")).toBe(true);
    expect(run.artifacts.deckSpec).toBeUndefined();
    expect(run.artifacts.exportResult).toBeUndefined();
    expect(run.stages.find((stage) => stage.id === "generate-slide-visual-references")?.status).toBe("failed");
    expect(run.stages.find((stage) => stage.id === "compose-pptx")?.status).toBe("pending");
  });

  it("blocks PPTX delivery when generated full-page visuals fail readability inspection", async () => {
    const run = await runWorkflow(
      {
        text: "# RocketKV\n\nGenerate a technical report deck. Full-page slide images must be readable before PPTX delivery.",
        fileName: "visual-quality.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "research",
          generateImages: true
        }
      },
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [],
          notes: []
        }),
        imageProvider: async () => ({
          status: "generated",
          url: `data:image/png;base64,${onePixelPng}`,
          mimeType: "image/png"
        }),
        visualReferenceInspector: async (references) =>
          references.map((reference) =>
            reference.slideId === "slide_2"
              ? {
                  ...reference,
                  qualityIssues: [
                    {
                      id: "text_clipped",
                      severity: "error" as const,
                      message: "Slide 2 title is clipped and visible body text is not presentation-readable."
                    }
                  ]
                }
              : reference
          )
      }
    );

    expect(run.status).toBe("failed");
    expect(run.artifacts.visualReferenceReview?.status).toBe("fail");
    expect(run.artifacts.visualReferenceReview?.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "visual_reference_quality_text_clipped_slide_2",
          slideId: "slide_2",
          severity: "error"
        })
      ])
    );
    expect(run.stages.find((stage) => stage.id === "review-visual-references")?.status).toBe("failed");
    expect(run.stages.find((stage) => stage.id === "plan-slide-layers")?.status).toBe("pending");
    expect(run.artifacts.deckSpec).toBeUndefined();
    expect(run.artifacts.exportResult).toBeUndefined();
  });

  it("repairs failed full-page visuals before PPTX composition when regeneration passes review", async () => {
    let inspectionAttempts = 0;
    const visualGenerationCalls: string[] = [];
    const run = await runWorkflow(
      {
        text: "# RocketKV\n\nGenerate a technical report deck with readable page-level visuals.",
        fileName: "visual-repair.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "research",
          generateImages: true
        }
      },
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [],
          notes: []
        }),
        imageProvider: async ({ layerId, slideId }) => {
          if (layerId === "visual-reference") visualGenerationCalls.push(slideId);
          return {
            status: "generated",
            url: `data:image/png;base64,${onePixelPng}`,
            mimeType: "image/png"
          };
        },
        visualReferenceInspector: async (references) => {
          inspectionAttempts += 1;
          if (inspectionAttempts === 1) {
            return references.map((reference) =>
              reference.slideId === "slide_2"
                ? {
                    ...reference,
                    qualityIssues: [
                      {
                        id: "text_clipped",
                        severity: "error" as const,
                        message: "Slide 2 title is clipped and visible body text is not presentation-readable."
                      }
                    ]
                  }
                : reference
            );
          }
          return references.map((reference) => ({ ...reference, qualityIssues: [] }));
        }
      }
    );

    expect(run.status).toBe("completed");
    expect(inspectionAttempts).toBe(2);
    expect(visualGenerationCalls.filter((slideId) => slideId === "slide_2")).toHaveLength(2);
    expect(visualGenerationCalls.filter((slideId) => slideId === "slide_1")).toHaveLength(1);
    expect(visualGenerationCalls.filter((slideId) => slideId === "slide_3")).toHaveLength(1);
    expect(run.artifacts.visualReferenceReview?.status).toBe("pass");
    expect(run.stages.find((stage) => stage.id === "review-visual-references")?.status).toBe("completed");
    expect(run.artifacts.exportResult?.status).toBe("ready");
  });

  it("repairs warning-level full-page visual issues before PPTX composition", async () => {
    let inspectionAttempts = 0;
    const visualGenerationCalls: string[] = [];
    const run = await runWorkflow(
      {
        text: "# RocketKV\n\nGenerate a technical report deck with consistent page-level visuals.",
        fileName: "visual-warning-repair.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "research",
          generateImages: true
        }
      },
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [],
          notes: []
        }),
        imageProvider: async ({ layerId, slideId }) => {
          if (layerId === "visual-reference") visualGenerationCalls.push(slideId);
          return {
            status: "generated",
            url: `data:image/png;base64,${onePixelPng}`,
            mimeType: "image/png"
          };
        },
        visualReferenceInspector: async (references) => {
          inspectionAttempts += 1;
          if (inspectionAttempts === 1) {
            return references.map((reference) =>
              reference.slideId === "slide_2"
                ? {
                    ...reference,
                    qualityIssues: [
                      {
                        id: "style_drift",
                        severity: "warning" as const,
                        message: "Slide 2 uses a different decorative border and should be regenerated before delivery."
                      }
                    ]
                  }
                : reference
            );
          }
          return references.map((reference) => ({ ...reference, qualityIssues: [] }));
        }
      }
    );

    expect(run.status).toBe("completed");
    expect(inspectionAttempts).toBe(2);
    expect(visualGenerationCalls.filter((slideId) => slideId === "slide_2")).toHaveLength(2);
    expect(run.artifacts.visualReferenceReview?.status).toBe("pass");
    expect(run.stages.find((stage) => stage.id === "review-visual-references")?.status).toBe("completed");
  });

  it("skips layout preview image calls when a layout style candidate is already selected", async () => {
    const imageLayerCalls: string[] = [];
    const run = await runWorkflow(
      {
        text: "# RocketKV\n\nGenerate a concise technical report deck.",
        fileName: "selected-style.md",
        kind: "markdown",
        options: {
          slideCount: 2,
          style: "research",
          generateImages: true,
          selectedLayoutStyleCandidateId: "layout_dark-lab-contrast"
        }
      },
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [],
          notes: []
        }),
        imageProvider: async ({ layerId }) => {
          imageLayerCalls.push(layerId);
          return {
            status: "generated",
            url: `data:image/png;base64,${onePixelPng}`,
            mimeType: "image/png"
          };
        },
        visualReferenceInspector: async (references) => references
      }
    );

    expect(run.status).toBe("completed");
    expect(imageLayerCalls.filter((layerId) => layerId === "layout-overview")).toHaveLength(0);
    expect(imageLayerCalls.filter((layerId) => layerId === "visual-reference")).toHaveLength(2);
    expect(run.artifacts.layoutStyleReview?.selectedCandidateId).toBe("layout_dark-lab-contrast");
  });

  it("blocks image2 generation when slide titles are generic module labels", async () => {
    let finalPageImageCalls = 0;
    const run = await runWorkflow(
      {
        text: "# Demo\n\n用户上传资料后生成汇报内容。\n\n系统需要调用 image2 生成整页视觉。",
        fileName: "demo.md",
        kind: "markdown",
        options: {
          slideCount: 2,
          style: "product",
          refineWithOpenAI: true,
          generateImages: true
        }
      },
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [],
          notes: []
        }),
        slideContentGenerator: async ({ seedContents }) =>
          seedContents.map((content, index) => ({
            ...content,
            title: `内容模块 ${index + 1}`
          })),
        imageProvider: async ({ layerId }) => {
          if (layerId !== "layout-overview") finalPageImageCalls += 1;
          return {
            status: "generated",
            url: "data:image/png;base64,AA=="
          };
        }
      }
    );

    expect(run.status).toBe("failed");
    expect(finalPageImageCalls).toBe(0);
    expect(run.stages.find((stage) => stage.id === "create-slide-visual-prompts")?.status).toBe("failed");
    expect(run.stages.find((stage) => stage.id === "generate-slide-visual-references")?.status).toBe("pending");
    expect(run.artifacts.deckSpec).toBeUndefined();
  });

  it("recommends slide count from document content when page mode is auto", async () => {
    const run = await runWorkflow(
      {
        text: [
          "# Strategy Review",
          "## Context\nMarket and customer background.",
          "## Problem\nPain points and constraints.",
          "## Insight\nKey evidence and interpretation.",
          "## Solution\nRecommended direction.",
          "## Roadmap\nMilestones and owners.",
          "## Risks\nRisks and mitigations.",
          "## Next Steps\nDecision request."
        ].join("\n\n"),
        fileName: "strategy.md",
        kind: "markdown",
        options: {
          slideCount: 5,
          slideCountMode: "auto",
          style: "executive",
          generateImages: false
        }
      },
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [],
          notes: []
        })
      }
    );

    expect(run.status).toBe("completed");
    expect(run.artifacts.pageCountRecommendation).toMatchObject({
      chunkCount: 7,
      recommendedSlideCount: 8
    });
    expect(run.slideCount).toBe(8);
    expect(run.artifacts.deckOutline?.slides).toHaveLength(8);
  });
});
