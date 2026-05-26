import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { buildDeckSpec, composePptx } from "../src/server/stages/composePptx";
import { DeckOutline, DesignSystem, SlideLayerPlan, SlideVisualReference } from "../src/shared/workflowSchema";

describe("compose PPTX layer prompt normalization", () => {
  it("does not let a too-short GPT edit hint break deck composition", () => {
    const deck = buildDeckSpec({
      outline: outline(),
      designSystem: designSystem(),
      layerPlans: [
        {
          slideId: "slide_1",
          title: "Quality gate",
          backgroundColor: "#F7F8FA",
          layers: [
            layer("title", "text", "Quality gate", "短"),
            layer("visual", "image", "local visual", "图")
          ]
        }
      ],
      imagePrompts: [],
      generatedAssets: [],
      style: "product"
    });

    expect(deck.slides[0].layers.every((item) => item.layerPrompt.length >= 8)).toBe(true);
  });

  it("binds generated full-page image2 references into page-visual PPT image layers", () => {
    const deck = buildDeckSpec({
      outline: outline(),
      designSystem: designSystem(),
      layerPlans: [
        {
          slideId: "slide_1",
          title: "Quality gate",
          backgroundColor: "#F7F8FA",
          layers: [
            layer("page-visual", "image", "full-page image2 visual reference", "full-page image2 page inserted into the PPT as a replaceable image layer"),
            layer("title", "text", "Quality gate", "editable native title")
          ]
        }
      ],
      imagePrompts: [],
      generatedAssets: [],
      slideVisualReferences: [visualReference()],
      style: "product"
    });

    const imageLayer = deck.slides[0].layers.find((item) => item.kind === "image");

    expect(imageLayer).toMatchObject({
      kind: "image",
      id: "slide_1_page-visual",
      assetUrl: "data:image/png;base64,AA",
      assetStatus: "generated",
      fit: "contain"
    });
  });

  it("normalizes page-visual image2 pages to 1920x1080 before PPTX composition", async () => {
    const sourceImage = await sharp({
      create: {
        width: 2048,
        height: 1152,
        channels: 4,
        background: "#ffffff"
      }
    })
      .png()
      .toBuffer();
    const result = await composePptx({
      outline: outline(),
      designSystem: designSystem(),
      layerPlans: [
        {
          slideId: "slide_1",
          title: "Quality gate",
          backgroundColor: "#F7F8FA",
          layers: [
            layer("page-visual", "image", "full-page image2 visual reference", "full-page image2 page inserted into the PPT as a replaceable image layer")
          ]
        }
      ],
      imagePrompts: [],
      generatedAssets: [],
      slideVisualReferences: [visualReference(`data:image/png;base64,${sourceImage.toString("base64")}`)],
      style: "product"
    });

    const imageLayer = result.deckSpec.slides[0].layers.find((item) => item.kind === "image");
    const imageBuffer = Buffer.from(imageLayer!.assetUrl!.split(",", 2)[1], "base64");

    expect(imageBuffer.readUInt32BE(16)).toBe(1920);
    expect(imageBuffer.readUInt32BE(20)).toBe(1080);
  });
});

function layer(id: string, type: SlideLayerPlan["layers"][number]["type"], content: string, editHint: string): SlideLayerPlan["layers"][number] {
  return {
    id,
    name: id,
    type,
    x: id === "title" ? 0.1 : 0.62,
    y: id === "title" ? 0.15 : 0.2,
    w: id === "title" ? 0.5 : 0.24,
    h: id === "title" ? 0.12 : 0.24,
    zIndex: id === "title" ? 1 : 2,
    content,
    editable: true,
    editHint
  };
}

function outline(): DeckOutline {
  return {
    title: "AGCPPT",
    thesis: "Generate editable PPTX.",
    audience: "Business users",
    slides: [
      {
        slideId: "slide_1",
        section: "Intro",
        title: "Quality gate",
        purpose: "Explain quality",
        relationToPrevious: "First slide"
      }
    ]
  };
}

function designSystem(): DesignSystem {
  return {
    name: "Composable Product",
    fontFamily: "Microsoft YaHei",
    titleSize: 28,
    bodySize: 14,
    colors: {
      background: "#F7F8FA",
      surface: "#FFFFFF",
      primary: "#123A4A",
      accent: "#12BFA5",
      text: "#17212B",
      muted: "#657381"
    },
    spacingRule: "Use generous margins.",
    shapeStyle: "Small-radius cards.",
    imageStyle: "Clean product illustration."
  };
}

function visualReference(url = "data:image/png;base64,AA"): SlideVisualReference {
  return {
    id: "reference_slide_1",
    slideId: "slide_1",
    layerId: "visual-reference",
    status: "generated",
    url,
    mimeType: "image/png"
  };
}
