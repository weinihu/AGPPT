import { ContentBrief, DeckOutline, SlideStoryboard, SlideStoryboardSchema } from "../../shared/workflowSchema";

export function createStoryboards(outline: DeckOutline, brief: ContentBrief): SlideStoryboard[] {
  return outline.slides.map((slide, index) =>
    SlideStoryboardSchema.parse({
      slideId: slide.slideId,
      goal: slide.purpose,
      title: slide.title,
      sequence: [
        index === 0 ? "先定义主题和听众预期" : "先承接上一页结论",
        "再呈现本页核心信息",
        index === outline.slides.length - 1 ? "最后给出行动建议" : "最后引出下一页"
      ],
      keyMessage: brief.coreClaims[index % brief.coreClaims.length],
      visualExpression: pickVisualExpression(index),
      speakerNoteDirection: `讲述时围绕“${slide.purpose}”，避免展开过多细节。`
    })
  );
}

function pickVisualExpression(index: number): string {
  const options = ["标题加三点摘要", "左右分栏对比", "流程拆解", "矩阵归纳", "结论卡片"];
  return options[index % options.length];
}
