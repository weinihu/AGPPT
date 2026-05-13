import {
  DesignSystem,
  SlideContent,
  SlideLayerPlan,
  SlideLayerPlanSchema,
  SlideStoryboard
} from "../../shared/workflowSchema";

export function planSlideLayers(input: {
  designSystem: DesignSystem;
  slideContents: SlideContent[];
  storyboards: SlideStoryboard[];
}): SlideLayerPlan[] {
  return input.slideContents.map((content, index) => {
    const storyboard = input.storyboards[index];
    const visualLabel = storyboard?.visualExpression ?? "局部视觉素材";
    return SlideLayerPlanSchema.parse({
      slideId: content.slideId,
      title: content.title,
      backgroundColor: input.designSystem.colors.background,
      layers: [
        layer("background", "背景", "shape", 0, 0, 1, 1, 0, input.designSystem.colors.background, "页面底色，可编辑。"),
        layer("surface", "内容面板", "shape", 0.1, 0.15, 0.58, 0.68, 1, input.designSystem.colors.surface, "承载正文内容的可编辑形状。"),
        layer("accent", "强调线", "shape", 0.1, 0.15, 0.012, 0.68, 2, input.designSystem.colors.accent, "统一强调色线条。"),
        layer("kicker", "页内标签", "text", 0.13, 0.19, 0.2, 0.05, 3, `SLIDE ${String(index + 1).padStart(2, "0")}`, "可编辑页内标签。"),
        layer("title", "标题", "text", 0.13, 0.27, 0.48, 0.13, 4, content.title, "PPT 原生标题文本。"),
        layer("body", "正文要点", "text", 0.13, 0.49, 0.42, 0.24, 5, content.bullets.map((item) => `• ${item}`).join("\n"), "PPT 原生正文文本。"),
        layer("visual", "图片素材", "image", 0.72, 0.2, 0.2, 0.32, 6, visualLabel, "独立图片素材层，可替换。"),
        layer("caption-rule", "图注分隔线", "shape", 0.72, 0.58, 0.2, 0.012, 7, input.designSystem.colors.accent, "图注分隔线，可编辑。"),
        layer("caption", "图注", "text", 0.72, 0.62, 0.2, 0.08, 8, content.chartSuggestion, "PPT 原生图注文本。"),
        layer("footer", "页脚", "footer", 0.13, 0.76, 0.3, 0.04, 9, `${index + 1}/${input.slideContents.length} ${input.designSystem.name}`, "页码和主题信息。"),
        layer("speaker-note", "讲者备注", "note", 0.02, 0.02, 0.01, 0.01, 10, content.speakerNotes, "写入 speaker notes，不显示在画布。")
      ]
    });
  });
}

function layer(
  id: string,
  name: string,
  type: SlideLayerPlan["layers"][number]["type"],
  x: number,
  y: number,
  w: number,
  h: number,
  zIndex: number,
  content: string,
  editHint: string
): SlideLayerPlan["layers"][number] {
  return {
    id,
    name,
    type,
    x,
    y,
    w,
    h,
    zIndex,
    content,
    editable: type !== "note",
    editHint
  };
}
