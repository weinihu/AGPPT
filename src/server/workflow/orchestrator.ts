import {
  createInitialWorkflowRun,
  ExportResultSchema,
  WorkflowEvent,
  WorkflowRun,
  WorkflowRunSchema,
  WorkflowStageId
} from "../../shared/workflowSchema";
import { GenerateDeckOptions } from "../../shared/schema";
import { exportDeckToPptxBuffer } from "../pptx/exportDeck";
import { DeckRefiner, refineDeckWithOpenAI } from "../services/openaiDeckRefiner";
import { ImageProvider } from "../services/openaiImage";
import { ResearchProvider } from "../services/researchProvider";
import { buildBrief } from "../stages/buildBrief";
import { chunkContent } from "../stages/chunkContent";
import { composePptx } from "../stages/composePptx";
import { createDeckOutline } from "../stages/createDeckOutline";
import { createDesignSystem } from "../stages/createDesignSystem";
import { createImagePrompts } from "../stages/createImagePrompts";
import { createStoryboards } from "../stages/createStoryboards";
import { generateImageAssets } from "../stages/generateImageAssets";
import { generateSlideContent } from "../stages/generateSlideContent";
import { parseSource } from "../stages/parseSource";
import { planSlideLayers } from "../stages/planSlideLayers";
import { repairIssues } from "../stages/repairIssues";
import { researchDomain } from "../stages/researchDomain";
import { reviewLogic } from "../stages/reviewLogic";
import { reviewVisual } from "../stages/reviewVisual";

export type WorkflowInput = {
  text: string;
  fileName?: string;
  kind?: "text" | "markdown" | "docx" | "pdf";
  options?: Partial<GenerateDeckOptions> & {
    generateImages?: boolean;
  };
};

export type WorkflowDeps = {
  onEvent?: (event: WorkflowEvent) => void;
  researchProvider?: ResearchProvider;
  imageProvider?: ImageProvider;
  deckRefiner?: DeckRefiner;
};

export async function runWorkflow(input: WorkflowInput, deps: WorkflowDeps = {}): Promise<WorkflowRun> {
  const slideCount = input.options?.slideCount ?? 6;
  const style = input.options?.style ?? "product";
  const run = createInitialWorkflowRun({
    inputName: input.fileName ?? "pasted-text.txt",
    slideCount,
    style
  });
  run.status = "running";
  emit(deps, {
    type: "workflow.created",
    runId: run.id,
    message: "AGCPPT 主控编排器已创建工作流。",
    run
  });

  try {
    await stage(run, deps, "parse-source", "正在解析上传内容。", async () => {
      run.artifacts.sourceDocument = parseSource({
        text: input.text,
        fileName: input.fileName ?? "pasted-text.txt",
        kind: input.kind ?? "text"
      });
      return `已解析 ${run.artifacts.sourceDocument.charCount} 个字符。`;
    });

    await stage(run, deps, "chunk-content", "正在按主题和信息密度分块。", async () => {
      run.artifacts.contentChunks = chunkContent(required(run.artifacts.sourceDocument, "sourceDocument"));
      return `生成 ${run.artifacts.contentChunks.length} 个内容块。`;
    });

    await stage(run, deps, "build-brief", "正在提炼主题、受众和核心观点。", async () => {
      run.artifacts.contentBrief = buildBrief(required(run.artifacts.contentChunks, "contentChunks"), input.options?.audience);
      return `主题：${run.artifacts.contentBrief.topic}`;
    });

    await stage(run, deps, "research-domain", "正在联网搜索行业和引用资料。", async () => {
      run.artifacts.researchPack = await researchDomain(required(run.artifacts.contentBrief, "contentBrief"), deps.researchProvider);
      if (run.artifacts.researchPack.status === "failed") {
        throw new NonBlockingStageError(run.artifacts.researchPack.error ?? "联网研究失败");
      }
      return `找到 ${run.artifacts.researchPack.citations.length} 条引用资料。`;
    });

    await stage(run, deps, "create-outline", "正在生成整套 PPT 叙事大纲。", async () => {
      run.artifacts.deckOutline = createDeckOutline({
        brief: required(run.artifacts.contentBrief, "contentBrief"),
        chunks: required(run.artifacts.contentChunks, "contentChunks"),
        researchPack: required(run.artifacts.researchPack, "researchPack"),
        slideCount
      });
      return `规划 ${run.artifacts.deckOutline.slides.length} 页。`;
    });

    await stage(run, deps, "create-storyboards", "正在生成每页 storyboard。", async () => {
      run.artifacts.storyboards = createStoryboards(
        required(run.artifacts.deckOutline, "deckOutline"),
        required(run.artifacts.contentBrief, "contentBrief")
      );
      return `生成 ${run.artifacts.storyboards.length} 页 storyboard。`;
    });

    await stage(run, deps, "generate-slide-content", "正在生成每页标题、正文、备注和引用。", async () => {
      run.artifacts.slideContents = generateSlideContent({
        chunks: required(run.artifacts.contentChunks, "contentChunks"),
        researchPack: required(run.artifacts.researchPack, "researchPack"),
        storyboards: required(run.artifacts.storyboards, "storyboards")
      });
      return `生成 ${run.artifacts.slideContents.length} 页内容。`;
    });

    await stage(run, deps, "create-design-system", "正在设定统一视觉系统。", async () => {
      run.artifacts.designSystem = createDesignSystem(style);
      return `使用视觉系统：${run.artifacts.designSystem.name}`;
    });

    await stage(run, deps, "plan-slide-layers", "正在规划每页 PPT 原生图层。", async () => {
      run.artifacts.slideLayerPlans = planSlideLayers({
        designSystem: required(run.artifacts.designSystem, "designSystem"),
        slideContents: required(run.artifacts.slideContents, "slideContents"),
        storyboards: required(run.artifacts.storyboards, "storyboards")
      });
      return `生成 ${run.artifacts.slideLayerPlans.length} 页图层规划。`;
    });

    await stage(run, deps, "create-image-prompts", "正在为 image 图层生成素材 prompt。", async () => {
      run.artifacts.imagePrompts = createImagePrompts(
        required(run.artifacts.slideLayerPlans, "slideLayerPlans"),
        required(run.artifacts.designSystem, "designSystem")
      );
      return `生成 ${run.artifacts.imagePrompts.length} 个图片素材 prompt。`;
    });

    await stage(run, deps, "generate-image-assets", "正在生成局部图片素材。", async () => {
      if (!input.options?.generateImages) {
        run.artifacts.generatedAssets = required(run.artifacts.imagePrompts, "imagePrompts").map((prompt) => ({
          id: `asset_${prompt.slideId}_${prompt.layerId}`,
          slideId: prompt.slideId,
          layerId: prompt.layerId,
          status: "skipped",
          error: "用户未开启图片生成。"
        }));
        throw new NonBlockingStageWarning("图片生成未开启，素材层保持可替换 prompt 状态。");
      }
      run.artifacts.generatedAssets = await generateImageAssets(
        required(run.artifacts.imagePrompts, "imagePrompts"),
        deps.imageProvider
      );
      const failed = run.artifacts.generatedAssets.filter((asset) => asset.status === "error").length;
      if (failed > 0) {
        throw new NonBlockingStageWarning(`${failed} 个图片素材生成失败，已保留错误状态。`);
      }
      return `生成 ${run.artifacts.generatedAssets.filter((asset) => asset.status === "generated").length} 个图片素材。`;
    });

    await stage(run, deps, "compose-pptx", "正在合成可编辑 PPTX。", async () => {
      const result = await composePptx({
        outline: required(run.artifacts.deckOutline, "deckOutline"),
        designSystem: required(run.artifacts.designSystem, "designSystem"),
        layerPlans: required(run.artifacts.slideLayerPlans, "slideLayerPlans"),
        imagePrompts: required(run.artifacts.imagePrompts, "imagePrompts"),
        generatedAssets: required(run.artifacts.generatedAssets, "generatedAssets"),
        style
      });
      run.artifacts.deckSpec = result.deckSpec;
      run.artifacts.exportResult = result.exportResult;
      if (input.options?.refineWithOpenAI) {
        try {
          const refiner = deps.deckRefiner ?? refineDeckWithOpenAI;
          const refinedDeck = await refiner({
            text: input.text,
            options: {
              slideCount,
              style,
              audience: input.options?.audience,
              refineWithOpenAI: true
            },
            seedDeck: result.deckSpec
          });
          const refinedBuffer = await exportDeckToPptxBuffer(refinedDeck);
          run.artifacts.deckSpec = refinedDeck;
          run.artifacts.exportResult = ExportResultSchema.parse({
            status: "ready",
            fileName: `${sanitizeFileName(refinedDeck.title)}.pptx`,
            mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            byteLength: refinedBuffer.length
          });
          return `PPTX 已合成并完成 GPT 优化：${run.artifacts.exportResult.fileName}`;
        } catch (error) {
          throw new NonBlockingStageWarning(
            error instanceof Error ? error.message : "GPT 优化失败，已保留本地可编辑 PPTX。"
          );
        }
      }
      return `PPTX 已合成：${result.exportResult.fileName}`;
    });

    await stage(run, deps, "review-logic", "正在审查全篇逻辑。", async () => {
      run.artifacts.logicReview = reviewLogic({
        outline: required(run.artifacts.deckOutline, "deckOutline"),
        slideContents: required(run.artifacts.slideContents, "slideContents"),
        researchPack: required(run.artifacts.researchPack, "researchPack")
      });
      return `逻辑审查：${run.artifacts.logicReview.status}，${run.artifacts.logicReview.issues.length} 个问题。`;
    });

    await stage(run, deps, "review-visual", "正在审查排版和图层。", async () => {
      run.artifacts.visualReview = reviewVisual(required(run.artifacts.slideLayerPlans, "slideLayerPlans"));
      return `视觉审查：${run.artifacts.visualReview.status}，${run.artifacts.visualReview.issues.length} 个问题。`;
    });

    await stage(run, deps, "repair-issues", "正在按审查结果生成局部修复记录。", async () => {
      run.artifacts.repairPatches = repairIssues({
        logicReview: required(run.artifacts.logicReview, "logicReview"),
        visualReview: required(run.artifacts.visualReview, "visualReview")
      });
      return `生成 ${run.artifacts.repairPatches.length} 条修复记录。`;
    });

    await stage(run, deps, "preview-edit", "正在准备前端预览与图层检查器。", async () => "预览、图层、引用、审查和修复记录已准备。");
    await stage(run, deps, "download-delivery", "正在确认下载交付状态。", async () => {
      const exportResult = required(run.artifacts.exportResult, "exportResult");
      if (exportResult.status !== "ready") throw new Error("PPTX 尚未成功合成。");
      return `下载已就绪：${exportResult.fileName}`;
    });

    run.status = "completed";
    touch(run);
    emit(deps, {
      type: "workflow.completed",
      runId: run.id,
      message: "AGCPPT 工作流已完成。",
      run
    });
    return WorkflowRunSchema.parse(run);
  } catch (error) {
    run.status = "failed";
    run.errors.push({
      stageId: run.currentStageId,
      message: error instanceof Error ? error.message : "工作流执行失败"
    });
    touch(run);
    emit(deps, {
      type: "stage.failed",
      runId: run.id,
      stageId: run.currentStageId,
      message: run.errors.at(-1)?.message ?? "工作流执行失败",
      run
    });
    return WorkflowRunSchema.parse(run);
  }
}

async function stage(
  run: WorkflowRun,
  deps: WorkflowDeps,
  stageId: WorkflowStageId,
  startMessage: string,
  action: () => Promise<string> | string
): Promise<void> {
  const state = run.stages.find((item) => item.id === stageId);
  if (!state) throw new Error(`未知阶段：${stageId}`);
  run.currentStageId = stageId;
  state.status = "running";
  state.summary = startMessage;
  state.startedAt = new Date().toISOString();
  touch(run);
  emit(deps, { type: "stage.started", runId: run.id, stageId, message: startMessage, run });

  try {
    const summary = await action();
    state.status = "completed";
    state.summary = summary;
    state.completedAt = new Date().toISOString();
    state.error = undefined;
    touch(run);
    emit(deps, { type: "stage.completed", runId: run.id, stageId, message: summary, run });
  } catch (error) {
    if (error instanceof NonBlockingStageWarning || error instanceof NonBlockingStageError) {
      state.status = error instanceof NonBlockingStageError ? "failed" : "warning";
      state.summary = error.message;
      state.error = error.message;
      state.completedAt = new Date().toISOString();
      run.errors.push({ stageId, message: error.message });
      touch(run);
      emit(deps, {
        type: error instanceof NonBlockingStageError ? "stage.failed" : "stage.warning",
        runId: run.id,
        stageId,
        message: error.message,
        run
      });
      return;
    }
    throw error;
  }
}

function emit(deps: WorkflowDeps, event: WorkflowEvent): void {
  deps.onEvent?.(event);
}

function touch(run: WorkflowRun): void {
  run.updatedAt = new Date().toISOString();
}

function sanitizeFileName(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, "_").trim() || "AGCPPT";
}

function required<T>(value: T | undefined, name: string): T {
  if (value === undefined) {
    throw new Error(`缺少阶段产物：${name}`);
  }
  return value;
}

class NonBlockingStageWarning extends Error {}
class NonBlockingStageError extends Error {}
