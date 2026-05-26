import { describe, expect, it } from "vitest";
import {
  WORKFLOW_STAGE_DEFINITIONS,
  WorkflowRunSchema,
  createInitialWorkflowRun
} from "../src/shared/workflowSchema";

describe("workflow schema v2", () => {
  it("defines the v2 workflow with slide visual reference stages before layer planning", () => {
    expect(WORKFLOW_STAGE_DEFINITIONS.map((stage) => stage.id)).toEqual([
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
    ]);
  });

  it("creates a serializable workflow run with every v2 stage visible", () => {
    const run = createInitialWorkflowRun({
      inputName: "demo.md",
      slideCount: 5,
      style: "product"
    });

    const parsed = WorkflowRunSchema.parse(JSON.parse(JSON.stringify(run)));

    expect(parsed.stages).toHaveLength(24);
    expect(parsed.status).toBe("idle");
    expect(parsed.currentStageId).toBe("parse-source");
    expect(parsed.stages.every((stage) => stage.status === "pending")).toBe(true);
  });
});
