import cors from "cors";
import express from "express";
import multer from "multer";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ZodError } from "zod";
import { extractTextFromUpload } from "./files/extractText";
import { exportDeckToPptxBuffer } from "./pptx/exportDeck";
import { generateDeck } from "./pipeline";
import { streamDeckGeneration } from "./streaming";
import { composePptx } from "./stages/composePptx";
import { regenerateSlideVisualReference } from "./stages/regenerateSlideVisualReference";
import { retryImageAsset } from "./stages/retryImageAsset";
import { getOpenAIProviderHealth } from "./services/openaiPreflight";
import { defaultVisualReferenceInspector } from "./services/openaiVisualReferenceInspector";
import { continueWorkflowWithLayoutSelection, retryWorkflowFromStage, runWorkflow, WorkflowInput } from "./workflow/orchestrator";
import { getWorkflowRun, saveWorkflowRun } from "./workflow/store";
import { DeckSpecSchema, GenerateDeckRequestSchema, type DeckSpec } from "../shared/schema";
import { ResearchPackSchema, type GeneratedAsset, type WorkflowEvent, type WorkflowRun } from "../shared/workflowSchema";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 1024 * 1024 * 15
  }
});

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const builtClientDist = path.resolve(process.cwd(), "dist/client");
const clientDist = process.env.CLIENT_DIST ?? (existsSync(builtClientDist) ? builtClientDist : path.resolve(serverDir, "../../client"));
const noStore = "no-store, no-cache, must-revalidate, proxy-revalidate";

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "4mb" }));

  app.get("/api/health", async (_req, res) => {
    res.json({ ok: true, openai: await getOpenAIProviderHealth() });
  });

  app.post("/api/decks/generate", async (req, res) => {
    try {
      const parsed = GenerateDeckRequestSchema.parse(req.body);
      const deck = await generateDeck(parsed);
      res.json({ deck, mode: process.env.OPENAI_API_KEY ? "openai-ready" : "offline-demo" });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/decks/generate-stream", async (req, res) => {
    try {
      const parsed = GenerateDeckRequestSchema.parse(req.body);
      await streamDeckGeneration(res, parsed);
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/decks/upload", upload.single("file"), async (req, res) => {
    try {
      if (!req.file) {
        throw new Error("请先上传 Word、PDF、Markdown 或文本文件。");
      }
      const fileText = await extractTextFromUpload(req.file);
      const rawOptions = typeof req.body.options === "string" ? JSON.parse(req.body.options) : req.body.options;
      const deck = await generateDeck({ text: appendGenerationPrompt(fileText.text, readUploadPrompt(req.body)), options: rawOptions });
      res.json({ deck, file: fileText, mode: process.env.OPENAI_API_KEY ? "openai-ready" : "offline-demo" });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/decks/upload-stream", upload.single("file"), async (req, res) => {
    try {
      if (!req.file) {
        throw new Error("请先上传 Word、PDF、Markdown 或文本文件。");
      }
      const fileText = await extractTextFromUpload(req.file);
      const rawOptions = typeof req.body.options === "string" ? JSON.parse(req.body.options) : req.body.options;
      await streamDeckGeneration(res, { text: appendGenerationPrompt(fileText.text, readUploadPrompt(req.body)), options: rawOptions });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/decks/export", async (req, res) => {
    try {
      const deck = DeckSpecSchema.parse(req.body.deck);
      const buffer = await exportDeckToPptxBuffer(deck);
      const fileName = encodeURIComponent(`${deck.title || "deck"}.pptx`);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${fileName}`);
      res.send(buffer);
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/workflows/start", async (req, res) => {
    try {
      const run = await runWorkflow(buildWorkflowInput(req.body), buildWorkflowDeps(req.body?.options));
      saveWorkflowRun(run);
      res.json({ run: createWorkflowRunPayloadForClient(run, { includeDeckImages: true }) });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/workflows/start-stream", async (req, res) => {
    let heartbeat: ReturnType<typeof openWorkflowEventStream> | undefined;
    try {
      heartbeat = openWorkflowEventStream(res);
      const run = await runWorkflow(buildWorkflowInput(req.body), {
        ...buildWorkflowDeps(req.body?.options),
        onEvent: (event) => persistAndSendWorkflowEvent(res, event)
      });
      saveWorkflowRun(run);
      res.end();
    } catch (error) {
      if (!res.headersSent) {
        heartbeat = openWorkflowEventStream(res);
      }
      sendWorkflowEvent(res, {
        type: "stage.failed",
        runId: "unknown",
        message: error instanceof Error ? error.message : "工作流启动失败"
      });
      res.end();
    } finally {
      stopWorkflowHeartbeat(heartbeat);
    }
  });

  app.post("/api/workflows/upload", upload.single("file"), async (req, res) => {
    try {
      if (!req.file) {
        throw new Error("请先上传 Word、PDF、Markdown 或文本文件。");
      }
      const fileText = await extractTextFromUpload(req.file);
      const rawOptions = typeof req.body.options === "string" ? JSON.parse(req.body.options) : req.body.options;
      const run = await runWorkflow(
        {
          text: appendGenerationPrompt(fileText.text, readUploadPrompt(req.body)),
          fileName: fileText.fileName,
          kind: fileText.kind,
          sourceImages: fileText.images ?? [],
          options: rawOptions
        },
        buildWorkflowDeps(rawOptions)
      );
      saveWorkflowRun(run);
      res.json({ run: createWorkflowRunPayloadForClient(run, { includeDeckImages: true }), file: fileText });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/workflows/upload-stream", upload.single("file"), async (req, res) => {
    let heartbeat: ReturnType<typeof openWorkflowEventStream> | undefined;
    try {
      if (!req.file) {
        throw new Error("请先上传 Word、PDF、Markdown 或文本文件。");
      }
      heartbeat = openWorkflowEventStream(res);
      const fileText = await extractTextFromUpload(req.file);
      const rawOptions = typeof req.body.options === "string" ? JSON.parse(req.body.options) : req.body.options;
      const run = await runWorkflow(
        {
          text: appendGenerationPrompt(fileText.text, readUploadPrompt(req.body)),
          fileName: fileText.fileName,
          kind: fileText.kind,
          sourceImages: fileText.images ?? [],
          options: rawOptions
        },
        {
          ...buildWorkflowDeps(rawOptions),
          onEvent: (event) => persistAndSendWorkflowEvent(res, event)
        }
      );
      saveWorkflowRun(run);
      res.end();
    } catch (error) {
      sendWorkflowEvent(res, {
        type: "stage.failed",
        runId: "unknown",
        message: error instanceof Error ? error.message : "工作流启动失败"
      });
      res.end();
    } finally {
      stopWorkflowHeartbeat(heartbeat);
    }
  });

  app.get("/api/workflows/:runId", (req, res) => {
    const run = getWorkflowRun(req.params.runId);
    if (!run) {
      res.status(404).json({ error: "未找到该工作流。" });
      return;
    }
    res.json({ run: createWorkflowRunPayloadForClient(run, { includeDeckImages: true }) });
  });

  app.get("/api/workflows/:runId/slides/:slideId/page-image", (req, res) => {
    try {
      const run = getWorkflowRun(req.params.runId);
      if (!run) {
        res.status(404).json({ error: "Workflow run not found." });
        return;
      }
      const imageUrl = findSlidePageImage(run, req.params.slideId);
      if (!imageUrl) {
        res.status(404).json({ error: "Slide page image not found." });
        return;
      }
      sendImageUrl(res, imageUrl);
    } catch (error) {
      sendError(res, error);
    }
  });

  app.get("/api/workflows/:runId/layout-previews/:candidateId/image", (req, res) => {
    try {
      const run = getWorkflowRun(req.params.runId);
      if (!run) {
        res.status(404).json({ error: "Workflow run not found." });
        return;
      }
      const imageUrl = findLayoutStylePreviewImage(run, req.params.candidateId);
      if (!imageUrl) {
        res.status(404).json({ error: "Layout style preview image not found." });
        return;
      }
      sendImageUrl(res, imageUrl);
    } catch (error) {
      sendError(res, error);
    }
  });

  app.get("/api/workflows/:runId/export", async (req, res) => {
    try {
      const run = getWorkflowRun(req.params.runId);
      if (!run?.artifacts.deckSpec || run.artifacts.exportResult?.status !== "ready") {
        throw new Error("PPTX 尚未成功合成。");
      }
      const buffer = await exportDeckToPptxBuffer(run.artifacts.deckSpec);
      const fileName = encodeURIComponent(run.artifacts.exportResult?.fileName ?? `${run.artifacts.deckSpec.title}.pptx`);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${fileName}`);
      res.send(buffer);
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/workflows/:runId/image-assets/retry", async (req, res) => {
    try {
      const run = getWorkflowRun(req.params.runId);
      if (!run) {
        throw new Error("未找到该工作流。");
      }
      const slideId = String(req.body?.slideId ?? "");
      const layerId = String(req.body?.layerId ?? "");
      if (!slideId || !layerId) {
        throw new Error("请提供 slideId 和 layerId。");
      }
      run.artifacts.generatedAssets = await retryImageAsset({
        prompts: requireWorkflowArtifact(run.artifacts.imagePrompts, "imagePrompts"),
        assets: run.artifacts.generatedAssets ?? [],
        slideId,
        layerId
      });
      const recomposed = await composePptx({
        outline: requireWorkflowArtifact(run.artifacts.deckOutline, "deckOutline"),
        designSystem: requireWorkflowArtifact(run.artifacts.designSystem, "designSystem"),
        layerPlans: requireWorkflowArtifact(run.artifacts.slideLayerPlans, "slideLayerPlans"),
        imagePrompts: requireWorkflowArtifact(run.artifacts.imagePrompts, "imagePrompts"),
        generatedAssets: run.artifacts.generatedAssets,
        style: run.style
      });
      run.artifacts.deckSpec = recomposed.deckSpec;
      run.artifacts.exportResult = recomposed.exportResult;
      run.updatedAt = new Date().toISOString();
      saveWorkflowRun(run);
      res.json({ run: createWorkflowRunPayloadForClient(run, { includeDeckImages: true }) });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/workflows/:runId/slides/:slideId/visual-reference/regenerate", async (req, res) => {
    try {
      const run = getWorkflowRun(req.params.runId);
      if (!run) {
        throw new Error("未找到该工作流。");
      }
      const instruction = String(req.body?.prompt ?? "").trim();
      const updatedRun = await regenerateSlideVisualReference({
        run,
        slideId: req.params.slideId,
        instruction,
        visualReferenceInspector: buildWorkflowDeps({ ...run.options, generateImages: true }).visualReferenceInspector
      });
      saveWorkflowRun(updatedRun);
      res.json({ run: createWorkflowRunPayloadForClient(updatedRun, { includeDeckImages: true }) });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/workflows/:runId/layout-style/select-stream", async (req, res) => {
    let heartbeat: ReturnType<typeof openWorkflowEventStream> | undefined;
    try {
      const run = getWorkflowRun(req.params.runId);
      if (!run) {
        throw new Error("未找到这次生成任务。");
      }
      const candidateId = String(req.body?.candidateId ?? "").trim();
      if (!candidateId) {
        throw new Error("请选择一套预览风格。");
      }
      heartbeat = openWorkflowEventStream(res);
      const selectedRun = await continueWorkflowWithLayoutSelection(
        run,
        candidateId,
        {
          ...buildWorkflowDeps(req.body?.options),
          onEvent: (event) => persistAndSendWorkflowEvent(res, event)
        },
        req.body?.options ?? {}
      );
      saveWorkflowRun(selectedRun);
      res.end();
    } catch (error) {
      sendWorkflowEvent(res, {
        type: "stage.failed",
        runId: req.params.runId,
        message: error instanceof Error ? error.message : "风格选择后继续生成失败。"
      });
      res.end();
    } finally {
      stopWorkflowHeartbeat(heartbeat);
    }
  });

  app.post("/api/workflows/:runId/stages/:stageId/retry", async (req, res) => {
    try {
      const run = getWorkflowRun(req.params.runId);
      if (!run) {
        throw new Error("未找到该工作流。");
      }
      const stageId = req.params.stageId;
      const nextRun = await retryWorkflowFromStage(
        run,
        stageId as Parameters<typeof retryWorkflowFromStage>[1],
        buildWorkflowDeps(req.body?.options),
        req.body?.options ?? {}
      );
      saveWorkflowRun(nextRun);
      res.json({ run: createWorkflowRunPayloadForClient(nextRun, { includeDeckImages: true }) });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/workflows/:runId/stages/:stageId/retry-stream", async (req, res) => {
    let heartbeat: ReturnType<typeof openWorkflowEventStream> | undefined;
    try {
      heartbeat = openWorkflowEventStream(res);
      const run = getWorkflowRun(req.params.runId);
      if (!run) {
        throw new Error("Workflow run not found.");
      }
      const stageId = req.params.stageId;
      const nextRun = await retryWorkflowFromStage(
        run,
        stageId as Parameters<typeof retryWorkflowFromStage>[1],
        {
          ...buildWorkflowDeps(req.body?.options),
          onEvent: (event) => persistAndSendWorkflowEvent(res, event)
        },
        req.body?.options ?? {}
      );
      saveWorkflowRun(nextRun);
      res.end();
    } catch (error) {
      if (!res.headersSent) {
        heartbeat = openWorkflowEventStream(res);
      }
      sendWorkflowEvent(res, {
        type: "stage.failed",
        runId: req.params.runId,
        stageId: req.params.stageId,
        message: error instanceof Error ? error.message : "Workflow stage retry failed."
      });
      res.end();
    } finally {
      stopWorkflowHeartbeat(heartbeat);
    }
  });

  if (existsSync(clientDist)) {
    app.get("/", (_req, res) => sendIndex(res));
    app.use(
      express.static(clientDist, {
        index: false,
        setHeaders(res) {
          res.setHeader("Cache-Control", noStore);
        }
      })
    );
    app.get(/.*/, (_req, res) => {
      sendIndex(res);
    });
  }

  return app;
}

function buildWorkflowInput(body: { text?: string; options?: WorkflowInput["options"] } = {}): WorkflowInput {
  return {
    text: String(body.text ?? ""),
    fileName: "pasted-text.txt",
    kind: "text",
    options: body.options
  };
}

function readUploadPrompt(body: { prompt?: unknown } = {}): string {
  return typeof body.prompt === "string" ? body.prompt.trim() : "";
}

function appendGenerationPrompt(sourceText: string, prompt: string): string {
  const source = sourceText.trim();
  const requirement = prompt.trim();
  if (!requirement) return source;
  return `${source}\n\n[用户补充的 PPT 生成要求]\n${requirement}`;
}

function requireWorkflowArtifact<T>(value: T | undefined, name: string): T {
  if (value === undefined) {
    throw new Error(`缺少阶段产物：${name}`);
  }
  return value;
}

export function buildWorkflowDeps(options: (WorkflowInput["options"] & { researchMode?: string }) | undefined) {
  const deps = options?.generateImages
    ? {
        visualReferenceInspector: defaultVisualReferenceInspector
      }
    : {};
  if (options?.researchMode === "offline") {
    return {
      ...deps,
      researchProvider: async (query: string) =>
        ResearchPackSchema.parse({
          status: "completed",
          query,
          citations: [
            {
              id: "citation_offline_1",
              title: "Editable AI PPT workflow reference",
              url: "https://example.com/agcppt-reference",
              source: "Offline fixture",
              summary: "AI PPT 产品应保留可编辑对象，并把图片作为可替换素材。",
              usablePoint: "可编辑性和可审查性是 AGCPPT 的核心差异。"
            }
          ],
          notes: ["测试或离线模式引用。"]
        })
    };
  }
  return deps;
}

function openWorkflowEventStream(res: express.Response): ReturnType<typeof setInterval> {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", noStore);
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  sendWorkflowPing(res);
  return setInterval(() => sendWorkflowPing(res), 15000);
}

function stopWorkflowHeartbeat(timer: ReturnType<typeof setInterval> | undefined): void {
  if (timer) clearInterval(timer);
}

function sendWorkflowPing(res: express.Response): void {
  if (res.writableEnded || res.destroyed) return;
  res.write("event: workflow.ping\n");
  res.write(`data: ${JSON.stringify({ type: "workflow.ping", at: new Date().toISOString() })}\n\n`);
}

function sendWorkflowEvent(res: express.Response, event: WorkflowEvent): void {
  const payload = createWorkflowEventPayloadForClient(event);
  res.write(`event: ${event.type}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function persistAndSendWorkflowEvent(res: express.Response, event: WorkflowEvent): void {
  if (event.run) saveWorkflowRun(event.run);
  sendWorkflowEvent(res, event);
}

export function createWorkflowEventPayloadForClient(event: WorkflowEvent): WorkflowEvent {
  if (!event.run) return event;
  return {
    ...event,
    run: createWorkflowRunPayloadForClient(event.run, {
      includeDeckImages: event.type === "workflow.completed"
    })
  };
}

export function createWorkflowRunPayloadForClient(
  run: WorkflowRun,
  options: { includeDeckImages?: boolean } = {}
): WorkflowRun {
  const includeDeckImages = options.includeDeckImages ?? false;
  const artifacts: WorkflowRun["artifacts"] = {
    ...run.artifacts,
    layoutStylePreviewAssets: replaceLayoutStylePreviewAssetUrls(run),
    slideVisualReferences: stripAssetUrls(run.artifacts.slideVisualReferences),
    generatedAssets: stripAssetUrls(run.artifacts.generatedAssets),
    slidePageBlueprints: stripBlueprintImageContents(run.artifacts.slidePageBlueprints),
    slideLayerPlans: stripLayerPlanImageContents(run.artifacts.slideLayerPlans)
  };

  if (run.artifacts.deckSpec) {
    artifacts.deckSpec = includeDeckImages
      ? replaceDeckImageUrlsWithRoutes(run.artifacts.deckSpec, run.id, run.updatedAt)
      : stripDeckImageUrls(run.artifacts.deckSpec);
  }

  return {
    ...run,
    artifacts
  };
}

function replaceLayoutStylePreviewAssetUrls(run: WorkflowRun) {
  return run.artifacts.layoutStylePreviewAssets?.map((asset) => {
    if (!asset.url) return asset;
    return {
      ...asset,
      url: `/api/workflows/${encodeURIComponent(run.id)}/layout-previews/${encodeURIComponent(asset.candidateId)}/image?v=${encodeURIComponent(run.updatedAt)}`
    };
  });
}

function stripAssetUrls<T extends Pick<GeneratedAsset, "url">>(assets: T[] | undefined): T[] | undefined {
  return assets?.map((asset) => {
    if (!asset.url) return asset;
    const { url: _url, ...rest } = asset;
    return rest as T;
  });
}

function stripDeckImageUrls(deck: DeckSpec): DeckSpec {
  return {
    ...deck,
    slides: deck.slides.map((slide) => ({
      ...slide,
      layers: slide.layers.map((layer) => {
        if (layer.kind !== "image" || !layer.assetUrl) return layer;
        return {
          ...layer,
          assetUrl: undefined
        };
      })
    }))
  };
}

function stripBlueprintImageContents(blueprints: WorkflowRun["artifacts"]["slidePageBlueprints"]) {
  return blueprints?.map((blueprint) => ({
    ...blueprint,
    regions: blueprint.regions.map((region) => {
      if (!isDataImage(region.content)) return region;
      return {
        ...region,
        content: `full-page-image2-reference:${blueprint.sourceImageId ?? blueprint.slideId}`
      };
    })
  }));
}

function stripLayerPlanImageContents(layerPlans: WorkflowRun["artifacts"]["slideLayerPlans"]) {
  return layerPlans?.map((plan) => ({
    ...plan,
    layers: plan.layers.map((layer) => {
      if (!isDataImage(layer.content)) return layer;
      return {
        ...layer,
        content: `full-page-image2-reference:${plan.slideId}`
      };
    })
  }));
}

function replaceDeckImageUrlsWithRoutes(deck: DeckSpec, runId: string, version: string): DeckSpec {
  return {
    ...deck,
    slides: deck.slides.map((slide) => ({
      ...slide,
      layers: slide.layers.map((layer) => {
        if (layer.kind !== "image" || !layer.assetUrl) return layer;
        if (!isFullPageImageLayer(slide.id, layer)) return layer;
        return {
          ...layer,
          assetUrl: `/api/workflows/${encodeURIComponent(runId)}/slides/${encodeURIComponent(slide.id)}/page-image?v=${encodeURIComponent(version)}`
        };
      })
    }))
  };
}

function findSlidePageImage(run: WorkflowRun, slideId: string): string | undefined {
  const slide = run.artifacts.deckSpec?.slides.find((item) => item.id === slideId);
  const imageLayer = slide?.layers.find((layer) => layer.kind === "image" && isFullPageImageLayer(slideId, layer) && layer.assetUrl);
  if (imageLayer?.kind === "image" && imageLayer.assetUrl) {
    return imageLayer.assetUrl;
  }
  return run.artifacts.slideVisualReferences?.find((reference) => reference.slideId === slideId && reference.url)?.url;
}

function isFullPageImageLayer(slideId: string, layer: DeckSpec["slides"][number]["layers"][number]): boolean {
  if (layer.kind !== "image") return false;
  if (layer.id === `${slideId}_page-visual` || layer.id === "page-visual" || layer.id === "visual") return true;
  return layer.x === 0 && layer.y === 0 && layer.w >= 0.98 && layer.h >= 0.98;
}

function findLayoutStylePreviewImage(run: WorkflowRun, candidateId: string): string | undefined {
  return run.artifacts.layoutStylePreviewAssets?.find((asset) => asset.candidateId === candidateId && asset.url)?.url;
}

function sendImageUrl(res: express.Response, imageUrl: string): void {
  if (/^https?:\/\//i.test(imageUrl)) {
    res.redirect(imageUrl);
    return;
  }

  const parsed = decodeImageDataUrl(imageUrl);
  if (!parsed) {
    throw new Error("Slide image data is not readable.");
  }
  res.setHeader("Content-Type", parsed.mimeType);
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.send(parsed.bytes);
}

function decodeImageDataUrl(imageUrl: string): { mimeType: string; bytes: Buffer } | undefined {
  const match = /^data:([^,]+),([\s\S]*)$/i.exec(imageUrl);
  if (!match) return undefined;

  const metadata = match[1].split(";").map((part) => part.trim()).filter(Boolean);
  const rawMimeType = metadata[0]?.toLowerCase();
  const allowedMimeTypes = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/svg+xml"]);
  if (!rawMimeType || !allowedMimeTypes.has(rawMimeType)) return undefined;

  const normalizedMimeType = rawMimeType === "image/jpg" ? "image/jpeg" : rawMimeType;
  const isBase64 = metadata.slice(1).some((part) => part.toLowerCase() === "base64");
  try {
    const bytes = isBase64 ? Buffer.from(match[2], "base64") : Buffer.from(decodeURIComponent(match[2]), "utf8");
    return {
      mimeType: normalizedMimeType === "image/svg+xml" ? "image/svg+xml; charset=utf-8" : normalizedMimeType,
      bytes
    };
  } catch {
    return undefined;
  }
}

function isDataImage(value: string | undefined): value is string {
  return typeof value === "string" && /^data:image\//i.test(value);
}

function sendIndex(res: express.Response): void {
  res.setHeader("Cache-Control", noStore);
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.sendFile(path.join(clientDist, "index.html"));
}

function sendError(res: express.Response, error: unknown): void {
  if (error instanceof ZodError) {
    res.status(400).json({ error: "请求格式不正确，请检查文本和生成选项。", details: error.issues });
    return;
  }
  const message = error instanceof Error ? error.message : "服务器处理失败。";
  res.status(400).json({ error: message });
}
