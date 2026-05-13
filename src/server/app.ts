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
import { runWorkflow, WorkflowInput } from "./workflow/orchestrator";
import { getWorkflowRun, saveWorkflowRun } from "./workflow/store";
import { DeckSpecSchema, GenerateDeckRequestSchema } from "../shared/schema";
import { ResearchPackSchema, WorkflowEvent } from "../shared/workflowSchema";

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

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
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
      const deck = await generateDeck({ text: fileText.text, options: rawOptions });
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
      await streamDeckGeneration(res, { text: fileText.text, options: rawOptions });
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
      res.json({ run });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/workflows/start-stream", async (req, res) => {
    try {
      openWorkflowEventStream(res);
      const run = await runWorkflow(buildWorkflowInput(req.body), {
        ...buildWorkflowDeps(req.body?.options),
        onEvent: (event) => sendWorkflowEvent(res, event)
      });
      saveWorkflowRun(run);
      res.end();
    } catch (error) {
      sendWorkflowEvent(res, {
        type: "stage.failed",
        runId: "unknown",
        message: error instanceof Error ? error.message : "工作流启动失败"
      });
      res.end();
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
          text: fileText.text,
          fileName: fileText.fileName,
          kind: fileText.kind,
          options: rawOptions
        },
        buildWorkflowDeps(rawOptions)
      );
      saveWorkflowRun(run);
      res.json({ run, file: fileText });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post("/api/workflows/upload-stream", upload.single("file"), async (req, res) => {
    try {
      if (!req.file) {
        throw new Error("请先上传 Word、PDF、Markdown 或文本文件。");
      }
      openWorkflowEventStream(res);
      const fileText = await extractTextFromUpload(req.file);
      const rawOptions = typeof req.body.options === "string" ? JSON.parse(req.body.options) : req.body.options;
      const run = await runWorkflow(
        {
          text: fileText.text,
          fileName: fileText.fileName,
          kind: fileText.kind,
          options: rawOptions
        },
        {
          ...buildWorkflowDeps(rawOptions),
          onEvent: (event) => sendWorkflowEvent(res, event)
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
    }
  });

  app.get("/api/workflows/:runId", (req, res) => {
    const run = getWorkflowRun(req.params.runId);
    if (!run) {
      res.status(404).json({ error: "未找到该工作流。" });
      return;
    }
    res.json({ run });
  });

  app.get("/api/workflows/:runId/export", async (req, res) => {
    try {
      const run = getWorkflowRun(req.params.runId);
      if (!run?.artifacts.deckSpec) {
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

function buildWorkflowDeps(options: (WorkflowInput["options"] & { researchMode?: string }) | undefined) {
  if (options?.researchMode === "offline") {
    return {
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
  return {};
}

function openWorkflowEventStream(res: express.Response): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", noStore);
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
}

function sendWorkflowEvent(res: express.Response, event: WorkflowEvent): void {
  res.write(`event: ${event.type}\n`);
  res.write(`data: ${JSON.stringify(event)}\n\n`);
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
