import {
  SlideVisualPromptSchema,
  WorkflowRun,
  WorkflowRunSchema
} from "../../shared/workflowSchema";
import { DeckSpec } from "../../shared/schema";
import { ImageProvider, defaultImageProvider } from "../services/openaiImage";
import { composePptx } from "./composePptx";
import { createImagePrompts } from "./createImagePrompts";
import { decomposeSlidePages } from "./decomposeSlidePages";
import { generateSlideVisualReferences } from "./generateSlideVisualReferences";
import { planSlideLayers } from "./planSlideLayers";
import { reviewVisual } from "./reviewVisual";
import { reviewVisualReferences } from "./reviewVisualReferences";
import type { VisualReferenceInspector } from "../workflow/orchestrator";

export async function regenerateSlideVisualReference(input: {
  run: WorkflowRun;
  slideId: string;
  instruction: string;
  imageProvider?: ImageProvider;
  visualReferenceInspector?: VisualReferenceInspector;
}): Promise<WorkflowRun> {
  const instruction = input.instruction.trim();
  if (!instruction) throw new Error("请输入这一页需要怎么修改。");

  const run = WorkflowRunSchema.parse(input.run);
  const prompts = [...required(run.artifacts.slideVisualPrompts, "slideVisualPrompts")];
  const basePrompt = prompts.find((prompt) => prompt.slideId === input.slideId);
  if (!basePrompt) throw new Error(`未找到 ${input.slideId} 的整页绘图提示词。`);

  const revisedPrompt = SlideVisualPromptSchema.parse({
    ...basePrompt,
    id: `${basePrompt.id}_revision`,
    prompt: [
      ensureRegenerationStyleLock(cleanRevisionPromptText(basePrompt.prompt), run),
      "User revision instruction for this exact slide page:",
      instruction,
      "Regenerate only this slide as a complete 1920x1080 16:9 PPT page image.",
      "Keep the same deck master template, typography system, color palette, footer format, punctuation style, and slide aspect ratio unless the user explicitly asks to change them.",
      "Keep existing slide facts and text accurate; only change the visual/page design according to the user instruction."
    ].join(" "),
    negativePrompt: ensureRegenerationNegativePrompt(basePrompt.negativePrompt)
  });

  const [nextReference] = await generateSlideVisualReferences([revisedPrompt], input.imageProvider ?? defaultImageProvider, {
    concurrency: 1,
    maxRetries: 1
  });
  if (nextReference.status !== "generated" || !nextReference.url) {
    throw new Error(nextReference.error ?? "这一页图片重新生成失败。");
  }

  const revisedPrompts = prompts.map((prompt) =>
    prompt.slideId === input.slideId
      ? revisedPrompt
      : SlideVisualPromptSchema.parse({
          ...prompt,
          prompt: ensureRegenerationStyleLock(cleanRevisionPromptText(prompt.prompt), run),
          negativePrompt: ensureRegenerationNegativePrompt(prompt.negativePrompt)
        })
  );
  run.artifacts.slideVisualPrompts = revisedPrompts;
  let reviewedReference = nextReference;
  if (input.visualReferenceInspector) {
    const inspected = await input.visualReferenceInspector([nextReference], {
      prompts: revisedPrompts,
      run
    });
    reviewedReference = inspected.find((reference) => reference.slideId === input.slideId) ?? nextReference;
  }

  const references = [...(run.artifacts.slideVisualReferences ?? [])];
  const referenceIndex = references.findIndex((reference) => reference.slideId === input.slideId);
  if (referenceIndex >= 0) references[referenceIndex] = reviewedReference;
  else references.push(reviewedReference);
  run.artifacts.slideVisualReferences = references;

  run.artifacts.visualReferenceReview = reviewVisualReferences(run.artifacts.slideVisualReferences, revisedPrompts);
  const blockingIssue = run.artifacts.visualReferenceReview.issues.find((issue) => issue.severity === "error");
  if (blockingIssue) {
    throw new Error(`Regenerated slide failed visual quality inspection: ${blockingIssue.message}`);
  }
  const sourceImages = run.artifacts.sourceDocument?.images ?? [];
  run.artifacts.slidePageBlueprints = decomposeSlidePages({
    designSystem: required(run.artifacts.designSystem, "designSystem"),
    slideContents: required(run.artifacts.slideContents, "slideContents"),
    storyboards: required(run.artifacts.storyboards, "storyboards"),
    visualReferences: run.artifacts.slideVisualReferences,
    sourceImages
  });
  run.artifacts.slideLayerPlans = planSlideLayers({
    designSystem: required(run.artifacts.designSystem, "designSystem"),
    slideContents: required(run.artifacts.slideContents, "slideContents"),
    storyboards: required(run.artifacts.storyboards, "storyboards"),
    visualReferences: run.artifacts.slideVisualReferences,
    pageBlueprints: run.artifacts.slidePageBlueprints,
    sourceImages
  });
  run.artifacts.imagePrompts = createImagePrompts(
    run.artifacts.slideLayerPlans,
    required(run.artifacts.designSystem, "designSystem")
  );
  run.artifacts.visualReview = reviewVisual({
    layerPlans: run.artifacts.slideLayerPlans,
    generatedAssets: run.artifacts.generatedAssets,
    slideVisualReferences: run.artifacts.slideVisualReferences,
    designSystem: required(run.artifacts.designSystem, "designSystem")
  });

  const result = await composePptx({
    outline: required(run.artifacts.deckOutline, "deckOutline"),
    designSystem: required(run.artifacts.designSystem, "designSystem"),
    layerPlans: run.artifacts.slideLayerPlans,
    imagePrompts: run.artifacts.imagePrompts,
    generatedAssets: run.artifacts.generatedAssets ?? [],
    slideVisualReferences: run.artifacts.slideVisualReferences,
    style: run.style as DeckSpec["style"]
  });
  run.artifacts.deckSpec = result.deckSpec;
  run.artifacts.exportResult = result.exportResult;
  run.currentStageId = "preview-edit";
  run.updatedAt = new Date().toISOString();

  return WorkflowRunSchema.parse(run);
}

function required<T>(value: T | undefined, name: string): T {
  if (value === undefined) {
    throw new Error(`缺少阶段产物：${name}`);
  }
  return value;
}

function cleanRevisionPromptText(value: string): string {
  return value
    .replace(/[.…]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function ensureRegenerationStyleLock(prompt: string, run: WorkflowRun): string {
  if (/PPT_MASTER_STYLE_LOCK/i.test(prompt)) return prompt;
  const designSystem = run.artifacts.designSystem;
  const templateCode = designSystem?.templateRules?.templateCode ?? "REPORT-MASTER-01";
  const colors = designSystem?.colors;
  const palette = colors
    ? `background=${colors.background}; surface=${colors.surface}; primary=${colors.primary}; accent=${colors.accent}; text=${colors.text}`
    : "preserve the existing deck palette";
  const lock = [
    "PPT_MASTER_STYLE_LOCK:",
    `template_id: ${templateCode}::single-slide-regeneration`,
    "canvas: 1920x1080 16:9",
    "title_anchor: preserve the same deck title anchor",
    `palette_roles: ${palette}`,
    "icon_system: same vector line icon family, no emoji icons",
    "footer_policy: no visible footer, no page number, no watermark",
    "spec_lock_rule: regenerate only this page while preserving the current deck template"
  ].join(" ");
  return `${lock} ${prompt}`;
}

function ensureRegenerationNegativePrompt(value: string): string {
  const required = "style drift, different template family, changed title anchor, changed palette, changed icon family";
  return /style drift/i.test(value) && /changed title anchor/i.test(value) ? value : `${required}, ${value}`;
}
