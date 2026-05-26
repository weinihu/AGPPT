import { describe, expect, it } from "vitest";
import { readOpenAIConfig } from "../src/server/openai/config";
import { GenerateDeckRequestSchema } from "../src/shared/schema";

describe("openai config", () => {
  it("normalizes custom base URL and timeout", () => {
    const config = readOpenAIConfig({
      OPENAI_API_KEY: "test-key",
      OPENAI_BASE_URL: "https://example.test/v1/",
      OPENAI_TEXT_MODEL: "gpt-5.4",
      OPENAI_TIMEOUT_MS: "30000",
      OPENAI_REASONING_EFFORT: "medium"
    });

    expect(config.apiKey).toBe("test-key");
    expect(config.baseURL).toBe("https://example.test/v1");
    expect(config.model).toBe("gpt-5.4");
    expect(config.timeoutMs).toBe(30000);
    expect(config.reasoningEffort).toBe("medium");
  });

  it("routes fast and quality model roles from environment overrides", () => {
    const env = {
      OPENAI_API_KEY: "test-key",
      OPENAI_TEXT_MODEL: "gpt-5.5",
      OPENAI_FAST_MODEL: "gpt-5.4-mini",
      OPENAI_QUALITY_MODEL: "gpt-5.5"
    };

    expect(readOpenAIConfig(env, "fast").model).toBe("gpt-5.4-mini");
    expect(readOpenAIConfig(env, "content").model).toBe("gpt-5.4-mini");
    expect(readOpenAIConfig(env, "quality").model).toBe("gpt-5.5");
  });

  it("allows a dedicated content model without changing final quality refinement", () => {
    const env = {
      OPENAI_API_KEY: "test-key",
      OPENAI_TEXT_MODEL: "gpt-5.5",
      OPENAI_FAST_MODEL: "gpt-5.4-mini",
      OPENAI_CONTENT_MODEL: "gpt-5.2"
    };

    expect(readOpenAIConfig(env, "content").model).toBe("gpt-5.2");
    expect(readOpenAIConfig(env, "quality").model).toBe("gpt-5.5");
  });

  it("defaults to bounded timeout for web requests", () => {
    const config = readOpenAIConfig({
      OPENAI_API_KEY: "test-key"
    });

    expect(config.timeoutMs).toBeLessThanOrEqual(60000);
  });

  it("requires explicit opt-in before GPT refinement runs", () => {
    const parsed = GenerateDeckRequestSchema.parse({
      text: "需要生成 PPT 的长文本",
      options: {
        refineWithOpenAI: true
      }
    });

    expect(parsed.options.refineWithOpenAI).toBe(true);
  });
});
