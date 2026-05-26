import { GeneratedAssetSchema, ImageLayerPrompt } from "../../shared/workflowSchema";
import type { GenerationMode } from "../../shared/schema";

export type WorkflowGenerationMode = GenerationMode;

export function readWorkflowGenerationMode(
  value?: string,
  env: NodeJS.ProcessEnv = process.env
): WorkflowGenerationMode {
  const configured = cleanMode(value) ?? cleanMode(env.OPENAI_WORKFLOW_MODE);
  return configured ?? "standard";
}

export function isFinalDeckRefinerEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isTruthy(env.OPENAI_ENABLE_FINAL_REFINER);
}

export function isLayerPlannerEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isTruthy(env.OPENAI_ENABLE_LAYER_PLANNER);
}

export function readWorkflowImageConcurrency(input: {
  generationMode?: WorkflowGenerationMode;
  env?: NodeJS.ProcessEnv;
} = {}): number {
  const env = input.env ?? process.env;
  const generationMode = input.generationMode ?? "standard";
  const fallback = generationMode === "full" ? 4 : generationMode === "fast" ? 2 : 3;
  return readInteger(env.OPENAI_IMAGE_CONCURRENCY, fallback, 1, 6);
}

export function readWorkflowImageRetries(env: NodeJS.ProcessEnv = process.env): number {
  return readInteger(env.OPENAI_IMAGE_RETRIES, 0, 0, 4);
}

export function resolveLocalImageAssetBudget(input: {
  promptCount: number;
  slideCount: number;
  env?: NodeJS.ProcessEnv;
}): number {
  const promptCount = Math.max(0, Math.floor(input.promptCount));
  if (promptCount === 0) return 0;

  const configured = readOptionalInteger(input.env?.OPENAI_LOCAL_IMAGE_ASSET_BUDGET, 0, promptCount);
  if (configured !== undefined) return configured;

  void input.slideCount;
  return 0;
}

export function resolveLayoutPreviewImageBudget(input: {
  mode: WorkflowGenerationMode;
  candidateCount: number;
  env?: NodeJS.ProcessEnv;
}): number {
  const candidateCount = Math.max(0, Math.floor(input.candidateCount));
  if (candidateCount === 0) return 0;

  const configured = readOptionalInteger(input.env?.OPENAI_LAYOUT_PREVIEW_IMAGE_BUDGET, 0, candidateCount);
  if (configured !== undefined) return configured;

  return input.mode === "full" ? candidateCount : 0;
}

export function splitImagePromptsByBudget(prompts: ImageLayerPrompt[], budget: number) {
  const safeBudget = Math.max(0, Math.min(prompts.length, Math.floor(budget)));
  const scheduledPrompts = prompts.slice(0, safeBudget);
  const skippedPrompts = prompts.slice(safeBudget);
  return {
    scheduledPrompts,
    skippedPrompts,
    scheduledIndexes: scheduledPrompts.map((_, index) => index)
  };
}

export function createSkippedImageAsset(prompt: ImageLayerPrompt) {
  return GeneratedAssetSchema.parse({
    id: `asset_${prompt.slideId}_${prompt.layerId}`,
    slideId: prompt.slideId,
    layerId: prompt.layerId,
    status: "skipped",
    error: "本轮为降低等待时间和图片成本未自动生成，可按图层单独重试生成。"
  });
}

function isTruthy(value: string | undefined): boolean {
  return /^(1|true|yes|on)$/i.test(value?.trim() ?? "");
}

function cleanMode(value: string | undefined): WorkflowGenerationMode | undefined {
  const clean = value?.trim();
  if (clean === "fast" || clean === "standard" || clean === "full") return clean;
  return undefined;
}

function readInteger(value: string | undefined, fallback: number, min: number, max: number): number {
  return readOptionalInteger(value, min, max) ?? fallback;
}

function readOptionalInteger(value: string | undefined, min: number, max: number): number | undefined {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}
