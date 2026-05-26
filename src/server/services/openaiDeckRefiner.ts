import OpenAI from "openai";
import { DeckSpec, GenerateDeckOptions } from "../../shared/schema";
import { buildDeckRefinementRequest, applyDeckRefinement, parseJsonObjectFromText } from "../openai/refinement";
import { readOpenAIConfig } from "../openai/config";

export type DeckRefinerInput = {
  text: string;
  options?: Partial<GenerateDeckOptions>;
  seedDeck: DeckSpec;
};

export type DeckRefiner = (input: DeckRefinerInput) => Promise<DeckSpec>;

export async function refineDeckWithOpenAI(input: DeckRefinerInput): Promise<DeckSpec> {
  const config = readOpenAIConfig(process.env, "quality");
  if (!config.apiKey) {
    throw new Error("未配置 OpenAI API Key，已保留本地可编辑 PPTX。");
  }

  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    timeout: config.timeoutMs
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const response = await client.responses.create(buildDeckRefinementRequest(input, input.seedDeck, config), {
      signal: controller.signal
    });
    const outputText = response.output_text || extractResponseText(response);
    return applyDeckRefinement(input.seedDeck, parseJsonObjectFromText(outputText));
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`OpenAI API 请求超过 ${Math.round(config.timeoutMs / 1000)} 秒未返回，已保留本地可编辑 PPTX。`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function extractResponseText(response: OpenAI.Responses.Response): string {
  const output = response.output as Array<{ content?: Array<{ text?: string }> }>;
  return output
    .flatMap((item) => item.content ?? [])
    .map((content) => content.text ?? "")
    .filter(Boolean)
    .join("\n");
}
