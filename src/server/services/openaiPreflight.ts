import net from "node:net";
import { readOpenAIConfig } from "../openai/config";

type ProviderPreflightOptions = {
  requireText?: boolean;
  requireImages?: boolean;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
};

export async function assertWorkflowProvidersReady(options: ProviderPreflightOptions): Promise<void> {
  const requireText = Boolean(options.requireText);
  const requireImages = Boolean(options.requireImages);
  if (!requireText && !requireImages) return;

  const env = options.env ?? process.env;
  const config = readOpenAIConfig(env);
  const capabilities = [requireText ? "GPT content planning" : "", requireImages ? "image2 generation" : ""]
    .filter(Boolean)
    .join(" and ");
  const capabilityLabel = [requireText ? "GPT 内容策划" : "", requireImages ? "image2 整页视觉生成" : ""]
    .filter(Boolean)
    .join("和");

  if (!config.apiKey) {
    throw new Error(`OPENAI_API_KEY 未配置，${capabilityLabel || capabilities}无法执行。`);
  }

  const baseURL = config.baseURL ?? "https://api.openai.com/v1";
  const parsed = parseBaseURL(baseURL);
  if (!parsed || !isLocalHost(parsed.hostname)) return;

  const reachable = await canConnect(parsed.hostname, parsed.port, options.timeoutMs ?? 1200);
  if (!reachable) {
    throw new Error(
      `OpenAI-compatible gateway is not reachable：当前本地 API 网关 ${baseURL} 未监听，${capabilityLabel || capabilities}无法执行。请先启动本地网关并保持代理链路可用，然后再生成 PPT。`
    );
  }
}

export async function getOpenAIProviderHealth(env: NodeJS.ProcessEnv = process.env) {
  const config = readOpenAIConfig(env);
  const baseURL = config.baseURL ?? "https://api.openai.com/v1";
  const parsed = parseBaseURL(baseURL);
  const local = Boolean(parsed && isLocalHost(parsed.hostname));
  const reachable = parsed && local ? await canConnect(parsed.hostname, parsed.port, 900) : null;

  return {
    configured: Boolean(config.apiKey),
    baseURL,
    local,
    reachable,
    textModel: config.model,
    imageModel: env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-2",
    reason:
      parsed && local && reachable === false
        ? "本地 OpenAI-compatible 网关未监听。"
        : undefined
  };
}

function parseBaseURL(value: string): { hostname: string; port: number } | null {
  try {
    const url = new URL(value);
    const defaultPort = url.protocol === "https:" ? 443 : 80;
    return {
      hostname: url.hostname.replace(/^\[|\]$/g, ""),
      port: url.port ? Number(url.port) : defaultPort
    };
  } catch {
    return null;
  }
}

function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function canConnect(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;

    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(value);
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}
