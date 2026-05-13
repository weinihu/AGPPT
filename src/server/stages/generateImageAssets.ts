import { GeneratedAsset, GeneratedAssetSchema, ImageLayerPrompt } from "../../shared/workflowSchema";
import { defaultImageProvider, ImageProvider } from "../services/openaiImage";

export async function generateImageAssets(
  prompts: ImageLayerPrompt[],
  provider: ImageProvider = defaultImageProvider
): Promise<GeneratedAsset[]> {
  const assets: GeneratedAsset[] = [];
  for (const prompt of prompts) {
    const result = await provider(prompt);
    assets.push(
      GeneratedAssetSchema.parse({
        id: `asset_${prompt.slideId}_${prompt.layerId}`,
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        status: result.status,
        url: result.url,
        mimeType: result.mimeType,
        error: result.error
      })
    );
  }
  return assets;
}
