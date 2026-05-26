import {
  LogicReview,
  RepairPatch,
  RepairPatchSchema,
  SlideContent,
  SlideLayerPlan,
  VisualReview
} from "../../shared/workflowSchema";

export type RepairIssuesResult = {
  patches: RepairPatch[];
  slideContents: SlideContent[];
  slideLayerPlans: SlideLayerPlan[];
};

export function repairIssues(input: {
  logicReview: LogicReview;
  visualReview: VisualReview;
  slideContents: SlideContent[];
  slideLayerPlans: SlideLayerPlan[];
}): RepairIssuesResult {
  const slideContents = input.slideContents.map((slide) => ({ ...slide, bullets: [...slide.bullets], citationIds: [...slide.citationIds] }));
  const slideLayerPlans = input.slideLayerPlans.map((plan) => ({
    ...plan,
    layers: plan.layers.map((layer) => ({ ...layer }))
  }));
  const patches: RepairPatch[] = [];
  const issues = [...input.logicReview.issues, ...input.visualReview.issues];

  if (!issues.length) {
    patches.push(
      RepairPatchSchema.parse({
        id: "repair_not_needed",
        status: "not-needed",
        reason: "逻辑审查和视觉审查未发现需要自动修复的问题。",
        changeSummary: "未执行局部重生成。"
      })
    );
    return { patches, slideContents, slideLayerPlans };
  }

  issues.forEach((issue, index) => {
    if (issue.id.startsWith("logic_duplicate_") && issue.slideId) {
      const content = slideContents.find((slide) => slide.slideId === issue.slideId);
      const layerPlan = slideLayerPlans.find((plan) => plan.slideId === issue.slideId);
      if (content && layerPlan) {
        const nextTitle = makeUniqueTitle(content.title, slideContents, issue.slideId);
        content.title = nextTitle;
        layerPlan.title = nextTitle;
        const titleLayer = layerPlan.layers.find((layer) => layer.id === "title" && layer.type === "text");
        if (titleLayer) titleLayer.content = nextTitle;
        patches.push(appliedPatch(index, issue, `已将重复标题重命名为“${nextTitle}”，只修改 ${issue.slideId}。`));
        return;
      }
    }

    if (issue.id.startsWith("logic_empty_") && issue.slideId) {
      const content = slideContents.find((slide) => slide.slideId === issue.slideId);
      const layerPlan = slideLayerPlans.find((plan) => plan.slideId === issue.slideId);
      if (content && layerPlan) {
        content.bullets = ["补充本页与主题相关的关键要点，确保页面具备可讲述内容。"];
        const bodyLayer = layerPlan.layers.find((layer) => layer.id === "body" && layer.type === "text");
        if (bodyLayer) bodyLayer.content = content.bullets.map((item) => `• ${item}`).join("\n");
        patches.push(appliedPatch(index, issue, `已为 ${issue.slideId} 补充正文要点，并同步正文图层。`));
        return;
      }
    }

    if (issue.id === "logic_final_slide_next_page" && issue.slideId) {
      const content = slideContents.find((slide) => slide.slideId === issue.slideId);
      const layerPlan = slideLayerPlans.find((plan) => plan.slideId === issue.slideId);
      if (content && layerPlan) {
        content.title = removeNextPageWording(content.title);
        content.bullets = content.bullets.map(removeNextPageWording);
        content.speakerNotes = removeNextPageWording(content.speakerNotes);
        layerPlan.title = removeNextPageWording(layerPlan.title);
        for (const layer of layerPlan.layers) {
          if (layer.type === "text" || layer.type === "footer" || layer.type === "note") {
            layer.content = removeNextPageWording(layer.content);
          }
        }
        patches.push(appliedPatch(index, issue, `已移除 ${issue.slideId} 的末页跳转表述，改为结论、局限和下一步行动。`));
        return;
      }
    }

    if (issue.id.startsWith("visual_overflow_") && issue.slideId && issue.layerId) {
      const layerPlan = slideLayerPlans.find((plan) => plan.slideId === issue.slideId);
      const layer = layerPlan?.layers.find((item) => item.id === issue.layerId);
      if (layer && (layer.type === "text" || layer.type === "footer")) {
        const limit = Math.max(36, Math.floor(layer.w * 260));
        layer.content = shortenText(layer.content, limit);
        const content = slideContents.find((slide) => slide.slideId === issue.slideId);
        if (content && issue.layerId === "body") {
          content.bullets = layer.content
            .split("\n")
            .map((item) => item.replace(/^•\s*/, "").trim())
            .filter(Boolean)
            .slice(0, 4);
        }
        patches.push(appliedPatch(index, issue, `已缩短 ${issue.slideId}/${issue.layerId} 文案，避免文字溢出。`));
        return;
      }
    }

    if (issue.id.startsWith("visual_density_") && issue.slideId) {
      const layerPlan = slideLayerPlans.find((plan) => plan.slideId === issue.slideId);
      if (layerPlan) {
        const before = layerPlan.layers.length;
        layerPlan.layers = reduceDecorativeDensity(layerPlan.layers);
        const removed = before - layerPlan.layers.length;
        if (removed > 0) {
          patches.push(appliedPatch(index, issue, `已精简 ${issue.slideId} 的 ${removed} 个装饰/辅助图层，保留标题、正文、图表、图片和备注。`));
          return;
        }
      }
    }

    patches.push(
      RepairPatchSchema.parse({
        id: `repair_${index + 1}`,
        status: "not-needed",
        slideId: issue.slideId,
        layerId: issue.layerId,
        reason: issue.message,
        changeSummary: `保留为用户可见审查建议：${issue.suggestion}`
      })
    );
  });

  return { patches, slideContents, slideLayerPlans };
}

function reduceDecorativeDensity(layers: SlideLayerPlan["layers"]): SlideLayerPlan["layers"] {
  const visibleCount = layers.filter((layer) => layer.type !== "note").length;
  if (visibleCount <= 14) return layers;

  let remainingRemovals = visibleCount - 14;
  const removable = new Set(
    layers
      .filter((layer) => isRemovableDecorativeLayer(layer))
      .sort((left, right) => right.zIndex - left.zIndex)
      .slice(0, remainingRemovals)
      .map((layer) => layer.id)
  );

  if (removable.size < remainingRemovals) {
    remainingRemovals -= removable.size;
    for (const layer of layers) {
      if (remainingRemovals <= 0) break;
      if (removable.has(layer.id) || isEssentialLayer(layer)) continue;
      if (layer.type === "shape" || layer.type === "icon") {
        removable.add(layer.id);
        remainingRemovals -= 1;
      }
    }
  }

  return layers.filter((layer) => !removable.has(layer.id));
}

function isRemovableDecorativeLayer(layer: SlideLayerPlan["layers"][number]): boolean {
  if (isEssentialLayer(layer)) return false;
  if (layer.type === "note") return false;
  if (layer.type === "shape" || layer.type === "icon") return true;
  return /decor|accent|rule|separator|line|card|panel|bg|background/i.test(`${layer.id} ${layer.name}`);
}

function isEssentialLayer(layer: SlideLayerPlan["layers"][number]): boolean {
  if (layer.type === "text" || layer.type === "chart" || layer.type === "image" || layer.type === "footer" || layer.type === "note") return true;
  return layer.id === "background" || layer.id === "title" || layer.id === "body";
}

function appliedPatch(index: number, issue: LogicReview["issues"][number], changeSummary: string): RepairPatch {
  return RepairPatchSchema.parse({
    id: `repair_${index + 1}`,
    status: "applied",
    slideId: issue.slideId,
    layerId: issue.layerId,
    reason: issue.message,
    changeSummary
  });
}

function makeUniqueTitle(title: string, slides: SlideContent[], currentSlideId: string): string {
  const used = new Set(slides.filter((slide) => slide.slideId !== currentSlideId).map((slide) => slide.title.toLowerCase()));
  let candidate = `${title}：补充说明`;
  let index = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${title}：补充说明 ${index}`;
    index += 1;
  }
  return candidate;
}

function shortenText(value: string, limit: number): string {
  if (value.length <= limit) return value;
  const lines = value.split("\n");
  const shortenedLines: string[] = [];
  let remaining = limit;
  for (const line of lines) {
    if (remaining <= 8) break;
    const next = line.length > remaining ? `${line.slice(0, Math.max(8, remaining - 1)).trim()}…` : line;
    shortenedLines.push(next);
    remaining -= next.length + 1;
  }
  return shortenedLines.join("\n") || `${value.slice(0, limit - 1).trim()}…`;
}

function removeNextPageWording(value: string): string {
  return value
    .replace(/翻到下一页继续解释。?/g, "收束为结论、局限与下一步行动。")
    .replace(/引出下一页[^。；;]*[。；;]?/g, "收束为结论、局限与下一步行动。")
    .replace(/下一页说明/g, "行动建议说明")
    .replace(/后续页/g, "后续行动")
    .replace(/下一页|下页|翻到下一页/g, "下一步行动")
    .replace(/\s+/g, " ")
    .trim();
}
