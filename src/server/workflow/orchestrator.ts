import {
  createInitialWorkflowRun,
  ExportResultSchema,
  GeneratedAssetSchema,
  ImageLayerPrompt,
  SlideVisualPrompt,
  SlideVisualReference,
  SourceDocumentImage,
  VisualReferenceReview,
  WorkflowEvent,
  WorkflowRun,
  WorkflowRunSchema,
  WorkflowStageId
} from "../../shared/workflowSchema";
import { DeckSpec, GenerateDeckOptions, GenerationMode, PresentationProfile } from "../../shared/schema";
import { exportDeckToPptxBuffer } from "../pptx/exportDeck";
import { DeckRefiner, refineDeckWithOpenAI } from "../services/openaiDeckRefiner";
import { ImageProvider } from "../services/openaiImage";
import { LayerPlanner, planSlideLayersWithOpenAI } from "../services/openaiLayerPlanner";
import { assertWorkflowProvidersReady } from "../services/openaiPreflight";
import { ResearchProvider } from "../services/researchProvider";
import { generateSlideContentWithOpenAI, SlideContentGenerator } from "../services/openaiSlideContent";
import {
  createSkippedImageAsset,
  isFinalDeckRefinerEnabled,
  isLayerPlannerEnabled,
  readWorkflowImageConcurrency,
  readWorkflowGenerationMode,
  readWorkflowImageRetries,
  resolveLayoutPreviewImageBudget,
  resolveLocalImageAssetBudget,
  splitImagePromptsByBudget
} from "./performancePolicy";
import { buildBrief } from "../stages/buildBrief";
import { chunkContent } from "../stages/chunkContent";
import { buildDeckSpec, composePptx } from "../stages/composePptx";
import { createAgentTaskPlan } from "../stages/createAgentTaskPlan";
import { createDeckOutline } from "../stages/createDeckOutline";
import { createDesignSystem } from "../stages/createDesignSystem";
import { createImagePrompts } from "../stages/createImagePrompts";
import {
  createLayoutStyleCandidates,
  createLayoutStyleOverviewPrompts,
  reviewLayoutStyleCandidates,
  type ReportCategory
} from "../stages/createLayoutStyleCandidates";
import { createSlideContentPrompts } from "../stages/createSlideContentPrompts";
import { createSlideVisualPrompts } from "../stages/createSlideVisualPrompts";
import { createStoryboards } from "../stages/createStoryboards";
import { decomposeSlidePages } from "../stages/decomposeSlidePages";
import { generateImageAssets } from "../stages/generateImageAssets";
import { createLocalLayoutStylePreviewAssets, generateLayoutStylePreviews } from "../stages/generateLayoutStylePreviews";
import { generateSlideContent } from "../stages/generateSlideContent";
import { generateSlideVisualReferences } from "../stages/generateSlideVisualReferences";
import { parseSource } from "../stages/parseSource";
import { planSlideLayers } from "../stages/planSlideLayers";
import { reviewSlideVisualPromptQuality } from "../stages/presentationQuality";
import { recommendSlideCount } from "../stages/recommendSlideCount";
import { repairIssues } from "../stages/repairIssues";
import { researchDomain } from "../stages/researchDomain";
import { reviewLogic } from "../stages/reviewLogic";
import { reviewVisual } from "../stages/reviewVisual";
import { reviewVisualReferences } from "../stages/reviewVisualReferences";

export type WorkflowInput = {
  text: string;
  fileName?: string;
  kind?: "text" | "markdown" | "docx" | "pdf";
  sourceImages?: SourceDocumentImage[];
  options?: Partial<GenerateDeckOptions> & {
    generateImages?: boolean;
    pauseForLayoutChoice?: boolean;
    selectedLayoutStyleCandidateId?: string;
  };
};

export type WorkflowDeps = {
  onEvent?: (event: WorkflowEvent) => void;
  researchProvider?: ResearchProvider;
  imageProvider?: ImageProvider;
  visualReferenceInspector?: VisualReferenceInspector;
  deckRefiner?: DeckRefiner;
  slideContentGenerator?: SlideContentGenerator;
  layerPlanner?: LayerPlanner;
};

export type VisualReferenceInspector = (
  references: SlideVisualReference[],
  context: {
    prompts: SlideVisualPrompt[];
    run: WorkflowRun;
  }
) => Promise<SlideVisualReference[]> | SlideVisualReference[];

export type RetryWorkflowOptions = Partial<GenerateDeckOptions> & {
  generateImages?: boolean;
};

type RuntimeOptions = {
  audience?: string;
  pptTypeId?: string;
  requirementIds?: string[];
  presentationProfile?: PresentationProfile;
  refineWithOpenAI: boolean;
  generateImages: boolean;
  generationMode: GenerationMode;
  slideCountMode: "auto" | "manual";
  pauseForLayoutChoice: boolean;
  selectedLayoutStyleCandidateId?: string;
};

type RetryStageContext = {
  text: string;
  fileName: string;
  kind: WorkflowInput["kind"];
  sourceImages?: SourceDocumentImage[];
  slideCount: number;
  style: DeckSpec["style"];
  options: RetryWorkflowOptions & RuntimeOptions;
};

export async function runWorkflow(input: WorkflowInput, deps: WorkflowDeps = {}): Promise<WorkflowRun> {
  let slideCount = input.options?.slideCount ?? 6;
  const style = input.options?.style ?? "product";
  const generationMode = readWorkflowGenerationMode(input.options?.generationMode);
  const generateImages = generationMode === "fast" ? false : input.options?.generateImages ?? false;
  const runtimeOptions: RuntimeOptions = {
    audience: input.options?.audience,
    pptTypeId: input.options?.pptTypeId,
    requirementIds: input.options?.requirementIds,
    presentationProfile: input.options?.presentationProfile,
    refineWithOpenAI: input.options?.refineWithOpenAI ?? false,
    generateImages,
    generationMode,
    slideCountMode: input.options?.slideCountMode ?? "manual",
    pauseForLayoutChoice: input.options?.pauseForLayoutChoice ?? false,
    selectedLayoutStyleCandidateId: input.options?.selectedLayoutStyleCandidateId
  };
  await assertWorkflowProvidersReady({
    requireText: runtimeOptions.refineWithOpenAI && !deps.slideContentGenerator && !deps.deckRefiner,
    requireImages: runtimeOptions.generateImages && !deps.imageProvider
  });

  const run = createInitialWorkflowRun({
    inputName: input.fileName ?? "pasted-text.txt",
    slideCount,
    style,
    options: runtimeOptions
  });
  run.status = "running";
  run.artifacts.agentTaskPlan = createAgentTaskPlan();
  emit(deps, {
    type: "workflow.created",
    runId: run.id,
    message: "AGCPPT workflow created.",
    run
  });

  try {
    await stage(run, deps, "parse-source", "Parsing uploaded source.", async () => {
      run.artifacts.sourceDocument = parseSource({
        text: input.text,
        fileName: input.fileName ?? "pasted-text.txt",
        kind: input.kind ?? "text",
        images: input.sourceImages ?? []
      });
      return `Parsed ${run.artifacts.sourceDocument.charCount} characters and ${run.artifacts.sourceDocument.images.length} source images.`;
    });

    await stage(run, deps, "chunk-content", "Chunking source by topic and information density.", async () => {
      run.artifacts.contentChunks = chunkContent(required(run.artifacts.sourceDocument, "sourceDocument"));
      run.artifacts.pageCountRecommendation = recommendSlideCount({
        source: required(run.artifacts.sourceDocument, "sourceDocument"),
        chunks: run.artifacts.contentChunks,
        requestedSlideCount: input.options?.slideCount,
        mode: runtimeOptions.slideCountMode
      });
      if (runtimeOptions.slideCountMode === "auto") {
        slideCount = run.artifacts.pageCountRecommendation.recommendedSlideCount;
        run.slideCount = slideCount;
      }
      return `Created ${run.artifacts.contentChunks.length} content chunks; recommended ${run.slideCount} slides.`;
    });

    await stage(run, deps, "build-brief", "Extracting topic, audience and core claims.", async () => {
      run.artifacts.contentBrief = buildBrief(required(run.artifacts.contentChunks, "contentChunks"), runtimeOptions.audience);
      return `Topic: ${run.artifacts.contentBrief.topic}`;
    });

    await stage(run, deps, "research-domain", "Collecting research and citations.", async () => {
      run.artifacts.researchPack = await researchDomain(required(run.artifacts.contentBrief, "contentBrief"), deps.researchProvider, {
        chunks: required(run.artifacts.contentChunks, "contentChunks"),
        sourceDocument: required(run.artifacts.sourceDocument, "sourceDocument")
      });
      if (run.artifacts.researchPack.status === "failed") {
        throw new NonBlockingStageError(run.artifacts.researchPack.error ?? "Research failed.");
      }
      if (run.artifacts.researchPack.status === "source-only") {
        return `External research failed; using ${run.artifacts.researchPack.citations.length} source-document evidence items.`;
      }
      return `Collected ${run.artifacts.researchPack.citations.length} citations.`;
    });

    await stage(run, deps, "create-outline", "Creating deck narrative outline.", async () => {
      run.artifacts.deckOutline = createDeckOutline({
        brief: required(run.artifacts.contentBrief, "contentBrief"),
        chunks: required(run.artifacts.contentChunks, "contentChunks"),
        researchPack: required(run.artifacts.researchPack, "researchPack"),
        slideCount
      });
      return `Planned ${run.artifacts.deckOutline.slides.length} slides.`;
    });

    await stage(run, deps, "create-storyboards", "Creating slide storyboards.", async () => {
      run.artifacts.storyboards = createStoryboards(
        required(run.artifacts.deckOutline, "deckOutline"),
        required(run.artifacts.contentBrief, "contentBrief")
      );
      return `Created ${run.artifacts.storyboards.length} storyboards.`;
    });

    await stage(run, deps, "generate-slide-content", "Generating slide titles, bullets, notes and citations.", async () => {
      run.artifacts.slideContentPrompts = createSlideContentPrompts({
        chunks: required(run.artifacts.contentChunks, "contentChunks"),
        researchPack: required(run.artifacts.researchPack, "researchPack"),
        storyboards: required(run.artifacts.storyboards, "storyboards"),
        presentationProfile: runtimeOptions.presentationProfile
      });
      const seedContents = generateSlideContent({
        chunks: required(run.artifacts.contentChunks, "contentChunks"),
        researchPack: required(run.artifacts.researchPack, "researchPack"),
        storyboards: required(run.artifacts.storyboards, "storyboards"),
        contentPrompts: required(run.artifacts.slideContentPrompts, "slideContentPrompts")
      });
      run.artifacts.slideContents = seedContents;

      if (runtimeOptions.refineWithOpenAI) {
        try {
          const contentGenerator = deps.slideContentGenerator ?? generateSlideContentWithOpenAI;
          run.artifacts.slideContents = await contentGenerator({
            chunks: required(run.artifacts.contentChunks, "contentChunks"),
            researchPack: required(run.artifacts.researchPack, "researchPack"),
            storyboards: required(run.artifacts.storyboards, "storyboards"),
            contentPrompts: required(run.artifacts.slideContentPrompts, "slideContentPrompts"),
            seedContents
          });
          return `Generated ${run.artifacts.slideContents.length} slide contents with GPT 内容策划.`;
        } catch (error) {
          throw new NonBlockingStageWarning(
            error instanceof Error ? error.message : "GPT content planning failed; kept local slide content."
          );
        }
      }
      return `Generated ${run.artifacts.slideContents.length} slide contents.`;
    });

    await stage(run, deps, "create-design-system", "Creating unified visual system.", async () => {
      run.artifacts.designSystem = createDesignSystem(style);
      return `Design system: ${run.artifacts.designSystem.name}.`;
    });

    await runVisualPlanningStages(run, deps, style, runtimeOptions, slideCount);
    if ((run.status as WorkflowRun["status"]) === "awaiting_selection") {
      return WorkflowRunSchema.parse(run);
    }

    await stage(run, deps, "review-logic", "Reviewing deck logic.", async () => {
      run.artifacts.logicReview = reviewLogic({
        outline: required(run.artifacts.deckOutline, "deckOutline"),
        slideContents: required(run.artifacts.slideContents, "slideContents"),
        researchPack: required(run.artifacts.researchPack, "researchPack")
      });
      return `Logic review: ${run.artifacts.logicReview.status}, ${run.artifacts.logicReview.issues.length} issues.`;
    });

    await stage(run, deps, "review-visual", "Reviewing layout and visual consistency.", async () => {
      run.artifacts.visualReview = reviewVisual({
        layerPlans: required(run.artifacts.slideLayerPlans, "slideLayerPlans"),
        generatedAssets: run.artifacts.generatedAssets,
        slideVisualReferences: run.artifacts.slideVisualReferences,
        designSystem: required(run.artifacts.designSystem, "designSystem")
      });
      return `Visual review: ${run.artifacts.visualReview.status}, ${run.artifacts.visualReview.issues.length} issues.`;
    });

    await stage(run, deps, "repair-issues", "Applying local repair patches before PPTX composition.", async () => {
      const repairResult = repairIssues({
        logicReview: required(run.artifacts.logicReview, "logicReview"),
        visualReview: required(run.artifacts.visualReview, "visualReview"),
        slideContents: required(run.artifacts.slideContents, "slideContents"),
        slideLayerPlans: required(run.artifacts.slideLayerPlans, "slideLayerPlans")
      });
      run.artifacts.repairPatches = repairResult.patches;
      const appliedCount = repairResult.patches.filter((patch) => patch.status === "applied").length;
      if (appliedCount > 0) {
        run.artifacts.slideContents = repairResult.slideContents;
        run.artifacts.slideLayerPlans = repairResult.slideLayerPlans;
        run.artifacts.logicReview = reviewLogic({
          outline: required(run.artifacts.deckOutline, "deckOutline"),
          slideContents: repairResult.slideContents,
          researchPack: required(run.artifacts.researchPack, "researchPack")
        });
        run.artifacts.visualReview = reviewVisual({
          layerPlans: repairResult.slideLayerPlans,
          generatedAssets: run.artifacts.generatedAssets,
          slideVisualReferences: run.artifacts.slideVisualReferences,
          designSystem: required(run.artifacts.designSystem, "designSystem")
        });
      }
      const finalLogicReview = required(run.artifacts.logicReview, "logicReview");
      const finalVisualReview = required(run.artifacts.visualReview, "visualReview");
      if (finalLogicReview.status === "fail" || finalVisualReview.status === "fail") {
        throw new BlockingStageError(
          `Review gate failed before PPTX composition: logic=${finalLogicReview.status}, visual=${finalVisualReview.status}.`
        );
      }
      return `局部修复 completed: ${appliedCount} applied, ${run.artifacts.repairPatches.length} recorded.`;
    });

    await composeAndPrepareDelivery(run, deps, {
      text: input.text,
      slideCount,
      style,
      audience: runtimeOptions.audience,
      refineWithOpenAI: runtimeOptions.refineWithOpenAI
    });

    await stage(run, deps, "preview-edit", "Preparing customer preview and inspector.", async () => {
      return "Preview, layers, citations, reviews and repair records are ready.";
    });

    await stage(run, deps, "download-delivery", "Confirming PPTX delivery state.", async () => {
      const exportResult = required(run.artifacts.exportResult, "exportResult");
      if (exportResult.status !== "ready") throw new Error("PPTX is not ready.");
      return `Download ready: ${exportResult.fileName}`;
    });

    run.status = "completed";
    touch(run);
    emit(deps, {
      type: "workflow.completed",
      runId: run.id,
      message: "AGCPPT workflow completed.",
      run
    });
    return WorkflowRunSchema.parse(run);
  } catch (error) {
    return failRun(run, deps, error);
  }
}

export async function retryWorkflowFromStage(
  run: WorkflowRun,
  stageId: WorkflowStageId,
  deps: WorkflowDeps = {},
  options: RetryWorkflowOptions = {}
): Promise<WorkflowRun> {
  const stageIndex = run.stages.findIndex((item) => item.id === stageId);
  if (stageIndex < 0) throw new Error(`Unknown workflow stage: ${stageId}`);

  const sourceDocument = required(run.artifacts.sourceDocument, "sourceDocument");
  const retryOptions: RetryStageContext["options"] = {
    generationMode: readWorkflowGenerationMode(options.generationMode ?? run.options.generationMode),
    slideCount: options.slideCount ?? run.slideCount,
    style: options.style ?? run.style,
    audience: options.audience ?? run.options.audience,
    generateImages: (options.generationMode ?? run.options.generationMode) === "fast" ? false : options.generateImages ?? run.options.generateImages ?? false,
    refineWithOpenAI: options.refineWithOpenAI ?? run.options.refineWithOpenAI ?? false,
    slideCountMode: options.slideCountMode ?? run.options.slideCountMode ?? "manual",
    pauseForLayoutChoice: options.pauseForLayoutChoice ?? false,
    selectedLayoutStyleCandidateId: options.selectedLayoutStyleCandidateId ?? run.options.selectedLayoutStyleCandidateId
  };
  const context: RetryStageContext = {
    text: sourceDocument.text,
    fileName: sourceDocument.fileName,
    kind: sourceDocument.kind,
    sourceImages: sourceDocument.images,
    slideCount: retryOptions.slideCount ?? run.slideCount,
    style: retryOptions.style ?? run.style,
    options: retryOptions
  };

  run.options = {
    audience: retryOptions.audience,
    generateImages: retryOptions.generateImages,
    refineWithOpenAI: retryOptions.refineWithOpenAI,
    generationMode: retryOptions.generationMode,
    slideCountMode: retryOptions.slideCountMode,
    pauseForLayoutChoice: retryOptions.pauseForLayoutChoice,
    selectedLayoutStyleCandidateId: retryOptions.selectedLayoutStyleCandidateId
  };
  resetRunFromStage(run, stageIndex);
  run.status = "running";
  run.currentStageId = stageId;
  touch(run);
  emit(deps, {
    type: "workflow.created",
    runId: run.id,
    message: `Retrying workflow from ${run.stages[stageIndex].name}.`,
    run
  });

  try {
    for (const stageDef of run.stages.slice(stageIndex)) {
      await retrySingleStage(run, deps, stageDef.id as WorkflowStageId, context);
    }
    run.status = "completed";
    touch(run);
    emit(deps, {
      type: "workflow.completed",
      runId: run.id,
      message: "Workflow retry completed.",
      run
    });
    return WorkflowRunSchema.parse(run);
  } catch (error) {
    return failRun(run, deps, error);
  }
}

export async function continueWorkflowWithLayoutSelection(
  run: WorkflowRun,
  candidateId: string,
  deps: WorkflowDeps = {},
  options: RetryWorkflowOptions = {}
): Promise<WorkflowRun> {
  const candidates = required(run.artifacts.layoutStyleCandidates, "layoutStyleCandidates");
  if (!candidates.some((candidate) => candidate.id === candidateId)) {
    throw new Error(`Unknown layout style candidate: ${candidateId}`);
  }
  return retryWorkflowFromStage(
    run,
    "create-slide-visual-prompts",
    deps,
    {
      ...run.options,
      ...options,
      pauseForLayoutChoice: false,
      selectedLayoutStyleCandidateId: candidateId
    }
  );
}

async function runVisualPlanningStages(
  run: WorkflowRun,
  deps: WorkflowDeps,
  style: DeckSpec["style"],
  runtimeOptions: RuntimeOptions,
  slideCount: number
): Promise<void> {
  await stage(run, deps, "create-layout-style-candidates", "Creating six same-category layout candidates.", async () => {
    run.artifacts.layoutStyleCandidates = createLayoutStyleCandidates({
      reportCategory: style as ReportCategory,
      slideContents: required(run.artifacts.slideContents, "slideContents"),
      presentationProfile: runtimeOptions.presentationProfile
    });
    return `Created ${run.artifacts.layoutStyleCandidates.length} layout candidates.`;
  });

  await stage(run, deps, "create-layout-style-preview-prompts", "Creating full-page preview prompts for all layout candidates.", async () => {
    run.artifacts.layoutStylePreviewPrompts = createLayoutStyleOverviewPrompts({
      candidates: required(run.artifacts.layoutStyleCandidates, "layoutStyleCandidates"),
      slideContents: required(run.artifacts.slideContents, "slideContents"),
      presentationProfile: runtimeOptions.presentationProfile
    });
    return `Created ${run.artifacts.layoutStylePreviewPrompts.length} overview preview prompts at 1920x1080.`;
  });

  await stage(run, deps, "generate-layout-style-previews", "Generating six overall style preview images.", async () => {
    const prompts = required(run.artifacts.layoutStylePreviewPrompts, "layoutStylePreviewPrompts");
    if (runtimeOptions.selectedLayoutStyleCandidateId) {
      run.artifacts.layoutStylePreviewAssets = prompts.map((prompt) => ({
        id: `layout_preview_${prompt.candidateId}`,
        candidateId: prompt.candidateId,
        status: "skipped",
        error: "Layout style was already selected; preview image generation was skipped."
      }));
      return "Skipped layout preview images because a layout style was already selected.";
    }
    if (!runtimeOptions.generateImages) {
      run.artifacts.layoutStylePreviewAssets = prompts.map((prompt) => ({
        id: `layout_preview_${prompt.candidateId}`,
        candidateId: prompt.candidateId,
        status: "skipped",
        error: "Style preview image generation is disabled."
      }));
      throw new NonBlockingStageWarning("Style preview image generation is disabled.");
    }
    run.artifacts.layoutStylePreviewAssets = prompts.map((prompt) => ({
      id: `layout_preview_${prompt.candidateId}`,
      candidateId: prompt.candidateId,
      status: "pending"
    }));

    const imageBudget = resolveLayoutPreviewImageBudget({
      mode: runtimeOptions.generationMode,
      candidateCount: prompts.length
    });

    if (imageBudget === 0) {
      run.artifacts.layoutStylePreviewAssets = createLocalLayoutStylePreviewAssets(prompts);
      touch(run);
      emit(deps, {
        type: "artifact.updated",
        runId: run.id,
        stageId: "generate-layout-style-previews",
        artifactKey: "layoutStylePreviewAssets",
        message: `Created ${prompts.length} quick local style previews; image2 is reserved for final selected slides.`,
        run
      });
      return `Created ${prompts.length} quick local style previews without image2 calls.`;
    }

    const imagePrompts = prompts.slice(0, imageBudget);
    const localPrompts = prompts.slice(imageBudget);
    const generatedPreviews = await generateLayoutStylePreviews(imagePrompts, deps.imageProvider, {
      concurrency: readWorkflowImageConcurrency({ generationMode: runtimeOptions.generationMode }),
      maxRetries: readWorkflowImageRetries(),
      onAssetProgress: (asset, index) => {
        run.artifacts.layoutStylePreviewAssets![index] = asset;
        touch(run);
        emit(deps, {
          type: "artifact.updated",
          runId: run.id,
          stageId: "generate-layout-style-previews",
          artifactKey: "layoutStylePreviewAssets",
          message: `Style preview ${index + 1}/${prompts.length}: ${asset.candidateId} ${asset.status}`,
          run
        });
      }
    });
    run.artifacts.layoutStylePreviewAssets = [
      ...generatedPreviews,
      ...createLocalLayoutStylePreviewAssets(localPrompts)
    ];
    const generatedCount = run.artifacts.layoutStylePreviewAssets.filter((asset) => asset.status === "generated").length;
    if (generatedCount === 0) {
      throw new BlockingStageError("No layout style preview images were generated.");
    }
    if (generatedCount < run.artifacts.layoutStylePreviewAssets.length) {
      throw new NonBlockingStageWarning(`Generated ${generatedCount}/${run.artifacts.layoutStylePreviewAssets.length} layout previews.`);
    }
    return `Generated ${generatedCount} layout style overview previews.`;
  });

  await stage(run, deps, "review-layout-style-candidates", "Reviewing layout candidates.", async () => {
    run.artifacts.layoutStyleReview = reviewLayoutStyleCandidates({
      expectedReportCategory: style as ReportCategory,
      candidates: required(run.artifacts.layoutStyleCandidates, "layoutStyleCandidates"),
      previewAssets: run.artifacts.layoutStylePreviewAssets,
      selectedCandidateId: runtimeOptions.selectedLayoutStyleCandidateId
    });
    if (run.artifacts.layoutStyleReview.status === "fail") {
      throw new NonBlockingStageError(`Layout candidate review failed: ${run.artifacts.layoutStyleReview.issues.length} issues.`);
    }
    return `Layout candidate review: ${run.artifacts.layoutStyleReview.status}.`;
  });

  if (runtimeOptions.pauseForLayoutChoice && runtimeOptions.generateImages && !runtimeOptions.selectedLayoutStyleCandidateId) {
    run.status = "awaiting_selection";
    touch(run);
    emit(deps, {
      type: "workflow.awaiting_selection",
      runId: run.id,
      stageId: "review-layout-style-candidates",
      message: "Layout style previews are ready for user selection.",
      run
    });
    return;
  }

  await stage(run, deps, "create-slide-visual-prompts", "Creating full-page image2 prompts for each slide.", async () => {
    const previousPrompts = run.artifacts.slideVisualPrompts ?? [];
    const selectedLayoutStyleCandidate = resolveSelectedLayoutStyleCandidate(
      required(run.artifacts.layoutStyleCandidates, "layoutStyleCandidates"),
      runtimeOptions.selectedLayoutStyleCandidateId
    );
    run.options.selectedLayoutStyleCandidateId = selectedLayoutStyleCandidate.id;
    if (run.artifacts.layoutStyleReview) {
      run.artifacts.layoutStyleReview.selectedCandidateId = selectedLayoutStyleCandidate.id;
    }
    assertSlideContentReadyForVisualGeneration(required(run.artifacts.slideContents, "slideContents"));
    run.artifacts.slideVisualPrompts = createSlideVisualPrompts({
      designSystem: required(run.artifacts.designSystem, "designSystem"),
      storyboards: required(run.artifacts.storyboards, "storyboards"),
      slideContents: required(run.artifacts.slideContents, "slideContents"),
      contentPrompts: required(run.artifacts.slideContentPrompts, "slideContentPrompts"),
      sourceImages: required(run.artifacts.sourceDocument, "sourceDocument").images,
      presentationProfile: runtimeOptions.presentationProfile,
      layoutStyleCandidate: selectedLayoutStyleCandidate
    });
    invalidateChangedSlideVisualReferences(run, previousPrompts, run.artifacts.slideVisualPrompts);
    if (runtimeOptions.generateImages) {
      assertSlideVisualPromptsReadyForImageGeneration(run.artifacts.slideVisualPrompts);
    }
    return `Created ${run.artifacts.slideVisualPrompts.length} full-page image2 prompts.`;
  });

  await stage(run, deps, "generate-slide-visual-references", "Generating full-page visual slides with image2.", async () => {
    const prompts = required(run.artifacts.slideVisualPrompts, "slideVisualPrompts");
    if (!runtimeOptions.generateImages) {
      run.artifacts.slideVisualReferences = prompts.map((prompt) => ({
        id: `reference_${prompt.slideId}`,
        slideId: prompt.slideId,
        layerId: "visual-reference",
        status: "skipped",
        error: "Full-page image generation is disabled."
      }));
      throw new NonBlockingStageWarning("Full-page image2 generation is disabled.");
    }

    run.artifacts.slideVisualReferences = prompts.map((prompt) => ({
      id: `reference_${prompt.slideId}`,
      slideId: prompt.slideId,
      layerId: "visual-reference",
      status: "pending"
    }));

    run.artifacts.slideVisualReferences = await generateSlideVisualReferences(prompts, deps.imageProvider, {
      concurrency: readWorkflowImageConcurrency({ generationMode: runtimeOptions.generationMode }),
      maxRetries: readWorkflowImageRetries(),
      onAssetProgress: (asset, index) => {
        run.artifacts.slideVisualReferences![index] = {
          ...asset,
          id: `reference_${asset.slideId}`,
          layerId: "visual-reference"
        };
        touch(run);
        emit(deps, {
          type: "artifact.updated",
          runId: run.id,
          stageId: "generate-slide-visual-references",
          artifactKey: "slideVisualReferences",
          message: `Full-page image2 visual ${index + 1}/${prompts.length}: ${asset.slideId} ${asset.status}`,
          run
        });
      }
    });
    assertAllSlideVisualReferencesGenerated(run);
    return `Generated ${run.artifacts.slideVisualReferences.filter((asset) => asset.status === "generated").length} full-page visuals.`;
  });

  await stage(run, deps, "review-visual-references", "Reviewing full-page image2 visuals.", async () => {
    run.artifacts.visualReferenceReview = await inspectAndReviewSlideVisualReferences(run, deps);
    if (runtimeOptions.generateImages && run.artifacts.visualReferenceReview.status !== "pass") {
      const repairedCount = await repairFailedSlideVisualReferences(run, deps);
      if (repairedCount > 0) {
        run.artifacts.visualReferenceReview = await inspectAndReviewSlideVisualReferences(run, deps);
      }
    }
    if (run.artifacts.visualReferenceReview.status === "fail") {
      throw new BlockingStageError(`Full-page visual review failed: ${run.artifacts.visualReferenceReview.issues.length} issues.`);
    }
    if (run.artifacts.visualReferenceReview.status === "warning") {
      throw new NonBlockingStageWarning(`Full-page visual review warning: ${run.artifacts.visualReferenceReview.issues.length} issues.`);
    }
    return "Full-page visual review passed.";
  });

  await stage(run, deps, "plan-slide-layers", "Planning PPT layers from full-page visual references.", async () => {
    await planLayerArtifacts(run, deps, style);
    emitProgressiveDeckPreviews(run, deps, style);
    return `Created ${required(run.artifacts.slideLayerPlans, "slideLayerPlans").length} slide layer plans.`;
  });

  await stage(run, deps, "create-image-prompts", "Creating prompts for local image layers.", async () => {
    run.artifacts.imagePrompts = createImagePrompts(
      required(run.artifacts.slideLayerPlans, "slideLayerPlans"),
      required(run.artifacts.designSystem, "designSystem")
    );
    return `Created ${run.artifacts.imagePrompts.length} local image prompts.`;
  });

  await stage(run, deps, "generate-image-assets", "Generating optional local image assets.", async () => {
    const prompts = required(run.artifacts.imagePrompts, "imagePrompts");
    if (prompts.length === 0) {
      run.artifacts.generatedAssets = [];
      return "No local image assets required because full-page image2 visuals are used.";
    }
    if (!runtimeOptions.generateImages) {
      run.artifacts.generatedAssets = prompts.map((prompt) => createSkippedImageAsset(prompt));
      throw new NonBlockingStageWarning("Local image asset generation is disabled.");
    }
    const imageResult = await generateBudgetedImageAssetsForRun(run, deps, "generate-image-assets", prompts, slideCount);
    const failed = required(run.artifacts.generatedAssets, "generatedAssets").filter((asset) => asset.status === "error").length;
    if (failed > 0) {
      throw new NonBlockingStageWarning(`${failed} local image assets failed and remain retryable.`);
    }
    return `Generated ${imageResult.generatedCount} local image assets; ${imageResult.skippedCount} skipped.`;
  });
}

async function retrySingleStage(
  run: WorkflowRun,
  deps: WorkflowDeps,
  stageId: WorkflowStageId,
  context: RetryStageContext
): Promise<void> {
  await stage(run, deps, stageId, `Retrying ${stageId}.`, async () => {
    switch (stageId) {
      case "parse-source":
        run.artifacts.sourceDocument = parseSource({
          text: context.text,
          fileName: context.fileName,
          kind: context.kind ?? "text",
          images: context.sourceImages ?? []
        });
        return `Reparsed ${run.artifacts.sourceDocument.charCount} characters.`;

      case "chunk-content":
        run.artifacts.contentChunks = chunkContent(required(run.artifacts.sourceDocument, "sourceDocument"));
        run.artifacts.pageCountRecommendation = recommendSlideCount({
          source: required(run.artifacts.sourceDocument, "sourceDocument"),
          chunks: run.artifacts.contentChunks,
          requestedSlideCount: context.options.slideCount,
          mode: context.options.slideCountMode
        });
        if (context.options.slideCountMode === "auto") {
          context.slideCount = run.artifacts.pageCountRecommendation.recommendedSlideCount;
          run.slideCount = context.slideCount;
        }
        return `Recreated ${run.artifacts.contentChunks.length} content chunks; using ${run.slideCount} slides.`;

      case "build-brief":
        run.artifacts.contentBrief = buildBrief(required(run.artifacts.contentChunks, "contentChunks"), context.options.audience);
        return `Rebuilt topic: ${run.artifacts.contentBrief.topic}.`;

      case "research-domain":
        run.artifacts.researchPack = await researchDomain(required(run.artifacts.contentBrief, "contentBrief"), deps.researchProvider, {
          chunks: required(run.artifacts.contentChunks, "contentChunks"),
          sourceDocument: required(run.artifacts.sourceDocument, "sourceDocument")
        });
        if (run.artifacts.researchPack.status === "failed") {
          throw new NonBlockingStageError(run.artifacts.researchPack.error ?? "Research failed.");
        }
        if (run.artifacts.researchPack.status === "source-only") {
          return `External research failed; using ${run.artifacts.researchPack.citations.length} source-document evidence items.`;
        }
        return `Recollected ${run.artifacts.researchPack.citations.length} citations.`;

      case "create-outline":
        run.artifacts.deckOutline = createDeckOutline({
          brief: required(run.artifacts.contentBrief, "contentBrief"),
          chunks: required(run.artifacts.contentChunks, "contentChunks"),
          researchPack: required(run.artifacts.researchPack, "researchPack"),
          slideCount: context.slideCount
        });
        return `Replanned ${run.artifacts.deckOutline.slides.length} slides.`;

      case "create-storyboards":
        run.artifacts.storyboards = createStoryboards(
          required(run.artifacts.deckOutline, "deckOutline"),
          required(run.artifacts.contentBrief, "contentBrief")
        );
        return `Recreated ${run.artifacts.storyboards.length} storyboards.`;

      case "generate-slide-content":
        await regenerateSlideContent(run, deps, context);
        return context.options.refineWithOpenAI
          ? `Regenerated ${run.artifacts.slideContents?.length ?? 0} slide contents with GPT 内容策划.`
          : `Regenerated ${run.artifacts.slideContents?.length ?? 0} slide contents.`;

      case "create-design-system":
        run.artifacts.designSystem = createDesignSystem(context.style);
        return `Recreated design system: ${run.artifacts.designSystem.name}.`;

      case "create-layout-style-candidates":
        run.artifacts.layoutStyleCandidates = createLayoutStyleCandidates({
          reportCategory: context.style as ReportCategory,
          slideContents: required(run.artifacts.slideContents, "slideContents"),
          presentationProfile: context.options.presentationProfile
        });
        return `Recreated ${run.artifacts.layoutStyleCandidates.length} layout candidates.`;

      case "create-layout-style-preview-prompts":
        run.artifacts.layoutStylePreviewPrompts = createLayoutStyleOverviewPrompts({
          candidates: required(run.artifacts.layoutStyleCandidates, "layoutStyleCandidates"),
          slideContents: required(run.artifacts.slideContents, "slideContents"),
          presentationProfile: context.options.presentationProfile
        });
        return `Recreated ${run.artifacts.layoutStylePreviewPrompts.length} preview prompts.`;

      case "generate-layout-style-previews": {
        const prompts = required(run.artifacts.layoutStylePreviewPrompts, "layoutStylePreviewPrompts");
        if (!context.options.generateImages) {
          run.artifacts.layoutStylePreviewAssets = prompts.map((prompt) => ({
            id: `layout_preview_${prompt.candidateId}`,
            candidateId: prompt.candidateId,
            status: "skipped",
            error: "Style preview image generation is disabled."
          }));
          throw new NonBlockingStageWarning("Style preview image generation is disabled.");
        }
        const imageBudget = resolveLayoutPreviewImageBudget({
          mode: context.options.generationMode,
          candidateCount: prompts.length
        });
        if (imageBudget === 0) {
          run.artifacts.layoutStylePreviewAssets = createLocalLayoutStylePreviewAssets(prompts);
          return `Recreated ${run.artifacts.layoutStylePreviewAssets.length} quick local layout previews.`;
        }
        run.artifacts.layoutStylePreviewAssets = [
          ...(await generateLayoutStylePreviews(prompts.slice(0, imageBudget), deps.imageProvider, {
            concurrency: readWorkflowImageConcurrency({ generationMode: context.options.generationMode }),
            maxRetries: readWorkflowImageRetries()
          })),
          ...createLocalLayoutStylePreviewAssets(prompts.slice(imageBudget))
        ];
        return `Regenerated ${run.artifacts.layoutStylePreviewAssets.filter((asset) => asset.status === "generated").length} layout previews.`;
      }

      case "review-layout-style-candidates":
        run.artifacts.layoutStyleReview = reviewLayoutStyleCandidates({
          expectedReportCategory: context.style as ReportCategory,
          candidates: required(run.artifacts.layoutStyleCandidates, "layoutStyleCandidates"),
          previewAssets: run.artifacts.layoutStylePreviewAssets,
          selectedCandidateId: context.options.selectedLayoutStyleCandidateId
        });
        if (run.artifacts.layoutStyleReview.status === "fail") {
          throw new NonBlockingStageError(`Layout candidate review failed: ${run.artifacts.layoutStyleReview.issues.length} issues.`);
        }
        return `Layout candidate review: ${run.artifacts.layoutStyleReview.status}.`;

      case "create-slide-visual-prompts": {
        const previousPrompts = run.artifacts.slideVisualPrompts ?? [];
        const selectedLayoutStyleCandidate = resolveSelectedLayoutStyleCandidate(
          required(run.artifacts.layoutStyleCandidates, "layoutStyleCandidates"),
          context.options.selectedLayoutStyleCandidateId
        );
        run.options.selectedLayoutStyleCandidateId = selectedLayoutStyleCandidate.id;
        if (run.artifacts.layoutStyleReview) {
          run.artifacts.layoutStyleReview.selectedCandidateId = selectedLayoutStyleCandidate.id;
        }
        run.artifacts.slideVisualPrompts = createSlideVisualPrompts({
          designSystem: required(run.artifacts.designSystem, "designSystem"),
          storyboards: required(run.artifacts.storyboards, "storyboards"),
          slideContents: required(run.artifacts.slideContents, "slideContents"),
          contentPrompts: required(run.artifacts.slideContentPrompts, "slideContentPrompts"),
          sourceImages: required(run.artifacts.sourceDocument, "sourceDocument").images,
          presentationProfile: context.options.presentationProfile,
          layoutStyleCandidate: selectedLayoutStyleCandidate
        });
        invalidateChangedSlideVisualReferences(run, previousPrompts, run.artifacts.slideVisualPrompts);
        if (context.options.generateImages) {
          assertSlideVisualPromptsReadyForImageGeneration(run.artifacts.slideVisualPrompts);
        }
        return `Recreated ${run.artifacts.slideVisualPrompts.length} full-page image prompts.`;
      }

      case "generate-slide-visual-references":
        await regenerateSlideVisualReferences(run, deps, context);
        return `Regenerated ${run.artifacts.slideVisualReferences?.filter((asset) => asset.status === "generated").length ?? 0} full-page visuals.`;

      case "review-visual-references":
        run.artifacts.visualReferenceReview = reviewVisualReferences(
          required(run.artifacts.slideVisualReferences, "slideVisualReferences"),
          required(run.artifacts.slideVisualPrompts, "slideVisualPrompts")
        );
        if (run.artifacts.visualReferenceReview.status === "fail") {
          throw new BlockingStageError(`Full-page visual review failed: ${run.artifacts.visualReferenceReview.issues.length} issues.`);
        }
        if (run.artifacts.visualReferenceReview.status === "warning") {
          throw new NonBlockingStageWarning(`Full-page visual review warning: ${run.artifacts.visualReferenceReview.issues.length} issues.`);
        }
        return "Full-page visual review passed.";

      case "plan-slide-layers":
        await planLayerArtifacts(run, deps, context.style);
        emitProgressiveDeckPreviews(run, deps, context.style);
        return `Replanned ${run.artifacts.slideLayerPlans?.length ?? 0} slide layer plans.`;

      case "create-image-prompts":
        run.artifacts.imagePrompts = createImagePrompts(
          required(run.artifacts.slideLayerPlans, "slideLayerPlans"),
          required(run.artifacts.designSystem, "designSystem")
        );
        return `Recreated ${run.artifacts.imagePrompts.length} local image prompts.`;

      case "generate-image-assets":
        await regenerateLocalImageAssets(run, deps, context);
        return `Regenerated ${run.artifacts.generatedAssets?.filter((asset) => asset.status === "generated").length ?? 0} local image assets.`;

      case "review-logic":
        run.artifacts.logicReview = reviewLogic({
          outline: required(run.artifacts.deckOutline, "deckOutline"),
          slideContents: required(run.artifacts.slideContents, "slideContents"),
          researchPack: required(run.artifacts.researchPack, "researchPack")
        });
        return `Logic review: ${run.artifacts.logicReview.status}, ${run.artifacts.logicReview.issues.length} issues.`;

      case "review-visual":
        run.artifacts.visualReview = reviewVisual({
          layerPlans: required(run.artifacts.slideLayerPlans, "slideLayerPlans"),
          generatedAssets: run.artifacts.generatedAssets,
          slideVisualReferences: run.artifacts.slideVisualReferences,
          designSystem: required(run.artifacts.designSystem, "designSystem")
        });
        return `Visual review: ${run.artifacts.visualReview.status}, ${run.artifacts.visualReview.issues.length} issues.`;

      case "repair-issues":
        return applyRepairPatches(run);

      case "compose-pptx":
        await composeAndPrepareDelivery(run, deps, {
          text: context.text,
          slideCount: context.slideCount,
          style: context.style,
          audience: context.options.audience,
          refineWithOpenAI: context.options.refineWithOpenAI
        });
        return `PPTX regenerated: ${required(run.artifacts.exportResult, "exportResult").fileName}`;

      case "preview-edit":
        return "Preview and inspector refreshed.";

      case "download-delivery": {
        const exportResult = required(run.artifacts.exportResult, "exportResult");
        if (exportResult.status !== "ready") throw new Error("PPTX is not ready.");
        return `Download ready: ${exportResult.fileName}`;
      }

      default:
        throw new Error(`Unsupported retry stage: ${stageId}`);
    }
  });
}

async function regenerateSlideContent(run: WorkflowRun, deps: WorkflowDeps, context: RetryStageContext): Promise<void> {
  run.artifacts.slideContentPrompts = createSlideContentPrompts({
    chunks: required(run.artifacts.contentChunks, "contentChunks"),
    researchPack: required(run.artifacts.researchPack, "researchPack"),
    storyboards: required(run.artifacts.storyboards, "storyboards"),
    presentationProfile: context.options.presentationProfile
  });
  const seedContents = generateSlideContent({
    chunks: required(run.artifacts.contentChunks, "contentChunks"),
    researchPack: required(run.artifacts.researchPack, "researchPack"),
    storyboards: required(run.artifacts.storyboards, "storyboards"),
    contentPrompts: required(run.artifacts.slideContentPrompts, "slideContentPrompts")
  });
  run.artifacts.slideContents = seedContents;
  if (context.options.refineWithOpenAI) {
    try {
      const contentGenerator = deps.slideContentGenerator ?? generateSlideContentWithOpenAI;
      run.artifacts.slideContents = await contentGenerator({
        chunks: required(run.artifacts.contentChunks, "contentChunks"),
        researchPack: required(run.artifacts.researchPack, "researchPack"),
        storyboards: required(run.artifacts.storyboards, "storyboards"),
        contentPrompts: required(run.artifacts.slideContentPrompts, "slideContentPrompts"),
        seedContents
      });
    } catch (error) {
      throw new NonBlockingStageWarning(
        error instanceof Error ? error.message : "GPT content planning failed; kept local slide content."
      );
    }
  }
}

function resolveSelectedLayoutStyleCandidate(
  candidates: NonNullable<WorkflowRun["artifacts"]["layoutStyleCandidates"]>,
  selectedCandidateId?: string
) {
  if (selectedCandidateId) {
    return candidates.find((candidate) => candidate.id === selectedCandidateId) ?? candidates[0];
  }
  return candidates[0];
}

function invalidateChangedSlideVisualReferences(
  run: WorkflowRun,
  previousPrompts: SlideVisualPrompt[],
  nextPrompts: SlideVisualPrompt[]
): void {
  if (!previousPrompts.length || !run.artifacts.slideVisualReferences?.length) return;
  const previousFingerprintBySlide = new Map(previousPrompts.map((prompt) => [prompt.slideId, slideVisualPromptFingerprint(prompt)]));
  const changedSlideIds = new Set(
    nextPrompts
      .filter((prompt) => previousFingerprintBySlide.get(prompt.slideId) !== slideVisualPromptFingerprint(prompt))
      .map((prompt) => prompt.slideId)
  );
  if (changedSlideIds.size === 0) return;
  run.artifacts.slideVisualReferences = run.artifacts.slideVisualReferences.map((reference) =>
    changedSlideIds.has(reference.slideId)
      ? {
          id: reference.id,
          slideId: reference.slideId,
          layerId: "visual-reference",
          status: "pending",
          error: "Slide visual prompt changed; regenerate this page image."
        }
      : reference
  );
}

function slideVisualPromptFingerprint(prompt: SlideVisualPrompt): string {
  return [prompt.prompt, prompt.negativePrompt, prompt.style, prompt.aspectRatio, prompt.alt, prompt.usage].join("\n---\n");
}

async function regenerateSlideVisualReferences(run: WorkflowRun, deps: WorkflowDeps, context: RetryStageContext): Promise<void> {
  const prompts = required(run.artifacts.slideVisualPrompts, "slideVisualPrompts");
  if (!context.options.generateImages) {
    run.artifacts.slideVisualReferences = prompts.map((prompt) => ({
      id: `reference_${prompt.slideId}`,
      slideId: prompt.slideId,
      layerId: "visual-reference",
      status: "skipped",
      error: "Full-page image generation is disabled."
    }));
    throw new NonBlockingStageWarning("Full-page image2 generation is disabled.");
  }
  const previousReferences = run.artifacts.slideVisualReferences ?? [];
  run.artifacts.slideVisualReferences = prompts.map((prompt) => {
    const previous = previousReferences.find(
      (reference) => reference.slideId === prompt.slideId && reference.status === "generated" && reference.url
    );
    return (
      previous ?? {
        id: `reference_${prompt.slideId}`,
        slideId: prompt.slideId,
        layerId: "visual-reference",
        status: "pending"
      }
    );
  });

  const promptsToGenerate = prompts
    .map((prompt, index) => ({ prompt, index }))
    .filter(({ prompt }) => {
      const current = run.artifacts.slideVisualReferences?.find((reference) => reference.slideId === prompt.slideId);
      return current?.status !== "generated" || !current.url;
    });
  if (promptsToGenerate.length === 0) {
    assertAllSlideVisualReferencesGenerated(run);
    return;
  }

  const generatedReferences = await generateSlideVisualReferences(promptsToGenerate.map((item) => item.prompt), deps.imageProvider, {
    concurrency: readWorkflowImageConcurrency({ generationMode: context.options.generationMode }),
    maxRetries: readWorkflowImageRetries(),
    onAssetProgress: (asset, index) => {
      const fullIndex = promptsToGenerate[index]?.index ?? index;
      run.artifacts.slideVisualReferences![fullIndex] = {
        ...asset,
        id: `reference_${asset.slideId}`,
        layerId: "visual-reference"
      };
      touch(run);
      emit(deps, {
        type: "artifact.updated",
        runId: run.id,
        stageId: "generate-slide-visual-references",
        artifactKey: "slideVisualReferences",
        message: `Full-page image2 visual ${fullIndex + 1}/${prompts.length}: ${asset.slideId} ${asset.status}`,
        run
      });
    }
  });
  for (const reference of generatedReferences) {
    const fullIndex = prompts.findIndex((prompt) => prompt.slideId === reference.slideId);
    if (fullIndex >= 0) run.artifacts.slideVisualReferences[fullIndex] = reference;
  }
  assertAllSlideVisualReferencesGenerated(run);
}

async function planLayerArtifacts(run: WorkflowRun, deps: WorkflowDeps, style: DeckSpec["style"]): Promise<void> {
  run.artifacts.slidePageBlueprints = decomposeSlidePages({
    designSystem: required(run.artifacts.designSystem, "designSystem"),
    slideContents: required(run.artifacts.slideContents, "slideContents"),
    storyboards: required(run.artifacts.storyboards, "storyboards"),
    visualReferences: run.artifacts.slideVisualReferences,
    sourceImages: required(run.artifacts.sourceDocument, "sourceDocument").images
  });
  const seedLayerPlans = planSlideLayers({
    designSystem: required(run.artifacts.designSystem, "designSystem"),
    slideContents: required(run.artifacts.slideContents, "slideContents"),
    storyboards: required(run.artifacts.storyboards, "storyboards"),
    visualReferences: run.artifacts.slideVisualReferences,
    pageBlueprints: run.artifacts.slidePageBlueprints,
    sourceImages: required(run.artifacts.sourceDocument, "sourceDocument").images
  });
  run.artifacts.slideLayerPlans = seedLayerPlans;
  const hasGeneratedVisualReferences = Boolean(
    run.artifacts.slideVisualReferences?.some((asset) => asset.status === "generated" && asset.url)
  );
  if (hasGeneratedVisualReferences && (deps.layerPlanner || isLayerPlannerEnabled())) {
    try {
      const layerPlanner = deps.layerPlanner ?? planSlideLayersWithOpenAI;
      run.artifacts.slideLayerPlans = await layerPlanner({
        designSystem: required(run.artifacts.designSystem, "designSystem"),
        slideContents: required(run.artifacts.slideContents, "slideContents"),
        storyboards: required(run.artifacts.storyboards, "storyboards"),
        visualReferences: run.artifacts.slideVisualReferences,
        seedLayerPlans
      });
    } catch (error) {
      throw new NonBlockingStageWarning(
        error instanceof Error ? error.message : "GPT layer planning failed; kept local layer plan."
      );
    }
  }
  void style;
}

async function regenerateLocalImageAssets(run: WorkflowRun, deps: WorkflowDeps, context: RetryStageContext): Promise<void> {
  const prompts = required(run.artifacts.imagePrompts, "imagePrompts");
  if (prompts.length === 0) {
    run.artifacts.generatedAssets = [];
    return;
  }
  if (!context.options.generateImages) {
    run.artifacts.generatedAssets = prompts.map((prompt) => createSkippedImageAsset(prompt));
    throw new NonBlockingStageWarning("Local image asset generation is disabled.");
  }
  await generateBudgetedImageAssetsForRun(run, deps, "generate-image-assets", prompts, context.slideCount);
}

function applyRepairPatches(run: WorkflowRun): string {
  const repairResult = repairIssues({
    logicReview: required(run.artifacts.logicReview, "logicReview"),
    visualReview: required(run.artifacts.visualReview, "visualReview"),
    slideContents: required(run.artifacts.slideContents, "slideContents"),
    slideLayerPlans: required(run.artifacts.slideLayerPlans, "slideLayerPlans")
  });
  run.artifacts.repairPatches = repairResult.patches;
  const appliedCount = repairResult.patches.filter((patch) => patch.status === "applied").length;
  if (appliedCount > 0) {
    run.artifacts.slideContents = repairResult.slideContents;
    run.artifacts.slideLayerPlans = repairResult.slideLayerPlans;
    run.artifacts.logicReview = reviewLogic({
      outline: required(run.artifacts.deckOutline, "deckOutline"),
      slideContents: repairResult.slideContents,
      researchPack: required(run.artifacts.researchPack, "researchPack")
    });
    run.artifacts.visualReview = reviewVisual({
      layerPlans: repairResult.slideLayerPlans,
      generatedAssets: run.artifacts.generatedAssets,
      slideVisualReferences: run.artifacts.slideVisualReferences,
      designSystem: required(run.artifacts.designSystem, "designSystem")
    });
  }
  const finalLogicReview = required(run.artifacts.logicReview, "logicReview");
  const finalVisualReview = required(run.artifacts.visualReview, "visualReview");
  if (finalLogicReview.status === "fail" || finalVisualReview.status === "fail") {
    throw new BlockingStageError(
      `Review gate failed before PPTX composition: logic=${finalLogicReview.status}, visual=${finalVisualReview.status}.`
    );
  }
  return `局部修复 completed: ${appliedCount} applied, ${run.artifacts.repairPatches.length} recorded.`;
}

async function composeAndPrepareDelivery(
  run: WorkflowRun,
  deps: WorkflowDeps,
  context: {
    text: string;
    slideCount: number;
    style: DeckSpec["style"];
    audience?: string;
    refineWithOpenAI: boolean;
  }
): Promise<void> {
  await stage(run, deps, "compose-pptx", "Composing PPTX delivery.", async () => {
    const result = await composePptx({
      outline: required(run.artifacts.deckOutline, "deckOutline"),
      designSystem: required(run.artifacts.designSystem, "designSystem"),
      layerPlans: required(run.artifacts.slideLayerPlans, "slideLayerPlans"),
      imagePrompts: required(run.artifacts.imagePrompts, "imagePrompts"),
      generatedAssets: required(run.artifacts.generatedAssets, "generatedAssets"),
      slideVisualReferences: run.artifacts.slideVisualReferences,
      style: context.style
    });
    run.artifacts.deckSpec = result.deckSpec;
    run.artifacts.exportResult = result.exportResult;

    if (context.refineWithOpenAI && isFinalDeckRefinerEnabled()) {
      try {
        const refiner = deps.deckRefiner ?? refineDeckWithOpenAI;
        const refinedDeck = await refiner({
          text: context.text,
          options: {
            slideCount: context.slideCount,
            style: context.style,
            audience: context.audience,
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
        return `PPTX composed and refined: ${run.artifacts.exportResult.fileName}`;
      } catch (error) {
        throw new NonBlockingStageWarning(
          error instanceof Error ? error.message : "Final GPT refinement failed; kept composed PPTX."
        );
      }
    }
    if (context.refineWithOpenAI) {
      return `PPTX ready: ${result.exportResult.fileName}; final deck refiner skipped by policy.`;
    }
    return `PPTX ready: ${result.exportResult.fileName}`;
  });
}

function resetRunFromStage(run: WorkflowRun, stageIndex: number): void {
  const retryStageIds = new Set(run.stages.slice(stageIndex).map((stageState) => stageState.id));
  run.errors = run.errors.filter((error) => !retryStageIds.has(error.stageId));
  for (const state of run.stages.slice(stageIndex)) {
    state.status = "pending";
    state.summary = "Waiting for retry.";
    state.error = undefined;
    state.startedAt = undefined;
    state.completedAt = undefined;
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
  if (!state) throw new Error(`Unknown workflow stage: ${stageId}`);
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

function assertSlideContentReadyForVisualGeneration(slideContents: Array<{ slideId: string; title: string }>): void {
  const genericSlides = slideContents.filter((slide) => isGenericSlideTitle(slide.title));
  if (genericSlides.length > 0) {
    throw new BlockingStageError(
      `Slide content is not ready for image2: generic titles found on ${genericSlides.map((slide) => slide.slideId).join(", ")}.`
    );
  }
}

function assertSlideVisualPromptsReadyForImageGeneration(prompts: Array<Parameters<typeof reviewSlideVisualPromptQuality>[0][number]>): void {
  const issues = reviewSlideVisualPromptQuality(prompts).filter((issue) => issue.severity === "error");
  if (issues.length > 0) {
    throw new BlockingStageError(
      `Slide visual prompts are not ready for image2: ${issues.length} blocking issues on ${[
        ...new Set(issues.map((issue) => issue.slideId).filter(Boolean))
      ].join(", ")}.`
    );
  }
}

function isGenericSlideTitle(title: string): boolean {
  const clean = title.replace(/\s+/g, " ").trim();
  return /^(内容模块|核心主题|内容要点|未命名|Untitled|Content Module|Module|Slide)\s*\d*$/i.test(clean);
}

async function generateBudgetedImageAssetsForRun(
  run: WorkflowRun,
  deps: WorkflowDeps,
  stageId: WorkflowStageId,
  prompts: ImageLayerPrompt[],
  slideCount: number
): Promise<{ generatedCount: number; skippedCount: number }> {
  const budget = resolveLocalImageAssetBudget({
    promptCount: prompts.length,
    slideCount
  });
  const promptEntries = prompts.map((prompt, index) => ({ prompt, index }));
  const split = splitImagePromptsByBudget(prompts, budget);
  const scheduled = promptEntries.slice(0, split.scheduledPrompts.length);
  const scheduledIndexes = new Set(scheduled.map((item) => item.index));

  run.artifacts.generatedAssets = prompts.map((prompt, index) =>
    scheduledIndexes.has(index)
      ? GeneratedAssetSchema.parse({
          id: `asset_${prompt.slideId}_${prompt.layerId}`,
          slideId: prompt.slideId,
          layerId: prompt.layerId,
          status: "pending"
        })
      : createSkippedImageAsset(prompt)
  );

  emit(deps, {
    type: "artifact.updated",
    runId: run.id,
    stageId,
    artifactKey: "generatedAssets",
    message: `Local image asset budget: ${scheduled.length}/${prompts.length} scheduled.`,
    run
  });

  if (split.scheduledPrompts.length > 0) {
    const generatedAssets = await generateImageAssets(split.scheduledPrompts, deps.imageProvider, {
      concurrency: readWorkflowImageConcurrency({ generationMode: run.options.generationMode }),
      maxRetries: readWorkflowImageRetries(),
      onAssetProgress: (asset, scheduledIndex) => {
        const originalIndex = scheduled[scheduledIndex].index;
        run.artifacts.generatedAssets![originalIndex] = asset;
        touch(run);
        emit(deps, {
          type: "artifact.updated",
          runId: run.id,
          stageId,
          artifactKey: "generatedAssets",
          message: `Local image asset ${originalIndex + 1}/${prompts.length}: ${asset.slideId}/${asset.layerId} ${asset.status}`,
          run
        });
      }
    });

    generatedAssets.forEach((asset, scheduledIndex) => {
      run.artifacts.generatedAssets![scheduled[scheduledIndex].index] = asset;
    });
  }

  const generatedCount = run.artifacts.generatedAssets.filter((asset) => asset.status === "generated").length;
  const skippedCount = run.artifacts.generatedAssets.filter((asset) => asset.status === "skipped").length;
  return { generatedCount, skippedCount };
}

function emitProgressiveDeckPreviews(run: WorkflowRun, deps: WorkflowDeps, style: DeckSpec["style"]): void {
  const outline = required(run.artifacts.deckOutline, "deckOutline");
  const designSystem = required(run.artifacts.designSystem, "designSystem");
  const layerPlans = required(run.artifacts.slideLayerPlans, "slideLayerPlans");

  layerPlans.forEach((_plan, index) => {
    run.artifacts.deckSpec = buildDeckSpec({
      outline,
      designSystem,
      layerPlans: layerPlans.slice(0, index + 1),
      imagePrompts: run.artifacts.imagePrompts ?? [],
      generatedAssets: run.artifacts.generatedAssets ?? [],
      slideVisualReferences: run.artifacts.slideVisualReferences,
      style
    });
    touch(run);
    emit(deps, {
      type: "artifact.updated",
      runId: run.id,
      stageId: "plan-slide-layers",
      artifactKey: "deckSpec",
      message: `Preview slide ${index + 1}/${layerPlans.length} rendered.`,
      run
    });
  });
}

async function inspectAndReviewSlideVisualReferences(
  run: WorkflowRun,
  deps: WorkflowDeps
): Promise<VisualReferenceReview> {
  if (deps.visualReferenceInspector) {
    run.artifacts.slideVisualReferences = await deps.visualReferenceInspector(
      required(run.artifacts.slideVisualReferences, "slideVisualReferences"),
      {
        prompts: required(run.artifacts.slideVisualPrompts, "slideVisualPrompts"),
        run
      }
    );
  }
  return reviewVisualReferences(
    required(run.artifacts.slideVisualReferences, "slideVisualReferences"),
    required(run.artifacts.slideVisualPrompts, "slideVisualPrompts")
  );
}

async function repairFailedSlideVisualReferences(run: WorkflowRun, deps: WorkflowDeps): Promise<number> {
  const review = required(run.artifacts.visualReferenceReview, "visualReferenceReview");
  const failedSlideIds = [
    ...new Set(
      review.issues
        .filter(
          (issue) =>
            (issue.severity === "error" || issue.severity === "warning") &&
            issue.layerId === "visual-reference" &&
            issue.slideId
        )
        .map((issue) => issue.slideId as string)
    )
  ];
  if (failedSlideIds.length === 0) return 0;

  const prompts = required(run.artifacts.slideVisualPrompts, "slideVisualPrompts");
  const repairPrompts = failedSlideIds
    .map((slideId) => {
      const prompt = prompts.find((item) => item.slideId === slideId);
      if (!prompt) return undefined;
      const issueSummary = review.issues
        .filter((issue) => issue.slideId === slideId && issue.layerId === "visual-reference")
        .map((issue) => `${issue.id}: ${issue.message}`)
        .join(" | ");
      return {
        ...prompt,
        id: `${prompt.id}_quality_repair`,
        prompt: [
          prompt.prompt,
          "Quality repair for this exact slide page:",
          issueSummary,
          "Regenerate this single complete 16:9 PPT page image.",
          "Fix the listed review issues only.",
          "Keep the approved visible text, punctuation, deck master template, title anchor, footer position, color palette, icon family, and spacing rhythm.",
          "Do not add watermark, logo-like marks, model signature, placeholder bars, ellipsis, fake text, or unapproved visible claims."
        ].join(" ")
      };
    })
    .filter((prompt): prompt is SlideVisualPrompt => Boolean(prompt));

  if (repairPrompts.length === 0) return 0;

  emit(deps, {
    type: "artifact.updated",
    runId: run.id,
    stageId: "review-visual-references",
    artifactKey: "slideVisualReferences",
    message: `Regenerating ${repairPrompts.length} reviewed page visual(s) before PPTX export.`,
    run
  });

  const repairedReferences = await generateSlideVisualReferences(repairPrompts, deps.imageProvider, {
    concurrency: 1,
    maxRetries: readWorkflowImageRetries(),
    onAssetProgress: (asset, index) => {
      const references = required(run.artifacts.slideVisualReferences, "slideVisualReferences");
      const referenceIndex = references.findIndex((reference) => reference.slideId === asset.slideId);
      const nextReference = {
        ...asset,
        id: `reference_${asset.slideId}`,
        layerId: "visual-reference" as const
      };
      if (referenceIndex >= 0) references[referenceIndex] = nextReference;
      else references.push(nextReference);
      touch(run);
      emit(deps, {
        type: "artifact.updated",
        runId: run.id,
        stageId: "review-visual-references",
        artifactKey: "slideVisualReferences",
        message: `Regenerated reviewed page visual ${index + 1}/${repairPrompts.length}: ${asset.slideId} ${asset.status}`,
        run
      });
    }
  });

  const references = required(run.artifacts.slideVisualReferences, "slideVisualReferences");
  for (const repairedReference of repairedReferences) {
    const referenceIndex = references.findIndex((reference) => reference.slideId === repairedReference.slideId);
    if (referenceIndex >= 0) references[referenceIndex] = repairedReference;
    else references.push(repairedReference);
  }

  run.artifacts.slideVisualPrompts = prompts.map((prompt) => repairPrompts.find((item) => item.slideId === prompt.slideId) ?? prompt);
  touch(run);
  return repairedReferences.length;
}

function assertAllSlideVisualReferencesGenerated(run: WorkflowRun): void {
  const references = run.artifacts.slideVisualReferences ?? [];
  const failed = references.filter((reference) => reference.status !== "generated" || !reference.url);
  if (failed.length > 0) {
    throw new BlockingStageError(
      `${failed.length} full-page image2 visuals failed; PPTX delivery is blocked until image generation succeeds.`
    );
  }
}

function failRun(run: WorkflowRun, deps: WorkflowDeps, error: unknown): WorkflowRun {
  run.status = "failed";
  const failedStage = run.stages.find((stageState) => stageState.id === run.currentStageId);
  const message = error instanceof Error ? error.message : "Workflow failed.";
  if (failedStage) {
    failedStage.status = "failed";
    failedStage.error = message;
    failedStage.summary = message;
    failedStage.completedAt = new Date().toISOString();
  }
  run.errors.push({ stageId: run.currentStageId, message });
  touch(run);
  emit(deps, {
    type: "stage.failed",
    runId: run.id,
    stageId: run.currentStageId,
    message,
    run
  });
  return WorkflowRunSchema.parse(run);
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
    throw new Error(`Missing workflow artifact: ${name}`);
  }
  return value;
}

class NonBlockingStageWarning extends Error {}
class NonBlockingStageError extends Error {}
class BlockingStageError extends Error {}
