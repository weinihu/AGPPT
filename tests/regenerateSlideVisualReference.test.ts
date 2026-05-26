import { describe, expect, it } from "vitest";
import { createInitialWorkflowRun } from "../src/shared/workflowSchema";
import { regenerateSlideVisualReference } from "../src/server/stages/regenerateSlideVisualReference";
import { createDesignSystem } from "../src/server/stages/createDesignSystem";

describe("single-slide visual regeneration", () => {
  it("regenerates only the requested slide image and recomposes the deck", async () => {
    const run = readyRun();
    let inspectedSlideIds: string[] = [];

    const updated = await regenerateSlideVisualReference({
      run,
      slideId: "slide_2",
      instruction: "把第二页改成更强的对比结构，标题更醒目。",
      imageProvider: async (prompt) => {
        expect(prompt.slideId).toBe("slide_2");
        expect(prompt.prompt).toContain("把第二页改成更强的对比结构");
        expect(prompt.prompt).not.toContain("…");
        expect(prompt.prompt).not.toContain("...");
        return { status: "generated", url: "data:image/png;base64,NEW2", mimeType: "image/png" };
      },
      visualReferenceInspector: async (references) => {
        inspectedSlideIds = references.map((reference) => reference.slideId);
        return references;
      }
    });

    expect(inspectedSlideIds).toEqual(["slide_2"]);
    expect(updated.artifacts.slideVisualReferences?.find((item) => item.slideId === "slide_1")?.url).toBe("data:image/png;base64,OLD1");
    expect(updated.artifacts.slideVisualReferences?.find((item) => item.slideId === "slide_2")?.url).toBe("data:image/png;base64,NEW2");
    expect(updated.artifacts.slideVisualPrompts?.find((item) => item.slideId === "slide_2")?.id).toBe("visual_prompt_slide_2_revision");
    expect(updated.artifacts.deckSpec?.slides[1].layers.find((layer) => layer.kind === "image")?.assetUrl).toBe("data:image/png;base64,NEW2");
    expect(updated.artifacts.exportResult?.status).toBe("ready");
  });

  it("blocks recomposition when the regenerated page fails visual inspection", async () => {
    const run = readyRun();

    await expect(
      regenerateSlideVisualReference({
        run,
        slideId: "slide_2",
        instruction: "重新生成第二页，避免文字截断。",
        imageProvider: async () => ({ status: "generated", url: "data:image/png;base64,BAD2", mimeType: "image/png" }),
        visualReferenceInspector: async (references) =>
          references.map((reference) =>
            reference.slideId === "slide_2"
              ? {
                  ...reference,
                  qualityIssues: [
                    {
                      id: "empty_content_panel",
                      severity: "error" as const,
                      message: "Slide 2 contains empty content panels and cannot be delivered."
                    }
                  ]
                }
              : reference
          )
      })
    ).rejects.toThrow("visual quality inspection");

    expect(run.artifacts.slideVisualReferences?.find((item) => item.slideId === "slide_2")?.url).toBe("data:image/png;base64,OLD2");
    expect(run.artifacts.exportResult).toBeUndefined();
  });
});

function readyRun() {
  const run = createInitialWorkflowRun({ inputName: "demo.md", slideCount: 2, style: "product", options: { generateImages: true } });
  run.status = "completed";
  run.artifacts.deckOutline = {
    title: "Demo deck",
    audience: "Business users",
    thesis: "Explain demo",
    slides: [
      { slideId: "slide_1", section: "A", title: "First", purpose: "Show first", narrativeLink: "Start" },
      { slideId: "slide_2", section: "B", title: "Second", purpose: "Show second", narrativeLink: "Continue" }
    ]
  };
  run.artifacts.designSystem = createDesignSystem("product");
  run.artifacts.storyboards = [
    { slideId: "slide_1", goal: "First", title: "First", sequence: ["A"], keyMessage: "A", visualExpression: "Card layout", speakerNoteDirection: "Explain A" },
    { slideId: "slide_2", goal: "Second", title: "Second", sequence: ["B"], keyMessage: "B", visualExpression: "Timeline layout", speakerNoteDirection: "Explain B" }
  ];
  run.artifacts.slideContents = [
    { slideId: "slide_1", title: "First", bullets: ["A"], chartSuggestion: "None", speakerNotes: "A", citationIds: [] },
    { slideId: "slide_2", title: "Second", bullets: ["B"], chartSuggestion: "None", speakerNotes: "B", citationIds: [] }
  ];
  run.artifacts.slideVisualPrompts = [
    {
      id: "visual_prompt_slide_1",
      slideId: "slide_1",
      layerId: "visual-reference",
      prompt:
        "Create a complete 1920x1080 16:9 PPT page for slide one with readable text. Shared style contract: same title anchor, same footer, same divider language, same icon family, stable spacing. Positive examples: clean report slide with complete title and two concise bullets. Negative examples: no clipped text, no empty boxes, no watermark, no emoji icons.",
      negativePrompt: "watermark, fake text, clipped labels, no emoji icons, placeholder bars",
      style: "clean shared style contract with same icon family",
      aspectRatio: "16:9",
      alt: "Slide one",
      usage: "complete page"
    },
    {
      id: "visual_prompt_slide_2",
      slideId: "slide_2",
      layerId: "visual-reference",
      prompt:
        "Create a complete 1920x1080 16:9 PPT page for slide two with readable text. Shared style contract: same title anchor, same footer, same divider language, same icon family, stable spacing. Positive examples: clean report slide with complete title and two concise bullets. Negative examples: no clipped text, no empty boxes, no watermark, no emoji icons. Prior clipped prompt fragment wi…",
      negativePrompt: "watermark, fake text, clipped labels, no emoji icons, placeholder bars",
      style: "clean shared style contract with same icon family",
      aspectRatio: "16:9",
      alt: "Slide two",
      usage: "complete page"
    }
  ];
  run.artifacts.slideVisualReferences = [
    { id: "reference_slide_1", slideId: "slide_1", layerId: "visual-reference", status: "generated", url: "data:image/png;base64,OLD1", mimeType: "image/png" },
    { id: "reference_slide_2", slideId: "slide_2", layerId: "visual-reference", status: "generated", url: "data:image/png;base64,OLD2", mimeType: "image/png" }
  ];
  return run;
}
