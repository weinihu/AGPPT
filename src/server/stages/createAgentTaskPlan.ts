import { AgentTask, AgentTaskSchema } from "../../shared/workflowSchema";

const agentTasks: AgentTask[] = [
  {
    id: "orchestrator",
    role: "主控编排器",
    responsibility: "统一调度所有子代理，保存中间产物，暴露失败、警告和可重试状态。",
    stageIds: ["parse-source", "chunk-content", "build-brief", "download-delivery"],
    inputArtifacts: ["SourceDocument"],
    outputArtifacts: ["AgentTaskPlan", "ExportResult"],
    qualityGate: "必须保证每个阶段有真实状态，不可把失败或跳过伪装为完成。",
    modelPolicy: "local orchestration"
  },
  {
    id: "content-analysis-agent",
    role: "内容拆解代理",
    responsibility: "解析长文结构，按主题和信息密度分块，提炼主题、受众、核心论点和结论。",
    stageIds: ["chunk-content", "build-brief"],
    inputArtifacts: ["SourceDocument"],
    outputArtifacts: ["ContentChunks", "ContentBrief"],
    qualityGate: "必须按主题分块，不可机械截断；核心观点必须来自原文。",
    modelPolicy: "local first, gpt-5.4-mini for optional summarization"
  },
  {
    id: "research-agent",
    role: "领域研究代理",
    responsibility: "搜索领域背景、竞品和公开资料，整理可引用观点并过滤无关结果。",
    stageIds: ["research-domain"],
    inputArtifacts: ["ContentBrief"],
    outputArtifacts: ["ResearchPack"],
    qualityGate: "引用必须与主题相关；联网失败或结果不相关时必须显示失败/不足，不可假装完成。",
    modelPolicy: "search provider + gpt-5.4-mini for low-cost synthesis"
  },
  {
    id: "planning-agent",
    role: "PPT 策划代理",
    responsibility: "规划页数、章节、叙事顺序和每页 storyboard。",
    stageIds: ["create-outline", "create-storyboards"],
    inputArtifacts: ["ContentBrief", "ContentChunks", "ResearchPack"],
    outputArtifacts: ["DeckOutline", "SlideStoryboard"],
    qualityGate: "每页目的必须清楚，前后逻辑必须能支撑汇报。",
    modelPolicy: "local planner, gpt-5.4-mini when content volume is high"
  },
  {
    id: "content-generation-agent",
    role: "内容生成代理",
    responsibility: "生成每页汇报内容提示词、标题、要点、备注和引用绑定。",
    stageIds: ["generate-slide-content"],
    inputArtifacts: ["ContentChunks", "ResearchPack", "SlideStoryboard"],
    outputArtifacts: ["SlideContentPrompt", "SlideContent"],
    qualityGate: "文字必须适合 PPT 展示，必须避免长段复制和未引用的外部事实。",
    modelPolicy: "gpt-5.4-mini for draft, gpt-5.5 only for high-value final synthesis"
  },
  {
    id: "visual-director-agent",
    role: "视觉导演代理",
    responsibility: "设定统一设计系统，生成整页视觉参考 prompt，并把参考图拆成可编辑图层规划。",
    stageIds: ["create-design-system", "create-slide-visual-prompts", "plan-slide-layers"],
    inputArtifacts: ["SlideContent", "SlideContentPrompt", "SlideStoryboard"],
    outputArtifacts: ["DesignSystem", "SlideVisualPrompt", "SlideLayerPlan"],
    qualityGate: "风格必须统一；当前交付版本必须把 image2 生成的完整页面图当最终可见页，避免再叠加重复文字；后续拆层作为单独迭代。",
    modelPolicy: "gpt-5.5 for vision-to-layer planning"
  },
  {
    id: "image-prompt-agent",
    role: "绘图提示词代理",
    responsibility: "只为 image 图层生成局部图片素材 prompt、negativePrompt、alt 和用途。",
    stageIds: ["create-image-prompts"],
    inputArtifacts: ["SlideLayerPlan", "DesignSystem"],
    outputArtifacts: ["ImageLayerPrompt"],
    qualityGate: "必须绑定 slideId/layerId，必须要求 no text/no watermark/no full slide screenshot。",
    modelPolicy: "local prompt builder, gpt-5.4-mini optional"
  },
  {
    id: "image-generation-agent",
    role: "图片生成代理",
    responsibility: "调用 image2 生成整页视觉参考图和局部图片素材，逐页/逐层返回真实状态。",
    stageIds: ["generate-slide-visual-references", "generate-image-assets"],
    inputArtifacts: ["SlideVisualPrompt", "ImageLayerPrompt"],
    outputArtifacts: ["SlideVisualReference", "GeneratedAsset"],
    qualityGate: "图片生成失败必须保留 error，可重试；不可用 prompt 占位假装生成成功。",
    modelPolicy: "gpt-image-2"
  },
  {
    id: "logic-review-agent",
    role: "逻辑审查代理",
    responsibility: "检查前后矛盾、重复、遗漏、引用匹配和页面顺序。",
    stageIds: ["review-logic"],
    inputArtifacts: ["DeckOutline", "SlideContent", "ResearchPack"],
    outputArtifacts: ["LogicReview"],
    qualityGate: "不可默认全部 pass；必须给出具体 slideId/layerId 或全局问题。",
    modelPolicy: "local deterministic review, gpt-5.5 optional for final audit"
  },
  {
    id: "visual-review-agent",
    role: "视觉审查代理",
    responsibility: "检查视觉参考、图层遮挡、溢出、拥挤、对比度、图片状态和风格统一。",
    stageIds: ["review-visual-references", "review-visual"],
    inputArtifacts: ["SlideVisualReference", "SlideLayerPlan", "GeneratedAsset"],
    outputArtifacts: ["VisualReferenceReview", "VisualReview"],
    qualityGate: "必须指出具体问题，不可忽略会影响汇报交付的视觉缺陷。",
    modelPolicy: "local deterministic review, gpt-5.5 vision review optional"
  },
  {
    id: "repair-agent",
    role: "修复代理",
    responsibility: "根据审查结果只修复失败页或失败图层，并重新合成受影响 PPTX。",
    stageIds: ["repair-issues", "compose-pptx", "preview-edit"],
    inputArtifacts: ["LogicReview", "VisualReview", "SlideContent", "SlideLayerPlan"],
    outputArtifacts: ["RepairPatch", "DeckSpec", "ExportResult"],
    qualityGate: "必须局部修复，不可整套推倒重来；修复后需要重新审查受影响页面。",
    modelPolicy: "local repair first, gpt-5.5 for complex repair"
  }
];

export function createAgentTaskPlan(): AgentTask[] {
  return agentTasks.map((task) => AgentTaskSchema.parse(task));
}
