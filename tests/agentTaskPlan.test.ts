import { describe, expect, it } from "vitest";
import { createAgentTaskPlan } from "../src/server/stages/createAgentTaskPlan";
import { createInitialWorkflowRun } from "../src/shared/workflowSchema";
import { getWorkflowArtifactProgress } from "../src/client/workflowView";

describe("agent task plan", () => {
  it("allocates workflow stages to specialized agents with explicit quality gates", () => {
    const plan = createAgentTaskPlan();

    expect(plan.length).toBeGreaterThanOrEqual(8);
    expect(plan.map((agent) => agent.role)).toEqual(
      expect.arrayContaining([
        "内容拆解代理",
        "领域研究代理",
        "PPT 策划代理",
        "绘图提示词代理",
        "逻辑审查代理",
        "视觉审查代理",
        "修复代理"
      ])
    );
    for (const agent of plan) {
      expect(agent.stageIds.length).toBeGreaterThan(0);
      expect(agent.inputArtifacts.length).toBeGreaterThan(0);
      expect(agent.outputArtifacts.length).toBeGreaterThan(0);
      expect(agent.qualityGate).toMatch(/不可|必须|失败|审查|引用|统一|可编辑/);
      expect(agent.modelPolicy).toMatch(/gpt|image|local/i);
    }
  });

  it("persists the plan on a workflow run for inspection and auditing", () => {
    const run = createInitialWorkflowRun({
      inputName: "demo.md",
      slideCount: 5,
      style: "product"
    });
    run.artifacts.agentTaskPlan = createAgentTaskPlan();

    const artifacts = getWorkflowArtifactProgress(run);

    expect(run.artifacts.agentTaskPlan[0].role).toBe("主控编排器");
    expect(artifacts.find((artifact) => artifact.key === "AgentTaskPlan")).toMatchObject({
      status: "ready",
      summary: expect.stringContaining("个任务环节")
    });
  });
});
