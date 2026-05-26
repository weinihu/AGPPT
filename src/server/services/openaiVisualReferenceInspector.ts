import OpenAI from "openai";
import { z } from "zod";
import { SlideVisualPrompt, SlideVisualReference } from "../../shared/workflowSchema";
import { parseJsonObjectFromText } from "../openai/refinement";
import { OpenAIConfig, readOpenAIConfig } from "../openai/config";
import type { VisualReferenceInspector } from "../workflow/orchestrator";

type OpenAIVisualInspectionClient = {
  responses: {
    create: (request: Record<string, unknown>, options?: { signal?: AbortSignal }) => Promise<unknown>;
  };
};

type OpenAIVisualReferenceInspectorOptions = {
  env?: NodeJS.ProcessEnv;
  createClient?: (config: OpenAIConfig) => OpenAIVisualInspectionClient;
};

const VISUAL_INSPECTION_BATCH_SIZE = 3;

const VisualInspectionIssueSchema = z.object({
  id: z.string().min(1),
  severity: z.enum(["warning", "error"]),
  message: z.string().min(1)
});

const VisualInspectionResponseSchema = z.object({
  slides: z
    .array(
      z.object({
        slideId: z.string().min(1),
        issues: z.array(VisualInspectionIssueSchema).default([])
      })
    )
    .default([])
});

export function createOpenAIVisualReferenceInspector(
  options: OpenAIVisualReferenceInspectorOptions = {}
): VisualReferenceInspector {
  return async (references, context) => {
    const env = options.env ?? process.env;
    const config = readOpenAIConfig(env, "quality");
    const inspectable = references.filter((reference) => reference.status === "generated" && reference.url);

    if (!config.apiKey || inspectable.length === 0) {
      return references;
    }

    const client =
      options.createClient?.(config) ??
      (new OpenAI({
        apiKey: config.apiKey,
        baseURL: config.baseURL,
        timeout: config.timeoutMs
      }) as unknown as OpenAIVisualInspectionClient);

    const reviewedSlides: Array<z.infer<typeof VisualInspectionResponseSchema>["slides"][number]> = [];
    for (const batch of chunkArray(inspectable, VISUAL_INSPECTION_BATCH_SIZE)) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
      try {
        const response = await client.responses.create(buildVisualInspectionRequest(batch, context.prompts, config), {
          signal: controller.signal
        });
        const parsed = VisualInspectionResponseSchema.parse(parseJsonObjectFromText(extractResponseText(response)));
        reviewedSlides.push(...parsed.slides);
      } catch (error) {
        const message = controller.signal.aborted
          ? `Visual inspection exceeded ${Math.round(config.timeoutMs / 1000)} seconds.`
          : toErrorMessage(error);
        reviewedSlides.push(
          ...batch.map((reference) => ({
            slideId: reference.slideId,
            issues: [
              {
                id: "visual_inspection_unavailable",
                severity: "error" as const,
                message: `Visual quality inspection failed before PPTX export: ${message}`
              }
            ]
          }))
        );
      } finally {
        clearTimeout(timeout);
      }
    }
    return mergeQualityIssues(references, reviewedSlides);
  };
}

export const defaultVisualReferenceInspector = createOpenAIVisualReferenceInspector();

export function buildVisualInspectionRequest(
  references: SlideVisualReference[],
  prompts: SlideVisualPrompt[],
  config: OpenAIConfig
): Record<string, unknown> {
  const content: Array<Record<string, unknown>> = [
    {
      type: "input_text",
      text: [
        "Review the generated full-page PPT images before export.",
        "Return JSON only with shape: {\"slides\":[{\"slideId\":\"slide_1\",\"issues\":[{\"id\":\"text_clipped\",\"severity\":\"error\",\"message\":\"...\"}]}]}",
        "Hard errors: unreadable or fake text, mojibake, clipped title/body, abbreviated partial labels or cut-off captions, truncated Chinese phrases, visible prompt syntax, watermark, logo/model signature, lorem ipsum, grey placeholder bars, empty content panels, large blank outlined containers, repeated icon-only blank boxes, low contrast, text outside the slide, unrelated content, decorative elements unrelated to the source or slide point.",
        "Warnings: minor spacing imbalance, slightly dense bullets, weak chart label clarity.",
        "Use concise issue ids such as text_clipped, fake_text, placeholder_bars, empty_content_panel, watermark, low_contrast, style_drift, decorative_drift.",
        "Do not invent issues for slides that are clean. Do not comment on missing editable layers here.",
        "All accepted slides must have readable customer-facing text, no placeholder bars, no empty content panels, no large blank outlined containers, and no partial labels such as \"KVCache随\", \"KVCache越\", \"第二阶段做动态稀\", or \"显存与计算开销同\"."
      ].join("\n")
    }
  ];

  for (const reference of references) {
    const prompt = prompts.find((item) => item.slideId === reference.slideId);
    content.push({
      type: "input_text",
      text: JSON.stringify({
        slideId: reference.slideId,
        expectedPrompt: prompt?.prompt,
        expectedStyle: prompt?.style,
        negativePrompt: prompt?.negativePrompt,
        reviewFocus:
          "readability, no fake text, no placeholder bars, no empty content panels, no partial labels, no truncated Chinese phrases, no decorative elements unrelated to the source, no watermark, consistent style"
      })
    });
    content.push({
      type: "input_image",
      image_url: reference.url,
      detail: "high"
    });
  }

  return {
    model: config.model,
    reasoning: {
      effort: "low"
    },
    input: [
      {
        role: "user",
        content
      }
    ],
    max_output_tokens: 1800
  };
}

function mergeQualityIssues(
  references: SlideVisualReference[],
  reviews: Array<{ slideId: string; issues: z.infer<typeof VisualInspectionIssueSchema>[] }>
): SlideVisualReference[] {
  const issuesBySlide = new Map(reviews.map((review) => [review.slideId, review.issues]));
  return references.map((reference) => {
    const issues = issuesBySlide.get(reference.slideId);
    if (!issues?.length) return reference;
    return {
      ...reference,
      qualityIssues: [...(reference.qualityIssues ?? []), ...issues.map(normalizeIssue)]
    };
  });
}

function normalizeIssue(issue: z.infer<typeof VisualInspectionIssueSchema>) {
  return {
    id: issue.id
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 80),
    severity: issue.severity,
    message: issue.message.trim()
  };
}

function extractResponseText(response: unknown): string {
  const record = response as { output_text?: string; output?: Array<{ content?: Array<{ text?: string }> }> };
  if (record.output_text) return record.output_text;
  return (record.output ?? [])
    .flatMap((item) => item.content ?? [])
    .map((item) => item.text ?? "")
    .filter(Boolean)
    .join("\n");
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Visual inspection failed.";
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}
