import { DeckSpec } from "../shared/schema";
import { WorkflowRun } from "../shared/workflowSchema";

export type WorkflowGenerationState = "waiting" | "running" | "done" | "warning" | "error" | "skipped";

export type WorkflowGenerationStage = {
  id: string;
  title: string;
  owner: string;
  detail: string;
  state: WorkflowGenerationState;
};

export type WorkflowArtifactProgress = {
  key: string;
  stageId: string;
  label: string;
  status: "ready" | "attention" | "pending";
  summary: string;
};

const artifactDefinitions = [
  { key: "AgentTaskPlan", stageId: "parse-source", label: "任务分工" },
  { key: "SourceDocument", stageId: "parse-source", label: "文件解析" },
  { key: "ContentChunks", stageId: "chunk-content", label: "长文分块" },
  { key: "ContentBrief", stageId: "build-brief", label: "主题简报" },
  { key: "ResearchPack", stageId: "research-domain", label: "研究引用" },
  { key: "DeckOutline", stageId: "create-outline", label: "叙事大纲" },
  { key: "SlideStoryboard", stageId: "create-storyboards", label: "页面脚本" },
  { key: "SlideContentPrompt", stageId: "generate-slide-content", label: "汇报内容说明" },
  { key: "SlideContent", stageId: "generate-slide-content", label: "页面文案" },
  { key: "DesignSystem", stageId: "create-design-system", label: "视觉系统" },
  { key: "LayoutStyleCandidate", stageId: "create-layout-style-candidates", label: "排版方案" },
  { key: "LayoutStylePreviewPrompt", stageId: "create-layout-style-preview-prompts", label: "排版预览说明" },
  { key: "LayoutStylePreviewAsset", stageId: "generate-layout-style-previews", label: "排版预览图" },
  { key: "LayoutStyleReview", stageId: "review-layout-style-candidates", label: "排版方案检查" },
  { key: "SlideVisualPrompt", stageId: "create-slide-visual-prompts", label: "每页画面说明" },
  { key: "SlideVisualReference", stageId: "generate-slide-visual-references", label: "整页视觉参考" },
  { key: "VisualReferenceReview", stageId: "review-visual-references", label: "视觉参考审查" },
  { key: "SlideLayerPlan", stageId: "plan-slide-layers", label: "图层规划" },
  { key: "ImageLayerPrompt", stageId: "create-image-prompts", label: "补充图片说明" },
  { key: "GeneratedAsset", stageId: "generate-image-assets", label: "图片素材" },
  { key: "DeckSpec", stageId: "compose-pptx", label: "PPTX 规格" },
  { key: "LogicReview", stageId: "review-logic", label: "逻辑审查" },
  { key: "VisualReview", stageId: "review-visual", label: "视觉审查" },
  { key: "RepairPatch", stageId: "repair-issues", label: "局部修复" },
  { key: "ExportResult", stageId: "download-delivery", label: "下载交付" }
] as const;

export function getWorkflowStageCards(run: WorkflowRun) {
  return run.stages.map((stage) => ({
    id: stage.id,
    title: stage.name,
    owner: stage.owner,
    status: stage.status,
    summary: stage.summary
  }));
}

export function getWorkflowGenerationStages(run: WorkflowRun | null): WorkflowGenerationStage[] {
  if (!run) return [];
  return run.stages.map((stage) => ({
    id: stage.id,
    title: stage.name,
    owner: stage.owner,
    detail: stage.error || stage.summary || "等待执行",
    state: mapWorkflowStageStatus(stage.status)
  }));
}

function mapWorkflowStageStatus(status: WorkflowRun["stages"][number]["status"]): WorkflowGenerationState {
  if (status === "completed") return "done";
  if (status === "failed") return "error";
  if (status === "pending") return "waiting";
  return status;
}

const customerStageLabels: Record<string, string> = {
  "parse-source": "读取文件",
  "chunk-content": "整理重点",
  "build-brief": "提炼主题",
  "research-domain": "补充参考资料",
  "create-outline": "规划整套结构",
  "create-storyboards": "安排每页讲述顺序",
  "generate-slide-content": "撰写每页内容",
  "create-design-system": "统一视觉风格",
  "create-layout-style-candidates": "生成排版方案",
  "create-layout-style-preview-prompts": "准备排版预览",
  "generate-layout-style-previews": "生成六套风格预览图",
  "review-layout-style-candidates": "筛选排版方案",
  "create-slide-visual-prompts": "整理每页画面说明",
  "generate-slide-visual-references": "生成页面预览图",
  "review-visual-references": "检查页面预览图",
  "plan-slide-layers": "整理页面结构",
  "create-image-prompts": "准备补充图片",
  "generate-image-assets": "生成补充图片",
  "review-logic": "检查内容逻辑",
  "review-visual": "检查版式和可读性",
  "repair-issues": "修正问题页面",
  "compose-pptx": "打包 PPT 文件",
  "preview-edit": "准备页面预览",
  "download-delivery": "准备下载文件"
};

export function getCustomerStageLabel(stageId?: string | null, fallback = "生成演示文稿") {
  if (!stageId) return fallback;
  return customerStageLabels[stageId] ?? fallback;
}

export function getCustomerStageProgressText(stageId?: string | null, status?: WorkflowRun["stages"][number]["status"]) {
  const label = getCustomerStageLabel(stageId);
  if (status === "completed") return `${label}完成`;
  if (status === "failed") return `${label}遇到问题`;
  if (status === "warning") return `${label}需要确认`;
  if (status === "skipped") return `${label}已跳过`;
  if (status === "pending") return `等待${label}`;
  return `正在${label}`;
}

export function getWorkflowDeck(run: WorkflowRun | null): DeckSpec | null {
  return run?.artifacts.deckSpec ?? null;
}

export function getProgressiveDeckFocusIndex(run: WorkflowRun | null, currentIndex: number, artifactKey?: string): number {
  const slideCount = run?.artifacts.deckSpec?.slides.length ?? 0;
  if (artifactKey === "slideVisualReferences") {
    return findLatestAssetSlideIndex(run?.artifacts.slideVisualReferences, currentIndex);
  }
  if (artifactKey === "generatedAssets") {
    return findLatestAssetSlideIndex(run?.artifacts.generatedAssets, currentIndex);
  }
  if (artifactKey !== "deckSpec" || slideCount < 1) return currentIndex;
  return slideCount - 1;
}

function findLatestAssetSlideIndex(
  assets: Array<{ slideId: string; status: string }> | undefined,
  fallbackIndex: number
): number {
  if (!assets?.length) return fallbackIndex;
  for (let index = assets.length - 1; index >= 0; index -= 1) {
    const asset = assets[index];
    if (asset.status !== "pending" && asset.status !== "skipped") {
      const slideNumber = Number(asset.slideId.match(/(\d+)$/)?.[1]);
      return Number.isFinite(slideNumber) && slideNumber > 0 ? slideNumber - 1 : index;
    }
  }
  return fallbackIndex;
}

export function getRetryableWorkflowStages(run: WorkflowRun | null) {
  if (!run) return [];
  return run.stages.filter((stage) => stage.status !== "pending" && stage.status !== "running");
}

export function getImageAssetSummary(run: WorkflowRun | null) {
  const assets = run?.artifacts.generatedAssets ?? [];
  return {
    total: assets.length,
    generated: assets.filter((asset) => asset.status === "generated").length,
    error: assets.filter((asset) => asset.status === "error").length,
    skipped: assets.filter((asset) => asset.status === "skipped").length
  };
}

export type CustomerPhaseState = "waiting" | "running" | "done" | "warning" | "error";

export type CustomerProgressSummary = {
  currentLabel: string;
  currentDetail: string;
  completedPhaseCount: number;
  totalPhaseCount: number;
  phaseCards: Array<{
    id: string;
    label: string;
    state: CustomerPhaseState;
    completed: number;
    total: number;
  }>;
};

const customerPhaseDefinitions = [
  { id: "input", label: "整理资料", stageIds: ["parse-source", "chunk-content", "build-brief"] },
  { id: "plan", label: "\u89c4\u5212\u9875\u9762", stageIds: ["research-domain", "create-outline", "create-storyboards", "generate-slide-content"] },
  {
    id: "style",
    label: "选择风格",
    stageIds: [
      "create-design-system",
      "create-layout-style-candidates",
      "create-layout-style-preview-prompts",
      "generate-layout-style-previews",
      "review-layout-style-candidates"
    ]
  },
  {
    id: "preview",
    label: "生成页面预览",
    stageIds: [
      "create-slide-visual-prompts",
      "generate-slide-visual-references",
      "review-visual-references"
    ]
  },
  {
    id: "review",
    label: "检查修改",
    stageIds: [
      "plan-slide-layers",
      "create-image-prompts",
      "generate-image-assets",
      "review-logic",
      "review-visual",
      "repair-issues"
    ]
  },
  { id: "delivery", label: "导出 PPT", stageIds: ["compose-pptx", "preview-edit", "download-delivery"] }
] as const;

export function getCustomerProgressSummary(run: WorkflowRun | null): CustomerProgressSummary {
  if (!run) {
    const phaseCards = customerPhaseDefinitions.map((phase) => ({
      id: phase.id,
      label: phase.label,
      state: "waiting" as CustomerPhaseState,
      completed: 0,
      total: phase.stageIds.length
    }));
    return {
      currentLabel: "等待开始",
      currentDetail: "上传文件或填写要求后，系统会按页生成预览并打包 PPT。",
      completedPhaseCount: 0,
      totalPhaseCount: phaseCards.length,
      phaseCards
    };
  }

  const stageById = new Map(run.stages.map((stage) => [stage.id, stage]));
  const phaseCards = customerPhaseDefinitions.map((phase) => {
    const stages = phase.stageIds.map((id) => stageById.get(id)).filter(Boolean) as WorkflowRun["stages"];
    const completed = stages.filter((stage) => stage.status === "completed" || stage.status === "skipped").length;
    return {
      id: phase.id,
      label: phase.label,
      state: getCustomerPhaseState(stages),
      completed,
      total: stages.length
    };
  });
  const activePhase =
    phaseCards.find((phase) => phase.state === "running") ??
    phaseCards.find((phase) => phase.state === "error" || phase.state === "warning") ??
    phaseCards.find((phase) => phase.state === "waiting") ??
    phaseCards.at(-1);

  return {
    currentLabel: getCustomerCurrentLabel(activePhase?.label ?? "交付下载", activePhase?.state ?? "done"),
    currentDetail: getCustomerCurrentDetail(run, activePhase?.id ?? "delivery"),
    completedPhaseCount: phaseCards.filter((phase) => phase.state === "done").length,
    totalPhaseCount: phaseCards.length,
    phaseCards
  };
}

function getCustomerPhaseState(stages: WorkflowRun["stages"]): CustomerPhaseState {
  if (stages.some((stage) => stage.status === "failed")) return "error";
  if (stages.some((stage) => stage.status === "warning")) return "warning";
  if (stages.some((stage) => stage.status === "running")) return "running";
  if (stages.length > 0 && stages.every((stage) => stage.status === "completed" || stage.status === "skipped")) return "done";
  if (stages.some((stage) => stage.status === "completed" || stage.status === "skipped")) return "running";
  return "waiting";
}

function getCustomerCurrentLabel(label: string, state: CustomerPhaseState) {
  if (state === "done") return "PPT 已准备好";
  if (state === "error") return `${label}\u9700\u8981\u5904\u7406`;
  if (state === "warning") return `${label}\u9700\u8981\u786e\u8ba4`;
  if (state === "waiting") return `\u7b49\u5f85${label}`;
  return `\u6b63\u5728${label}`;
}

function getCustomerCurrentDetail(run: WorkflowRun, phaseId: string) {
  const currentStage = run.stages.find((stage) => stage.id === run.currentStageId);
  if (phaseId === "input") return "正在读取文件、提炼主题，并整理出适合汇报的重点。";
  if (phaseId === "plan") return "正在把资料拆成清晰的页码顺序，避免一页塞太多内容。";
  if (phaseId === "style") return "正在生成六套风格预览图，选定后会按同一风格继续生成每页。";
  if (phaseId === "preview") return "正在生成每一页的完整预览图，完成一页就会显示一页。";
  if (phaseId === "review") return "正在检查文字是否可读、页面是否统一，发现问题会先修正。";
  if (phaseId === "delivery") return "正在把已通过检查的页面打包成 PPT 文件，完成后可直接下载。";
  return currentStage ? getCustomerStageProgressText(currentStage.id, currentStage.status) : "正在生成每页汇报内容。";
}

export type SlideCustomerPreview = {
  slideId: string;
  title: string;
  previewKind: "deck" | "visual-reference" | "layer-plan" | "content" | "waiting";
  imageUrl?: string;
  statusLabel: string;
  bullets: string[];
};

export function getSlideCustomerPreview(run: WorkflowRun | null, slideIndex: number): SlideCustomerPreview {
  const deckSlide = run?.artifacts.deckSpec?.slides[slideIndex];
  if (deckSlide) {
    return {
      slideId: deckSlide.id,
      title: deckSlide.title,
      previewKind: "deck",
      statusLabel: "完整 PPT 页面图已生成",
      bullets: deckSlide.layers
        .filter((layer) => layer.kind === "text")
        .map((layer) => (layer.kind === "text" ? layer.text : ""))
        .filter(Boolean)
        .slice(0, 3)
    };
  }

  const content = run?.artifacts.slideContents?.[slideIndex];
  const storyboard = run?.artifacts.storyboards?.[slideIndex];
  const layerPlan = run?.artifacts.slideLayerPlans?.[slideIndex];
  const outline = run?.artifacts.deckOutline?.slides[slideIndex];
  const slideId = content?.slideId ?? storyboard?.slideId ?? layerPlan?.slideId ?? outline?.slideId ?? `slide_${slideIndex + 1}`;
  const title = content?.title ?? storyboard?.title ?? layerPlan?.title ?? outline?.title ?? `第 ${slideIndex + 1} 页`;
  const visualReference =
    run?.artifacts.slideVisualReferences?.find((reference) => reference.slideId === slideId) ??
    run?.artifacts.slideVisualReferences?.[slideIndex];

  if (visualReference?.status === "generated" && visualReference.url) {
    return {
      slideId,
      title,
      previewKind: "visual-reference",
      imageUrl: visualReference.url,
      statusLabel: "本页预览图已生成，正在检查质量",
      bullets: content?.bullets ?? []
    };
  }

  if (layerPlan) {
    return {
      slideId,
      title,
      previewKind: "layer-plan",
      statusLabel: "本页结构已整理好",
      bullets: layerPlan.layers.map((layer) => layer.name).slice(0, 4)
    };
  }

  if (content) {
    return {
      slideId,
      title,
      previewKind: "content",
      statusLabel: "本页内容已写好，等待生成预览图",
      bullets: content.bullets
    };
  }

  return {
    slideId,
    title,
    previewKind: "waiting",
    statusLabel: "等待生成此页",
    bullets: []
  };
}

export function getWorkflowArtifactProgress(run: WorkflowRun | null): WorkflowArtifactProgress[] {
  if (!run) return [];
  return artifactDefinitions.map((definition) => {
    const summary = getArtifactSummary(run, definition.key);
    return {
      ...definition,
      status: summary ? getArtifactStatus(run, definition.key) : "pending",
      summary: summary || "等待阶段产物"
    };
  });
}

function getArtifactStatus(run: WorkflowRun, key: (typeof artifactDefinitions)[number]["key"]): WorkflowArtifactProgress["status"] {
  const a = run.artifacts;
  if (key === "ResearchPack" && a.researchPack?.status !== "completed") return "attention";
  if (key === "LayoutStylePreviewAsset" && a.layoutStylePreviewAssets?.some((asset) => asset.status !== "generated")) return "attention";
  if (key === "LayoutStyleReview" && a.layoutStyleReview?.status !== "pass") return "attention";
  if (key === "SlideVisualReference" && a.slideVisualReferences?.some((asset) => asset.status !== "generated")) return "attention";
  if (key === "VisualReferenceReview" && a.visualReferenceReview?.status !== "pass") return "attention";
  if (key === "GeneratedAsset" && a.generatedAssets?.some((asset) => asset.status !== "generated")) return "attention";
  if (key === "LogicReview" && a.logicReview?.status !== "pass") return "attention";
  if (key === "VisualReview" && a.visualReview?.status !== "pass") return "attention";
  if (key === "RepairPatch" && a.repairPatches?.some((patch) => patch.status === "failed")) return "attention";
  if (key === "ExportResult" && a.exportResult?.status !== "ready") return "attention";
  return "ready";
}

function getArtifactSummary(run: WorkflowRun, key: (typeof artifactDefinitions)[number]["key"]): string {
  const a = run.artifacts;
  switch (key) {
    case "SourceDocument":
      return a.sourceDocument?.summary ?? "";
    case "AgentTaskPlan":
      return a.agentTaskPlan ? `${a.agentTaskPlan.length} 个任务环节已安排` : "";
    case "ContentChunks":
      return a.contentChunks ? `${a.contentChunks.length} 个主题块` : "";
    case "ContentBrief":
      return a.contentBrief?.topic ?? "";
    case "ResearchPack":
      return a.researchPack ? `${a.researchPack.status}，${a.researchPack.citations.length} 条引用` : "";
    case "DeckOutline":
      return a.deckOutline ? `${a.deckOutline.slides.length} 页大纲` : "";
    case "SlideStoryboard":
      return a.storyboards ? `${a.storyboards.length} 页 storyboard` : "";
    case "SlideContentPrompt":
      return a.slideContentPrompts ? `${a.slideContentPrompts.length} 页内容要求已整理` : "";
    case "SlideContent":
      return a.slideContents ? `${a.slideContents.length} 页文案` : "";
    case "DesignSystem":
      return a.designSystem?.name ?? "";
    case "LayoutStyleCandidate":
      return a.layoutStyleCandidates ? `${a.layoutStyleCandidates.length} 套候选风格` : "";
    case "LayoutStylePreviewPrompt":
      return a.layoutStylePreviewPrompts ? `${a.layoutStylePreviewPrompts.length} 套风格预览说明` : "";
    case "LayoutStylePreviewAsset":
      return a.layoutStylePreviewAssets
        ? `${a.layoutStylePreviewAssets.filter((asset) => asset.status === "generated").length}/${a.layoutStylePreviewAssets.length} 套风格预览图`
        : "";
    case "LayoutStyleReview":
      return a.layoutStyleReview ? `${a.layoutStyleReview.status}，${a.layoutStyleReview.issues.length} 个问题` : "";
    case "SlideVisualPrompt":
      return a.slideVisualPrompts ? `${a.slideVisualPrompts.length} 页画面说明已整理` : "";
    case "SlideVisualReference":
      return a.slideVisualReferences ? `${a.slideVisualReferences.length} 个整页参考图状态` : "";
    case "VisualReferenceReview":
      return a.visualReferenceReview ? `${a.visualReferenceReview.status}，${a.visualReferenceReview.issues.length} 个问题` : "";
    case "SlideLayerPlan":
      return a.slideLayerPlans ? `${a.slideLayerPlans.length} 页图层规划` : "";
    case "ImageLayerPrompt":
      return a.imagePrompts ? `${a.imagePrompts.length} 个补充图片说明` : "";
    case "GeneratedAsset":
      return a.generatedAssets ? `${a.generatedAssets.length} 个素材状态` : "";
    case "DeckSpec":
      return a.deckSpec ? `${a.deckSpec.slides.length} 页 PPTX 规格` : "";
    case "LogicReview":
      return a.logicReview ? `${a.logicReview.status}，${a.logicReview.issues.length} 个问题` : "";
    case "VisualReview":
      return a.visualReview ? `${a.visualReview.status}，${a.visualReview.issues.length} 个问题` : "";
    case "RepairPatch":
      return a.repairPatches ? `${a.repairPatches.length} 条修复记录` : "";
    case "ExportResult":
      return a.exportResult ? `${a.exportResult.status}，${a.exportResult.fileName}` : "";
  }
}
