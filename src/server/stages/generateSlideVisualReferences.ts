import {
  SlideVisualPrompt,
  SlideVisualReference,
  SlideVisualReferenceSchema
} from "../../shared/workflowSchema";
import { ImageProvider, defaultImageProvider } from "../services/openaiImage";
import { generateImageAssets, GenerateImageAssetsOptions } from "./generateImageAssets";

export async function generateSlideVisualReferences(
  prompts: SlideVisualPrompt[],
  provider: ImageProvider = defaultImageProvider,
  options: GenerateImageAssetsOptions = {}
): Promise<SlideVisualReference[]> {
  const assets = await generateImageAssets(prompts, provider, options);
  return assets.map((asset) =>
    SlideVisualReferenceSchema.parse({
      ...asset,
      id: `reference_${asset.slideId}`,
      layerId: "visual-reference"
    })
  );
}
