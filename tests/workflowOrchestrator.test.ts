import { describe, expect, it } from "vitest";
import { continueWorkflowWithLayoutSelection, retryWorkflowFromStage, runWorkflow } from "../src/server/workflow/orchestrator";

describe("workflow orchestrator", () => {
  const onePixelPng =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";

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
        imageProvider: async ({ layerId, prompt }) =>
          layerId === "layout-overview"
            ? {
                status: "generated",
                url: `data:image/png;base64,${onePixelPng}`,
                mimeType: "image/png"
              }
            : {
                status: "error",
                error: `image unavailable for ${prompt.slice(0, 12)}`
              }
      }
    );

    expect(run.status).toBe("failed");
    expect(run.stages).toHaveLength(24);
    expect(events).toContain("stage.started");
    expect(events).toContain("stage.completed");
    expect(events).toContain("stage.failed");
    expect(run.artifacts.sourceDocument?.fileName).toBe("input.md");
    expect(run.artifacts.contentChunks?.length).toBeGreaterThan(0);
    expect(run.artifacts.contentBrief?.coreClaims.length).toBeGreaterThan(0);
    expect(run.artifacts.researchPack?.citations).toHaveLength(1);
    expect(run.artifacts.deckOutline?.slides).toHaveLength(5);
    expect(run.artifacts.storyboards).toHaveLength(5);
    expect(run.artifacts.slideContentPrompts).toHaveLength(5);
    expect(run.artifacts.slideContents).toHaveLength(5);
    expect(run.artifacts.designSystem?.name).toBeTruthy();
    expect(run.artifacts.slideVisualPrompts).toHaveLength(5);
    expect(run.artifacts.slideVisualReferences?.every((asset) => asset.layerId === "visual-reference")).toBe(true);
    expect(run.artifacts.slideVisualReferences?.every((asset) => asset.status === "error")).toBe(true);
    expect(run.stages.find((stage) => stage.id === "generate-slide-visual-references")?.status).toBe("failed");
    expect(run.stages.find((stage) => stage.id === "compose-pptx")?.status).toBe("pending");
    expect(run.artifacts.deckSpec).toBeUndefined();
    expect(run.artifacts.exportResult).toBeUndefined();
  });

  it("creates full-slide visual references before deriving editable layer plans", async () => {
    const providerCalls: Array<{ slideId: string; layerId: string; prompt: string }> = [];
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\nUse a full-page visual design reference before creating editable PPT layers.",
        fileName: "visual-reference.md",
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
        imageProvider: async ({ slideId, layerId, prompt }) => {
          providerCalls.push({ slideId, layerId, prompt });
          return {
            status: "generated",
            url: `data:image/png;base64,${onePixelPng}`,
            mimeType: "image/png"
          };
        }
      }
    );

    const visualReferenceStageIndex = run.stages.findIndex((stage) => stage.id === "generate-slide-visual-references");
    const layerPlanStageIndex = run.stages.findIndex((stage) => stage.id === "plan-slide-layers");

    expect(run.status).toBe("completed");
    expect(visualReferenceStageIndex).toBeGreaterThan(-1);
    expect(layerPlanStageIndex).toBeGreaterThan(visualReferenceStageIndex);
    expect(run.artifacts.slideVisualPrompts).toHaveLength(3);
    expect(run.artifacts.slideContentPrompts?.[0]?.reportPrompt).toContain("每页汇报内容提示词");
    expect(run.artifacts.slideVisualPrompts?.every((prompt) => prompt.layerId === "visual-reference")).toBe(true);
    expect(run.artifacts.slideVisualReferences?.every((asset) => asset.status === "generated")).toBe(true);
    expect(run.artifacts.visualReferenceReview?.status).toBe("pass");
    const visualReferenceCalls = providerCalls.filter((call) => call.layerId === "visual-reference");
    const layoutOverviewCalls = providerCalls.filter((call) => call.layerId === "layout-overview");
    expect(visualReferenceCalls).toHaveLength(3);
    expect(layoutOverviewCalls).toHaveLength(0);
    expect(run.artifacts.layoutStylePreviewAssets?.every((asset) => asset.url?.startsWith("data:image/svg+xml"))).toBe(true);
    expect(run.artifacts.slidePageBlueprints).toHaveLength(3);
    expect(run.artifacts.slidePageBlueprints?.every((blueprint) => blueprint.decompositionMode === "image-guided")).toBe(true);
    expect(run.artifacts.imagePrompts).toHaveLength(0);
    expect(run.artifacts.generatedAssets).toHaveLength(0);
    expect(run.artifacts.deckSpec?.slides.flatMap((slide) => slide.layers).filter((layer) => layer.kind === "image")).toHaveLength(3);
    expect(run.artifacts.slideLayerPlans?.every((plan) => plan.layers.some((layer) => layer.editHint.includes("complete page generated by image2")))).toBe(true);
  });

  it("creates six same-category layout candidates before final image2 page prompts", async () => {
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\n用户选择商务汇报后，系统应该先给出六套同类别下不同排版 UI 的全页预览方案。",
        fileName: "layout-candidates.md",
        options: {
          slideCount: 3,
          style: "executive",
          generateImages: false
        }
      },
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [
            {
              id: "citation_1",
              title: "AI presentation workflow",
              url: "https://example.com/ai-ppt",
              source: "Example",
              summary: "AI PPT systems need visual consistency and editable delivery.",
              usablePoint: "视觉风格一致性必须在合成前审查。"
            }
          ],
          notes: []
        })
      }
    );

    expect(run.artifacts.layoutStyleCandidates).toHaveLength(6);
    expect(run.artifacts.layoutStyleCandidates?.every((candidate) => candidate.reportCategory === "executive")).toBe(true);
    expect(run.artifacts.layoutStylePreviewPrompts).toHaveLength(6);
    expect(run.artifacts.layoutStylePreviewAssets).toHaveLength(6);
    expect(run.artifacts.layoutStylePreviewAssets?.every((asset) => asset.status === "skipped")).toBe(true);
    expect(run.artifacts.layoutStyleReview?.status).toBe("pass");
    expect(run.artifacts.slideVisualPrompts?.every((prompt) => prompt.prompt.includes("Selected layout/UI style candidate"))).toBe(true);
  });

  it("uses local style previews in standard mode before continuing with the selected layout style", async () => {
    const providerCalls: Array<{ slideId: string; layerId: string; prompt: string }> = [];
    const deps = {
      researchProvider: async (query: string) => ({
        status: "completed" as const,
        query,
        citations: [],
        notes: []
      }),
      imageProvider: async ({ slideId, layerId, prompt }: { slideId: string; layerId: string; prompt: string }) => {
        providerCalls.push({ slideId, layerId, prompt });
        return {
          status: "generated" as const,
          url: `data:image/png;base64,${onePixelPng}`,
          mimeType: "image/png"
        };
      }
    };

    const paused = await runWorkflow(
      {
        text: "# AGCPPT\n\nBefore generating final pages, show six distinct representative style previews and ask the user to choose one.",
        fileName: "layout-selection.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "product",
          generateImages: true,
          pauseForLayoutChoice: true,
          generationMode: "standard"
        }
      },
      deps
    );

    const selectedCandidate = paused.artifacts.layoutStyleCandidates?.[1];
    expect(paused.status).toBe("awaiting_selection");
    expect(paused.artifacts.layoutStylePreviewPrompts).toHaveLength(6);
    expect(paused.artifacts.layoutStylePreviewAssets).toHaveLength(6);
    expect(paused.artifacts.layoutStylePreviewAssets?.every((asset) => asset.status === "generated")).toBe(true);
    expect(paused.artifacts.layoutStylePreviewAssets?.every((asset) => asset.url?.startsWith("data:image/svg+xml"))).toBe(true);
    expect(paused.artifacts.slideVisualPrompts).toBeUndefined();
    expect(paused.artifacts.deckSpec).toBeUndefined();
    expect(providerCalls.filter((call) => call.layerId === "layout-overview")).toHaveLength(0);

    const completed = await continueWorkflowWithLayoutSelection(paused, selectedCandidate!.id, deps);

    expect(completed.status).toBe("completed");
    expect(completed.options.selectedLayoutStyleCandidateId).toBe(selectedCandidate?.id);
    expect(completed.artifacts.layoutStyleReview?.selectedCandidateId).toBe(selectedCandidate?.id);
    expect(completed.artifacts.slideVisualPrompts?.every((prompt) => prompt.prompt.includes(selectedCandidate!.name))).toBe(true);
    expect(completed.artifacts.deckSpec?.slides).toHaveLength(3);
  });

  it("generates six image2 style previews only in full quality mode", async () => {
    const providerCalls: Array<{ slideId: string; layerId: string; prompt: string }> = [];
    const paused = await runWorkflow(
      {
        text: "# AGCPPT\n\nFull quality mode may spend image2 calls on style previews before selection.",
        fileName: "layout-selection-full.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "product",
          generateImages: true,
          pauseForLayoutChoice: true,
          generationMode: "full"
        }
      },
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [],
          notes: []
        }),
        imageProvider: async ({ slideId, layerId, prompt }) => {
          providerCalls.push({ slideId, layerId, prompt });
          return {
            status: "generated",
            url: `data:image/png;base64,${onePixelPng}`,
            mimeType: "image/png"
          };
        }
      }
    );

    expect(paused.status).toBe("awaiting_selection");
    expect(paused.artifacts.layoutStylePreviewAssets).toHaveLength(6);
    expect(providerCalls.filter((call) => call.layerId === "layout-overview")).toHaveLength(6);
  });

  it("treats fast mode as a no-image draft even if the client leaves image generation enabled", async () => {
    const providerCalls: Array<{ slideId: string; layerId: string }> = [];
    const run = await runWorkflow(
      {
        text: "# 快速草稿\n\nFast mode should avoid expensive image2 calls and still return a PPTX draft.",
        fileName: "fast-mode.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "product",
          generateImages: true,
          generationMode: "fast"
        }
      },
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [],
          notes: []
        }),
        imageProvider: async ({ slideId, layerId }) => {
          providerCalls.push({ slideId, layerId });
          return {
            status: "generated",
            url: `data:image/png;base64,${onePixelPng}`,
            mimeType: "image/png"
          };
        }
      }
    );

    expect(run.status).toBe("completed");
    expect(run.options.generationMode).toBe("fast");
    expect(run.options.generateImages).toBe(false);
    expect(providerCalls).toHaveLength(0);
    expect(run.artifacts.exportResult?.status).toBe("ready");
  });

  it("lets the orchestrator use a GPT layer planner after image2 visual references are generated", async () => {
    const plannerCalls: string[] = [];
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\nGenerate a visual reference first, then derive editable PPT layers.",
        fileName: "gpt-layer-planner.md",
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
        imageProvider: async ({ slideId }) => ({
          status: "generated",
          url: `data:image/png;base64,${onePixelPng}`,
          mimeType: "image/png"
        }),
        layerPlanner: async ({ seedLayerPlans, visualReferences }) => {
          plannerCalls.push(...(visualReferences ?? []).map((reference) => `${reference.slideId}:${reference.status}`));
          return seedLayerPlans.map((plan) => ({
            ...plan,
            layers: plan.layers.map((layer) =>
              layer.id === "page-visual"
                ? {
                    ...layer,
                    content: "GPT-5.5 根据整页视觉参考确认的标题层",
                    editHint: "由 GPT-5.5 参考 image2 整页视觉图后确认，仍是 PPT 原生可编辑文本层。"
                  }
                : layer
            )
          }));
        }
      }
    );

    expect(run.status).toBe("completed");
    expect(plannerCalls.length).toBeGreaterThan(0);
    expect(plannerCalls.every((item) => item.endsWith(":generated"))).toBe(true);
    expect(run.artifacts.slideLayerPlans?.[0]?.layers.some((layer) => layer.editHint.includes("GPT-5.5"))).toBe(true);
  });

  it("does not call the GPT layer planner when image2 visual references are not generated", async () => {
    let plannerCalled = false;
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\nContent planning can use GPT, but visual-reference layer planning must wait for generated image2 references.",
        fileName: "no-visual-reference-layer-planner.md",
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
        slideContentGenerator: async ({ seedContents }) => seedContents,
        deckRefiner: async ({ seedDeck }) => seedDeck,
        layerPlanner: async () => {
          plannerCalled = true;
          throw new Error("layer planner should not run without generated visual references");
        }
      }
    );

    expect(run.status).toBe("completed");
    expect(plannerCalled).toBe(false);
    expect(run.stages.find((stage) => stage.id === "plan-slide-layers")?.status).toBe("completed");
  });

  it("streams a growing editable preview deck as each slide layer plan is ready", async () => {
    const previewSlideCounts: number[] = [];
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\nUsers need to see each PPT page render as soon as that page is available.",
        fileName: "progressive-preview.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "product",
          generateImages: false
        }
      },
      {
        onEvent: (event) => {
          if (event.type === "artifact.updated" && event.artifactKey === "deckSpec") {
            previewSlideCounts.push(event.run?.artifacts.deckSpec?.slides.length ?? 0);
          }
        },
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [],
          notes: []
        })
      }
    );

    expect(run.status).toBe("completed");
    expect(previewSlideCounts).toEqual([1, 2, 3]);
    expect(run.artifacts.deckSpec?.slides).toHaveLength(3);
    expect(run.artifacts.exportResult?.status).toBe("ready");
  });

  it("uses generated full-page images as PPT page visuals before later layer splitting", async () => {
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\n图片只能作为局部素材层生成，然后插回 PPTX 的 image 图层，标题正文和形状仍然可编辑。",
        fileName: "image-assets.md",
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
        imageProvider: async ({ slideId, layerId }) => ({
          status: "generated",
          url: `data:image/png;base64,${onePixelPng}`,
          mimeType: "image/png"
        })
      }
    );

    const imageLayers = run.artifacts.deckSpec?.slides.flatMap((slide) => slide.layers.filter((layer) => layer.kind === "image")) ?? [];

    expect(run.status).toBe("completed");
    expect(run.artifacts.slidePageBlueprints?.every((blueprint) => blueprint.decompositionMode === "image-guided")).toBe(true);
    expect(run.artifacts.imagePrompts).toHaveLength(0);
    expect(run.artifacts.generatedAssets).toHaveLength(0);
    expect(imageLayers.length).toBe(3);
    expect(imageLayers.every((layer) => layer.id.endsWith("_page-visual"))).toBe(true);
    expect(imageLayers.every((layer) => layer.assetStatus === "generated")).toBe(true);
    expect(
      run.artifacts.deckSpec?.slides
        .flatMap((slide) => slide.layers)
        .filter((layer) => layer.kind === "text")
        .every((layer) => layer.opacity === 0)
    ).toBe(true);
    expect(run.artifacts.deckSpec?.slides.flatMap((slide) => slide.layers).some((layer) => layer.kind === "image")).toBe(true);
  });

  it("keeps source-only research fallback visible while still exporting editable PPTX", async () => {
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
    expect(researchStage?.status).toBe("completed");
    expect(researchStage?.summary).toContain("source-document evidence");
    expect(researchStage?.error).toBeUndefined();
    expect(imageStage?.status).toBe("completed");
    expect(run.artifacts.researchPack?.status).toBe("source-only");
    expect(run.artifacts.researchPack?.error).toContain("network blocked");
    expect(run.artifacts.researchPack?.citations[0]?.source).toBe("上传文档");
    expect(run.artifacts.generatedAssets?.every((asset) => asset.status === "skipped")).toBe(true);
    expect(run.artifacts.deckSpec?.slides).toHaveLength(3);
    expect(run.artifacts.exportResult?.status).toBe("ready");
  });

  it("skips the final whole-deck GPT refiner by default to reduce latency and cost", async () => {
    let refinerCalled = false;
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\nContent planning can use GPT, but the final whole-deck rewrite should not run by default.",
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
        deckRefiner: async ({ seedDeck }) => {
          refinerCalled = true;
          return seedDeck;
        }
      }
    );

    const composeStage = run.stages.find((stage) => stage.id === "compose-pptx");

    expect(composeStage?.status).toBe("completed");
    expect(refinerCalled).toBe(false);
    expect(run.artifacts.exportResult?.status).toBe("ready");
  });

  it("can opt into the final whole-deck GPT refiner for high quality mode", async () => {
    const previous = process.env.OPENAI_ENABLE_FINAL_REFINER;
    process.env.OPENAI_ENABLE_FINAL_REFINER = "true";
    try {
      const run = await runWorkflow(
        {
          text: "# AGCPPT\n\nHigh quality mode may run the final GPT refiner after editable PPTX composition.",
          fileName: "refine-opt-in.md",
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
            title: "GPT refined AGCPPT",
            slides: seedDeck.slides.map((slide) => ({
              ...slide,
              title: `${slide.title} refined`
            }))
          })
        }
      );

      expect(run.stages.find((stage) => stage.id === "compose-pptx")?.status).toBe("completed");
      expect(run.artifacts.deckSpec?.title).toBe("GPT refined AGCPPT");
      expect(run.artifacts.deckSpec?.slides[0].title).toContain("refined");
    } finally {
      if (previous === undefined) {
        delete process.env.OPENAI_ENABLE_FINAL_REFINER;
      } else {
        process.env.OPENAI_ENABLE_FINAL_REFINER = previous;
      }
    }
  });

  it("uses GPT slide content generation before layer planning when content optimization is enabled", async () => {
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\nGPT 内容生成代理应该先生成适合 PPT 展示的每页标题、要点、备注和引用，再进入图层规划。",
        fileName: "gpt-slide-content.md",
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
        slideContentGenerator: async ({ seedContents }) =>
          seedContents.map((content, index) => ({
            ...content,
            title: `GPT 内容页 ${index + 1}`,
            bullets: [`GPT 精炼要点 ${index + 1}`, "保留为 PPT 原生文本", "避免长段落堆砌"],
            speakerNotes: `GPT 备注 ${index + 1}`
          })),
        deckRefiner: async ({ seedDeck }) => seedDeck
      }
    );

    const titleLayers = run.artifacts.deckSpec?.slides.flatMap((slide) =>
      slide.layers.filter((layer) => layer.kind === "text" && layer.role === "title")
    );

    expect(run.status).toBe("completed");
    expect(run.artifacts.slideContents?.[0]?.title).toBe("GPT 内容页 1");
    expect(titleLayers?.some((layer) => layer.kind === "text" && layer.text === "GPT 内容页 1")).toBe(true);
    expect(run.stages.find((stage) => stage.id === "generate-slide-content")?.summary).toContain("GPT 内容策划");
  });

  it("keeps local slide content visible when GPT slide content generation times out", async () => {
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\n如果 GPT 内容生成失败，工作流不能卡死，必须保留本地可编辑内容并显示阶段警告。",
        fileName: "gpt-slide-content-failed.md",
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
        slideContentGenerator: async () => {
          throw new Error("OpenAI slide content timeout in test");
        },
        deckRefiner: async ({ seedDeck }) => seedDeck
      }
    );

    const contentStage = run.stages.find((stage) => stage.id === "generate-slide-content");

    expect(run.status).toBe("completed");
    expect(contentStage?.status).toBe("warning");
    expect(contentStage?.error).toContain("OpenAI slide content timeout");
    expect(run.artifacts.slideContents).toHaveLength(3);
    expect(run.artifacts.deckSpec?.slides).toHaveLength(3);
  });

  it("keeps the local editable deck when the opt-in final GPT refiner fails", async () => {
    const previous = process.env.OPENAI_ENABLE_FINAL_REFINER;
    process.env.OPENAI_ENABLE_FINAL_REFINER = "true";
    try {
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
    } finally {
      if (previous === undefined) {
        delete process.env.OPENAI_ENABLE_FINAL_REFINER;
      } else {
        process.env.OPENAI_ENABLE_FINAL_REFINER = previous;
      }
    }
  });

  it("keeps repair stage progress messages readable in the 17-stage workflow", async () => {
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\n局部修复阶段必须把修复数量、修复记录和重新审查状态清楚展示给用户，不能出现乱码占位。",
        fileName: "repair-message.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "product",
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

    const repairStage = run.stages.find((stage) => stage.id === "repair-issues");

    expect(repairStage?.status).toBe("completed");
    expect(repairStage?.summary).toContain("局部修复");
    expect(repairStage?.summary).not.toContain("?");
    expect(repairStage?.summary).not.toContain("????");
  });

  it("retries a source-only research stage and refreshes downstream artifacts without restarting the whole run", async () => {
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\n研究失败时要保留失败状态，但用户应该能从该阶段重新执行并刷新后续大纲、内容、图层和 PPTX。",
        fileName: "retry-research.md",
        kind: "markdown",
        options: {
          slideCount: 3,
          style: "product",
          generateImages: false
        }
      },
      {
        researchProvider: async (query) => ({
          status: "failed",
          query,
          citations: [],
          notes: [],
          error: "temporary search outage"
        })
      }
    );

    expect(run.stages.find((stage) => stage.id === "research-domain")?.status).toBe("completed");
    expect(run.artifacts.researchPack?.status).toBe("source-only");
    expect(run.artifacts.researchPack?.error).toContain("temporary search outage");

    const retried = await retryWorkflowFromStage(
      run,
      "research-domain",
      {
        researchProvider: async (query) => ({
          status: "completed",
          query,
          citations: [
            {
              id: "citation_retry_1",
              title: "Composable PPTX workflow",
              url: "https://example.com/composable-pptx",
              source: "Example",
              summary: "Editable layered PPTX output is more useful than baked slide screenshots.",
              usablePoint: "AGCPPT should preserve editable native layers and cite external references."
            }
          ],
          notes: ["retry succeeded"]
        })
      },
      { generateImages: false }
    );

    const researchStage = retried.stages.find((stage) => stage.id === "research-domain");
    const downstreamStage = retried.stages.find((stage) => stage.id === "download-delivery");

    expect(retried.status).toBe("completed");
    expect(researchStage?.status).toBe("completed");
    expect(retried.errors.some((error) => error.message.includes("temporary search outage"))).toBe(false);
    expect(retried.artifacts.researchPack?.status).toBe("completed");
    expect(retried.artifacts.researchPack?.citations[0]?.id).toBe("citation_retry_1");
    expect(retried.artifacts.deckOutline?.slides).toHaveLength(3);
    expect(retried.artifacts.slideLayerPlans).toHaveLength(3);
    expect(retried.artifacts.exportResult?.status).toBe("ready");
    expect(downstreamStage?.status).toBe("completed");
  });

  it("preserves full-page image generation intent when retrying the visual page stage without explicit options", async () => {
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\n图片生成失败后，用户重试图片阶段时应该继续按原始意图调用图片生成，而不是静默跳过。",
        fileName: "retry-images.md",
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
                url: `data:image/png;base64,${onePixelPng}`,
                mimeType: "image/png"
              }
            : {
                status: "error",
                error: "temporary image outage"
              }
      }
    );

    expect(run.artifacts.slideVisualReferences?.every((asset) => asset.status === "error")).toBe(true);

    const retried = await retryWorkflowFromStage(
      run,
      "generate-slide-visual-references",
      {
        imageProvider: async () => ({
          status: "generated",
          url: `data:image/png;base64,${onePixelPng}`,
          mimeType: "image/png"
        })
      }
    );

    expect(retried.status).toBe("completed");
    expect(retried.artifacts.slideVisualReferences?.every((asset) => asset.status === "generated")).toBe(true);
    expect(retried.artifacts.slidePageBlueprints?.every((blueprint) => blueprint.decompositionMode === "image-guided")).toBe(true);
    expect(retried.artifacts.imagePrompts).toHaveLength(0);
    expect(retried.artifacts.generatedAssets).toHaveLength(0);
    expect(retried.stages.find((stage) => stage.id === "generate-slide-visual-references")?.status).toBe("completed");
    expect(retried.artifacts.deckSpec?.slides.flatMap((slide) => slide.layers).filter((layer) => layer.kind === "image")).toHaveLength(3);
    expect(
      retried.artifacts.deckSpec?.slides
        .flatMap((slide) => slide.layers)
        .filter((layer) => layer.kind === "text")
        .every((layer) => layer.opacity === 0)
    ).toBe(true);
  });

  it("retries only failed full-page visual slides and preserves already generated pages", async () => {
    const retryCalls: string[] = [];
    const run = await runWorkflow(
      {
        text: "# RocketKV\n\nLong-context inference needs a concise technical report deck.",
        fileName: "partial-visuals.md",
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
        imageProvider: async ({ layerId, slideId }) =>
          layerId === "layout-overview" || slideId === "slide_1"
            ? {
                status: "generated",
                url: `data:image/png;base64,${onePixelPng}`,
                mimeType: "image/png"
              }
            : {
                status: "error",
                error: "temporary EOF"
              }
      }
    );

    expect(run.status).toBe("failed");
    expect(run.artifacts.slideVisualReferences?.map((asset) => asset.status)).toEqual(["generated", "error", "error"]);

    const retried = await retryWorkflowFromStage(
      run,
      "generate-slide-visual-references",
      {
        imageProvider: async ({ slideId }) => {
          retryCalls.push(slideId);
          return {
            status: "generated",
            url: `data:image/png;base64,${onePixelPng}`,
            mimeType: "image/png"
          };
        }
      }
    );

    expect(retryCalls).toEqual(["slide_2", "slide_3"]);
    expect(retried.status).toBe("completed");
    expect(retried.artifacts.slideVisualReferences?.every((asset) => asset.status === "generated")).toBe(true);
  });

  it("regenerates only slides whose full-page visual prompt changed after source image filtering changes", async () => {
    const retryCalls: string[] = [];
    const sourceImage = {
      id: "source_image_1",
      source: "pdf" as const,
      mimeType: "image/png",
      dataUrl: `data:image/png;base64,${onePixelPng}`,
      alt: "Document logo extracted from PDF page header",
      page: 1,
      byteLength: 12000
    };
    const run = await runWorkflow(
      {
        text: "# RocketKV\n\nLong-context inference needs a concise technical report deck.",
        fileName: "source-image-filter.md",
        kind: "markdown",
        sourceImages: [sourceImage],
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
        })
      }
    );

    run.artifacts.sourceDocument!.images = [];

    const retried = await retryWorkflowFromStage(
      run,
      "create-slide-visual-prompts",
      {
        imageProvider: async ({ slideId }) => {
          retryCalls.push(slideId);
          return {
            status: "generated",
            url: `data:image/png;base64,${onePixelPng}`,
            mimeType: "image/png"
          };
        }
      },
      {
        generateImages: true,
        style: "research"
      }
    );

    expect(retryCalls).toEqual(["slide_1"]);
    expect(retried.status).toBe("completed");
    expect(retried.artifacts.slideVisualReferences?.every((asset) => asset.status === "generated")).toBe(true);
  });

  it("preserves GPT content optimization intent when retrying content generation without explicit options", async () => {
    const run = await runWorkflow(
      {
        text: "# AGCPPT\n\nGPT 内容生成失败后，用户重试内容阶段时应该继续调用内容生成代理并刷新下游图层和 PPTX。",
        fileName: "retry-gpt-content.md",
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
        slideContentGenerator: async () => {
          throw new Error("temporary GPT content outage");
        },
        deckRefiner: async ({ seedDeck }) => seedDeck
      }
    );

    expect(run.stages.find((stage) => stage.id === "generate-slide-content")?.status).toBe("warning");

    const retried = await retryWorkflowFromStage(
      run,
      "generate-slide-content",
      {
        slideContentGenerator: async ({ seedContents }) =>
          seedContents.map((content, index) => ({
            ...content,
            title: `Retry GPT 内容页 ${index + 1}`,
            bullets: [`重试生成要点 ${index + 1}`, "继续保留 PPT 原生文本"],
            speakerNotes: `重试备注 ${index + 1}`
          })),
        deckRefiner: async ({ seedDeck }) => seedDeck
      }
    );

    const titleLayers = retried.artifacts.deckSpec?.slides.flatMap((slide) =>
      slide.layers.filter((layer) => layer.kind === "text" && layer.role === "title")
    );

    expect(retried.status).toBe("completed");
    expect(retried.artifacts.slideContents?.[0]?.title).toBe("Retry GPT 内容页 1");
    expect(titleLayers?.some((layer) => layer.kind === "text" && layer.text === "Retry GPT 内容页 1")).toBe(true);
    expect(retried.stages.find((stage) => stage.id === "generate-slide-content")?.summary).toContain("GPT 内容策划");
  });
});

function stageIndex(run: Awaited<ReturnType<typeof runWorkflow>>, stageId: string): number {
  return run.stages.findIndex((stage) => stage.id === stageId);
}
