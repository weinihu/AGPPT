import { GeneratedAsset, GeneratedAssetSchema, ImageLayerPrompt } from "../../shared/workflowSchema";
import { defaultImageProvider, ImageProvider } from "../services/openaiImage";

export async function retryImageAsset(input: {
  prompts: ImageLayerPrompt[];
  assets: GeneratedAsset[];
  slideId: string;
  layerId: string;
  provider?: ImageProvider;
}): Promise<GeneratedAsset[]> {
  const prompt = input.prompts.find((item) => item.slideId === input.slideId && item.layerId === input.layerId);
  if (!prompt) {
    throw new Error(`找不到可重试的图片提示词：${input.slideId}/${input.layerId}`);
  }

  const provider = input.provider ?? defaultImageProvider;
  const result = await provider(prompt);
  const nextAsset = GeneratedAssetSchema.parse({
    id: `asset_${prompt.slideId}_${prompt.layerId}`,
    slideId: prompt.slideId,
    layerId: prompt.layerId,
    status: result.status,
    url: result.url,
    mimeType: result.mimeType,
    error: result.error
  });

  const replaced = input.assets.map((asset) =>
    asset.slideId === input.slideId && asset.layerId === input.layerId ? nextAsset : asset
  );
  if (replaced.some((asset) => asset.id === nextAsset.id)) {
    return replaced;
  }
  return [...replaced, nextAsset];
}
