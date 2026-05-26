import type { IncomingMessage } from "node:http";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server/app";
import { saveWorkflowRun } from "../src/server/workflow/store";
import { createInitialWorkflowRun } from "../src/shared/workflowSchema";

describe("server API", () => {
  it("serves the app shell with no-store cache headers", async () => {
    const app = createApp();

    const response = await request(app).get("/");

    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(response.text).toContain("正在加载自动生成 PPT");
  });

  it("serves the workspace route through the app shell", async () => {
    const app = createApp();

    const response = await request(app).get("/workspace");

    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(response.text).toContain("正在加载自动生成 PPT");
  });

  it("serves local SVG layout style preview images through the workflow image endpoint", async () => {
    const app = createApp();
    const run = createInitialWorkflowRun({
      inputName: "style-preview.md",
      slideCount: 3,
      style: "product"
    });
    run.artifacts.layoutStylePreviewAssets = [
      {
        id: "layout_preview_product_showcase",
        candidateId: "product_showcase",
        status: "generated",
        mimeType: "image/svg+xml",
        url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="1920" height="1080" fill="#f8fafc"/><text x="120" y="160">Product showcase</text></svg>'
        )}`
      }
    ];
    saveWorkflowRun(run);

    const response = await request(app).get(`/api/workflows/${run.id}/layout-previews/product_showcase/image`);

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("image/svg+xml");
    const responseText = Buffer.isBuffer(response.body) ? response.body.toString("utf8") : response.text;
    expect(responseText).toContain("<svg");
    expect(responseText).toContain("Product showcase");
  });

  it("reports the configured local OpenAI-compatible gateway status in health checks", async () => {
    const originalEnv = {
      OPENAI_API_KEY: process.env.OPENAI_API_KEY,
      OPENAI_BASE_URL: process.env.OPENAI_BASE_URL,
      OPENAI_TEXT_MODEL: process.env.OPENAI_TEXT_MODEL,
      OPENAI_IMAGE_MODEL: process.env.OPENAI_IMAGE_MODEL
    };
    process.env.OPENAI_API_KEY = "test-key";
    process.env.OPENAI_BASE_URL = "http://127.0.0.1:9/v1";
    process.env.OPENAI_TEXT_MODEL = "gpt-5.5";
    process.env.OPENAI_IMAGE_MODEL = "gpt-image-2";

    try {
      const app = createApp();
      const response = await request(app).get("/api/health");

      expect(response.status).toBe(200);
      expect(response.body.ok).toBe(true);
      expect(response.body.openai.baseURL).toBe("http://127.0.0.1:9/v1");
      expect(response.body.openai.reachable).toBe(false);
      expect(response.body.openai.textModel).toBe("gpt-5.5");
      expect(response.body.openai.imageModel).toBe("gpt-image-2");
    } finally {
      process.env.OPENAI_API_KEY = originalEnv.OPENAI_API_KEY;
      process.env.OPENAI_BASE_URL = originalEnv.OPENAI_BASE_URL;
      process.env.OPENAI_TEXT_MODEL = originalEnv.OPENAI_TEXT_MODEL;
      process.env.OPENAI_IMAGE_MODEL = originalEnv.OPENAI_IMAGE_MODEL;
    }
  });

  it("generates a deck preview from pasted text", async () => {
    const app = createApp();

    const response = await request(app)
      .post("/api/decks/generate")
      .send({
        text: "这是一段用于测试的长文本。它描述一个自动生成 PPT 的网页，需要保留可编辑文本层、形状层和图片素材层。",
        options: {
          slideCount: 3,
          style: "product"
        }
      });

    expect(response.status).toBe(200);
    expect(response.body.deck.slides).toHaveLength(3);
    expect(response.body.deck.slides[0].layers.some((layer: { kind: string }) => layer.kind === "text")).toBe(true);
  });

  it("exports a generated deck as a pptx file through the public API flow", async () => {
    const app = createApp();

    const generated = await request(app)
      .post("/api/decks/generate")
      .send({
        text: "用户需要从长文本生成可编辑 PPT。系统需要先拆解内容，再生成分层页面，最后导出正式 PPTX 文件。",
        options: {
          slideCount: 3,
          style: "product"
        }
      });

    const response = await request(app)
      .post("/api/decks/export")
      .send({ deck: generated.body.deck })
      .buffer(true)
      .parse(collectBinary);

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    );
    expect(Buffer.isBuffer(response.body)).toBe(true);
    expect(response.body.length).toBeGreaterThan(1000);
    expect(response.body.subarray(0, 2).toString()).toBe("PK");
  });

  it("rejects empty generation input", async () => {
    const app = createApp();

    const response = await request(app)
      .post("/api/decks/generate")
      .send({
        text: "   "
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toContain("文本");
  });

  it("generates a deck from an uploaded markdown file", async () => {
    const app = createApp();

    const response = await request(app)
      .post("/api/decks/upload")
      .field("options", JSON.stringify({ slideCount: 3, style: "product" }))
      .attach("file", Buffer.from("# 上传文档\n\n这个 Markdown 文件用于生成 PPT。"), {
        filename: "input.md",
        contentType: "text/markdown"
      });

    expect(response.status).toBe(200);
    expect(response.body.deck.slides).toHaveLength(3);
    expect(response.body.file.kind).toBe("markdown");
  });

  it("streams visible generation progress before completion", async () => {
    const app = createApp();

    const response = await request(app)
      .post("/api/decks/generate-stream")
      .send({
        text: "流式生成测试。用户需要看到文案逐页出现，而不是等待模型完全结束。",
        options: {
          slideCount: 3,
          style: "product"
        }
      });

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("text/event-stream");
    expect(response.text).toContain("event: status");
    expect(response.text).toContain("event: deck");
    expect(response.text).toContain("event: done");
  });

  it("does not wait for OpenAI during default streamed draft generation", async () => {
    const originalEnv = {
      OPENAI_API_KEY: process.env.OPENAI_API_KEY,
      OPENAI_BASE_URL: process.env.OPENAI_BASE_URL,
      OPENAI_TIMEOUT_MS: process.env.OPENAI_TIMEOUT_MS
    };
    process.env.OPENAI_API_KEY = "test-key";
    process.env.OPENAI_BASE_URL = "http://127.0.0.1:9/v1";
    process.env.OPENAI_TIMEOUT_MS = "5000";

    try {
      const app = createApp();
      const response = await request(app)
        .post("/api/decks/generate-stream")
        .send({
          text: "默认生成应该先完成本地可编辑草稿，不应该因为 OpenAI 上游不可用而显示红色失败。",
          options: {
            slideCount: 3,
            style: "product"
          }
        });

      expect(response.status).toBe(200);
      expect(response.text).toContain("event: deck");
      expect(response.text).toContain("已跳过 GPT 优化");
      expect(response.text).not.toContain("event: warning");
    } finally {
      process.env.OPENAI_API_KEY = originalEnv.OPENAI_API_KEY;
      process.env.OPENAI_BASE_URL = originalEnv.OPENAI_BASE_URL;
      process.env.OPENAI_TIMEOUT_MS = originalEnv.OPENAI_TIMEOUT_MS;
    }
  });
});

function collectBinary(res: IncomingMessage, callback: (error: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
  res.on("error", (error: Error) => callback(error, Buffer.alloc(0)));
}
