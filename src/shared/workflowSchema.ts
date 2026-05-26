import { z } from "zod";
import { DeckSpecSchema, GenerationModeSchema, PresentationProfileSchema } from "./schema";

const WORKFLOW_STAGE_DEFINITIONS_RAW = [
  { id: "parse-source", name: "文件上传与解析", owner: "文件解析器" },
  { id: "chunk-content", name: "长文清洗与分块", owner: "内容拆解代理" },
  { id: "build-brief", name: "主题与核心观点提炼", owner: "内容拆解代理" },
  { id: "research-domain", name: "行业/领域研究", owner: "领域研究代理" },
  { id: "create-outline", name: "总体叙事大纲", owner: "PPT 策划代理" },
  { id: "create-storyboards", name: "每页 Storyboard", owner: "PPT 策划代理" },
  { id: "generate-slide-content", name: "每页内容生成", owner: "内容生成代理" },
  { id: "create-design-system", name: "视觉系统设定", owner: "视觉导演代理" },
  { id: "create-layout-style-candidates", name: "同类六套排版方案", owner: "视觉导演代理" },
  { id: "create-layout-style-preview-prompts", name: "全页预览 Prompt", owner: "绘图提示词代理" },
  { id: "generate-layout-style-previews", name: "六套总预览图生成", owner: "图片生成代理" },
  { id: "review-layout-style-candidates", name: "排版方案审查", owner: "视觉审查代理" },
  { id: "create-slide-visual-prompts", name: "整页视觉参考 Prompt", owner: "视觉导演代理" },
  { id: "generate-slide-visual-references", name: "整页视觉参考图生成", owner: "图片生成代理" },
  { id: "review-visual-references", name: "整页视觉参考审查", owner: "视觉审查代理" },
  { id: "plan-slide-layers", name: "每页图层规划", owner: "视觉导演代理" },
  { id: "create-image-prompts", name: "图片素材 Prompt 生成", owner: "绘图提示词代理" },
  { id: "generate-image-assets", name: "图片生成", owner: "图片生成代理" },
  { id: "review-logic", name: "逻辑审查", owner: "逻辑审查代理" },
  { id: "review-visual", name: "视觉审查", owner: "视觉审查代理" },
  { id: "repair-issues", name: "局部修复", owner: "修复代理" },
  { id: "compose-pptx", name: "PPTX 合成", owner: "PPTX 渲染器" },
  { id: "preview-edit", name: "用户预览与编辑", owner: "前端工作台" },
  { id: "download-delivery", name: "下载交付", owner: "导出模块" }
] as const;

const WORKFLOW_STAGE_ORDER = [
  "parse-source",
  "chunk-content",
  "build-brief",
  "research-domain",
  "create-outline",
  "create-storyboards",
  "generate-slide-content",
  "create-design-system",
  "create-layout-style-candidates",
  "create-layout-style-preview-prompts",
  "generate-layout-style-previews",
  "review-layout-style-candidates",
  "create-slide-visual-prompts",
  "generate-slide-visual-references",
  "review-visual-references",
  "plan-slide-layers",
  "create-image-prompts",
  "generate-image-assets",
  "review-logic",
  "review-visual",
  "repair-issues",
  "compose-pptx",
  "preview-edit",
  "download-delivery"
] as const;

export const WORKFLOW_STAGE_DEFINITIONS = WORKFLOW_STAGE_ORDER.map((id) => {
  const stage = WORKFLOW_STAGE_DEFINITIONS_RAW.find((item) => item.id === id);
  if (!stage) throw new Error(`Missing workflow stage: ${id}`);
  return stage;
}) as unknown as typeof WORKFLOW_STAGE_DEFINITIONS_RAW;

export const WorkflowStatusSchema = z.enum(["idle", "running", "awaiting_selection", "completed", "failed"]);
export const WorkflowStageStatusSchema = z.enum(["pending", "running", "completed", "warning", "failed", "skipped"]);
export const WorkflowRunOptionsSchema = z
  .object({
    audience: z.string().optional(),
    pptTypeId: z.string().optional(),
    requirementIds: z.array(z.string().min(1)).optional(),
    presentationProfile: PresentationProfileSchema.optional(),
    refineWithOpenAI: z.boolean().default(false),
    generateImages: z.boolean().default(false),
    generationMode: GenerationModeSchema.default("standard"),
    slideCountMode: z.enum(["auto", "manual"]).default("manual"),
    pauseForLayoutChoice: z.boolean().default(false),
    selectedLayoutStyleCandidateId: z.string().optional()
  })
  .default({
    refineWithOpenAI: false,
    generateImages: false,
    generationMode: "standard",
    slideCountMode: "manual",
    pauseForLayoutChoice: false
  });

export const SourceDocumentImageSchema = z.object({
  id: z.string().min(1),
  source: z.enum(["docx", "pdf", "markdown", "text"]),
  mimeType: z.string().min(1),
  dataUrl: z.string().startsWith("data:image/"),
  alt: z.string().default("Source document image"),
  page: z.number().int().positive().optional(),
  byteLength: z.number().int().nonnegative().optional()
});

export const SourceDocumentSchema = z.object({
  id: z.string().min(1),
  fileName: z.string().min(1),
  kind: z.enum(["text", "markdown", "docx", "pdf"]),
  text: z.string().min(1),
  charCount: z.number().int().nonnegative(),
  lineCount: z.number().int().nonnegative(),
  summary: z.string().min(1),
  images: z.array(SourceDocumentImageSchema).default([])
});

export const ContentChunkSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  text: z.string().min(1),
  startOffset: z.number().int().nonnegative(),
  endOffset: z.number().int().nonnegative(),
  importance: z.enum(["high", "medium", "low"])
});

export const ContentBriefSchema = z.object({
  topic: z.string().min(1),
  audience: z.string().min(1),
  coreClaims: z.array(z.string().min(1)).min(1),
  informationHierarchy: z.array(z.string().min(1)).min(1),
  keyTakeaways: z.array(z.string().min(1)).min(1)
});

export const ResearchCitationSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  url: z.string().url(),
  source: z.string().min(1),
  summary: z.string().min(1),
  usablePoint: z.string().min(1)
});

export const ResearchPackSchema = z.object({
  status: z.enum(["completed", "failed", "skipped", "source-only"]),
  query: z.string().min(1),
  citations: z.array(ResearchCitationSchema),
  notes: z.array(z.string()).default([]),
  error: z.string().optional()
});

export const PageCountRecommendationSchema = z.object({
  chunkCount: z.number().int().nonnegative(),
  charCount: z.number().int().nonnegative(),
  highImportanceCount: z.number().int().nonnegative(),
  recommendedSlideCount: z.number().int().min(3).max(12),
  mode: z.enum(["auto", "manual"]),
  reason: z.string().min(1),
  adjustableRange: z.object({
    min: z.number().int().min(1),
    max: z.number().int().min(1)
  })
});

export const AgentTaskSchema = z.object({
  id: z.string().min(1),
  role: z.string().min(1),
  responsibility: z.string().min(1),
  stageIds: z.array(z.string().min(1)).min(1),
  inputArtifacts: z.array(z.string().min(1)).min(1),
  outputArtifacts: z.array(z.string().min(1)).min(1),
  qualityGate: z.string().min(1),
  modelPolicy: z.string().min(1)
});

export const DeckOutlineSlideSchema = z.object({
  slideId: z.string().min(1),
  section: z.string().min(1),
  title: z.string().min(1),
  purpose: z.string().min(1),
  narrativeLink: z.string().min(1)
});

export const DeckOutlineSchema = z.object({
  title: z.string().min(1),
  audience: z.string().min(1),
  thesis: z.string().min(1),
  slides: z.array(DeckOutlineSlideSchema).min(1)
});

export const SlideStoryboardSchema = z.object({
  slideId: z.string().min(1),
  goal: z.string().min(1),
  title: z.string().min(1),
  sequence: z.array(z.string().min(1)).min(1),
  keyMessage: z.string().min(1),
  visualExpression: z.string().min(1),
  speakerNoteDirection: z.string().min(1)
});

export const SlideContentSchema = z.object({
  slideId: z.string().min(1),
  title: z.string().min(1),
  bullets: z.array(z.string().min(1)).min(1).max(5),
  chartSuggestion: z.string().min(1),
  speakerNotes: z.string().min(1),
  citationIds: z.array(z.string()).default([])
});

export const SlideContentPromptSchema = z.object({
  id: z.string().min(1),
  slideId: z.string().min(1),
  title: z.string().min(1),
  pageGoal: z.string().min(1),
  reportPrompt: z.string().min(20),
  sourceChunkIds: z.array(z.string().min(1)).min(1),
  citationIds: z.array(z.string()).default([]),
  constraints: z.array(z.string().min(1)).min(1)
});

export const DesignSystemSchema = z.object({
  name: z.string().min(1),
  fontFamily: z.string().min(1),
  titleSize: z.number().min(8),
  bodySize: z.number().min(8),
  colors: z.object({
    background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    surface: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    primary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    text: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    muted: z.string().regex(/^#[0-9a-fA-F]{6}$/)
  }),
  spacingRule: z.string().min(1),
  shapeStyle: z.string().min(1),
  imageStyle: z.string().min(1),
  templateRules: z.object({
    templateCode: z.string().min(1),
    brandMark: z.string().min(1),
    titleAnchor: z.string().min(1),
    footerFormat: z.string().min(1),
    dividerRule: z.string().min(1),
    punctuation: z.string().min(1),
    terminology: z.array(z.string().min(1)).min(1)
  })
});

export const LayoutStyleCandidateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  displayName: z.string().min(1),
  reportCategory: z.enum(["executive", "research", "product", "minimal"]),
  contentDensity: z.enum(["explanatory", "balanced", "visual-led", "structured"]).default("balanced"),
  textImageBalance: z.string().default("Balanced text and visual structure."),
  format: z.string().min(1),
  visualTone: z.string().min(1),
  palette: z.string().min(1),
  layoutPattern: z.string().min(1),
  bestFor: z.string().min(1),
  layoutSignature: z.string().min(1),
  styleContract: z.string().min(1),
  hardConstraints: z.array(z.string().min(1)).min(1),
  softConstraints: z.array(z.string().min(1)).min(1),
  positiveExamples: z.array(z.string().min(1)).min(1),
  negativeExamples: z.array(z.string().min(1)).min(1)
});

export const LayoutStylePreviewPromptSchema = z.object({
  id: z.string().min(1),
  candidateId: z.string().min(1),
  slideId: z.string().min(1),
  reportCategory: z.enum(["executive", "research", "product", "minimal"]),
  layoutSignature: z.string().min(1),
  renderSize: z.literal("1920x1080"),
  aspectRatio: z.literal("16:9"),
  prompt: z.string().min(20),
  negativePrompt: z.string().min(1)
});

export const LayoutStylePreviewAssetSchema = z.object({
  id: z.string().min(1),
  candidateId: z.string().min(1),
  status: z.enum(["pending", "generating", "generated", "error", "skipped"]),
  url: z.string().optional(),
  mimeType: z.string().optional(),
  error: z.string().optional()
});

export const LayoutStyleReviewSchema = z.object({
  status: z.enum(["pass", "warning", "fail"]),
  selectedCandidateId: z.string().optional(),
  issues: z.array(
    z.object({
      id: z.string().min(1),
      severity: z.enum(["info", "warning", "error"]),
      candidateId: z.string().optional(),
      slideId: z.string().optional(),
      layerId: z.string().optional(),
      message: z.string().min(1),
      suggestion: z.string().min(1)
    })
  )
});

export const LayerPlanSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["text", "shape", "chart", "image", "icon", "footer", "note"]),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0.01).max(1),
  h: z.number().min(0.01).max(1),
  zIndex: z.number().int().nonnegative(),
  content: z.string().default(""),
  editable: z.boolean().default(true),
  visible: z.boolean().default(true),
  editHint: z.string().min(1)
});

export const SlideLayerPlanSchema = z.object({
  slideId: z.string().min(1),
  title: z.string().min(1),
  backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  layers: z.array(LayerPlanSchema).min(2)
});

export const SlideVisualPromptSchema = z.object({
  id: z.string().min(1),
  slideId: z.string().min(1),
  layerId: z.literal("visual-reference"),
  prompt: z.string().min(20),
  negativePrompt: z.string().min(1),
  style: z.string().min(1),
  aspectRatio: z.string().min(1),
  alt: z.string().min(1),
  usage: z.string().min(1)
});

export const SlideVisualReferenceSchema = z.object({
  id: z.string().min(1),
  slideId: z.string().min(1),
  layerId: z.literal("visual-reference"),
  status: z.enum(["pending", "generating", "generated", "error", "skipped"]),
  url: z.string().optional(),
  mimeType: z.string().optional(),
  error: z.string().optional(),
  qualityIssues: z
    .array(
      z.object({
        id: z.string().min(1),
        severity: z.enum(["warning", "error"]),
        message: z.string().min(1)
      })
    )
    .optional()
});

export const SlidePageBlueprintRegionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["text", "shape", "chart", "image", "icon", "footer", "note"]),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0.01).max(1),
  h: z.number().min(0.01).max(1),
  zIndex: z.number().int().nonnegative(),
  content: z.string().default(""),
  editable: z.boolean().default(true),
  visible: z.boolean().default(true),
  editHint: z.string().min(1),
  visualRole: z.string().min(1),
  confidence: z.number().min(0).max(1)
});

export const SlidePageBlueprintSchema = z.object({
  id: z.string().min(1),
  slideId: z.string().min(1),
  title: z.string().min(1),
  sourceImageId: z.string().optional(),
  sourceImageStatus: z.enum(["generated", "missing", "error", "skipped"]),
  decompositionMode: z.enum(["image-guided", "storyboard-fallback"]),
  layoutIntent: z.string().min(1),
  regions: z.array(SlidePageBlueprintRegionSchema).min(2),
  warnings: z.array(z.string()).default([])
});

export const ImageLayerPromptSchema = z.object({
  id: z.string().min(1),
  slideId: z.string().min(1),
  layerId: z.string().min(1),
  prompt: z.string().min(20),
  negativePrompt: z.string().min(1),
  style: z.string().min(1),
  aspectRatio: z.string().min(1),
  alt: z.string().min(1),
  usage: z.string().min(1)
});

export const GeneratedAssetSchema = z.object({
  id: z.string().min(1),
  slideId: z.string().min(1),
  layerId: z.string().min(1),
  status: z.enum(["pending", "generating", "generated", "error", "skipped"]),
  url: z.string().optional(),
  mimeType: z.string().optional(),
  error: z.string().optional()
});

export const ReviewIssueSchema = z.object({
  id: z.string().min(1),
  severity: z.enum(["info", "warning", "error"]),
  slideId: z.string().optional(),
  layerId: z.string().optional(),
  message: z.string().min(1),
  suggestion: z.string().min(1)
});

export const LogicReviewSchema = z.object({
  status: z.enum(["pass", "warning", "fail"]),
  issues: z.array(ReviewIssueSchema)
});

export const VisualReviewSchema = z.object({
  status: z.enum(["pass", "warning", "fail"]),
  issues: z.array(ReviewIssueSchema)
});

export const VisualReferenceReviewSchema = z.object({
  status: z.enum(["pass", "warning", "fail"]),
  issues: z.array(ReviewIssueSchema)
});

export const RepairPatchSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["not-needed", "applied", "failed"]),
  slideId: z.string().optional(),
  layerId: z.string().optional(),
  reason: z.string().min(1),
  changeSummary: z.string().min(1)
});

export const ExportResultSchema = z.object({
  status: z.enum(["pending", "ready", "failed"]),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  byteLength: z.number().int().nonnegative(),
  error: z.string().optional()
});

export const WorkflowStageStateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  owner: z.string().min(1),
  status: WorkflowStageStatusSchema,
  summary: z.string().default("等待执行"),
  startedAt: z.string().optional(),
  completedAt: z.string().optional(),
  error: z.string().optional()
});

export const WorkflowArtifactsSchema = z.object({
  agentTaskPlan: z.array(AgentTaskSchema).optional(),
  sourceDocument: SourceDocumentSchema.optional(),
  contentChunks: z.array(ContentChunkSchema).optional(),
  contentBrief: ContentBriefSchema.optional(),
  researchPack: ResearchPackSchema.optional(),
  pageCountRecommendation: PageCountRecommendationSchema.optional(),
  deckOutline: DeckOutlineSchema.optional(),
  storyboards: z.array(SlideStoryboardSchema).optional(),
  slideContentPrompts: z.array(SlideContentPromptSchema).optional(),
  slideContents: z.array(SlideContentSchema).optional(),
  designSystem: DesignSystemSchema.optional(),
  layoutStyleCandidates: z.array(LayoutStyleCandidateSchema).optional(),
  layoutStylePreviewPrompts: z.array(LayoutStylePreviewPromptSchema).optional(),
  layoutStylePreviewAssets: z.array(LayoutStylePreviewAssetSchema).optional(),
  layoutStyleReview: LayoutStyleReviewSchema.optional(),
  slideVisualPrompts: z.array(SlideVisualPromptSchema).optional(),
  slideVisualReferences: z.array(SlideVisualReferenceSchema).optional(),
  visualReferenceReview: VisualReferenceReviewSchema.optional(),
  slidePageBlueprints: z.array(SlidePageBlueprintSchema).optional(),
  slideLayerPlans: z.array(SlideLayerPlanSchema).optional(),
  imagePrompts: z.array(ImageLayerPromptSchema).optional(),
  generatedAssets: z.array(GeneratedAssetSchema).optional(),
  deckSpec: DeckSpecSchema.optional(),
  logicReview: LogicReviewSchema.optional(),
  visualReview: VisualReviewSchema.optional(),
  repairPatches: z.array(RepairPatchSchema).optional(),
  exportResult: ExportResultSchema.optional()
});

export const WorkflowRunSchema = z.object({
  id: z.string().min(1),
  status: WorkflowStatusSchema,
  currentStageId: z.string().min(1),
  inputName: z.string().min(1),
  slideCount: z.number().int().min(1),
  style: z.enum(["executive", "research", "product", "minimal"]),
  options: WorkflowRunOptionsSchema,
  stages: z.array(WorkflowStageStateSchema).length(WORKFLOW_STAGE_DEFINITIONS.length),
  artifacts: WorkflowArtifactsSchema.default({}),
  errors: z.array(z.object({ stageId: z.string(), message: z.string() })).default([]),
  createdAt: z.string(),
  updatedAt: z.string()
});

export type SourceDocument = z.infer<typeof SourceDocumentSchema>;
export type SourceDocumentImage = z.infer<typeof SourceDocumentImageSchema>;
export type ContentChunk = z.infer<typeof ContentChunkSchema>;
export type ContentBrief = z.infer<typeof ContentBriefSchema>;
export type ResearchPack = z.infer<typeof ResearchPackSchema>;
export type PageCountRecommendation = z.infer<typeof PageCountRecommendationSchema>;
export type AgentTask = z.infer<typeof AgentTaskSchema>;
export type DeckOutline = z.infer<typeof DeckOutlineSchema>;
export type SlideStoryboard = z.infer<typeof SlideStoryboardSchema>;
export type SlideContentPrompt = z.infer<typeof SlideContentPromptSchema>;
export type SlideContent = z.infer<typeof SlideContentSchema>;
export type DesignSystem = z.infer<typeof DesignSystemSchema>;
export type LayoutStyleCandidate = z.infer<typeof LayoutStyleCandidateSchema>;
export type LayoutStylePreviewPrompt = z.infer<typeof LayoutStylePreviewPromptSchema>;
export type LayoutStylePreviewAsset = z.infer<typeof LayoutStylePreviewAssetSchema>;
export type LayoutStyleReview = z.infer<typeof LayoutStyleReviewSchema>;
export type SlideLayerPlan = z.infer<typeof SlideLayerPlanSchema>;
export type SlideVisualPrompt = z.infer<typeof SlideVisualPromptSchema>;
export type SlideVisualReference = z.infer<typeof SlideVisualReferenceSchema>;
export type SlidePageBlueprint = z.infer<typeof SlidePageBlueprintSchema>;
export type ImageLayerPrompt = z.infer<typeof ImageLayerPromptSchema>;
export type GeneratedAsset = z.infer<typeof GeneratedAssetSchema>;
export type LogicReview = z.infer<typeof LogicReviewSchema>;
export type VisualReview = z.infer<typeof VisualReviewSchema>;
export type VisualReferenceReview = z.infer<typeof VisualReferenceReviewSchema>;
export type RepairPatch = z.infer<typeof RepairPatchSchema>;
export type ExportResult = z.infer<typeof ExportResultSchema>;
export type WorkflowRunOptions = z.infer<typeof WorkflowRunOptionsSchema>;
export type WorkflowStageState = z.infer<typeof WorkflowStageStateSchema>;
export type WorkflowRun = z.infer<typeof WorkflowRunSchema>;
export type WorkflowStageId = (typeof WORKFLOW_STAGE_DEFINITIONS)[number]["id"];

export type WorkflowEvent = {
  type:
    | "workflow.created"
    | "workflow.awaiting_selection"
    | "stage.started"
    | "stage.completed"
    | "stage.warning"
    | "stage.failed"
    | "artifact.updated"
    | "workflow.completed";
  runId: string;
  stageId?: string;
  message: string;
  run?: WorkflowRun;
  artifactKey?: keyof WorkflowRun["artifacts"];
};

export function createInitialWorkflowRun(input: {
  inputName: string;
  slideCount: number;
  style: WorkflowRun["style"];
  options?: Partial<WorkflowRunOptions>;
}): WorkflowRun {
  const now = new Date().toISOString();
  return WorkflowRunSchema.parse({
    id: `run_${Math.random().toString(36).slice(2, 10)}`,
    status: "idle",
    currentStageId: WORKFLOW_STAGE_DEFINITIONS[0].id,
    inputName: input.inputName,
    slideCount: input.slideCount,
    style: input.style,
    options: input.options ?? {},
    stages: WORKFLOW_STAGE_DEFINITIONS.map((stage) => ({
      ...stage,
      status: "pending",
      summary: "等待执行"
    })),
    artifacts: {},
    errors: [],
    createdAt: now,
    updatedAt: now
  });
}
