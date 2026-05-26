import {
  SlideVisualPrompt,
  SlideVisualReference,
  VisualReferenceReview,
  VisualReferenceReviewSchema
} from "../../shared/workflowSchema";
import { reviewSlideVisualPromptQuality } from "./presentationQuality";

export function reviewVisualReferences(
  references: SlideVisualReference[],
  prompts: SlideVisualPrompt[] = []
): VisualReferenceReview {
  const issues: VisualReferenceReview["issues"] = [];

  issues.push(...reviewSlideVisualPromptQuality(prompts));

  for (const prompt of prompts) {
    if (!hasCorruptPromptText(prompt.prompt)) continue;
    issues.push({
      id: `visual_prompt_corrupt_${prompt.slideId}`,
      severity: "error",
      slideId: prompt.slideId,
      layerId: prompt.layerId,
      message: "Full-slide image2 prompt contains corrupted source text such as repeated question marks.",
      suggestion: "Regenerate the content brief and visual prompt from valid UTF-8 source text before generating images."
    });
  }

  for (const prompt of prompts) {
    const hasReference = references.some((reference) => reference.slideId === prompt.slideId);
    if (hasReference) continue;

    issues.push({
      id: `visual_reference_missing_${prompt.slideId}`,
      severity: "error",
      slideId: prompt.slideId,
      layerId: "visual-reference",
      message: "Full-slide image2 visual is missing for this slide prompt.",
      suggestion: "Generate the full-slide 1920x1080 visual for this slide before layer planning and PPTX export."
    });
  }

  for (const reference of references) {
    for (const qualityIssue of reference.qualityIssues ?? []) {
      const prompt = prompts.find((item) => item.slideId === reference.slideId);
      if (isExpectedSourceFigureReserve(prompt, qualityIssue)) continue;
      issues.push({
        id: `visual_reference_quality_${qualityIssue.id}_${reference.slideId}`,
        severity: qualityIssue.severity,
        slideId: reference.slideId,
        layerId: reference.layerId,
        message: qualityIssue.message,
        suggestion:
          qualityIssue.severity === "error"
            ? "Regenerate this page image with stricter text readability, no clipping, and approved visible text only."
            : "Review this page image before PPTX export and regenerate if the issue affects presentation readability."
      });
    }

    if (reference.status === "generated" && reference.url) {
      if (!isUsableImageUrl(reference.url)) {
        issues.push({
          id: `visual_reference_invalid_url_${reference.slideId}`,
          severity: "error",
          slideId: reference.slideId,
          layerId: "visual-reference",
          message: "Full-slide visual reference is marked generated but does not contain a usable image URL.",
          suggestion: "Regenerate this page with image2 and keep the returned data:image or HTTPS image URL."
        });
      }

      if (reference.mimeType && !isImageMimeType(reference.mimeType)) {
        issues.push({
          id: `visual_reference_invalid_mime_${reference.slideId}`,
          severity: "error",
          slideId: reference.slideId,
          layerId: "visual-reference",
          message: `Full-slide visual reference has a non-image MIME type: ${reference.mimeType}.`,
          suggestion: "Regenerate this page and require an image/png, image/jpeg, or image/webp asset."
        });
      }

      continue;
    }

    issues.push({
      id: `visual_reference_${reference.status}_${reference.slideId}`,
      severity: reference.status === "skipped" ? "warning" : "error",
      slideId: reference.slideId,
      layerId: "visual-reference",
      message:
        reference.status === "skipped"
          ? "Full-slide visual reference generation was skipped."
          : `Full-slide visual reference is not usable: ${reference.error ?? reference.status}.`,
      suggestion:
        reference.status === "skipped"
          ? "Enable GPT Image to generate a page-level design target before layer planning."
          : "Regenerate the full-slide visual reference before deriving editable layers."
    });
  }

  return VisualReferenceReviewSchema.parse({
    status: issues.some((issue) => issue.severity === "error") ? "fail" : issues.length ? "warning" : "pass",
    issues
  });
}

function isExpectedSourceFigureReserve(
  prompt: SlideVisualPrompt | undefined,
  issue: { id: string; message: string }
): boolean {
  if (!prompt?.prompt.includes("actual uploaded document figure will be overlaid")) return false;
  const issueText = `${issue.id} ${issue.message}`.toLowerCase();
  return (
    issueText.includes("empty_content_panel") ||
    issueText.includes("empty content panel") ||
    issueText.includes("blank outlined container") ||
    issueText.includes("source figure") ||
    issueText.includes("source-figure")
  );
}

function hasCorruptPromptText(value: string): boolean {
  return /\?{2,}|�/.test(value);
}

function isUsableImageUrl(value: string): boolean {
  return /^data:image\/[a-z0-9.+-]+;base64,/i.test(value) || /^https?:\/\/\S+/i.test(value);
}

function isImageMimeType(value: string): boolean {
  return /^image\/(png|jpe?g|webp|gif|avif)$/i.test(value);
}
