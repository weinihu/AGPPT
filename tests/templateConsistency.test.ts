import { describe, expect, it } from "vitest";
import { createDesignSystem } from "../src/server/stages/createDesignSystem";
import { createSlideVisualPrompts } from "../src/server/stages/createSlideVisualPrompts";
import { planSlideLayers } from "../src/server/stages/planSlideLayers";
import { reviewVisual } from "../src/server/stages/reviewVisual";
import type { SlideContent, SlideLayerPlan, SlideStoryboard, SlideVisualReference } from "../src/shared/workflowSchema";

const slideContents: SlideContent[] = [
  {
    slideId: "slide_1",
    title: "AGCPPT master template",
    bullets: ["Consistent title lockup", "No visible footer", "Consistent punctuation"],
    chartSuggestion: "Use a consistent master layout.",
    speakerNotes: "Explain the template system.",
    citationIds: []
  },
  {
    slideId: "slide_2",
    title: "AGCPPT quality gate",
    bullets: ["Review template drift", "Repair only problem pages"],
    chartSuggestion: "Use the same master layout.",
    speakerNotes: "Explain the review gate.",
    citationIds: []
  }
];

const storyboards: SlideStoryboard[] = slideContents.map((content) => ({
  slideId: content.slideId,
  goal: content.title,
  title: content.title,
  sequence: ["headline", "supporting points", "clean close"],
  keyMessage: content.bullets[0],
  visualExpression: "same AGCPPT master page, fixed top-left title system, no visible footer",
  speakerNoteDirection: "Keep the deck visually consistent."
}));

const visualReferences: SlideVisualReference[] = slideContents.map((content) => ({
  id: `reference_${content.slideId}`,
  slideId: content.slideId,
  layerId: "visual-reference",
  status: "generated",
  url: `data:image/png;base64,${content.slideId.toUpperCase()}`,
  mimeType: "image/png"
}));

describe("template consistency guardrails", () => {
  it("adds explicit master template rules to every design system", () => {
    const designSystem = createDesignSystem("product");

    expect(designSystem.templateRules).toMatchObject({
      templateCode: expect.stringContaining("REPORT-MASTER"),
      brandMark: expect.stringContaining("Do not render any AGCPPT logo"),
      titleAnchor: expect.stringContaining("same"),
      footerFormat: expect.stringContaining("No visible footer")
    });
    expect(designSystem.templateRules.terminology).not.toContain("AGCPPT");
    expect(designSystem.templateRules.punctuation).toContain("consistent");
  });

  it("injects the same master template code into each full-page image2 prompt", () => {
    const designSystem = createDesignSystem("product");
    const prompts = createSlideVisualPrompts({ designSystem, storyboards, slideContents });

    expect(prompts).toHaveLength(2);
    expect(prompts.map((prompt) => prompt.prompt)).toSatisfy((promptTexts: string[]) =>
      promptTexts.every((text) => text.includes(designSystem.templateRules.templateCode))
    );
    expect(prompts[0].prompt).toContain(designSystem.templateRules.brandMark);
    expect(prompts[1].prompt).toContain("Do not render any visible footer");
    expect(prompts[0].prompt).toContain("PPT_MASTER_STYLE_LOCK");
    expect(prompts[0].prompt).toContain("template_id:");
    expect(prompts[0].prompt).toContain("title_anchor:");
    expect(prompts[0].prompt).toContain("palette_roles:");
    expect(prompts[0].prompt).toContain("footer_policy: no visible footer");
    expect(prompts[0].prompt).toContain("same footer policy");
    expect(prompts[0].prompt).not.toContain("same footer position");
    expect(prompts[0].negativePrompt).toContain("style drift");
    expect(prompts[0].negativePrompt).toContain("changed title anchor");
    expect(prompts[1].prompt).not.toContain("Footer:");
  });

  it("keeps page-visual anchors consistent when generated image2 pages drive the deck", () => {
    const designSystem = createDesignSystem("product");
    const plans = planSlideLayers({ designSystem, slideContents, storyboards, visualReferences });

    const anchors = plans.map((plan) => ({
      pageVisual: pickBox(plan, "page-visual"),
      speakerNote: pickBox(plan, "speaker-note")
    }));

    expect(anchors[0]).toEqual(anchors[1]);
    expect(plans.every((plan) => plan.layers.some((layer) => layer.id === "page-visual" && layer.zIndex === 0))).toBe(true);
    expect(plans.every((plan) => !plan.layers.some((layer) => layer.id === "title" || layer.id === "footer"))).toBe(true);
  });

  it("flags template drift and mixed punctuation on native fallback plans before PPTX composition", () => {
    const designSystem = createDesignSystem("product");
    const plans = planSlideLayers({ designSystem, slideContents, storyboards });
    const drifted = structuredClone(plans[1]) as SlideLayerPlan;
    const driftedTitle = drifted.layers.find((layer) => layer.id === "title");
    if (driftedTitle) driftedTitle.content = "\u8d28\u91cf: \u5ba1\u67e5";

    const review = reviewVisual({ layerPlans: [plans[0], drifted], designSystem });

    expect(review.status).toBe("warning");
    expect(review.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "visual_punctuation_slide_2_title", layerId: "title" })
      ])
    );
  });
});

function pickBox(plan: SlideLayerPlan, layerId: string) {
  const layer = plan.layers.find((item) => item.id === layerId);
  if (!layer) return null;
  return { x: layer.x, y: layer.y, w: layer.w, h: layer.h };
}
