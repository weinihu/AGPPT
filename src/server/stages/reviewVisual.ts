import { SlideLayerPlan, VisualReview, VisualReviewSchema } from "../../shared/workflowSchema";

export function reviewVisual(layerPlans: SlideLayerPlan[]): VisualReview {
  const issues: VisualReview["issues"] = [];
  for (const slide of layerPlans) {
    for (const layer of slide.layers) {
      if ((layer.type === "text" || layer.type === "footer") && layer.content.length > layer.w * 360) {
        issues.push({
          id: `visual_overflow_${slide.slideId}_${layer.id}`,
          severity: "warning" as const,
          slideId: slide.slideId,
          layerId: layer.id,
          message: "文本量可能超过当前图层可读范围。",
          suggestion: "缩短文案、增大文本框，或拆分为下一页。"
        });
      }
      if (layer.w < 0.04 || layer.h < 0.02) {
        issues.push({
          id: `visual_tiny_${slide.slideId}_${layer.id}`,
          severity: "info" as const,
          slideId: slide.slideId,
          layerId: layer.id,
          message: "图层尺寸很小，可能不易选中编辑。",
          suggestion: "确认该图层是否只作为辅助线或备注层。"
        });
      }
    }

    const visibleLayers = slide.layers.filter((layer) => layer.type !== "note");
    if (visibleLayers.length > 14) {
      issues.push({
        id: `visual_density_${slide.slideId}`,
        severity: "warning" as const,
        slideId: slide.slideId,
        message: "页面图层密度偏高。",
        suggestion: "合并装饰性形状或降低页面信息密度。"
      });
    }
  }

  return VisualReviewSchema.parse({
    status: issues.some((issue) => issue.severity === "error") ? "fail" : issues.length ? "warning" : "pass",
    issues
  });
}
