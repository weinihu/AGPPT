import {
  ContentChunk,
  ResearchPack,
  SlideContent,
  SlideContentSchema,
  SlideStoryboard
} from "../../shared/workflowSchema";
import { splitSentences, truncateText, uniqueItems } from "./textHelpers";

export function generateSlideContent(input: {
  chunks: ContentChunk[];
  researchPack: ResearchPack;
  storyboards: SlideStoryboard[];
}): SlideContent[] {
  const allSentences = uniqueItems(input.chunks.flatMap((chunk) => splitSentences(chunk.text)));
  return input.storyboards.map((storyboard, index) => {
    const chunk = input.chunks[index % input.chunks.length];
    const citation = input.researchPack.citations[index % Math.max(1, input.researchPack.citations.length)];
    const bulletSource = [
      storyboard.keyMessage,
      chunk?.summary,
      allSentences[index],
      citation?.usablePoint
    ].filter((item): item is string => Boolean(item));

    return SlideContentSchema.parse({
      slideId: storyboard.slideId,
      title: storyboard.title,
      bullets: uniqueItems(bulletSource).slice(0, 4).map((item) => truncateText(item, 72)),
      chartSuggestion: chooseChartSuggestion(storyboard.visualExpression),
      speakerNotes: `${storyboard.speakerNoteDirection} 本页引用和素材应服务于“${storyboard.keyMessage}”。`,
      citationIds: citation ? [citation.id] : []
    });
  });
}

function chooseChartSuggestion(visualExpression: string): string {
  if (visualExpression.includes("流程")) return "使用横向流程图表达步骤关系。";
  if (visualExpression.includes("对比")) return "使用双栏对比表达差异。";
  if (visualExpression.includes("矩阵")) return "使用 2x2 矩阵归纳维度。";
  return "使用重点摘要卡片和局部插图。";
}
