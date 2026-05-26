import { AlertTriangle, CheckCircle2, Download, Layers, Loader2, RotateCcw } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import type { DeckSpec, GenerationMode } from "../../shared/schema";
import type { WorkflowEvent, WorkflowRun } from "../../shared/workflowSchema";
import { applyTextLayerEdit } from "../deckEditing";
import { getPptxActionState, getPptxExportSource } from "../pptxAction";
import { createSseDecoder, type SseEvent } from "../sse";
import { getCustomerStageLabel, getCustomerStageProgressText, getImageAssetSummary, getProgressiveDeckFocusIndex, getWorkflowGenerationStages } from "../workflowView";
import { resolveWorkspaceRenderMode } from "../workspaceRenderState";
import type { AppRoute, GenerationRequest } from "../App";

import { SlideCanvas } from "../components/SlideCanvas";
import { IntermediateCanvas } from "../components/IntermediateCanvas";
import { CustomerDeliveryPanel } from "../components/WorkflowFeedback";
import {
  DEFAULT_REQUIREMENT_IDS,
  GenerationSetupForm,
  PPT_TYPE_OPTIONS,
  buildPresentationProfile,
  buildStructuredGenerationPrompt,
  normalizeSlideCount,
  resolvePptTypeByStyle
} from "../components/GenerationSetupForm";
import { buildIdleWorkflowStages, getCurrentAgentLabel, buildPptxFileName, triggerPptxDownload, uploadAndGenerateStream } from "../utils/workflowUtils";

export function WorkspacePage({ onNavigate, initialRequest }: { onNavigate: (route: AppRoute) => void; initialRequest?: GenerationRequest | null }) {
  const [text, setText] = useState("");
  const [slideCount, setSlideCount] = useState(5);
  const [slideCountMode, setSlideCountMode] = useState<"auto" | "manual">("auto");
  const [style, setStyle] = useState<DeckSpec["style"]>("product");
  const [generationMode, setGenerationMode] = useState<GenerationMode>("standard");
  const [selectedPptTypeId, setSelectedPptTypeId] = useState("product-proposal");
  const [selectedRequirementIds, setSelectedRequirementIds] = useState<string[]>(DEFAULT_REQUIREMENT_IDS);
  const [refineWithOpenAI, setRefineWithOpenAI] = useState(true);
  const [generateImages, setGenerateImages] = useState(true);
  const [deck, setDeck] = useState<DeckSpec | null>(null);
  const [workflowRun, setWorkflowRun] = useState<WorkflowRun | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedSlide, setSelectedSlide] = useState(0);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [preparedPptxUrl, setPreparedPptxUrl] = useState("");
  const [preparedPptxFileName, setPreparedPptxFileName] = useState("");
  const [hasLocalDeckEdits, setHasLocalDeckEdits] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("等待生成");
  const [gptWarning, setGptWarning] = useState("");
  const [progressMessages, setProgressMessages] = useState<string[]>([]);
  const [uploadNotice, setUploadNotice] = useState("");
  const [retryingImageAsset, setRetryingImageAsset] = useState("");
  const [retryingStageId, setRetryingStageId] = useState("");
  const [revisingSlideId, setRevisingSlideId] = useState("");
  const [selectingLayoutCandidateId, setSelectingLayoutCandidateId] = useState("");
  const [slideRevisionPrompt, setSlideRevisionPrompt] = useState("");
  const [hoveredLayerId, setHoveredLayerId] = useState<string | null>(null);

  const currentSlide = deck?.slides[selectedSlide] ?? null;
  const generationStages = useMemo(
    () => (workflowRun ? getWorkflowGenerationStages(workflowRun) : buildIdleWorkflowStages(error)),
    [error, workflowRun]
  );
  const imageAssetSummary = useMemo(() => getImageAssetSummary(workflowRun), [workflowRun]);
  const pptxAction = useMemo(
    () =>
      getPptxActionState({
        hasDeck: Boolean(deck),
        exporting,
        preparedUrl: preparedPptxUrl,
        hasLocalEdits: hasLocalDeckEdits
      }),
    [deck, exporting, preparedPptxUrl, hasLocalDeckEdits]
  );

  const completedStages = generationStages.filter((s) => s.state === "done").length;
  const totalStages = generationStages.length;
  const progressPct = totalStages > 0 ? Math.round((completedStages / totalStages) * 100) : 0;

  useEffect(() => {
    return () => {
      if (preparedPptxUrl) URL.revokeObjectURL(preparedPptxUrl);
    };
  }, [preparedPptxUrl]);

  /* Auto-start generation if coming from the landing page form */
  const didAutoStart = useRef(false);
  useEffect(() => {
    if (initialRequest && !didAutoStart.current) {
      didAutoStart.current = true;
      void startGenerationFromRequest(initialRequest);
    }
  }, []);

  async function acceptUploadFile(file: File) {
    setSelectedFile(file);
    setError("");
    setWorkflowRun(null);
    setDeck(null);
    setHasLocalDeckEdits(false);
    revokePreparedPptx();
    setUploadNotice(`${file.name} 已就绪，生成时由服务端解析正文。可在下方补充 PPT 生成要求。`);
  }

  async function generateDeck(event: FormEvent) {
    event.preventDefault();
    await startGenerationFromRequest({
      text,
      file: selectedFile,
      slideCount,
      slideCountMode,
      style,
      generationMode,
      pptTypeId: selectedPptTypeId,
      requirementIds: selectedRequirementIds,
      refineWithOpenAI,
      generateImages
    });
  }

  async function startGenerationFromRequest(request: GenerationRequest) {
    const requestStyle = request.style as DeckSpec["style"];
    const requestPptType =
      PPT_TYPE_OPTIONS.find((option) => option.id === request.pptTypeId) ??
      PPT_TYPE_OPTIONS.find((option) => option.id === selectedPptTypeId && option.style === requestStyle) ??
      resolvePptTypeByStyle(requestStyle);
    const requestRequirementIds = request.requirementIds?.length
      ? request.requirementIds
      : selectedRequirementIds.length
        ? selectedRequirementIds
        : DEFAULT_REQUIREMENT_IDS;
    const requestSlideCount = normalizeSlideCount(request.slideCount);
    const requestSlideCountMode = request.slideCountMode ?? "auto";
    const requestGenerationMode = request.generationMode ?? "standard";
    setText(request.text);
    setSlideCount(requestSlideCount);
    setSlideCountMode(requestSlideCountMode);
    setStyle(requestStyle);
    setGenerationMode(requestGenerationMode);
    setSelectedPptTypeId(requestPptType.id);
    setSelectedRequirementIds(requestRequirementIds);
    setRefineWithOpenAI(request.refineWithOpenAI);
    setGenerateImages(request.generateImages);
    setSelectedFile(request.file);

    const freeText = request.text.trim();
    const promptText = buildStructuredGenerationPrompt({
      freeText,
      pptType: requestPptType,
      requirementIds: requestRequirementIds
    });
    if (!request.file && !freeText) {
      setError("请先上传文件，或填写补充说明/原文。");
      setMode("等待生成");
      return;
    }
    setLoading(true);
    setError("");
    setGptWarning("");
    setWorkflowRun(null);
    setDeck(null);
    setHasLocalDeckEdits(false);
    setSelectedSlide(0);
    revokePreparedPptx();
    setMode("正在整理你的资料");
    setProgressMessages(["已开始生成。系统会先确定内容结构和排版方向，再逐页生成可预览的页面。"]);

    const latestRunBox: { current: WorkflowRun | null } = { current: null };

    try {
      const options = {
        slideCount: requestSlideCount,
        slideCountMode: requestSlideCountMode,
        style: requestStyle,
        generationMode: requestGenerationMode,
        pptTypeId: requestPptType.id,
        requirementIds: requestRequirementIds,
        presentationProfile: buildPresentationProfile(requestPptType),
        refineWithOpenAI: request.refineWithOpenAI,
        generateImages: request.generateImages,
        pauseForLayoutChoice: request.pauseForLayoutChoice ?? request.generateImages
      };
      const response = request.file
        ? await uploadAndGenerateStream(request.file, options, promptText)
        : await fetch("/api/workflows/start-stream", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: promptText, options })
          });

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? "生成失败，请检查输入内容。");
      }
      if (!response.body) throw new Error("浏览器不支持流式读取。");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const sseDecoder = createSseDecoder((streamEvent) => {
        const nextRun = handleWorkflowEvent(streamEvent);
        if (!nextRun) return;
        latestRunBox.current = nextRun;
        if (nextRun.artifacts.deckSpec) {
          setDeck(nextRun.artifacts.deckSpec);
          setSelectedSlide((current) => Math.min(current, nextRun.artifacts.deckSpec!.slides.length - 1));
        }
      });

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        sseDecoder.push(decoder.decode(value, { stream: true }));
      }
      sseDecoder.push(decoder.decode());
      sseDecoder.flush();

      const finalRun = latestRunBox.current;
      if (finalRun?.status === "awaiting_selection") {
        setMode("请选择一套页面风格");
        appendProgress("六套预览图已生成。请选择一套风格后继续逐页生成。");
        return;
      }
      if (!finalRun?.artifacts.deckSpec) {
        throw new Error(finalRun?.errors.at(-1)?.message ?? "工作流未生成 PPTX。");
      }
      setDeck(finalRun.artifacts.deckSpec);
      await prepareWorkflowPptx(finalRun);
    } catch (err) {
      const message = err instanceof Error ? err.message : "生成失败。";
      setError(message);
      setMode("生成失败");
      appendProgress(`失败：${message}`);
    } finally {
      setLoading(false);
    }
  }

  function revokePreparedPptx() {
    if (preparedPptxUrl) URL.revokeObjectURL(preparedPptxUrl);
    setPreparedPptxUrl("");
    setPreparedPptxFileName("");
  }

  function appendProgress(message: string) {
    setProgressMessages((messages) => [...messages.slice(-5), message]);
  }

  function handleWorkflowEvent(streamEvent: SseEvent): WorkflowRun | null {
    const payload = streamEvent.data as Partial<WorkflowEvent>;
    const nextRun = payload.run ?? null;
    const message = typeof payload.message === "string" ? payload.message : "";
    const stage = nextRun?.stages.find((item) => item.id === payload.stageId) ?? null;
    const stageName = getCustomerStageLabel(payload.stageId, stage?.name ?? "生成演示文稿");

    if (nextRun) {
      const artifactKey = String(payload.artifactKey ?? "");
      setWorkflowRun(nextRun);
      if (nextRun.artifacts.deckSpec) {
        setDeck(nextRun.artifacts.deckSpec);
        setHasLocalDeckEdits(false);
        setSelectedSlide((current) => getProgressiveDeckFocusIndex(nextRun, current, artifactKey));
      } else if (artifactKey === "slideVisualReferences" || artifactKey === "generatedAssets") {
        setSelectedSlide((current) => getProgressiveDeckFocusIndex(nextRun, current, artifactKey));
      } else {
        const liveSlideCount =
          nextRun.artifacts.slideLayerPlans?.length ??
          nextRun.artifacts.slideContents?.length ??
          nextRun.artifacts.storyboards?.length ??
          0;
        if (liveSlideCount > 0) {
          setSelectedSlide((current) => Math.min(current, liveSlideCount - 1));
        }
      }
      if (nextRun.artifacts.exportResult?.status === "ready") setPreparedPptxFileName(nextRun.artifacts.exportResult.fileName);
    }

    if (streamEvent.event === "workflow.created") setMode("正在整理你的资料");
    if (streamEvent.event === "workflow.awaiting_selection") setMode("请选择一套页面风格");
    if (streamEvent.event === "workflow.completed") setMode("PPT 已生成，可以下载");
    if (streamEvent.event === "stage.started") setMode(getCustomerStageProgressText(payload.stageId, "running"));
    if (streamEvent.event === "stage.completed") setMode(getCustomerStageProgressText(payload.stageId, "completed"));
    if (streamEvent.event === "stage.warning") {
      setMode(getCustomerStageProgressText(payload.stageId, "warning"));
      if (payload.stageId === "generate-image-assets") {
        setGptWarning(message || "有图片暂时没有生成成功，可以稍后单独重试。");
      }
    }
    if (streamEvent.event === "stage.failed") {
      setMode(getCustomerStageProgressText(payload.stageId, "failed"));
      if (nextRun?.status === "failed") setError(message || "生成时遇到问题，已保留当前进度。");
    }

    appendProgress(buildCustomerProgressMessage(stageName, streamEvent.event, message));
    return nextRun;
  }

  function clearFile() {
    setSelectedFile(null);
    setUploadNotice("");
  }

  function handleTextLayerEdit(slideId: string, layerId: string, value: string) {
    setDeck((currentDeck) => {
      if (!currentDeck) return currentDeck;
      const nextDeck = applyTextLayerEdit(currentDeck, slideId, layerId, value);
      if (nextDeck !== currentDeck) {
        revokePreparedPptx();
        setPreparedPptxFileName("");
        setHasLocalDeckEdits(true);
        setMode("已修改内容，可重新下载");
        appendProgress(`文本层 ${slideId}/${layerId} 已更新。`);
      }
      return nextDeck;
    });
  }

  async function exportPptx() {
    if (!deck) return;
    const exportSource = getPptxExportSource({
      hasLocalEdits: hasLocalDeckEdits,
      hasPreparedUrl: Boolean(preparedPptxUrl),
      hasReadyWorkflowExport: workflowRun?.artifacts.exportResult?.status === "ready"
    });
    if (exportSource === "prepared-url") {
      triggerPptxDownload(preparedPptxUrl, preparedPptxFileName || buildPptxFileName(deck.title));
      appendProgress("已触发 PPTX 下载。");
      return;
    }
    if (exportSource === "workflow" && workflowRun?.artifacts.exportResult?.status === "ready") {
      await prepareWorkflowPptx(workflowRun, true);
      return;
    }
    await preparePptx(deck, true);
  }

  async function retryImageLayer(slideId: string, layerId: string) {
    if (!workflowRun) return;
    const retryKey = `${slideId}/${layerId}`;
    setRetryingImageAsset(retryKey);
    setError("");
    revokePreparedPptx();
    setMode("正在重新生成补充图片");
    appendProgress("正在重新生成这张图片。");
    try {
      const response = await fetch(`/api/workflows/${workflowRun.id}/image-assets/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slideId, layerId })
      });
      const payload = (await response.json().catch(() => ({}))) as { run?: WorkflowRun; error?: string };
      if (!response.ok || !payload.run) {
        throw new Error(payload.error ?? "补充图片重新生成失败。");
      }
      setWorkflowRun(payload.run);
      if (payload.run.artifacts.deckSpec) {
        setDeck(payload.run.artifacts.deckSpec);
        setHasLocalDeckEdits(false);
      }
      setPreparedPptxFileName(payload.run.artifacts.exportResult?.fileName ?? "");
      setMode("图片已更新");
    } catch (err) {
      const message = err instanceof Error ? err.message : "重试失败。";
      setError(message);
    } finally {
      setRetryingImageAsset("");
    }
  }

  async function retryWorkflowStage(stageId: string) {
    if (!workflowRun) return;
    setRetryingStageId(stageId);
    setLoading(true);
    setError("");
    setGptWarning("");
    revokePreparedPptx();
    const stageName = workflowRun.stages.find((stage) => stage.id === stageId)?.name ?? stageId;
    setMode(`正在重新处理`);
    appendProgress(`Retrying stage: ${stageName}`);
    const latestRunBox: { current: WorkflowRun | null } = { current: workflowRun };
    try {
      const response = await fetch(`/api/workflows/${workflowRun.id}/stages/${stageId}/retry-stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ options: { generateImages, refineWithOpenAI, slideCountMode, generationMode } })
      });
      if (!response.ok) {
        const errorPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errorPayload.error ?? "Retry failed.");
      }
      if (!response.body) throw new Error("Browser does not support streaming retry.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const sseDecoder = createSseDecoder((streamEvent) => {
        const nextRun = handleWorkflowEvent(streamEvent);
        if (!nextRun) return;
        latestRunBox.current = nextRun;
        if (nextRun.artifacts.deckSpec) {
          setDeck(nextRun.artifacts.deckSpec);
          setHasLocalDeckEdits(false);
          setSelectedSlide((current) => Math.min(current, nextRun.artifacts.deckSpec!.slides.length - 1));
        }
      });

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        sseDecoder.push(decoder.decode(value, { stream: true }));
      }
      sseDecoder.push(decoder.decode());
      sseDecoder.flush();
      const payload = { run: latestRunBox.current } as { run?: WorkflowRun; error?: string };
      if (!response.ok || !payload.run) {
        throw new Error(payload.error ?? "重试失败。");
      }
      setWorkflowRun(payload.run);
      if (payload.run.artifacts.deckSpec) {
        setDeck(payload.run.artifacts.deckSpec);
        setHasLocalDeckEdits(false);
        setSelectedSlide((current) => Math.min(current, payload.run!.artifacts.deckSpec!.slides.length - 1));
      }
      setPreparedPptxFileName(payload.run.artifacts.exportResult?.fileName ?? "");
      if (payload.run.artifacts.exportResult?.status === "ready") {
        await prepareWorkflowPptx(payload.run);
      } else {
        setMode("处理完成");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "重试失败。";
      setError(message);
      setMode("重试失败");
    } finally {
      setRetryingStageId("");
      setLoading(false);
    }
  }

  async function selectLayoutStyle(candidateId: string) {
    if (!workflowRun) return;
    setSelectingLayoutCandidateId(candidateId);
    setLoading(true);
    setError("");
    setGptWarning("");
    revokePreparedPptx();
    setMode("正在按所选风格生成每一页");
    appendProgress("已选择预览风格，正在继续生成每一页 PPT。");
    setWorkflowRun((current) =>
      current
        ? {
            ...current,
            status: "running",
            currentStageId: "create-slide-visual-prompts",
            options: {
              ...current.options,
              selectedLayoutStyleCandidateId: candidateId,
              pauseForLayoutChoice: false
            }
          }
        : current
    );

    const latestRunBox: { current: WorkflowRun | null } = { current: workflowRun };
    try {
      const response = await fetch(`/api/workflows/${workflowRun.id}/layout-style/select-stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidateId,
          options: {
            generateImages,
            refineWithOpenAI,
            slideCountMode,
            selectedLayoutStyleCandidateId: candidateId,
            generationMode,
            pauseForLayoutChoice: false
          }
        })
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? "选择风格后继续生成失败。");
      }
      if (!response.body) throw new Error("浏览器不支持流式读取。");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const sseDecoder = createSseDecoder((streamEvent) => {
        const nextRun = handleWorkflowEvent(streamEvent);
        if (!nextRun) return;
        latestRunBox.current = nextRun;
        if (nextRun.artifacts.deckSpec) {
          setDeck(nextRun.artifacts.deckSpec);
          setSelectedSlide((current) => Math.min(current, nextRun.artifacts.deckSpec!.slides.length - 1));
        }
      });

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        sseDecoder.push(decoder.decode(value, { stream: true }));
      }
      sseDecoder.push(decoder.decode());
      sseDecoder.flush();

      const finalRun = latestRunBox.current;
      if (!finalRun?.artifacts.deckSpec) {
        throw new Error(finalRun?.errors.at(-1)?.message ?? "还没有生成可下载的 PPT。");
      }
      setDeck(finalRun.artifacts.deckSpec);
      await prepareWorkflowPptx(finalRun);
    } catch (err) {
      const message = err instanceof Error ? err.message : "选择风格后继续生成失败。";
      setError(message);
      setMode("继续生成遇到问题");
      appendProgress(`失败：${message}`);
    } finally {
      setSelectingLayoutCandidateId("");
      setLoading(false);
    }
  }

  async function regenerateCurrentSlideVisual(event: FormEvent) {
    event.preventDefault();
    const prompt = slideRevisionPrompt.trim();
    if (!workflowRun || !currentSlide) {
      setError("请先生成 PPT，再修改单页。");
      return;
    }
    if (!prompt) {
      setError("请输入这一页需要怎么修改。");
      return;
    }

    setRevisingSlideId(currentSlide.id);
    setError("");
    setGptWarning("");
    revokePreparedPptx();
    setMode(`正在重新生成第 ${selectedSlide + 1} 页`);
    appendProgress(`正在按你的要求修改第 ${selectedSlide + 1} 页：${prompt}`);

    try {
      const response = await fetch(`/api/workflows/${workflowRun.id}/slides/${currentSlide.id}/visual-reference/regenerate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt })
      });
      const payload = (await response.json().catch(() => ({}))) as { run?: WorkflowRun; error?: string };
      if (!response.ok || !payload.run) {
        throw new Error(payload.error ?? "当前页重新生成失败。");
      }
      setWorkflowRun(payload.run);
      if (payload.run.artifacts.deckSpec) {
        setDeck(payload.run.artifacts.deckSpec);
        setHasLocalDeckEdits(false);
        setSelectedSlide((current) => Math.min(current, payload.run!.artifacts.deckSpec!.slides.length - 1));
      }
      setSlideRevisionPrompt("");
      setMode("当前页已重新生成");
      appendProgress(`第 ${selectedSlide + 1} 页已重新生成，并已更新下载文件。`);
      await prepareWorkflowPptx(payload.run);
    } catch (err) {
      const message = err instanceof Error ? err.message : "当前页重新生成失败。";
      setError(message);
      setMode("当前页重新生成失败");
    } finally {
      setRevisingSlideId("");
    }
  }

  async function prepareWorkflowPptx(run: WorkflowRun, downloadAfterReady = false) {
    setExporting(true);
    setError("");
    revokePreparedPptx();
    setMode("正在准备下载文件");
    try {
      const response = await fetch(`/api/workflows/${run.id}/export`);
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? "导出失败。");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const fileName = run.artifacts.exportResult?.fileName ?? buildPptxFileName(run.artifacts.deckSpec?.title ?? "AGCPPT");
      setPreparedPptxUrl(url);
      setPreparedPptxFileName(fileName);
      setHasLocalDeckEdits(false);
      setMode("PPT 已就绪，可下载");
      appendProgress(`PPTX 文件已生成：${fileName}。`);
      if (downloadAfterReady) triggerPptxDownload(url, fileName);
    } catch (err) {
      const message = err instanceof Error ? err.message : "导出失败。";
      setError(message);
    } finally {
      setExporting(false);
    }
  }

  async function preparePptx(deckToExport: DeckSpec, downloadAfterReady = false) {
    setExporting(true);
    setError("");
    revokePreparedPptx();
    setMode("正在打包 PPT");
    try {
      const response = await fetch("/api/decks/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deck: deckToExport })
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? "导出失败。");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const fileName = buildPptxFileName(deckToExport.title);
      setPreparedPptxUrl(url);
      setPreparedPptxFileName(fileName);
      setHasLocalDeckEdits(false);
      setMode("PPT 已就绪，可下载");
      if (downloadAfterReady) triggerPptxDownload(url, fileName);
    } catch (err) {
      const message = err instanceof Error ? err.message : "导出失败。";
      setError(message);
    } finally {
      setExporting(false);
    }
  }

  // ── RENDER ────────────────────────────────────────
  const renderMode = resolveWorkspaceRenderMode({ deck, loading, workflowRun });
  const hasResult = renderMode === "result";
  const isIdle = renderMode === "idle";
  const isLoadingLive = renderMode === "loading-live";
  const isLoadingStarting = renderMode === "loading-starting";
  const isStyleSelection = renderMode === "style-selection";
  const isInterrupted = renderMode === "interrupted";
  const currentAgentLabel = workflowRun ? getCurrentAgentLabel(workflowRun) : "当前步骤：准备生成";

  return (
    <div className={`ws ${!isIdle ? "ws--active" : ""}`}>
      {/* Background effects */}
      <div className="ws-bg" aria-hidden="true" />

      {/* Top navbar */}
      <header className="ws-nav">
        <button className="ws-nav__logo" type="button" onClick={() => onNavigate("home")}>
          <span className="ws-nav__mark"><Layers size={15} /></span>
          AGCPPT
        </button>
      </header>

      {/* ── Idle/Input State ── */}
      {isIdle && (
        <div className="ws-input-center">
          <div className="ws-input-shell">
            <div className="ws-input-card">
              <div className="ws-input-header">
                <h1>创建演示文稿</h1>
                <p>上传文件，补充汇报要求，先选风格预览，再生成可下载的 PPT。</p>
              </div>

              <GenerationSetupForm
                text={text}
                selectedFile={selectedFile}
                uploadNotice={uploadNotice}
                slideCount={slideCount}
                slideCountMode={slideCountMode}
                style={style}
                generationMode={generationMode}
                selectedPptTypeId={selectedPptTypeId}
                selectedRequirementIds={selectedRequirementIds}
                refineWithOpenAI={refineWithOpenAI}
                generateImages={generateImages}
                disabled={loading}
                onTextChange={setText}
                onFileAccepted={acceptUploadFile}
                onUploadNoticeChange={setUploadNotice}
                onClearFile={clearFile}
                onSlideCountChange={setSlideCount}
                onSlideCountModeChange={setSlideCountMode}
                onStyleChange={setStyle}
                onGenerationModeChange={setGenerationMode}
                onPptTypeIdChange={setSelectedPptTypeId}
                onRequirementIdsChange={setSelectedRequirementIds}
                onRefineWithOpenAIChange={setRefineWithOpenAI}
                onGenerateImagesChange={setGenerateImages}
                onSubmit={generateDeck}
              />
              {error && <div className="ws-error">{error}</div>}
            </div>
            <aside className="ws-input-side" aria-label="生成方式说明">
              <div className="ws-input-side__eyebrow">生成路线</div>
              <h2>先看方向，再出完整 PPT</h2>
              <p>系统会根据文件内容和你的汇报用途，先生成 6 套差异明显的页面风格预览。选定后再逐页生成 1920×1080 页面图，并打包成 PPTX。</p>
              <div className="ws-side-flow" aria-label="生成步骤">
                <span>读文件</span>
                <span>选风格</span>
                <span>逐页生成</span>
                <span>检查修复</span>
                <span>下载 PPT</span>
              </div>
              <ul className="ws-side-list">
                <li><strong>10 分钟目标</strong><span>图片并行生成；非关键步骤超时先跳过，保留可重试状态。</span></li>
                <li><strong>实时预览</strong><span>每生成一页就展示一页，不让用户等到最后才看到结果。</span></li>
                <li><strong>问题页重做</strong><span>审查不通过时只重做问题页，不推倒整套内容。</span></li>
                <li><strong>文档图优先</strong><span>如果原文包含关键图片，会优先保留并用于页面讲解。</span></li>
              </ul>
            </aside>
          </div>
        </div>
      )}

      {/* ── Loading/Generation State ── */}
      {isLoadingLive && workflowRun && (
        <div className="ws-live-generation">
          <section className="ws-live-hero" aria-live="polite">
            <div>
              <span className="ws-live-kicker">正在生成，完成一页就显示一页</span>
              <h1>{mode}</h1>
              <p>{progressMessages.at(-1) || "每一页完成后会自动显示在下方画布，不需要等到最后才看到结果。"} </p>
              <small>{currentAgentLabel}</small>
            </div>
            <div className="ws-live-score">
              <strong>{progressPct}%</strong>
              <span>整体进度</span>
            </div>
          </section>

          <div className="ws-gen-progress ws-gen-progress--live">
            <div className="ws-progress-track">
              <div className="ws-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <span>{progressPct}%</span>
          </div>

          <div className="ws-live-layout">
            <div className="ws-live-main">
              <CustomerDeliveryPanel run={workflowRun} />

              {error && <div className="ws-error ws-error--banner">{error}</div>}

              <section className="ws-live-canvas-card ws-live-canvas-card--refreshing">
                <div className="ws-live-canvas-head">
                  <div>
                    <span>页面实时预览</span>
                    <strong>第 {selectedSlide + 1} 页 / 共 {workflowRun.slideCount} 页</strong>
                  </div>
                  <div className="ws-live-refresh" aria-label="预览实时更新">
                    <Loader2 className="spin" size={14} />
                    <span>预览实时更新</span>
                  </div>
                  <p>系统会先生成每页完整预览图，通过检查后再打包成 PPT；需要修改时，可以只重做当前页。</p>
                </div>
                <IntermediateCanvas run={workflowRun} selectedSlide={selectedSlide} setSelectedSlide={setSelectedSlide} />
              </section>
            </div>
            <DebugStatusPanel
              run={workflowRun}
              currentAgentLabel={currentAgentLabel}
              progressMessages={progressMessages}
              selectedSlide={selectedSlide}
              imageAssetSummary={imageAssetSummary}
              warning={gptWarning}
              retryingImageAsset={retryingImageAsset}
              retryingStageId={retryingStageId}
            />
          </div>
        </div>
      )}

      {isLoadingStarting && (
        <div className="ws-loading-center">
          <div className="ws-loading-card">
            <div className="ws-loading-visual">
              <div className="ws-loading-ring">
                <Loader2 className="spin" size={40} />
              </div>
              <strong>{mode}</strong>
              <p>{progressMessages.at(-1) || "正在准备生成..."}</p>
            </div>
            <div className="ws-progress-track">
              <div className="ws-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <span className="ws-progress-label">{progressPct}% 整体进度</span>
          </div>
        </div>
      )}

      {isStyleSelection && workflowRun && (
        <div className="ws-style-selection">
          <section className="ws-live-hero" aria-live="polite">
            <div>
              <span className="ws-live-kicker">先选风格，再生成每一页</span>
              <h1>选择一套页面风格</h1>
              <p>下面六套预览来自同一份资料，但版式、画风和信息组织方式不同。选定后，系统会按这套风格继续生成完整 PPT。</p>
              <small>当前步骤：等待你选择风格</small>
            </div>
            <div className="ws-live-score">
              <strong>{workflowRun.artifacts.layoutStylePreviewAssets?.filter((asset) => asset.status === "generated").length ?? 0}/{workflowRun.artifacts.layoutStylePreviewAssets?.length ?? 6}</strong>
              <span>预览图</span>
            </div>
          </section>

          {error && <div className="ws-error ws-error--banner">{error}</div>}
          <LayoutStyleChoiceGrid
            run={workflowRun}
            selectingCandidateId={selectingLayoutCandidateId}
            onSelect={selectLayoutStyle}
          />
        </div>
      )}

      {/* ── Result State ── */}
      {isInterrupted && workflowRun && (
        <div className="ws-live-generation ws-live-generation--interrupted">
          <section className="ws-live-hero ws-live-hero--interrupted" aria-live="polite">
            <div>
              <span className="ws-live-kicker">生成遇到问题，已保留当前页面</span>
              <h1>这次还没有生成完整 PPT</h1>
              <p>{error || progressMessages.at(-1) || "已经保留目前生成出的页面。你可以查看预览，修正要求后重新生成，或重试刚才失败的步骤。"} </p>
              <small>{currentAgentLabel}</small>
            </div>
            <div className="ws-interrupted-actions">
              <button type="button" onClick={() => workflowRun.currentStageId && retryWorkflowStage(workflowRun.currentStageId)}>
                <RotateCcw size={15} />
                重试这一步
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkflowRun(null);
                  setDeck(null);
                  setError("");
                  setMode("等待生成");
                }}
              >
                回到编辑
              </button>
            </div>
          </section>

          <div className="ws-live-layout">
            <div className="ws-live-main">
              <CustomerDeliveryPanel run={workflowRun} />
              <div className="ws-error ws-error--banner ws-error--interrupted">
                <AlertTriangle size={16} />
                <span>{error || "暂时还没有可下载的 PPT。当前页面预览和问题记录已保留。"}</span>
              </div>
              <section className="ws-live-canvas-card">
                <div className="ws-live-canvas-head">
                  <div>
                    <span>当前页面预览</span>
                    <strong>第 {selectedSlide + 1} 页 / 共 {workflowRun.slideCount} 页</strong>
                  </div>
                  <p>这里会显示已经生成的页面，方便你确认卡在哪一页。</p>
                </div>
                <IntermediateCanvas run={workflowRun} selectedSlide={selectedSlide} setSelectedSlide={setSelectedSlide} />
              </section>
            </div>
            <DebugStatusPanel
              run={workflowRun}
              currentAgentLabel={currentAgentLabel}
              progressMessages={progressMessages}
              selectedSlide={selectedSlide}
              imageAssetSummary={imageAssetSummary}
              warning={gptWarning}
              retryingImageAsset={retryingImageAsset}
              retryingStageId={retryingStageId}
            />
          </div>
        </div>
      )}

      {hasResult && deck && (
        <div className="ws-result">
          {/* Success banner */}
          {pptxAction.status === "ready" && (
            <div className="ws-success-banner">
              <CheckCircle2 size={18} />
              <span><strong>PPT 已生成</strong> — {preparedPptxFileName || deck.title + ".pptx"}</span>
              <button className="ws-download-btn" type="button" onClick={exportPptx} disabled={pptxAction.disabled}>
                <Download size={16} />
                下载 PPTX
              </button>
            </div>
          )}

          {/* Loading progress while generating but some slides done */}
          {loading && (
            <div className="ws-gen-progress">
              <div className="ws-progress-track"><div className="ws-progress-fill" style={{ width: `${progressPct}%` }} /></div>
              <span>{mode} — {progressPct}%</span>
            </div>
          )}

          {error && <div className="ws-error ws-error--banner">{error}</div>}

          {/* Main slide area */}
          <div className="ws-deck-area">
            <div className="ws-slide-nav">
              {deck.slides.map((slide, index) => (
                <button
                  className={`ws-slide-btn ${index === selectedSlide ? "ws-slide-btn--active" : ""}`}
                  type="button"
                  key={slide.id}
                  onClick={() => setSelectedSlide(index)}
                >
                  <span className="ws-slide-num">{index + 1}</span>
                  <span className="ws-slide-title">{slide.title}</span>
                </button>
              ))}
            </div>

            <div className="ws-canvas-wrap">
              {currentSlide && (
                <div className="stage-area">
                  <SlideCanvas slide={currentSlide} hoveredLayerId={hoveredLayerId} onLayerHover={setHoveredLayerId} />
                </div>
              )}
              {workflowRun && currentSlide && (
                <form className="ws-slide-revision" onSubmit={regenerateCurrentSlideVisual}>
                  <label htmlFor="slide-revision-prompt">修改这一页</label>
                  <div className="ws-slide-revision__row">
                    <textarea
                      id="slide-revision-prompt"
                      value={slideRevisionPrompt}
                      onChange={(event) => setSlideRevisionPrompt(event.target.value)}
                      placeholder="例如：减少文字，改成左右对比结构，标题更醒目，整体更适合高管汇报。"
                    />
                    <button type="submit" disabled={Boolean(revisingSlideId)}>
                      {revisingSlideId === currentSlide.id ? "正在重做" : "重新生成这一页"}
                    </button>
                  </div>
                </form>
              )}
            </div>
            {workflowRun && (
              <DebugStatusPanel
                run={workflowRun}
                currentAgentLabel={currentAgentLabel}
                progressMessages={progressMessages}
                selectedSlide={selectedSlide}
                imageAssetSummary={imageAssetSummary}
                warning={gptWarning}
                retryingImageAsset={retryingImageAsset}
                retryingStageId={retryingStageId}
              />
            )}
          </div>

          {/* Floating new generation button */}
          <button className="ws-new-btn" type="button" onClick={() => { setDeck(null); setWorkflowRun(null); setError(""); setMode("等待生成"); }}>
            新建文稿
          </button>
        </div>
      )}
    </div>
  );
}

function buildCustomerProgressMessage(stageName: string, eventName: string, message: string) {
  if (eventName === "workflow.created") return "任务已开始，正在读取你的文件和要求。";
  if (eventName === "workflow.awaiting_selection") return "六套预览图已生成，请选择一套继续。";
  if (eventName === "workflow.completed") return "PPT 已生成，可以下载。";
  if (eventName === "stage.started") return `${stageName}：开始。`;
  if (eventName === "stage.completed") return `${stageName}：完成。`;
  if (eventName === "stage.warning") return `${stageName}：需要确认。${sanitizeCustomerMessage(message)}`;
  if (eventName === "stage.failed") return `${stageName}：遇到问题。${sanitizeCustomerMessage(message)}`;
  if (eventName === "artifact.updated") return `${stageName}：有新结果，页面已更新。`;
  return sanitizeCustomerMessage(message) || `${stageName}：正在处理。`;
}

function sanitizeCustomerMessage(message: string) {
  return message
    .replace(/image2/gi, "图片生成服务")
    .replace(/gpt-image-2/gi, "图片生成服务")
    .replace(/\bPrompt\b/g, "画面说明")
    .replace(/\bprompt\b/g, "画面说明")
    .replace(/\bworkflow\b/gi, "生成流程")
    .replace(/\bartifact\b/gi, "结果")
    .replace(/\bJSON\b/g, "数据")
    .trim();
}

function formatStatusLabel(status: string) {
  const statusMap: Record<string, string> = {
    idle: "未开始",
    pending: "等待中",
    waiting: "等待中",
    running: "生成中",
    completed: "已完成",
    generated: "已生成",
    ready: "可下载",
    warning: "需确认",
    failed: "失败",
    error: "失败",
    skipped: "已跳过"
  };
  return statusMap[status] ?? status;
}

function LayoutStyleChoiceGrid({
  run,
  selectingCandidateId,
  onSelect
}: {
  run: WorkflowRun;
  selectingCandidateId: string;
  onSelect: (candidateId: string) => void;
}) {
  const candidates = run.artifacts.layoutStyleCandidates ?? [];
  const assets = run.artifacts.layoutStylePreviewAssets ?? [];
  const reviewIssues = run.artifacts.layoutStyleReview?.issues ?? [];
  return (
    <section className="ws-layout-choice-grid" aria-label="选择页面风格">
      {candidates.map((candidate, index) => {
        const asset = assets.find((item) => item.candidateId === candidate.id);
        const candidateIssues = reviewIssues.filter((issue) => issue.candidateId === candidate.id);
        const canSelect = asset?.status === "generated";
        const handleChooseCandidate = () => {
          if (!canSelect || selectingCandidateId) return;
          onSelect(candidate.id);
        };
        return (
          <article
            className={`ws-layout-choice-card ${canSelect ? "ready" : "not-ready"}`}
            key={candidate.id}
            role={canSelect ? "button" : undefined}
            tabIndex={canSelect && !selectingCandidateId ? 0 : -1}
            aria-disabled={!canSelect || Boolean(selectingCandidateId)}
            onClick={handleChooseCandidate}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              handleChooseCandidate();
            }}
          >
            <div className="ws-layout-choice-card__image">
              {asset?.url ? (
                <img src={asset.url} alt={`${candidate.name} 风格预览`} />
              ) : (
                <div className="ws-layout-choice-card__placeholder">
                  <Loader2 className={asset?.status === "generating" ? "spin" : ""} size={28} />
                  <span>{asset?.status === "error" ? "预览图生成失败" : "等待预览图"}</span>
                </div>
              )}
              {canSelect && <span className="ws-layout-choice-card__select-badge">点击选择</span>}
            </div>
            <div className="ws-layout-choice-card__body">
              <span>方案 {index + 1}</span>
              <h2>{candidate.displayName || candidate.name}</h2>
              <p>{candidate.bestFor || summarizeStyleContract(candidate.styleContract)}</p>
              <div className="ws-layout-choice-card__meta">
                <span>格式：{candidate.format}</span>
                <span>画风：{candidate.visualTone}</span>
                <span>布局：{candidate.layoutPattern}</span>
              </div>
              {candidateIssues.length > 0 && <small>{candidateIssues.length} 个提示，已纳入后续检查。</small>}
              <button
                type="button"
                disabled={!canSelect || Boolean(selectingCandidateId)}
                onClick={(event) => {
                  event.stopPropagation();
                  handleChooseCandidate();
                }}
              >
                {selectingCandidateId === candidate.id ? (
                  <>
                    <Loader2 className="spin" size={15} />
                    正在继续生成
                  </>
                ) : (
                  "使用这套风格"
                )}
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}

function summarizeStyleContract(contract: string) {
  const composition = contract.match(/Composition:\s*([^.]*)\./i)?.[1];
  if (composition) return composition;
  return contract.split(".").slice(0, 2).join(".").trim();
}

function DebugStatusPanel({
  run,
  currentAgentLabel,
  progressMessages,
  selectedSlide,
  imageAssetSummary,
  warning,
  retryingImageAsset,
  retryingStageId
}: {
  run: WorkflowRun;
  currentAgentLabel: string;
  progressMessages: string[];
  selectedSlide: number;
  imageAssetSummary: ReturnType<typeof getImageAssetSummary>;
  warning: string;
  retryingImageAsset: string;
  retryingStageId: string;
}) {
  const currentStage = run.stages.find((stage) => stage.id === run.currentStageId) ?? run.stages[0];
  const currentStageLabel = currentStage ? getCustomerStageProgressText(currentStage.id, currentStage.status) : "准备生成";
  const selectedSlideId = run.artifacts.deckSpec?.slides[selectedSlide]?.id ?? run.artifacts.slideContents?.[selectedSlide]?.slideId ?? `slide_${selectedSlide + 1}`;
  const visualReference = run.artifacts.slideVisualReferences?.find((asset) => asset.slideId === selectedSlideId);
  const reviewIssues = [
    ...(run.artifacts.logicReview?.issues ?? []),
    ...(run.artifacts.visualReview?.issues ?? []),
    ...(run.artifacts.visualReferenceReview?.issues ?? [])
  ].filter((issue) => !issue.slideId || issue.slideId === selectedSlideId);
  const repairPatches = (run.artifacts.repairPatches ?? []).filter((patch) => !patch.slideId || patch.slideId === selectedSlideId);
  const latestMessages = progressMessages.slice(-6).reverse();

  return (
    <aside className="ws-debug-panel" aria-label="生成进度">
      <div className="ws-debug-head">
        <span>生成进度</span>
        <strong>{formatStatusLabel(currentStage?.status ?? run.status)}</strong>
      </div>
      <div className="ws-debug-card">
        <span>当前状态</span>
        <strong>{currentStageLabel}</strong>
        <p>{latestMessages[0] || (currentStage ? "正在处理这一部分。" : "等待开始。")}</p>
        <small>{currentAgentLabel}</small>
      </div>
      <div className="ws-debug-grid">
        <div>
          <span>当前页</span>
          <strong>{selectedSlide + 1}/{run.slideCount}</strong>
        </div>
        <div>
          <span>页面预览</span>
          <strong>{formatStatusLabel(visualReference?.status ?? "waiting")}</strong>
        </div>
        <div>
          <span>补充图片</span>
          <strong>{imageAssetSummary.generated}/{imageAssetSummary.total}</strong>
        </div>
        <div>
          <span>待处理问题</span>
          <strong>{reviewIssues.length}</strong>
        </div>
      </div>
      {warning && <div className="ws-debug-warning">{warning}</div>}
      {(retryingImageAsset || retryingStageId) && (
        <div className="ws-debug-warning">正在重试刚才失败的部分。</div>
      )}
      <div className="ws-debug-list">
        <span>最新动作</span>
        {latestMessages.length > 0 ? (
          latestMessages.map((message, index) => <p key={`${message}-${index}`}>{message}</p>)
        ) : (
          <p>等待首个阶段回传。</p>
        )}
      </div>
      <div className="ws-debug-list">
        <span>有问题的地方</span>
        {reviewIssues.slice(0, 4).map((issue) => (
          <p key={issue.id}>{issue.severity}: {issue.message}</p>
        ))}
        {repairPatches.slice(0, 3).map((patch) => (
          <p key={patch.id}>{patch.status}: {patch.changeSummary}</p>
        ))}
        {reviewIssues.length === 0 && repairPatches.length === 0 && <p>当前页暂时没有需要处理的问题。</p>}
      </div>
    </aside>
  );
}
