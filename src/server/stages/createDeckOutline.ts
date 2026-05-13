import { ContentBrief, ContentChunk, DeckOutline, DeckOutlineSchema, ResearchPack } from "../../shared/workflowSchema";
import { truncateText } from "./textHelpers";

export function createDeckOutline(input: {
  brief: ContentBrief;
  chunks: ContentChunk[];
  researchPack: ResearchPack;
  slideCount: number;
}): DeckOutline {
  const slides = Array.from({ length: input.slideCount }, (_, index) => {
    const chunk = input.chunks[index % input.chunks.length];
    const citation = input.researchPack.citations[index % Math.max(1, input.researchPack.citations.length)];
    const title = index === 0 ? input.brief.topic : truncateText(chunk?.title || input.brief.keyTakeaways[index % input.brief.keyTakeaways.length], 34);
    return {
      slideId: `slide_${index + 1}`,
      section: index === 0 ? "开场" : index === input.slideCount - 1 ? "结论" : "主体",
      title,
      purpose: buildPurpose(index, input.slideCount, title),
      narrativeLink: citation
        ? `承接前页并补充外部参考：${citation.title}`
        : "承接前页信息，继续推进叙事。"
    };
  });

  return DeckOutlineSchema.parse({
    title: input.brief.topic,
    audience: input.brief.audience,
    thesis: input.brief.coreClaims[0],
    slides
  });
}

function buildPurpose(index: number, total: number, title: string): string {
  if (index === 0) return `建立主题认知：${title}`;
  if (index === total - 1) return `收束结论和下一步：${title}`;
  return `解释关键模块：${title}`;
}
