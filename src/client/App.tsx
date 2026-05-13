import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock3,
  Download,
  FileText,
  Image,
  Layers,
  Loader2,
  PanelRight,
  Square,
  Type,
  UploadCloud,
  WandSparkles
} from "lucide-react";
import { type ChangeEvent, type DragEvent, type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { DeckSpec, Layer, LayerGroup, SlideSpec } from "../shared/schema";
import { WORKFLOW_STAGE_DEFINITIONS, type WorkflowEvent, type WorkflowRun } from "../shared/workflowSchema";
import { getPptxActionState, type PptxActionStatus } from "./pptxAction";
import { createSseDecoder, SseEvent } from "./sse";
import { formatFileSize, getFirstSupportedUploadFile, isTextPreviewable } from "./upload";
import {
  getImageAssetSummary,
  getWorkflowGenerationStages,
  type WorkflowGenerationStage
} from "./workflowView";

const sampleText = `# 自动生成 PPT 的产品方案

用户上传一篇长文本后，系统先拆解全文主题、核心论点和信息层级，再生成整套 PPT 大纲。

每一页都保留可编辑图层：标题、正文、形状、图片素材、图标和背景局部都单独存在。AI 图片只作为可替换素材，不把整页 PPT 烘成一张图。

系统需要在生成后审查逻辑一致性、风格统一、视觉清晰度和版式可读性。用户可以预览每页、查看每个图层的绘图提示词，并导出可编辑 PPTX。`;

type GenerationStageState = WorkflowGenerationStage["state"];
type GenerationStage = WorkflowGenerationStage;

type AppRoute = "home" | "workspace";

function getCurrentRoute(): AppRoute {
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/workspace")) {
    return "workspace";
  }
  return "home";
}

export function App() {
  const [route, setRoute] = useState<AppRoute>(getCurrentRoute);

  useEffect(() => {
    const handlePopState = () => setRoute(getCurrentRoute());
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  function navigate(nextRoute: AppRoute) {
    const nextPath = nextRoute === "workspace" ? "/workspace" : "/";
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, "", nextPath);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0 });
  }

  return route === "workspace" ? <WorkspacePage onNavigate={navigate} /> : <LandingPage onNavigate={navigate} />;
}

function WorkspacePage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const [text, setText] = useState(sampleText);
  const [slideCount, setSlideCount] = useState(5);
  const [style, setStyle] = useState<DeckSpec["style"]>("product");
  const [refineWithOpenAI, setRefineWithOpenAI] = useState(false);
  const [generateImages, setGenerateImages] = useState(false);
  const [deck, setDeck] = useState<DeckSpec | null>(null);
  const [workflowRun, setWorkflowRun] = useState<WorkflowRun | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedSlide, setSelectedSlide] = useState(0);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [preparedPptxUrl, setPreparedPptxUrl] = useState("");
  const [preparedPptxFileName, setPreparedPptxFileName] = useState("");
  const [error, setError] = useState("");
  const [mode, setMode] = useState("");
  const [gptWarning, setGptWarning] = useState("");
  const [progressMessages, setProgressMessages] = useState<string[]>([]);
  const [isUploadDragging, setIsUploadDragging] = useState(false);
  const [uploadNotice, setUploadNotice] = useState("");

  const currentSlide = deck?.slides[selectedSlide] ?? null;
  const assetLayerCount = useMemo(
    () => deck?.slides.reduce((sum, slide) => sum + slide.layers.filter((layer) => layer.kind === "image").length, 0) ?? 0,
    [deck]
  );
  const totalLayerCount = useMemo(
    () => deck?.slides.reduce((sum, slide) => sum + slide.layers.length, 0) ?? 0,
    [deck]
  );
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
        preparedUrl: preparedPptxUrl
      }),
    [deck, exporting, preparedPptxUrl]
  );

  useEffect(() => {
    return () => {
      if (preparedPptxUrl) {
        URL.revokeObjectURL(preparedPptxUrl);
      }
    };
  }, [preparedPptxUrl]);

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = getFirstSupportedUploadFile(event.currentTarget.files);
    event.currentTarget.value = "";
    if (!file) {
      setUploadNotice("仅支持 Word / PDF / Markdown / TXT 文本文件。");
      return;
    }
    await acceptUploadFile(file);
  }

  async function acceptUploadFile(file: File) {
    setSelectedFile(file);
    setError("");
    setWorkflowRun(null);
    setDeck(null);
    setPreparedPptxUrl("");
    setPreparedPptxFileName("");
    if (isTextPreviewable(file)) {
      setText(await file.text());
      setUploadNotice(`${file.name} 已载入，可直接生成。`);
      return;
    }
    setUploadNotice(`${file.name} 已就绪，生成时会解析文件正文。`);
  }

  function handleUploadDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsUploadDragging(true);
  }

  function handleUploadDragLeave(event: DragEvent<HTMLElement>) {
    const relatedTarget = event.relatedTarget;
    if (relatedTarget instanceof Node && event.currentTarget.contains(relatedTarget)) {
      return;
    }
    setIsUploadDragging(false);
  }

  async function handleUploadDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsUploadDragging(false);
    const file = getFirstSupportedUploadFile(event.dataTransfer.files);
    if (!file) {
      setUploadNotice("没有找到可解析文件，请拖入 Word / PDF / Markdown / TXT。");
      return;
    }
    await acceptUploadFile(file);
  }

  async function generateDeck(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setGptWarning("");
    setWorkflowRun(null);
    setDeck(null);
    setPreparedPptxUrl("");
    setPreparedPptxFileName("");
    setSelectedSlide(0);
    setMode("正在创建 AGCPPT 主控工作流");
    setProgressMessages(["主控编排器已启动：等待文件解析、内容拆解、研究、大纲、图层规划和 PPTX 合成。"]);
    const latestRunBox: { current: WorkflowRun | null } = { current: null };

    try {
      const options = {
        slideCount,
        style,
        refineWithOpenAI,
        generateImages
      };
      const response = selectedFile
        ? await uploadAndGenerateStream(selectedFile, options)
        : await fetch("/api/workflows/start-stream", {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              text,
              options
            })
          });

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? "生成失败，请检查输入文本后重试。");
      }
      if (!response.body) {
        throw new Error("当前浏览器不支持流式读取，无法显示生成进度。");
      }

      const reader = response.body.getReader();
      const textDecoder = new TextDecoder();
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
        sseDecoder.push(textDecoder.decode(value, { stream: true }));
      }
      sseDecoder.push(textDecoder.decode());
      sseDecoder.flush();

      const finalRun = latestRunBox.current;
      if (!finalRun) {
        throw new Error("工作流接口没有返回可渲染的阶段状态。");
      }
      if (finalRun.artifacts.deckSpec) {
        setDeck(finalRun.artifacts.deckSpec);
        await prepareWorkflowPptx(finalRun);
      } else {
        const lastError = finalRun.errors.at(-1)?.message;
        throw new Error(lastError ?? "工作流未生成 PPTX，请查看失败阶段。");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "生成失败，请稍后重试。");
    } finally {
      setLoading(false);
    }
  }

  function appendProgress(message: string) {
    setProgressMessages((messages) => [...messages.slice(-3), message]);
  }

  function handleWorkflowEvent(streamEvent: SseEvent): WorkflowRun | null {
    const payload = streamEvent.data as Partial<WorkflowEvent>;
    const message = typeof payload.message === "string" ? payload.message : "";
    const nextRun = payload.run ?? null;
    const stage = nextRun?.stages.find((item) => item.id === payload.stageId) ?? null;
    const stageName = stage?.name ?? payload.stageId ?? "AGCPPT 工作流";
    const owner = stage?.owner ? `${stage.owner} · ` : "";

    if (nextRun) {
      setWorkflowRun(nextRun);
      if (nextRun.artifacts.deckSpec) {
        setDeck(nextRun.artifacts.deckSpec);
      }
      if (nextRun.artifacts.exportResult?.status === "ready") {
        setPreparedPptxFileName(nextRun.artifacts.exportResult.fileName);
      }
    }

    if (streamEvent.event === "workflow.created") {
      setMode("主控编排器已创建工作流");
    } else if (streamEvent.event === "workflow.completed") {
      setMode("AGCPPT 工作流已完成，正在准备下载");
    } else if (streamEvent.event === "stage.warning") {
      setMode(`${stageName} 需要关注`);
      if (payload.stageId === "generate-image-assets") {
        setGptWarning(message || "图片生成未开启或部分失败，素材层保留 prompt 状态。");
      }
    } else if (streamEvent.event === "stage.failed") {
      setMode(`${stageName} 失败或降级`);
      if (nextRun?.status === "failed") {
        setError(message || "工作流执行失败。");
      }
    } else if (streamEvent.event === "stage.completed") {
      setMode(`${stageName} 已完成`);
    } else if (streamEvent.event === "stage.started") {
      setMode(`${owner}${stageName} 正在执行`);
    }

    if (message) {
      appendProgress(`${stageName}：${message}`);
    }
    return nextRun;
  }

  function clearFile() {
    setSelectedFile(null);
    setUploadNotice("");
    setWorkflowRun(null);
  }

  async function exportPptx() {
    if (!deck) return;
    if (preparedPptxUrl) {
      triggerPptxDownload(preparedPptxUrl, preparedPptxFileName || buildPptxFileName(deck.title));
      appendProgress("已触发 PPTX 下载。");
      return;
    }
    if (workflowRun?.artifacts.exportResult?.status === "ready") {
      await prepareWorkflowPptx(workflowRun, true);
      return;
    }
    await preparePptx(deck, true);
  }

  async function prepareWorkflowPptx(run: WorkflowRun, downloadAfterReady = false) {
    setExporting(true);
    setError("");
    setPreparedPptxUrl("");
    setPreparedPptxFileName(run.artifacts.exportResult?.fileName ?? "");
    setMode("正在读取 AGCPPT 可编辑 PPTX");
    appendProgress("PPTX 下载交付开始：正在从工作流导出可编辑文件。");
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
      setMode("PPTX 已生成，可下载");
      appendProgress(`PPTX 文件已生成：${fileName}。`);
      if (downloadAfterReady) {
        triggerPptxDownload(url, fileName);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "导出失败。";
      setError(message);
      appendProgress(`PPTX 下载准备失败：${message}`);
    } finally {
      setExporting(false);
    }
  }

  async function preparePptx(deckToExport: DeckSpec, downloadAfterReady = false) {
    setExporting(true);
    setError("");
    setPreparedPptxUrl("");
    setPreparedPptxFileName("");
    setMode("正在合成可编辑 PPTX");
    appendProgress("PPTX 排版合成开始：正在写入文本层、形状层、图片占位和备注。");
    try {
      const response = await fetch("/api/decks/export", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ deck: deckToExport })
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? "导出失败。");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const fileName = buildPptxFileName(deckToExport.title);
      setPreparedPptxUrl(url);
      setPreparedPptxFileName(fileName);
      setMode("PPTX 已生成，可下载");
      appendProgress(`PPTX 文件已生成：${fileName}。`);
      if (downloadAfterReady) {
        triggerPptxDownload(url, fileName);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "导出失败。";
      setError(message);
      appendProgress(`PPTX 合成失败：${message}`);
    } finally {
      setExporting(false);
    }
  }

  return (
    <main className={`app-shell ${deck ? "has-deck" : "is-empty"}`}>
      <section
        className={`source-panel ${isUploadDragging ? "uploading-drag" : ""}`}
        aria-label="输入与生成设置"
        onDragEnter={handleUploadDragOver}
        onDragLeave={handleUploadDragLeave}
        onDragOver={handleUploadDragOver}
        onDrop={handleUploadDrop}
      >
        <div className="brand-row">
          <div className="brand-mark">
            <Layers size={20} />
          </div>
          <div>
            <h1>上传文本自动生成分层 PPT</h1>
            <p>长文本到可编辑演示文稿</p>
          </div>
          <button className="ghost-nav-button" type="button" onClick={() => onNavigate("home")}>
            返回首页
          </button>
        </div>

        <form onSubmit={generateDeck} className="source-form">
          <label
            className={`upload-target ${isUploadDragging ? "drag-active" : ""}`}
            onDragEnter={handleUploadDragOver}
            onDragLeave={handleUploadDragLeave}
            onDragOver={handleUploadDragOver}
            onDrop={handleUploadDrop}
          >
            <span className="upload-icon-wrap">
              <UploadCloud size={19} />
            </span>
            <span className="upload-copy">
              <strong>点击上传或拖放文件</strong>
              <small>支持 Word / PDF / MD / TXT，文本类会立即预览</small>
            </span>
            <input
              type="file"
              accept=".docx,.pdf,.md,.markdown,.txt,.text,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFile}
            />
          </label>
          {uploadNotice && <div className="upload-notice">{uploadNotice}</div>}
          {selectedFile && (
            <div className="file-chip">
              <FileText size={15} />
              <span>{selectedFile.name}</span>
              <small>{formatFileSize(selectedFile.size)}</small>
              <button type="button" onClick={clearFile}>
                移除
              </button>
            </div>
          )}

          <label className="field-stack text-input-block">
            <span>原始文本</span>
            <textarea value={text} onChange={(event) => setText(event.target.value)} />
          </label>

          <div className="control-grid">
            <label className="field-stack">
              <span>页数</span>
              <input
                type="number"
                min={3}
                max={12}
                value={slideCount}
                onChange={(event) => setSlideCount(Number(event.target.value))}
              />
            </label>
            <label className="field-stack">
              <span>风格</span>
              <select value={style} onChange={(event) => setStyle(event.target.value as DeckSpec["style"])}>
                <option value="product">产品型</option>
                <option value="executive">商务汇报</option>
                <option value="research">研究报告</option>
                <option value="minimal">极简</option>
              </select>
            </label>
          </div>

          <label className="option-row">
            <input
              type="checkbox"
              checked={refineWithOpenAI}
              onChange={(event) => setRefineWithOpenAI(event.target.checked)}
            />
            <span>调用 GPT 优化</span>
            <small>上游慢或不可用时，仍会保留本地分层草稿。</small>
          </label>

          <label className="option-row">
            <input
              type="checkbox"
              checked={generateImages}
              onChange={(event) => setGenerateImages(event.target.checked)}
            />
            <span>生成局部图片素材</span>
            <small>仅为 image 图层逐个生成素材；关闭时保留 prompt，不标记为已生成。</small>
          </label>

          <button className="primary-button" type="submit" disabled={loading}>
            {loading ? <Loader2 className="spin" size={18} /> : <WandSparkles size={18} />}
            {loading ? "生成中" : "生成分层 PPT"}
          </button>
        </form>
      </section>

      <section className="preview-panel" aria-label="主幻灯片预览">
        <div className="top-bar">
          <div>
            <p className="eyebrow">{mode || "等待生成"}</p>
            <h2>{deck?.title ?? "分层 PPT 工作台"}</h2>
            {workflowRun && <p className="top-meta">{getCurrentAgentLabel(workflowRun)}</p>}
          </div>
          <button className="secondary-button" type="button" onClick={exportPptx} disabled={pptxAction.disabled}>
            {exporting ? <Loader2 className="spin" size={17} /> : <Download size={17} />}
            {pptxAction.label}
          </button>
        </div>

        <GenerationFeedback
          error={error}
          gptWarning={gptWarning}
          messages={progressMessages}
          stages={generationStages}
        />

        {deck && (
          <PptxStatusCard
            fileName={preparedPptxFileName}
            status={pptxAction.status}
            onDownload={exportPptx}
            disabled={pptxAction.disabled}
            label={pptxAction.label}
          />
        )}

        {deck ? (
          <div className="preview-workbench">
            <div className="slide-rail" aria-label="页面列表">
              {deck.slides.map((slide, index) => (
                <button
                  className={`slide-thumb ${index === selectedSlide ? "active" : ""}`}
                  key={slide.id}
                  onClick={() => setSelectedSlide(index)}
                  type="button"
                >
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <strong>{slide.title}</strong>
                </button>
              ))}
            </div>

            <div className="stage-area">
              {currentSlide && <SlideCanvas slide={currentSlide} />}
            </div>

            <div className="deck-summary">
              <Metric label="页数" value={String(deck.slides.length)} />
              <Metric label="图层" value={String(totalLayerCount)} />
              <Metric label="素材层" value={String(assetLayerCount)} />
              <Metric label="图片状态" value={`${imageAssetSummary.generated}/${imageAssetSummary.total}`} />
              <Metric label="主题" value={deck.theme.name} />
            </div>
          </div>
        ) : (
          <div className="empty-state">
            <Layers size={42} />
            <h2>上传文本后生成可编辑分层 PPT</h2>
            <p>中间区域会优先展示主画布；右侧检查器用于查看图层、审查项和主控流水线。</p>
          </div>
        )}
      </section>

      <aside className="inspector-panel" aria-label="检查器">
        <div className="inspector-heading">
          <div>
            <p className="eyebrow">检查器</p>
            <h2>{currentSlide?.title ?? "页面结构"}</h2>
          </div>
          <PanelRight size={19} />
        </div>

        {deck && currentSlide ? (
          <>
            {workflowRun?.artifacts.contentBrief && (
              <InspectorSection icon={<FileText size={17} />} title="主题与核心观点">
                <BriefPanel run={workflowRun} />
              </InspectorSection>
            )}

            <InspectorSection icon={<Layers size={17} />} title="当前页图层">
              <LayerList layers={currentSlide.layers} groups={currentSlide.layerGroups} />
            </InspectorSection>

            <InspectorSection icon={<CheckCircle2 size={17} />} title="审查清单">
              <ReviewPanel deck={deck} slideId={currentSlide.id} workflowRun={workflowRun} />
            </InspectorSection>

            <InspectorSection icon={<FileText size={17} />} title="大纲">
              <ol className="outline-list">
                {deck.outline.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
              </ol>
            </InspectorSection>

            {workflowRun?.artifacts.researchPack && (
              <InspectorSection icon={<FileText size={17} />} title="研究与引用">
                <ResearchPanel run={workflowRun} />
              </InspectorSection>
            )}

            {workflowRun?.artifacts.generatedAssets && (
              <InspectorSection icon={<Image size={17} />} title="图片素材状态">
                <ImageAssetsPanel run={workflowRun} />
              </InspectorSection>
            )}

            {workflowRun?.artifacts.repairPatches && (
              <InspectorSection icon={<AlertTriangle size={17} />} title="局部修复记录">
                <RepairPanel run={workflowRun} />
              </InspectorSection>
            )}

            {workflowRun && <WorkflowRunPanel run={workflowRun} />}
          </>
        ) : (
          <div className="inspector-empty">
            <Circle size={18} />
            <p>生成完成后，这里会显示当前页图层、审查结果和折叠的主控流水线摘要。</p>
          </div>
        )}
      </aside>
    </main>
  );
}

function LandingPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  return (
    <div className="site-shell">
      <header className="landing-nav">
        <button className="nav-brand nav-button" type="button" onClick={() => onNavigate("home")} aria-label="AGCPPT 首页">
          <span className="nav-mark">
            <Layers size={18} />
          </span>
          <span>AGCPPT</span>
        </button>
        <nav className="nav-links" aria-label="首页导航">
          <a href="#positioning">定位</a>
          <a href="#workflow">流程</a>
          <a href="#comparison">差异</a>
          <a
            href="/workspace"
            onClick={(event) => {
              event.preventDefault();
              onNavigate("workspace");
            }}
          >
            试用工作台
          </a>
        </nav>
      </header>

      <section id="top" className="landing-hero">
        <div className="hero-copy">
          <p className="hero-kicker">Automatic Generate Composable PPT</p>
          <h1>把资料变成可编辑、可审查、可交付的正式 PPT</h1>
          <p>
            AGCPPT 不是把整页幻灯片烘成图片，而是把文档、长文和业务资料拆成可继续编辑的标题、正文、图表、形状、图片素材和审查记录。
          </p>
          <div className="hero-actions">
            <a
              className="primary-link"
              href="/workspace"
              onClick={(event) => {
                event.preventDefault();
                onNavigate("workspace");
              }}
            >
              进入生成工作台
              <WandSparkles size={17} />
            </a>
            <a className="secondary-link" href="#comparison">查看竞品差异</a>
          </div>
        </div>

        <div className="hero-product" aria-label="AGCPPT 产品预览">
          <div className="hero-window">
            <div className="hero-window-top">
              <span />
              <span />
              <span />
              <strong>AGCPPT 工作流</strong>
            </div>
            <div className="hero-window-body">
              <div className="hero-pipeline">
                {["解析资料", "生成大纲", "分层页面", "审查导出"].map((item, index) => (
                  <div className="hero-step" key={item}>
                    <CheckCircle2 size={15} />
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    <strong>{item}</strong>
                  </div>
                ))}
              </div>
              <div className="hero-slide-preview">
                <div className="hero-slide-main">
                  <span>SLIDE 04</span>
                  <strong>数据、文案与视觉分层生成</strong>
                  <p>标题、正文、图表、局部图片素材和备注都保留为可编辑对象。</p>
                </div>
                <div className="hero-layer-stack">
                  <div>Title layer</div>
                  <div>Chart layer</div>
                  <div>Image prompt</div>
                  <div>Review notes</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="positioning" className="landing-section intro-band">
        <div>
          <p className="section-kicker">为什么不是又一个一键 PPT</p>
          <h2>竞品正在解决“生成更快”，AGCPPT 解决“生成之后还能工作”</h2>
        </div>
        <p>
          Gamma、Canva、Beautiful.ai 更擅长快速成稿和视觉模板；Plus AI 强在 PowerPoint / Google Slides 里的原生工作流；ChatExcel 强在数据分析到汇报。AGCPPT 的切入点是把长文和文档转成结构化、可审查、可局部重做的分层 PPT。
        </p>
      </section>

      <section id="workflow" className="landing-section">
        <div className="section-heading">
          <p className="section-kicker">核心工作流</p>
          <h2>每一步都有可见反馈，而不是让用户盯着加载转圈</h2>
        </div>
        <div className="feature-grid">
          <FeatureTile icon={<UploadCloud size={20} />} title="资料入口" copy="支持点击上传和拖拽上传，Word / PDF / Markdown / TXT 先解析，再进入大纲生成。" />
          <FeatureTile icon={<FileText size={20} />} title="内容拆解" copy="先提炼主题、论点、信息层级和页面目的，避免把原文机械切成几页。" />
          <FeatureTile icon={<Layers size={20} />} title="分层生成" copy="标题、正文、形状、图表、图片素材 prompt 分开生成，最终保留 PPTX 可编辑性。" />
          <FeatureTile icon={<CheckCircle2 size={20} />} title="审查闭环" copy="检查逻辑一致、风格统一、文字溢出、图层遮挡和导出可用性，支持后续单页修复。" />
        </div>
      </section>

      <section id="comparison" className="landing-section comparison-band">
        <div className="section-heading">
          <p className="section-kicker">产品差异</p>
          <h2>AGCPPT 的定位不是模板库，而是可交付 PPT 的流水线引擎</h2>
        </div>
        <div className="comparison-grid">
          <div>
            <span>常见 AIPPT</span>
            <strong>快出初稿</strong>
            <p>强调 prompt 到页面、模板视觉、品牌套用和快速导出。适合提案、路演、分享型内容。</p>
          </div>
          <div>
            <span>AGCPPT</span>
            <strong>可编辑交付</strong>
            <p>强调资料理解、每页 storyboard、分层图层、审查结果、局部重生成和 PPTX 原生对象。</p>
          </div>
          <div>
            <span>下一阶段</span>
            <strong>数据型汇报</strong>
            <p>补齐 Excel / CSV 分析、推荐图表、原生图表层和企业母版适配，进入经营分析、销售复盘、月报场景。</p>
          </div>
        </div>
      </section>
    </div>
  );
}

function PptxStatusCard(props: {
  disabled: boolean;
  fileName: string;
  label: string;
  onDownload: () => void;
  status: PptxActionStatus;
}) {
  const isReady = props.status === "ready";
  const isExporting = props.status === "exporting";
  const title = isReady ? "PPTX 文件已生成" : isExporting ? "正在合成 PPTX" : "等待合成 PPTX";
  const detail = isReady
    ? `${props.fileName} 已准备好，下载后可在 PowerPoint / WPS 中继续编辑每个图层。`
    : isExporting
      ? "正在把每页标题、正文、形状、图片素材占位和备注写入可编辑文件。"
      : "页面预览已生成，可继续合成并下载正式 PPTX 文件。";

  return (
    <div className={`pptx-status-card ${props.status}`}>
      <span className="pptx-status-icon">
        {isReady ? <CheckCircle2 size={18} /> : isExporting ? <Loader2 className="spin" size={18} /> : <Download size={18} />}
      </span>
      <div>
        <strong>{title}</strong>
        <p>{detail}</p>
      </div>
      <button className="secondary-button" type="button" onClick={props.onDownload} disabled={props.disabled}>
        {isExporting ? <Loader2 className="spin" size={16} /> : <Download size={16} />}
        {props.label}
      </button>
    </div>
  );
}

function FeatureTile(props: { copy: string; icon: ReactNode; title: string }) {
  return (
    <article className="feature-tile">
      <span>{props.icon}</span>
      <h3>{props.title}</h3>
      <p>{props.copy}</p>
    </article>
  );
}

function buildIdleWorkflowStages(error: string): GenerationStage[] {
  return WORKFLOW_STAGE_DEFINITIONS.map((stage, index) => ({
    id: stage.id,
    title: stage.name,
    owner: stage.owner,
    detail: index === 0 && error ? error : "等待主控编排器执行",
    state: index === 0 && error ? "error" : "waiting"
  }));
}

function getCurrentAgentLabel(run: WorkflowRun) {
  const stage = run.stages.find((item) => item.id === run.currentStageId);
  if (!stage) return "当前执行代理：主控编排器";
  return `当前执行代理：${stage.owner} · ${stage.name} · ${stage.status}`;
}

function buildPptxFileName(title: string) {
  const safeTitle = title.replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, " ").trim();
  return `${safeTitle || "AGCPPT"}.pptx`;
}

function triggerPptxDownload(url: string, fileName: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

async function uploadAndGenerateStream(
  file: File,
  options: { slideCount: number; style: DeckSpec["style"]; refineWithOpenAI: boolean; generateImages: boolean }
) {
  const form = new FormData();
  form.append("file", file);
  form.append("options", JSON.stringify(options));
  return fetch("/api/workflows/upload-stream", {
    method: "POST",
    body: form
  });
}

function GenerationFeedback(props: {
  error: string;
  gptWarning: string;
  messages: string[];
  stages: GenerationStage[];
}) {
  const latestMessage = props.messages.at(-1);
  const recentMessages = props.messages.slice(-4);
  return (
    <div className="generation-feedback" aria-live="polite">
      <div className="stage-tracker">
        {props.stages.map((stage) => (
          <div className={`stage-step ${stage.state}`} key={stage.id}>
            <StageIcon state={stage.state} />
            <div>
              <strong>{stage.title}</strong>
              <span>{stage.owner}</span>
              <p>{stage.detail}</p>
            </div>
          </div>
        ))}
      </div>

      {(latestMessage || props.gptWarning || props.error) && (
        <div className={`activity-strip ${props.error ? "error" : props.gptWarning ? "warning" : ""}`}>
          {props.error ? <AlertTriangle size={17} /> : props.gptWarning ? <AlertTriangle size={17} /> : <Clock3 size={17} />}
          <span>{props.error || props.gptWarning || latestMessage}</span>
        </div>
      )}
      {recentMessages.length > 1 && (
        <ol className="activity-feed">
          {recentMessages.map((message, index) => (
            <li key={`${message}-${index}`}>{message}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

function StageIcon({ state }: { state: GenerationStageState }) {
  if (state === "done") return <CheckCircle2 size={17} />;
  if (state === "running") return <Loader2 className="spin" size={17} />;
  if (state === "warning" || state === "error") return <AlertTriangle size={17} />;
  if (state === "skipped") return <Circle size={17} />;
  return <Clock3 size={17} />;
}

function Metric(props: { label: string; value: string }) {
  return (
    <div className="metric">
      <span>{props.label}</span>
      <strong>{props.value}</strong>
    </div>
  );
}

function SlideCanvas({ slide }: { slide: SlideSpec }) {
  return (
    <div className="slide-canvas" style={{ backgroundColor: slide.backgroundColor }}>
      {slide.layers.map((layer) => (
        <LayerView key={layer.id} layer={layer} />
      ))}
    </div>
  );
}

function LayerView({ layer }: { layer: Layer }) {
  const style = {
    left: `${layer.x * 100}%`,
    top: `${layer.y * 100}%`,
    width: `${layer.w * 100}%`,
    height: `${layer.h * 100}%`,
    opacity: layer.opacity,
    zIndex: layer.order
  };

  if (layer.kind === "shape") {
    return (
      <div
        className={`layer layer-shape ${layer.shape}`}
        style={{
          ...style,
          background: layer.fill,
          borderColor: layer.stroke ?? "transparent"
        }}
      />
    );
  }

  if (layer.kind === "text") {
    return (
      <div
        className={`layer layer-text ${layer.role}`}
        style={{
          ...style,
          color: layer.color,
          fontWeight: layer.bold ? 700 : 400,
          textAlign: layer.align,
          fontSize: `clamp(9px, ${(layer.fontSize / 760) * 100}cqw, ${layer.fontSize}px)`
        }}
      >
        {layer.text}
      </div>
    );
  }

  return (
    <div className="layer layer-image" style={style}>
      <Image size={22} />
      <span>{layer.alt}</span>
    </div>
  );
}

function InspectorSection(props: { children: React.ReactNode; icon: React.ReactNode; title: string }) {
  return (
    <section className="inspector-section">
      <div className="section-title">
        {props.icon}
        <span>{props.title}</span>
      </div>
      {props.children}
    </section>
  );
}

function ReviewPanel({ deck, slideId, workflowRun }: { deck: DeckSpec; slideId: string; workflowRun: WorkflowRun | null }) {
  const slideReview = deck.workflow?.slideReviews.find((review) => review.slideId === slideId);
  const logicIssues = workflowRun?.artifacts.logicReview?.issues.filter((issue) => !issue.slideId || issue.slideId === slideId) ?? [];
  const visualIssues = workflowRun?.artifacts.visualReview?.issues.filter((issue) => !issue.slideId || issue.slideId === slideId) ?? [];
  const workflowIssues = [...logicIssues, ...visualIssues];

  if (!slideReview && deck.reviewChecklist.length === 0 && workflowIssues.length === 0) {
    return <p className="muted-copy">暂无审查记录。</p>;
  }

  return (
    <div className="review-panel">
      {workflowIssues.map((issue) => (
        <div className={`review-item ${issue.severity === "error" ? "fail" : issue.severity}`} key={issue.id}>
          <span>{issue.severity}</span>
          <strong>{issue.layerId ? `${issue.slideId ?? "全局"} / ${issue.layerId}` : issue.slideId ?? "全局"}</strong>
          <p>{issue.message}</p>
          <p>{issue.suggestion}</p>
        </div>
      ))}
      {slideReview?.checks.map((check) => (
        <div className={`review-item ${check.status}`} key={check.name}>
          <span>{check.status}</span>
          <strong>{check.name}</strong>
          <p>{check.note}</p>
        </div>
      ))}
      {slideReview?.repairPlan && <p className="repair-plan">{slideReview.repairPlan}</p>}
      {!slideReview &&
        deck.reviewChecklist.map((item, index) => (
          <div className="review-item pass" key={`${item}-${index}`}>
            <span>check</span>
            <strong>{item}</strong>
          </div>
        ))}
    </div>
  );
}

function BriefPanel({ run }: { run: WorkflowRun }) {
  const brief = run.artifacts.contentBrief;
  if (!brief) return <p className="muted-copy">等待主题提炼完成。</p>;
  return (
    <div className="artifact-panel">
      <strong>{brief.topic}</strong>
      <p>目标受众：{brief.audience}</p>
      <ul>
        {brief.coreClaims.slice(0, 3).map((claim) => (
          <li key={claim}>{claim}</li>
        ))}
      </ul>
    </div>
  );
}

function ResearchPanel({ run }: { run: WorkflowRun }) {
  const research = run.artifacts.researchPack;
  if (!research) return <p className="muted-copy">等待联网研究完成。</p>;
  return (
    <div className={`artifact-panel research-status-${research.status}`}>
      <strong>{research.status === "completed" ? "研究资料已整理" : research.status === "failed" ? "联网研究失败" : "研究已跳过"}</strong>
      {research.error && <p>{research.error}</p>}
      {research.citations.length === 0 && <p>暂无可引用资料；前端会保留失败状态，不会假装完成。</p>}
      <div className="citation-list">
        {research.citations.slice(0, 4).map((citation) => (
          <a href={citation.url} target="_blank" rel="noreferrer" key={citation.id}>
            <span>{citation.source}</span>
            <strong>{citation.title}</strong>
            <p>{citation.usablePoint}</p>
          </a>
        ))}
      </div>
    </div>
  );
}

function ImageAssetsPanel({ run }: { run: WorkflowRun }) {
  const assets = run.artifacts.generatedAssets ?? [];
  const prompts = run.artifacts.imagePrompts ?? [];
  const summary = getImageAssetSummary(run);
  return (
    <div className="asset-panel">
      <div className="asset-summary">
        <span>{summary.generated} 已生成</span>
        <span>{summary.error} 失败</span>
        <span>{summary.skipped} 未开启</span>
      </div>
      {prompts.slice(0, 5).map((prompt) => {
        const asset = assets.find((item) => item.slideId === prompt.slideId && item.layerId === prompt.layerId);
        return (
          <details className={`asset-item ${asset?.status ?? "pending"}`} key={prompt.id}>
            <summary>
              <Image size={15} />
              <strong>{prompt.slideId} / {prompt.layerId}</strong>
              <span>{asset?.status ?? "pending"}</span>
            </summary>
            <p>{prompt.prompt}</p>
            <small>{prompt.negativePrompt}</small>
            {asset?.error && <p>{asset.error}</p>}
          </details>
        );
      })}
    </div>
  );
}

function RepairPanel({ run }: { run: WorkflowRun }) {
  const patches = run.artifacts.repairPatches ?? [];
  if (patches.length === 0) return <p className="muted-copy">暂无修复记录。</p>;
  return (
    <div className="repair-list">
      {patches.map((patch) => (
        <div className={`repair-item ${patch.status}`} key={patch.id}>
          <span>{patch.status}</span>
          <strong>{patch.slideId ? `${patch.slideId}${patch.layerId ? ` / ${patch.layerId}` : ""}` : "全局"}</strong>
          <p>{patch.reason}</p>
          <p>{patch.changeSummary}</p>
        </div>
      ))}
    </div>
  );
}

function WorkflowRunPanel({ run }: { run: WorkflowRun }) {
  const completedCount = run.stages.filter((stage) => stage.status === "completed").length;
  const attentionCount = run.stages.filter((stage) => stage.status === "warning" || stage.status === "failed").length;

  return (
    <details className="workflow-panel" open>
      <summary>
        <div className="section-title">
          <Layers size={17} />
          <span>17 阶段主控流水线</span>
        </div>
        <div className="workflow-summary">
          <span>{completedCount}/{run.stages.length} 完成</span>
          {attentionCount > 0 && <span>{attentionCount} 个需关注</span>}
        </div>
        <ChevronDown className="summary-chevron" size={16} />
      </summary>

      <div className="workflow-body">
        <div className="workflow-stages">
          {run.stages.map((stage) => (
            <div className={`workflow-stage ${stage.status}`} key={stage.id}>
              <span>{stage.status}</span>
              <strong>{stage.name}</strong>
              <p>{stage.owner}</p>
              <p>{stage.error || stage.summary}</p>
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}

function WorkflowPanel({ workflow }: { workflow: NonNullable<DeckSpec["workflow"]> }) {
  const completedCount = workflow.stages.filter((stage) => stage.status === "complete").length;
  const warningCount = workflow.stages.filter((stage) => stage.status === "warning" || stage.status === "blocked").length;

  return (
    <details className="workflow-panel">
      <summary>
        <div className="section-title">
          <Layers size={17} />
          <span>主控流水线</span>
        </div>
        <div className="workflow-summary">
          <span>{completedCount}/{workflow.stages.length} 完成</span>
          {warningCount > 0 && <span>{warningCount} 个需关注</span>}
        </div>
        <ChevronDown className="summary-chevron" size={16} />
      </summary>

      <div className="workflow-body">
        <div className="workflow-stages">
          {workflow.stages.map((stage) => (
            <div className={`workflow-stage ${stage.status}`} key={stage.id}>
              <span>{stage.status}</span>
              <strong>{stage.name}</strong>
              <p>{stage.output}</p>
            </div>
          ))}
        </div>

        <div className="agent-list">
          {workflow.agents.map((agent) => (
            <div className="agent-item" key={agent.role}>
              <strong>{agent.role}</strong>
              <p>{agent.responsibility}</p>
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}

function LayerList({ layers, groups }: { layers: Layer[]; groups: LayerGroup[] }) {
  const layerById = new Map(layers.map((layer) => [layer.id, layer]));
  return (
    <div className="layer-list">
      {groups.map((group) => (
        <div key={group.id} className="layer-group">
          <div className="group-heading">
            <strong>{group.name}</strong>
            <span>{group.layerIds.length} 层</span>
          </div>
          <p>{group.purpose}</p>
          {group.layerIds
            .map((id) => layerById.get(id))
            .filter((layer): layer is Layer => Boolean(layer))
            .map((layer) => (
              <details key={layer.id} className="layer-item">
                <summary>
                  {layer.kind === "text" && <Type size={15} />}
                  {layer.kind === "shape" && <Square size={15} />}
                  {layer.kind === "image" && <Image size={15} />}
                  <span>{layer.order}</span>
                  <strong>{layer.name}</strong>
                </summary>
                <div className="layer-detail">
                  <p className="layer-prompt">{layer.layerPrompt}</p>
                  <p>
                    {layer.kind === "text" && layer.text}
                    {layer.kind === "shape" && `${layer.shape} ${layer.fill ?? ""}`}
                    {layer.kind === "image" && layer.prompt}
                  </p>
                </div>
              </details>
            ))}
        </div>
      ))}
    </div>
  );
}
