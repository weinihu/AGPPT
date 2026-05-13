import { DeckSpec } from "../shared/schema";
import { WorkflowRun } from "../shared/workflowSchema";

export type WorkflowGenerationState = "waiting" | "running" | "done" | "warning" | "error" | "skipped";

export type WorkflowGenerationStage = {
  id: string;
  title: string;
  owner: string;
  detail: string;
  state: WorkflowGenerationState;
};

export function getWorkflowStageCards(run: WorkflowRun) {
  return run.stages.map((stage) => ({
    id: stage.id,
    title: stage.name,
    owner: stage.owner,
    status: stage.status,
    summary: stage.summary
  }));
}

export function getWorkflowGenerationStages(run: WorkflowRun | null): WorkflowGenerationStage[] {
  if (!run) return [];
  return run.stages.map((stage) => ({
    id: stage.id,
    title: stage.name,
    owner: stage.owner,
    detail: stage.error || stage.summary || "等待执行",
    state: mapWorkflowStageStatus(stage.status)
  }));
}

function mapWorkflowStageStatus(status: WorkflowRun["stages"][number]["status"]): WorkflowGenerationState {
  if (status === "completed") return "done";
  if (status === "failed") return "error";
  if (status === "pending") return "waiting";
  return status;
}

export function getWorkflowDeck(run: WorkflowRun | null): DeckSpec | null {
  return run?.artifacts.deckSpec ?? null;
}

export function getImageAssetSummary(run: WorkflowRun | null) {
  const assets = run?.artifacts.generatedAssets ?? [];
  return {
    total: assets.length,
    generated: assets.filter((asset) => asset.status === "generated").length,
    error: assets.filter((asset) => asset.status === "error").length,
    skipped: assets.filter((asset) => asset.status === "skipped").length
  };
}
