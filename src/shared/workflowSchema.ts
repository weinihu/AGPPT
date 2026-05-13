import { z } from "zod";
import { DeckSpecSchema } from "./schema";

export const WORKFLOW_STAGE_DEFINITIONS = [
  { id: "parse-source", name: "文件上传与解析", owner: "文件解析器" },
  { id: "chunk-content", name: "长文清洗与分块", owner: "内容拆解代理" },
  { id: "build-brief", name: "主题与核心观点提炼", owner: "内容拆解代理" },
  { id: "research-domain", name: "行业/领域研究", owner: "领域研究代理" },
  { id: "create-outline", name: "总体叙事大纲", owner: "PPT 策划代理" },
  { id: "create-storyboards", name: "每页 Storyboard", owner: "PPT 策划代理" },
  { id: "generate-slide-content", name: "每页内容生成", owner: "内容生成代理" },
  { id: "create-design-system", name: "视觉系统设定", owner: "视觉导演代理" },
  { id: "plan-slide-layers", name: "每页图层规划", owner: "视觉导演代理" },
  { id: "create-image-prompts", name: "图片素材 Prompt 生成", owner: "绘图提示词代理" },
  { id: "generate-image-assets", name: "图片生成", owner: "图片生成代理" },
  { id: "compose-pptx", name: "PPTX 合成", owner: "PPTX 渲染器" },
  { id: "review-logic", name: "逻辑审查", owner: "逻辑审查代理" },
  { id: "review-visual", name: "视觉审查", owner: "视觉审查代理" },
  { id: "repair-issues", name: "局部修复", owner: "修复代理" },
  { id: "preview-edit", name: "用户预览与编辑", owner: "前端工作台" },
  { id: "download-delivery", name: "下载交付", owner: "导出模块" }
] as const;

export const WorkflowStatusSchema = z.enum(["idle", "running", "completed", "failed"]);
export const WorkflowStageStatusSchema = z.enum(["pending", "running", "completed", "warning", "failed", "skipped"]);

export const SourceDocumentSchema = z.object({
  id: z.string().min(1),
  fileName: z.string().min(1),
  kind: z.enum(["text", "markdown", "docx", "pdf"]),
  text: z.string().min(1),
  charCount: z.number().int().nonnegative(),
  lineCount: z.number().int().nonnegative(),
  summary: z.string().min(1)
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
  status: z.enum(["completed", "failed", "skipped"]),
  query: z.string().min(1),
  citations: z.array(ResearchCitationSchema),
  notes: z.array(z.string()).default([]),
  error: z.string().optional()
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
  imageStyle: z.string().min(1)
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
  editHint: z.string().min(1)
});

export const SlideLayerPlanSchema = z.object({
  slideId: z.string().min(1),
  title: z.string().min(1),
  backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  layers: z.array(LayerPlanSchema).min(2)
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
  sourceDocument: SourceDocumentSchema.optional(),
  contentChunks: z.array(ContentChunkSchema).optional(),
  contentBrief: ContentBriefSchema.optional(),
  researchPack: ResearchPackSchema.optional(),
  deckOutline: DeckOutlineSchema.optional(),
  storyboards: z.array(SlideStoryboardSchema).optional(),
  slideContents: z.array(SlideContentSchema).optional(),
  designSystem: DesignSystemSchema.optional(),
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
  stages: z.array(WorkflowStageStateSchema).length(WORKFLOW_STAGE_DEFINITIONS.length),
  artifacts: WorkflowArtifactsSchema.default({}),
  errors: z.array(z.object({ stageId: z.string(), message: z.string() })).default([]),
  createdAt: z.string(),
  updatedAt: z.string()
});

export type SourceDocument = z.infer<typeof SourceDocumentSchema>;
export type ContentChunk = z.infer<typeof ContentChunkSchema>;
export type ContentBrief = z.infer<typeof ContentBriefSchema>;
export type ResearchPack = z.infer<typeof ResearchPackSchema>;
export type DeckOutline = z.infer<typeof DeckOutlineSchema>;
export type SlideStoryboard = z.infer<typeof SlideStoryboardSchema>;
export type SlideContent = z.infer<typeof SlideContentSchema>;
export type DesignSystem = z.infer<typeof DesignSystemSchema>;
export type SlideLayerPlan = z.infer<typeof SlideLayerPlanSchema>;
export type ImageLayerPrompt = z.infer<typeof ImageLayerPromptSchema>;
export type GeneratedAsset = z.infer<typeof GeneratedAssetSchema>;
export type LogicReview = z.infer<typeof LogicReviewSchema>;
export type VisualReview = z.infer<typeof VisualReviewSchema>;
export type RepairPatch = z.infer<typeof RepairPatchSchema>;
export type ExportResult = z.infer<typeof ExportResultSchema>;
export type WorkflowStageState = z.infer<typeof WorkflowStageStateSchema>;
export type WorkflowRun = z.infer<typeof WorkflowRunSchema>;
export type WorkflowStageId = (typeof WORKFLOW_STAGE_DEFINITIONS)[number]["id"];

export type WorkflowEvent = {
  type: "workflow.created" | "stage.started" | "stage.completed" | "stage.warning" | "stage.failed" | "artifact.updated" | "workflow.completed";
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
}): WorkflowRun {
  const now = new Date().toISOString();
  return WorkflowRunSchema.parse({
    id: `run_${Math.random().toString(36).slice(2, 10)}`,
    status: "idle",
    currentStageId: WORKFLOW_STAGE_DEFINITIONS[0].id,
    inputName: input.inputName,
    slideCount: input.slideCount,
    style: input.style,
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
