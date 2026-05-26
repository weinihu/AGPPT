import { DeckOutline, LogicReview, LogicReviewSchema, ResearchPack, SlideContent } from "../../shared/workflowSchema";
import { reviewSlideContentQuality } from "./presentationQuality";

export function reviewLogic(input: {
  outline: DeckOutline;
  slideContents: SlideContent[];
  researchPack: ResearchPack;
}): LogicReview {
  const issues = [];
  const titles = new Set<string>();
  for (const slide of input.slideContents) {
    if (titles.has(slide.title.toLowerCase())) {
      issues.push({
        id: `logic_duplicate_${slide.slideId}`,
        severity: "warning" as const,
        slideId: slide.slideId,
        message: "页面标题重复，可能造成叙事冗余。",
        suggestion: "合并或重新命名重复页面。"
      });
    }
    titles.add(slide.title.toLowerCase());

    if (!slide.bullets.length) {
      issues.push({
        id: `logic_empty_${slide.slideId}`,
        severity: "error" as const,
        slideId: slide.slideId,
        message: "页面缺少正文要点。",
        suggestion: "补充 2-4 条与页面目的相关的要点。"
      });
    }

    if (input.researchPack.status === "completed" && !slide.citationIds.length && slide.slideId !== "slide_1") {
      issues.push({
        id: `logic_citation_${slide.slideId}`,
        severity: "info" as const,
        slideId: slide.slideId,
        message: "该页未绑定引用来源。",
        suggestion: "如涉及外部事实，补充 ResearchPack 中的 citationId。"
      });
    }
  }

  const finalSlide = input.slideContents[input.slideContents.length - 1];
  if (finalSlide) {
    const finalSlideText = [finalSlide.title, ...finalSlide.bullets, finalSlide.speakerNotes].join("\n");
    if (/(下一页|下页|后续页|翻到下一页)/.test(finalSlideText)) {
      issues.push({
        id: "logic_final_slide_next_page",
        severity: "error" as const,
        slideId: finalSlide.slideId,
        message: "最后一页仍出现“下一页”等过渡表述，无法作为收束页交付。",
        suggestion: "改为结论、局限或下一步行动，不要指向不存在的后续页面。"
      });
    }
  }

  issues.push(...reviewSlideContentQuality(input.slideContents));

  return LogicReviewSchema.parse({
    status: issues.some((issue) => issue.severity === "error") ? "fail" : issues.length ? "warning" : "pass",
    issues
  });
}
