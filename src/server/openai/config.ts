export type OpenAIReasoningEffort = "minimal" | "low" | "medium" | "high" | "xhigh";
export type OpenAIModelRole = "default" | "fast" | "content" | "quality";

export type OpenAIConfig = {
  apiKey?: string;
  baseURL?: string;
  model: string;
  timeoutMs: number;
  reasoningEffort: OpenAIReasoningEffort;
};

const validReasoningEfforts = new Set<OpenAIReasoningEffort>(["minimal", "low", "medium", "high", "xhigh"]);

export function readOpenAIConfig(env: NodeJS.ProcessEnv = process.env, role: OpenAIModelRole = "default"): OpenAIConfig {
  const reasoning = env.OPENAI_REASONING_EFFORT;
  return {
    apiKey: env.OPENAI_API_KEY,
    baseURL: normalizeBaseURL(env.OPENAI_BASE_URL),
    model: resolveModel(env, role),
    timeoutMs: readTimeout(env.OPENAI_TIMEOUT_MS),
    reasoningEffort:
      reasoning && validReasoningEfforts.has(reasoning as OpenAIReasoningEffort)
        ? (reasoning as OpenAIReasoningEffort)
        : "medium"
  };
}

function resolveModel(env: NodeJS.ProcessEnv, role: OpenAIModelRole): string {
  if (role === "content") {
    return cleanModel(env.OPENAI_CONTENT_MODEL) ?? cleanModel(env.OPENAI_FAST_MODEL) ?? cleanModel(env.OPENAI_TEXT_MODEL) ?? "gpt-5.4-mini";
  }
  if (role === "fast") {
    return cleanModel(env.OPENAI_FAST_MODEL) ?? cleanModel(env.OPENAI_TEXT_MODEL) ?? "gpt-5.4-mini";
  }
  if (role === "quality") {
    return cleanModel(env.OPENAI_QUALITY_MODEL) ?? cleanModel(env.OPENAI_TEXT_MODEL) ?? "gpt-5.5";
  }
  return cleanModel(env.OPENAI_TEXT_MODEL) ?? cleanModel(env.OPENAI_QUALITY_MODEL) ?? "gpt-5.4";
}

function cleanModel(value: string | undefined): string | undefined {
  const clean = value?.trim();
  return clean || undefined;
}

function normalizeBaseURL(value: string | undefined): string | undefined {
  const clean = value?.trim();
  if (!clean) return undefined;
  return clean.replace(/\/+$/, "");
}

function readTimeout(value: string | undefined): number {
  const parsed = Number(value);
  if (Number.isFinite(parsed) && parsed >= 5_000 && parsed <= 180_000) {
    return Math.round(parsed);
  }
  return 45_000;
}
