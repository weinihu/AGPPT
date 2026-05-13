import { createOfflineDeck } from "./planner/offlinePlanner";
import { generateDeckWithOpenAI } from "./openai/deckGenerator";
import { DeckSpec, DeckSpecSchema, GenerateDeckOptions, GenerateDeckOptionsSchema } from "../shared/schema";

export type GenerateDeckInput = {
  text: string;
  options?: Partial<GenerateDeckOptions>;
};

export async function generateDeck(input: GenerateDeckInput): Promise<DeckSpec> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    throw new Error("请先输入或上传文本。");
  }
  const options = GenerateDeckOptionsSchema.parse(input.options ?? {});

  if (process.env.OPENAI_API_KEY && options.refineWithOpenAI) {
    try {
      return await generateDeckWithOpenAI({
        text: cleanText,
        options
      });
    } catch (error) {
      if (process.env.OPENAI_ALLOW_FALLBACK === "false") {
        throw error;
      }
    }
  }

  const deck = createOfflineDeck({
    text: cleanText,
    options
  });

  return DeckSpecSchema.parse(deck);
}
