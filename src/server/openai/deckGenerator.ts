import OpenAI from "openai";
import { createOfflineDeck } from "../planner/offlinePlanner";
import { DeckSpec, DeckSpecSchema, GenerateDeckOptions } from "../../shared/schema";
import { readOpenAIConfig } from "./config";
import { applyDeckRefinement, buildDeckRefinementRequest, parseJsonObjectFromText } from "./refinement";

export type OpenAIDeckInput = {
  text: string;
  options?: Partial<GenerateDeckOptions>;
};

export async function generateDeckWithOpenAI(input: OpenAIDeckInput): Promise<DeckSpec> {
  const config = readOpenAIConfig(process.env, "quality");
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    timeout: config.timeoutMs
  });
  const seedDeck = createOfflineDeck(input);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const response = await client.responses.create(buildDeckRefinementRequest(input, seedDeck, config), {
      signal: controller.signal
    });

    const parsed = parseJsonObjectFromText(extractOutputText(response));
    return DeckSpecSchema.parse(applyDeckRefinement(seedDeck, parsed));
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(
        `OpenAI API 请求超过 ${Math.round(config.timeoutMs / 1000)} 秒未返回。当前已使用轻量补丁模式，请检查模型名或上游渠道负载。`
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function extractOutputText(response: OpenAI.Responses.Response): string {
  if (response.output_text) return response.output_text;
  const output = response.output as Array<{ content?: Array<{ text?: string }> }>;
  return output
    .flatMap((item) => item.content ?? [])
    .map((content) => content.text ?? "")
    .filter(Boolean)
    .join("\n");
}
