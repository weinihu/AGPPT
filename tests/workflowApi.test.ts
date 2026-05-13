import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server/app";

describe("workflow API", () => {
  it("starts the 17-stage workflow from pasted text", async () => {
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
    expect(response.body.run.stages).toHaveLength(17);
    expect(response.body.run.artifacts.sourceDocument.fileName).toBe("pasted-text.txt");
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
    expect(response.text).toContain("event: stage.started");
    expect(response.text).toContain("event: workflow.completed");
    expect(response.text).toContain("文件上传与解析");
    expect(response.text).toContain("下载交付");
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
});
