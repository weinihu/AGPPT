import { describe, expect, it } from "vitest";
import {
  WORKFLOW_STAGE_DEFINITIONS,
  WorkflowRunSchema,
  createInitialWorkflowRun
} from "../src/shared/workflowSchema";

describe("workflow schema v1", () => {
  it("defines the required 17 AGCPPT workflow stages in order", () => {
    expect(WORKFLOW_STAGE_DEFINITIONS.map((stage) => stage.name)).toEqual([
      "文件上传与解析",
      "长文清洗与分块",
      "主题与核心观点提炼",
      "行业/领域研究",
      "总体叙事大纲",
      "每页 Storyboard",
      "每页内容生成",
      "视觉系统设定",
      "每页图层规划",
      "图片素材 Prompt 生成",
      "图片生成",
      "PPTX 合成",
      "逻辑审查",
      "视觉审查",
      "局部修复",
      "用户预览与编辑",
      "下载交付"
    ]);
  });

  it("creates a serializable workflow run with every stage visible", () => {
    const run = createInitialWorkflowRun({
      inputName: "demo.md",
      slideCount: 5,
      style: "product"
    });

    const parsed = WorkflowRunSchema.parse(JSON.parse(JSON.stringify(run)));

    expect(parsed.stages).toHaveLength(17);
    expect(parsed.status).toBe("idle");
    expect(parsed.currentStageId).toBe("parse-source");
    expect(parsed.stages.every((stage) => stage.status === "pending")).toBe(true);
  });
});
