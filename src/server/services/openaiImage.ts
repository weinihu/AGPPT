import OpenAI from "openai";
import { GeneratedAsset, ImageLayerPrompt } from "../../shared/workflowSchema";
import { readOpenAIConfig } from "../openai/config";

export type ImageProvider = (prompt: ImageLayerPrompt) => Promise<Pick<GeneratedAsset, "status" | "url" | "mimeType" | "error">>;

export const defaultImageProvider: ImageProvider = async (prompt) => {
  if (process.env.OPENAI_GENERATE_IMAGES !== "true") {
    return {
      status: "skipped",
      error: "图片生成未开启；设置 OPENAI_GENERATE_IMAGES=true 后才会调用 image API。"
    };
  }

  try {
    const config = readOpenAIConfig();
    const client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      timeout: config.timeoutMs
    });
    const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-1";
    const response = await client.images.generate({
      model,
      prompt: `${prompt.prompt}\nNegative prompt: ${prompt.negativePrompt}`,
      size: "1024x1024"
    });
    const image = response.data?.[0];
    if (image?.b64_json) {
      return {
        status: "generated",
        url: `data:image/png;base64,${image.b64_json}`,
        mimeType: "image/png"
      };
    }
    if (image?.url) {
      return {
        status: "generated",
        url: image.url,
        mimeType: "image/png"
      };
    }
    throw new Error("图片 API 没有返回可用图片。");
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : "图片生成失败"
    };
  }
};
