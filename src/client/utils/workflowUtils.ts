import { WORKFLOW_STAGE_DEFINITIONS, type WorkflowRun } from "../../shared/workflowSchema";
import type { DeckSpec, GenerationMode } from "../../shared/schema";
import { getCustomerStageProgressText, getWorkflowArtifactProgress } from "../workflowView";

export type GenerationStageState = "waiting" | "running" | "done" | "warning" | "error" | "skipped";

export interface WorkflowGenerationStage {
  id: string;
  title: string;
  owner: string;
  detail: string;
  state: GenerationStageState;
}

export function buildIdleWorkflowStages(error: string): WorkflowGenerationStage[] {
  return WORKFLOW_STAGE_DEFINITIONS.map((stage, index) => ({
    id: stage.id,
    title: stage.name,
    owner: stage.owner,
    detail: index === 0 && error ? error : "等待开始",
    state: index === 0 && error ? "error" : "waiting"
  }));
}

export function getCurrentAgentLabel(run: WorkflowRun) {
  const stage = run.stages.find((item) => item.id === run.currentStageId);
  if (!stage) return "当前步骤：准备生成";
  return `当前步骤：${getCustomerStageProgressText(stage.id, stage.status)}`;
}

export function buildPptxFileName(title: string) {
  const safeTitle = title.replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, " ").trim();
  return `${safeTitle || "AGCPPT"}.pptx`;
}

export function triggerPptxDownload(url: string, fileName: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

export async function uploadAndGenerateStream(
  file: File,
  options: {
    slideCount: number;
    slideCountMode: "auto" | "manual";
    style: DeckSpec["style"];
    generationMode?: GenerationMode;
    refineWithOpenAI: boolean;
    generateImages: boolean;
  },
  prompt = ""
) {
  const form = new FormData();
  form.append("file", file);
  form.append("options", JSON.stringify(options));
  if (prompt.trim()) form.append("prompt", prompt.trim());
  return fetch("/api/workflows/upload-stream", { method: "POST", body: form });
}

export function getArtifactData(run: WorkflowRun, key: string): unknown {
  const a = run.artifacts;
  if (key === "AgentTaskPlan") return a.agentTaskPlan;
  if (key === "SourceDocument") return a.sourceDocument;
  if (key === "ContentChunks") return a.contentChunks;
  if (key === "ContentBrief") return a.contentBrief;
  if (key === "ResearchPack") return a.researchPack;
  if (key === "DeckOutline") return a.deckOutline;
  if (key === "SlideStoryboard") return a.storyboards;
  if (key === "SlideContent") return a.slideContents;
  if (key === "DesignSystem") return a.designSystem;
  if (key === "SlideLayerPlan") return a.slideLayerPlans;
  if (key === "ImageLayerPrompt") return a.imagePrompts;
  if (key === "GeneratedAsset") return a.generatedAssets;
  if (key === "DeckSpec") return a.deckSpec;
  if (key === "LogicReview") return a.logicReview;
  if (key === "VisualReview") return a.visualReview;
  if (key === "RepairPatch") return a.repairPatches;
  if (key === "ExportResult") return a.exportResult;
  return undefined;
}

export function compactArtifact(data: unknown) {
  if (Array.isArray(data)) return data.slice(0, 3);
  if (!data || typeof data !== "object") return data;
  const entries = Object.entries(data as Record<string, unknown>).slice(0, 8);
  return Object.fromEntries(entries);
}

export function getArtifactSummaries(run: WorkflowRun) {
  return getWorkflowArtifactProgress(run).map((artifact) => ({
    ...artifact,
    data: getArtifactData(run, artifact.key)
  }));
}
