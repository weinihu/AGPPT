import { Response } from "express";
import { createOfflineDeck } from "./planner/offlinePlanner";
import { generateDeck } from "./pipeline";
import { DeckSpec, GenerateDeckOptions, GenerateDeckOptionsSchema } from "../shared/schema";

type StreamDeckInput = {
  text: string;
  options?: Partial<GenerateDeckOptions>;
};

export async function streamDeckGeneration(res: Response, input: StreamDeckInput): Promise<void> {
  openEventStream(res);
  const options = GenerateDeckOptionsSchema.parse(input.options ?? {});
  sendEvent(res, "status", { message: "正在拆解文本并生成页面级图层草稿" });

  const draftDeck = createOfflineDeck({
    text: input.text,
    options
  });

  sendEvent(res, "workflow", {
    message: "主控编排器已生成流水线、子代理职责和审查记录",
    workflow: draftDeck.workflow
  });

  for (let index = 0; index < draftDeck.slides.length; index += 1) {
    const partialDeck: DeckSpec = {
      ...draftDeck,
      slides: draftDeck.slides.slice(0, index + 1)
    };
    sendEvent(res, "deck", {
      mode: "draft",
      message: `已生成第 ${index + 1} 页文案和图层`,
      deck: partialDeck
    });
  }

  if (!options.refineWithOpenAI) {
    sendEvent(res, "status", { message: "已跳过 GPT 优化；需要调用上游时可勾选“调用 GPT 优化”。" });
  } else if (!process.env.OPENAI_API_KEY) {
    sendEvent(res, "status", { message: "未配置 OpenAI API Key，已保留本地可编辑草稿。" });
  } else {
    sendEvent(res, "status", { message: "正在调用 GPT 优化整套文案、图层提示词和审查清单" });
    try {
      const finalDeck = await generateDeck({ text: input.text, options });
      sendEvent(res, "deck", {
        mode: "openai-ready",
        message: "GPT 优化结果已返回",
        deck: finalDeck
      });
    } catch (error) {
      sendEvent(res, "warning", {
        message: error instanceof Error ? error.message : "GPT 优化失败，已保留本地草稿"
      });
    }
  }

  sendEvent(res, "done", { ok: true });
  res.end();
}

function openEventStream(res: Response): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
}

function sendEvent(res: Response, event: string, payload: unknown): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}
