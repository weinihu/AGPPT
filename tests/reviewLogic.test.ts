import { describe, expect, it } from "vitest";
import { reviewLogic } from "../src/server/stages/reviewLogic";
import type { DeckOutline, ResearchPack, SlideContent } from "../src/shared/workflowSchema";

describe("logic review", () => {
  it("flags next-page wording on the final slide", () => {
    const slideContents: SlideContent[] = [
      {
        slideId: "slide_1",
        title: "Problem",
        bullets: ["Explain the problem"],
        chartSuggestion: "None",
        speakerNotes: "Open.",
        citationIds: []
      },
      {
        slideId: "slide_2",
        title: "Conclusion",
        bullets: ["Summarize the decision", "下一页看实验验证"],
        chartSuggestion: "None",
        speakerNotes: "把听众带到下一页。",
        citationIds: []
      }
    ];

    const review = reviewLogic({
      outline: outline(slideContents),
      slideContents,
      researchPack: researchPack()
    });

    expect(review.status).toBe("fail");
    expect(review.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "logic_final_slide_next_page",
          severity: "error",
          slideId: "slide_2"
        })
      ])
    );
  });
});

function outline(slideContents: SlideContent[]): DeckOutline {
  return {
    title: "Demo",
    audience: "Team",
    thesis: "Demo thesis",
    slides: slideContents.map((slide, index) => ({
      slideId: slide.slideId,
      section: "Main",
      title: slide.title,
      purpose: `Purpose ${index + 1}`,
      narrativeLink: "Next"
    }))
  };
}

function researchPack(): ResearchPack {
  return {
    status: "failed",
    query: "demo",
    citations: [],
    notes: []
  };
}
