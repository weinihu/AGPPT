import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server/app";

describe("workflow API", () => {
  it("keeps uploaded document text and the optional PPT generation prompt together", async () => {
    const app = createApp();
    const sourceText = "# RocketKV\n\nRocketKV 用于长上下文推理压缩。";
    const prompt = "请做成面向技术评审的技术汇报，突出机制、收益、风险和落地建议。";

    const response = await request(app)
      .post("/api/workflows/upload")
      .attach("file", Buffer.from(sourceText), {
        filename: "rocket.md",
        contentType: "text/markdown"
      })
      .field("prompt", prompt)
      .field(
        "options",
        JSON.stringify({
          slideCount: 3,
          style: "research",
          generateImages: false,
          researchMode: "offline"
        })
      );

    expect(response.status).toBe(200);
    expect(response.body.run.artifacts.sourceDocument.fileName).toBe("rocket.md");
    expect(response.body.run.artifacts.sourceDocument.text).toContain("RocketKV 用于长上下文推理压缩");
    expect(response.body.run.artifacts.sourceDocument.text).toContain("[用户补充的 PPT 生成要求]");
    expect(response.body.run.artifacts.sourceDocument.text).toContain(prompt);
  });

  it("starts the v2 workflow from pasted text", async () => {
    const app = createApp();

    const response = await request(app)
      .post("/api/workflows/start")
      .send({
        text: "# AGCPPT\n\n需要从资料生成可编辑、可审查、可下载的分层 PPTX。",
        options: {
          slideCount: 4,
          style: "product",
          generateImages: false,
          researchMode: "offline"
        }
      });

    expect(response.status).toBe(200);
    expect(response.body.run.stages).toHaveLength(24);
    expect(response.body.run.artifacts.sourceDocument.fileName).toBe("pasted-text.txt");
    expect(response.body.run.artifacts.slideVisualPrompts).toHaveLength(4);
    expect(response.body.run.artifacts.slideVisualReferences).toHaveLength(4);
    expect(response.body.run.artifacts.visualReferenceReview.status).toMatch(/pass|warning|fail/);
    expect(response.body.run.artifacts.deckOutline.slides).toHaveLength(4);
    expect(response.body.run.artifacts.exportResult.status).toBe("ready");
  });

  it("streams workflow stage events", async () => {
    const app = createApp();

    const response = await request(app)
      .post("/api/workflows/start-stream")
      .send({
        text: "# AGCPPT\n\n工作流必须实时展示阶段状态和结构化输出。",
        options: {
          slideCount: 3,
          style: "product",
          researchMode: "offline"
        }
      });

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("text/event-stream");
    expect(response.text).toContain("event: workflow.ping");
    expect(response.text).toContain("event: stage.started");
    expect(response.text).toContain("event: workflow.completed");
    expect(response.text).toContain("文件上传与解析");
    expect(response.text).toContain("下载交付");
  });

  it("fails fast before workflow creation when the configured local image gateway is not listening", async () => {
    const originalEnv = {
      OPENAI_API_KEY: process.env.OPENAI_API_KEY,
      OPENAI_BASE_URL: process.env.OPENAI_BASE_URL,
      OPENAI_IMAGE_MODEL: process.env.OPENAI_IMAGE_MODEL
    };
    process.env.OPENAI_API_KEY = "test-key";
    process.env.OPENAI_BASE_URL = "http://127.0.0.1:9/v1";
    process.env.OPENAI_IMAGE_MODEL = "gpt-image-2";

    try {
      const app = createApp();
      const response = await request(app)
        .post("/api/workflows/start-stream")
        .send({
          text: "# AGCPPT\n\n需要用 image2 生成整页 PPT 图片。",
          options: {
            slideCount: 3,
            style: "product",
            generateImages: true,
            researchMode: "offline"
          }
        });

      expect(response.status).toBe(200);
      expect(response.text).toContain("event: stage.failed");
      expect(response.text).toContain("OpenAI-compatible gateway is not reachable");
      expect(response.text).not.toContain("event: workflow.created");
      expect(response.text).not.toContain("文件上传与解析");
    } finally {
      process.env.OPENAI_API_KEY = originalEnv.OPENAI_API_KEY;
      process.env.OPENAI_BASE_URL = originalEnv.OPENAI_BASE_URL;
      process.env.OPENAI_IMAGE_MODEL = originalEnv.OPENAI_IMAGE_MODEL;
    }
  });

  it("exports the generated workflow PPTX through the workflow download endpoint", async () => {
    const app = createApp();

    const startResponse = await request(app)
      .post("/api/workflows/start")
      .send({
        text: "# AGCPPT\n\n生成后必须能下载 PowerPoint / WPS 可继续编辑的 PPTX。",
        options: {
          slideCount: 3,
          style: "product",
          generateImages: false,
          researchMode: "offline"
        }
      });

    const runId = startResponse.body.run.id;
    const exportResponse = await request(app)
      .get(`/api/workflows/${runId}/export`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        res.on("end", () => callback(null, Buffer.concat(chunks)));
      });

    expect(exportResponse.status).toBe(200);
    expect(exportResponse.headers["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    );
    expect(exportResponse.headers["content-disposition"]).toContain(".pptx");
    expect(Buffer.isBuffer(exportResponse.body)).toBe(true);
    expect(exportResponse.body.length).toBeGreaterThan(1000);
  });

  it("keeps local image asset retry disabled when v3 uses full-page decomposition", async () => {
    const app = createApp();

    const startResponse = await request(app)
      .post("/api/workflows/start")
      .send({
        text: "# AGCPPT\n\n图片素材必须按图层逐个生成，失败或未开启时要能针对单个图层重试。",
        options: {
          slideCount: 3,
          style: "product",
          generateImages: false,
          researchMode: "offline"
        }
      });

    const runId = startResponse.body.run.id;
    expect(startResponse.body.run.artifacts.slidePageBlueprints).toHaveLength(3);
    expect(startResponse.body.run.artifacts.imagePrompts).toHaveLength(0);
    const response = await request(app)
      .post(`/api/workflows/${runId}/image-assets/retry`)
      .send({ slideId: "slide_1", layerId: "visual" });

    expect(response.status).toBe(400);
    expect(response.body.error).toContain("slide_1/visual");
  });

  it("retries a workflow stage through the API and keeps the v2 stage status visible", async () => {
    const app = createApp();

    const startResponse = await request(app)
      .post("/api/workflows/start")
      .send({
        text: "# AGCPPT\n\n阶段失败后需要能从指定阶段继续重跑，前端要能看到当前阶段状态和刷新后的结构化产物。",
        options: {
          slideCount: 3,
          style: "product",
          generateImages: false,
          researchMode: "offline"
        }
      });

    const runId = startResponse.body.run.id;
    const response = await request(app)
      .post(`/api/workflows/${runId}/stages/research-domain/retry`)
      .send({
        options: {
          generateImages: false,
          researchMode: "offline"
        }
      });

    expect(response.status).toBe(200);
    expect(response.body.run.stages).toHaveLength(24);
    expect(response.body.run.stages.find((stage: { id: string }) => stage.id === "research-domain").status).toBe("completed");
    expect(response.body.run.artifacts.researchPack.status).toBe("completed");
    expect(response.body.run.artifacts.deckSpec.slides).toHaveLength(3);
    expect(response.body.run.artifacts.exportResult.status).toBe("ready");
  });

  it("streams workflow stage retry events for long-running retry stages", async () => {
    const app = createApp();

    const startResponse = await request(app)
      .post("/api/workflows/start")
      .send({
        text: "# AGCPPT\n\nStage retry must stream progress instead of staying silent during long image work.",
        options: {
          slideCount: 3,
          style: "product",
          generateImages: false,
          researchMode: "offline"
        }
      });

    const runId = startResponse.body.run.id;
    const response = await request(app)
      .post(`/api/workflows/${runId}/stages/research-domain/retry-stream`)
      .send({
        options: {
          generateImages: false,
          researchMode: "offline"
        }
      });

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("text/event-stream");
    expect(response.text).toContain("event: workflow.ping");
    expect(response.text).toContain("event: workflow.created");
    expect(response.text).toContain("event: stage.started");
    expect(response.text).toContain("event: workflow.completed");
    expect(response.text).toContain("research-domain");
  });
});
