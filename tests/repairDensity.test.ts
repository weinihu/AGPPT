import { describe, expect, it } from "vitest";
import { repairIssues } from "../src/server/stages/repairIssues";
import { LogicReview, SlideContent, SlideLayerPlan, VisualReview } from "../src/shared/workflowSchema";

describe("repair density issues", () => {
  it("reduces only the affected slide when visual review flags high layer density", () => {
    const slideContents: SlideContent[] = [baseContent("slide_1"), baseContent("slide_2")];
    const densePlan = baseLayerPlan("slide_1");
    for (let index = 0; index < 16; index += 1) {
      densePlan.layers.push({
        id: `decor-${index}`,
        name: `Decor ${index}`,
        type: "shape",
        x: 0.05 + index * 0.01,
        y: 0.08 + index * 0.01,
        w: 0.08,
        h: 0.04,
        zIndex: 20 + index,
        content: "#DDE7F2",
        editable: true,
        editHint: "Decorative support shape"
      });
    }
    const normalPlan = baseLayerPlan("slide_2");
    const logicReview: LogicReview = { status: "pass", issues: [] };
    const visualReview: VisualReview = {
      status: "warning",
      issues: [
        {
          id: "visual_density_slide_1",
          severity: "warning",
          slideId: "slide_1",
          message: "Page has too many layers.",
          suggestion: "Remove decorative support layers."
        }
      ]
    };

    const result = repairIssues({
      logicReview,
      visualReview,
      slideContents,
      slideLayerPlans: [densePlan, normalPlan]
    });

    expect(result.patches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "repair_1",
          status: "applied",
          slideId: "slide_1"
        })
      ])
    );
    expect(result.slideLayerPlans[0].layers.length).toBeLessThan(densePlan.layers.length);
    expect(result.slideLayerPlans[0].layers.some((layer) => layer.id === "title")).toBe(true);
    expect(result.slideLayerPlans[0].layers.some((layer) => layer.id === "body")).toBe(true);
    expect(result.slideLayerPlans[1].layers).toHaveLength(normalPlan.layers.length);
  });
});

function baseContent(slideId: string): SlideContent {
  return {
    slideId,
    title: "Delivery quality",
    bullets: ["Keep the final deck editable", "Repair only affected slides"],
    chartSuggestion: "Use a simple evidence chart",
    speakerNotes: "Explain the quality gate.",
    citationIds: []
  };
}

function baseLayerPlan(slideId: string): SlideLayerPlan {
  return {
    slideId,
    title: "Delivery quality",
    backgroundColor: "#F7F8FA",
    layers: [
      {
        id: "background",
        name: "Background",
        type: "shape",
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        zIndex: 0,
        content: "#F7F8FA",
        editable: true,
        editHint: "Background"
      },
      {
        id: "title",
        name: "Title",
        type: "text",
        x: 0.1,
        y: 0.1,
        w: 0.55,
        h: 0.12,
        zIndex: 10,
        content: "Delivery quality",
        editable: true,
        editHint: "Editable title"
      },
      {
        id: "body",
        name: "Body",
        type: "text",
        x: 0.1,
        y: 0.28,
        w: 0.5,
        h: 0.24,
        zIndex: 11,
        content: "Keep the final deck editable",
        editable: true,
        editHint: "Editable body"
      },
      {
        id: "note",
        name: "Note",
        type: "note",
        x: 0.01,
        y: 0.01,
        w: 0.01,
        h: 0.01,
        zIndex: 12,
        content: "Speaker note",
        editable: false,
        editHint: "Speaker note"
      }
    ]
  };
}
