import {
  DesignSystem,
  GeneratedAsset,
  SlideLayerPlan,
  SlideVisualReference,
  VisualReview,
  VisualReviewSchema
} from "../../shared/workflowSchema";

type VisualReviewInput =
  | SlideLayerPlan[]
  | {
      layerPlans: SlideLayerPlan[];
      generatedAssets?: GeneratedAsset[];
      slideVisualReferences?: SlideVisualReference[];
      designSystem?: DesignSystem;
    };

export function reviewVisual(input: VisualReviewInput): VisualReview {
  const layerPlans = Array.isArray(input) ? input : input.layerPlans;
  const generatedAssets = Array.isArray(input) ? undefined : input.generatedAssets;
  const slideVisualReferences = Array.isArray(input) ? undefined : input.slideVisualReferences;
  const designSystem = Array.isArray(input) ? undefined : input.designSystem;
  const assetByLayer = new Map((generatedAssets ?? []).map((asset) => [`${asset.slideId}:${asset.layerId}`, asset]));
  const visualReferenceUrlBySlide = new Map(
    (slideVisualReferences ?? [])
      .filter((reference) => reference.status === "generated" && reference.url)
      .map((reference) => [reference.slideId, reference.url])
  );
  const issues: VisualReview["issues"] = [];

  for (const slide of layerPlans) {
    for (const layer of slide.layers) {
      if (layer.visible === false) continue;

      if (layer.x + layer.w > 1.001 || layer.y + layer.h > 1.001) {
        issues.push({
          id: `visual_bounds_${slide.slideId}_${layer.id}`,
          severity: "warning" as const,
          slideId: slide.slideId,
          layerId: layer.id,
          message: "图层超出幻灯片画布范围，导出后可能被裁切或难以编辑。",
          suggestion: "将该图层移回 16:9 画布安全区内，并保留足够边距。"
        });
      }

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

      if (shouldFlagTinyLayer(layer)) {
        issues.push({
          id: `visual_tiny_${slide.slideId}_${layer.id}`,
          severity: "info" as const,
          slideId: slide.slideId,
          layerId: layer.id,
          message: "图层尺寸很小，可能不易选中编辑。",
          suggestion: "确认该图层是否只作为辅助线或备注层。"
        });
      }

      if (generatedAssets && layer.type === "image" && layer.id !== "page-visual" && !hasDirectImageContent(layer.content)) {
        const asset = assetByLayer.get(`${slide.slideId}:${layer.id}`);
        if (!asset) {
          issues.push({
            id: `visual_asset_${slide.slideId}_${layer.id}`,
            severity: "warning" as const,
            slideId: slide.slideId,
            layerId: layer.id,
            message: "图片图层缺少对应的 image2 生成素材状态。",
            suggestion: "重新生成该图片图层，或移除无素材的图片占位。"
          });
        } else if (asset.status === "error") {
          issues.push({
            id: `visual_asset_${slide.slideId}_${layer.id}`,
            severity: "error" as const,
            slideId: slide.slideId,
            layerId: layer.id,
            message: `图片素材生成失败：${asset.error ?? "未知错误"}`,
            suggestion: "仅重试该图片图层，不要重做整套 PPT。"
          });
        } else if (asset.status !== "generated") {
          issues.push({
            id: `visual_asset_${slide.slideId}_${layer.id}`,
            severity: "warning" as const,
            slideId: slide.slideId,
            layerId: layer.id,
            message: `图片素材当前状态为 ${asset.status}，尚未成为可交付素材。`,
            suggestion: "等待生成完成或针对该图层重试。"
          });
        } else if (!asset.url) {
          issues.push({
            id: `visual_asset_${slide.slideId}_${layer.id}`,
            severity: "warning" as const,
            slideId: slide.slideId,
            layerId: layer.id,
            message: "图片素材已标记生成，但缺少可插入 PPTX 的 URL 或 data URL。",
            suggestion: "重新生成该图片图层，避免 PPTX 中出现空图片。"
          });
        } else if (visualReferenceUrlBySlide.get(slide.slideId) === asset.url) {
          issues.push({
            id: `visual_full_reference_${slide.slideId}_${layer.id}`,
            severity: "error" as const,
            slideId: slide.slideId,
            layerId: layer.id,
            message: "非 page-visual 图片层复用了整页视觉图，可能导致重复背景或遮挡。",
            suggestion: "只允许 page-visual 使用整页 image2 图；其他 image 层应删除或改为独立局部素材。"
          });
        }
      }
    }

    const overlapCandidates = slide.layers.filter(isOverlapCandidate);
    for (let leftIndex = 0; leftIndex < overlapCandidates.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < overlapCandidates.length; rightIndex += 1) {
        const left = overlapCandidates[leftIndex];
        const right = overlapCandidates[rightIndex];
        if (!hasSignificantOverlap(left, right)) continue;
        issues.push({
          id: `visual_overlap_${slide.slideId}_${left.id}_${right.id}`,
          severity: "warning" as const,
          slideId: slide.slideId,
          layerId: right.id,
          message: `图层 ${left.name} 与 ${right.name} 存在明显遮挡风险。`,
          suggestion: "调整其中一个图层的位置或尺寸，避免标题、正文、图片和图表互相压住。"
        });
      }
    }

    const visibleLayers = slide.layers.filter(isVisibleLayer);
    if (visibleLayers.length > 18) {
      issues.push({
        id: `visual_density_${slide.slideId}`,
        severity: "warning" as const,
        slideId: slide.slideId,
        message: "页面图层密度偏高。",
        suggestion: "合并装饰性形状或降低页面信息密度。"
      });
    }
  }

  issues.push(...reviewTemplateConsistency(layerPlans, designSystem));

  return VisualReviewSchema.parse({
    status: issues.some((issue) => issue.severity === "error") ? "fail" : issues.length ? "warning" : "pass",
    issues
  });
}

function reviewTemplateConsistency(layerPlans: SlideLayerPlan[], designSystem?: DesignSystem): VisualReview["issues"] {
  if (layerPlans.length < 2) return [];
  const issues: VisualReview["issues"] = [];
  const anchorLayerIds = ["page-visual", "title", "footer"];
  const referencePlan = layerPlans[0];

  for (const plan of layerPlans.slice(1)) {
    for (const layerId of anchorLayerIds) {
      const referenceLayer = referencePlan.layers.find((layer) => layer.id === layerId);
      const layer = plan.layers.find((item) => item.id === layerId);
      if (!referenceLayer || !layer) continue;
      if (isSameBox(referenceLayer, layer)) continue;
      issues.push({
        id: `visual_template_anchor_${plan.slideId}_${layerId}`,
        severity: "warning" as const,
        slideId: plan.slideId,
        layerId,
        message: `模板锚点不一致：${layer.name} 与第一页的 ${referenceLayer.name} 位置或尺寸不同。`,
        suggestion: `按统一母版恢复 ${layerId} 的 x/y/w/h，避免整套 PPT 像不同模板拼接。`
      });
    }
  }

  const punctuationRule = designSystem?.templateRules?.punctuation ?? "Use full-width Chinese punctuation for Chinese mixed content.";
  const shouldPreferFullWidth = /full-width|全角|中文/.test(punctuationRule);
  if (shouldPreferFullWidth) {
    for (const plan of layerPlans) {
      for (const layer of plan.layers) {
        if ((layer.id !== "title" && layer.type !== "footer") || !containsCjk(layer.content)) continue;
        if (!/[,:;!?()]/.test(layer.content)) continue;
        issues.push({
          id: `visual_punctuation_${plan.slideId}_${layer.id}`,
          severity: "warning" as const,
          slideId: plan.slideId,
          layerId: layer.id,
          message: `标点风格不一致：${layer.name} 中混用了 ASCII 标点。`,
          suggestion: "将中文语境中的 : , ; ! ? () 统一替换为 ：，；！？（）并保持全套一致。"
        });
      }
    }
  }

  return issues;
}

function isSameBox(left: SlideLayerPlan["layers"][number], right: SlideLayerPlan["layers"][number]): boolean {
  return (
    closeEnough(left.x, right.x) &&
    closeEnough(left.y, right.y) &&
    closeEnough(left.w, right.w) &&
    closeEnough(left.h, right.h)
  );
}

function closeEnough(left: number, right: number): boolean {
  return Math.abs(left - right) <= 0.002;
}

function containsCjk(value: string): boolean {
  return /[\u3400-\u9fff]/.test(value);
}

function shouldFlagTinyLayer(layer: SlideLayerPlan["layers"][number]): boolean {
  if (layer.visible === false) return false;
  if (layer.type === "note") return false;
  if (layer.id === "accent" || layer.id === "caption-rule") return false;
  if (layer.type === "shape" && isDecorativeRule(layer)) return false;
  return layer.w < 0.04 || layer.h < 0.02;
}

function isDecorativeRule(layer: SlideLayerPlan["layers"][number]): boolean {
  return layer.w < 0.025 || layer.h < 0.018;
}

function hasDirectImageContent(content: string): boolean {
  return /^data:image\//i.test(content.trim()) || /^https?:\/\//i.test(content.trim());
}

function isOverlapCandidate(layer: SlideLayerPlan["layers"][number]): boolean {
  if (layer.visible === false) return false;
  if (layer.type === "note" || layer.type === "footer" || layer.type === "icon") return false;
  if (layer.id === "page-visual") return false;
  if (layer.id === "background" || layer.id === "surface-panel" || layer.id === "accent" || layer.id === "caption-rule") return false;
  if (layer.type === "shape") return false;
  return layer.w >= 0.04 && layer.h >= 0.04;
}

function isVisibleLayer(layer: SlideLayerPlan["layers"][number]): boolean {
  return layer.visible !== false && layer.type !== "note";
}

function hasSignificantOverlap(left: SlideLayerPlan["layers"][number], right: SlideLayerPlan["layers"][number]): boolean {
  const overlapX = Math.max(0, Math.min(left.x + left.w, right.x + right.w) - Math.max(left.x, right.x));
  const overlapY = Math.max(0, Math.min(left.y + left.h, right.y + right.h) - Math.max(left.y, right.y));
  const overlapArea = overlapX * overlapY;
  if (overlapArea <= 0.002) return false;
  const smallerArea = Math.min(left.w * left.h, right.w * right.h);
  return smallerArea > 0 && overlapArea / smallerArea >= 0.22;
}
