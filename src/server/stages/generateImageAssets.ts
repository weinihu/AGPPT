import { GeneratedAsset, GeneratedAssetSchema, ImageLayerPrompt } from "../../shared/workflowSchema";
import { defaultImageProvider, ImageProvider } from "../services/openaiImage";

export type GenerateImageAssetsOptions = {
  concurrency?: number;
  maxRetries?: number;
  onAssetProgress?: (asset: GeneratedAsset, index: number) => void;
};

export async function generateImageAssets(
  prompts: ImageLayerPrompt[],
  provider: ImageProvider = defaultImageProvider,
  options: GenerateImageAssetsOptions = {}
): Promise<GeneratedAsset[]> {
  const assets = prompts.map((prompt) =>
    GeneratedAssetSchema.parse({
      id: `asset_${prompt.slideId}_${prompt.layerId}`,
      slideId: prompt.slideId,
      layerId: prompt.layerId,
      status: "pending"
    })
  );
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, options.concurrency ?? 2), Math.max(1, prompts.length));

  async function worker(): Promise<void> {
    while (nextIndex < prompts.length) {
      const index = nextIndex;
      nextIndex += 1;
      const prompt = prompts[index];
      const generatingAsset = GeneratedAssetSchema.parse({
        id: `asset_${prompt.slideId}_${prompt.layerId}`,
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        status: "generating"
      });
      assets[index] = generatingAsset;
      options.onAssetProgress?.(generatingAsset, index);

      const result = await generateWithRetry(prompt, provider, options.maxRetries ?? 0);
      const asset = GeneratedAssetSchema.parse({
        id: `asset_${prompt.slideId}_${prompt.layerId}`,
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        status: result.status,
        url: result.url,
        mimeType: result.mimeType,
        error: result.error
      });
      assets[index] = asset;
      options.onAssetProgress?.(asset, index);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return assets;
}

async function generateWithRetry(
  prompt: ImageLayerPrompt,
  provider: ImageProvider,
  maxRetries: number
): Promise<Pick<GeneratedAsset, "status" | "url" | "mimeType" | "error">> {
  const retryBudget = Math.max(0, Math.floor(maxRetries));
  let lastResult: Pick<GeneratedAsset, "status" | "url" | "mimeType" | "error"> | undefined;

  for (let attempt = 0; attempt <= retryBudget; attempt += 1) {
    try {
      const result = await provider(prompt);
      if (result.status !== "error") return result;
      lastResult = result;
      if (!isTransientImageError(result.error)) return result;
    } catch (error) {
      lastResult = {
        status: "error",
        error: error instanceof Error ? error.message : "图片生成失败"
      };
      if (!isTransientImageError(lastResult.error)) return lastResult;
    }
  }

  return lastResult ?? { status: "error", error: "图片生成失败" };
}

function isTransientImageError(message: string | undefined): boolean {
  return /EOF|timeout|timed out|temporar|429|500|502|503|504|connection|reset|网关|超时|临时/i.test(message ?? "");
}
