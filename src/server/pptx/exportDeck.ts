import pptxgenModule from "pptxgenjs";
import { ChartLayer, DeckSpec, Layer, ShapeLayer } from "../../shared/schema";

const SLIDE_W = 13.333;
const SLIDE_H = 7.5;
const PptxGenJS = (
  (pptxgenModule as unknown as { default?: typeof pptxgenModule }).default ?? pptxgenModule
) as typeof pptxgenModule;

export async function exportDeckToPptxBuffer(deck: DeckSpec): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "AutomaticGeneratePPT";
  pptx.subject = deck.sourceSummary;
  pptx.title = deck.title;
  pptx.company = "Generated with OpenAI-assisted layered planning";
  pptx.theme = {
    headFontFace: "Microsoft YaHei",
    bodyFontFace: "Microsoft YaHei"
  };

  for (const slideSpec of deck.slides) {
    const slide = pptx.addSlide();
    slide.background = { color: stripHash(slideSpec.backgroundColor) };

    for (const layer of slideSpec.layers.sort((a, b) => a.order - b.order)) {
      addLayer(slide, layer, deck);
    }

    if (slideSpec.speakerNotes) {
      slide.addNotes(slideSpec.speakerNotes);
    }
  }

  const data = await pptx.write({ outputType: "nodebuffer" });
  return Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
}

function addLayer(slide: pptxgenModule.Slide, layer: Layer, deck: DeckSpec): void {
  const box = toInches(layer);
  if (layer.kind === "shape") {
    slide.addShape(toPptShape(layer), {
      ...box,
      fill: layer.fill ? { color: stripHash(layer.fill), transparency: transparency(layer.opacity) } : { transparency: 100 },
      line: layer.stroke ? { color: stripHash(layer.stroke), transparency: transparency(layer.opacity) } : { transparency: 100 }
    });
    return;
  }

  if (layer.kind === "text") {
    slide.addText(layer.text, {
      ...box,
      margin: 0.04,
      color: stripHash(layer.color),
      fontFace: layer.fontFace,
      fontSize: layer.fontSize,
      bold: layer.bold,
      align: layer.align,
      valign: toPptValign(layer.valign),
      transparency: transparency(layer.opacity),
      breakLine: false,
      fit: "shrink"
    });
    return;
  }

  if (layer.kind === "chart") {
    slide.addChart(toPptChartType(layer), toPptChartData(layer), {
      ...box,
      showTitle: Boolean(layer.title),
      title: layer.title,
      showLegend: false,
      showValue: false,
      catAxisLabelFontFace: "Microsoft YaHei",
      catAxisLabelFontSize: 7,
      valAxisLabelFontFace: "Microsoft YaHei",
      valAxisLabelFontSize: 7,
      valAxisMajorUnit: 20,
      chartColors: [stripHash(deck.theme.primary), stripHash(deck.theme.accent)]
    });
    return;
  }

  if (layer.assetUrl) {
    slide.addImage({
      ...toPptImageSource(layer.assetUrl),
      ...box,
      transparency: transparency(layer.opacity)
    });
    return;
  }

  slide.addShape("roundRect" as pptxgenModule.ShapeType, {
    ...box,
    rectRadius: 0.08,
    fill: { color: stripHash(deck.theme.surface), transparency: 3 },
    line: { color: stripHash(deck.theme.accent), transparency: 12 }
  });
  slide.addText(`素材提示词\n${layer.prompt}`, {
    x: box.x + 0.18,
    y: box.y + 0.18,
    w: Math.max(0.1, box.w - 0.36),
    h: Math.max(0.1, box.h - 0.36),
    fontFace: "Microsoft YaHei",
    fontSize: 8,
    color: stripHash(deck.theme.mutedText),
    fit: "shrink",
    margin: 0.04,
    valign: "middle"
  });
}

function toPptChartType(layer: ChartLayer): pptxgenModule.CHART_NAME {
  return layer.chartType as pptxgenModule.CHART_NAME;
}

function toPptChartData(layer: ChartLayer) {
  return layer.series.map((series) => ({
    name: series.name,
    labels: layer.categories,
    values: series.values.slice(0, layer.categories.length)
  }));
}

function toPptShape(layer: ShapeLayer): pptxgenModule.ShapeType {
  if (layer.shape === "ellipse") return "ellipse" as pptxgenModule.ShapeType;
  if (layer.shape === "line") return "line" as pptxgenModule.ShapeType;
  if (layer.shape === "roundRect") return "roundRect" as pptxgenModule.ShapeType;
  return "rect" as pptxgenModule.ShapeType;
}

function toInches(layer: Pick<Layer, "x" | "y" | "w" | "h">) {
  return {
    x: layer.x * SLIDE_W,
    y: layer.y * SLIDE_H,
    w: layer.w * SLIDE_W,
    h: layer.h * SLIDE_H
  };
}

function toPptImageSource(assetUrl: string): { data: string } | { path: string } {
  if (assetUrl.startsWith("data:image/")) {
    return { data: assetUrl };
  }
  return { path: assetUrl };
}

function stripHash(color: string): string {
  return color.replace("#", "");
}

function transparency(opacity = 1): number {
  return Math.round((1 - opacity) * 100);
}

function toPptValign(valign: "top" | "mid" | "bottom"): "top" | "middle" | "bottom" {
  return valign === "mid" ? "middle" : valign;
}
