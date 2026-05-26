import { DeckSpec } from "../shared/schema";

export function applyTextLayerEdit(deck: DeckSpec, slideId: string, layerId: string, text: string): DeckSpec {
  let changed = false;
  const nextSlides = deck.slides.map((slide) => {
    if (slide.id !== slideId) return slide;
    const nextLayers = slide.layers.map((layer) => {
      if (layer.id !== layerId || layer.kind !== "text") return layer;
      changed = true;
      return {
        ...layer,
        text
      };
    });
    return changed ? { ...slide, title: updateSlideTitle(slide.title, nextLayers), layers: nextLayers } : slide;
  });

  return changed ? { ...deck, slides: nextSlides } : deck;
}

function updateSlideTitle(currentTitle: string, layers: DeckSpec["slides"][number]["layers"]): string {
  const titleLayer = layers.find((layer) => layer.kind === "text" && layer.role === "title");
  return titleLayer?.kind === "text" ? titleLayer.text : currentTitle;
}
