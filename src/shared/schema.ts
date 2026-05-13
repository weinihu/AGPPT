import { z } from "zod";

const NormalizedRectSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0.01).max(1),
  h: z.number().min(0.01).max(1)
});

const BaseLayerSchema = NormalizedRectSchema.extend({
  id: z.string().min(1),
  name: z.string().min(1),
  order: z.number().int().nonnegative(),
  layerPrompt: z.string().min(8),
  opacity: z.number().min(0).max(1).default(1)
});

export const TextLayerSchema = BaseLayerSchema.extend({
  kind: z.literal("text"),
  role: z.enum(["title", "subtitle", "body", "caption", "kicker", "footer"]),
  text: z.string().min(1),
  fontSize: z.number().min(8).max(72),
  fontFace: z.string().default("Microsoft YaHei"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  bold: z.boolean().default(false),
  align: z.enum(["left", "center", "right"]).default("left"),
  valign: z.enum(["top", "mid", "bottom"]).default("top")
});

export const ShapeLayerSchema = BaseLayerSchema.extend({
  kind: z.literal("shape"),
  shape: z.enum(["rect", "roundRect", "ellipse", "line"]),
  fill: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  stroke: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  radius: z.number().min(0).max(24).optional()
});

export const ImageLayerSchema = BaseLayerSchema.extend({
  kind: z.literal("image"),
  prompt: z.string().min(20),
  negativePrompt: z.string().optional(),
  alt: z.string().min(1),
  assetId: z.string().optional(),
  assetUrl: z.string().optional(),
  assetStatus: z.enum(["prompt-only", "generated", "error"]).default("prompt-only"),
  fit: z.enum(["cover", "contain"]).default("cover")
});

export const LayerSchema = z.discriminatedUnion("kind", [
  TextLayerSchema,
  ShapeLayerSchema,
  ImageLayerSchema
]);

export const LayerGroupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  purpose: z.string().min(1),
  layerIds: z.array(z.string().min(1)).min(1)
});

export const WorkflowStageSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  owner: z.string().min(1),
  status: z.enum(["pending", "running", "complete", "skipped", "warning", "blocked"]),
  output: z.string().min(1)
});

export const WorkflowAgentSchema = z.object({
  role: z.string().min(1),
  responsibility: z.string().min(1),
  scope: z.string().min(1)
});

export const SlideReviewSchema = z.object({
  slideId: z.string().min(1),
  checks: z
    .array(
      z.object({
        name: z.string().min(1),
        status: z.enum(["pass", "warning", "fail"]),
        note: z.string().min(1)
      })
    )
    .min(1),
  repairPlan: z.string().default("")
});

export const DeckWorkflowSchema = z.object({
  orchestrator: z.string().min(1),
  stages: z.array(WorkflowStageSchema).min(1),
  agents: z.array(WorkflowAgentSchema).min(1),
  slideReviews: z.array(SlideReviewSchema).default([])
});

export const SlideSpecSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  purpose: z.string().min(1),
  layout: z.enum(["cover", "split", "section", "bullets", "summary"]),
  backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  visualPrompt: z.string().min(20),
  speakerNotes: z.string().default(""),
  layerGroups: z.array(LayerGroupSchema).min(1),
  layers: z.array(LayerSchema).min(2)
});

export const DeckSpecSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  sourceSummary: z.string().min(1),
  audience: z.string().default("通用读者"),
  style: z.enum(["executive", "research", "product", "minimal"]),
  language: z.enum(["zh", "en"]).default("zh"),
  outline: z.array(z.string()).min(1),
  theme: z.object({
    name: z.string().min(1),
    background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    surface: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    primary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    text: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    mutedText: z.string().regex(/^#[0-9a-fA-F]{6}$/)
  }),
  slides: z.array(SlideSpecSchema).min(1),
  workflow: DeckWorkflowSchema.optional(),
  reviewChecklist: z.array(z.string()).default([])
});

export const GenerateDeckOptionsSchema = z.object({
  slideCount: z.number().int().min(3).max(12).default(6),
  style: z.enum(["executive", "research", "product", "minimal"]).default("product"),
  audience: z.string().default("业务用户"),
  refineWithOpenAI: z.boolean().default(false)
});

export const GenerateDeckRequestSchema = z.object({
  text: z.string().min(1),
  options: GenerateDeckOptionsSchema.partial().default({})
});

export type TextLayer = z.infer<typeof TextLayerSchema>;
export type ShapeLayer = z.infer<typeof ShapeLayerSchema>;
export type ImageLayer = z.infer<typeof ImageLayerSchema>;
export type Layer = z.infer<typeof LayerSchema>;
export type LayerGroup = z.infer<typeof LayerGroupSchema>;
export type DeckWorkflow = z.infer<typeof DeckWorkflowSchema>;
export type SlideSpec = z.infer<typeof SlideSpecSchema>;
export type DeckSpec = z.infer<typeof DeckSpecSchema>;
export type GenerateDeckOptions = z.infer<typeof GenerateDeckOptionsSchema>;
