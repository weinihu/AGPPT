import { describe, expect, it } from "vitest";
import { createImagePrompts } from "../src/server/stages/createImagePrompts";
import type { DesignSystem, SlideLayerPlan } from "../src/shared/workflowSchema";

describe("image prompt creation for source figures", () => {
  it("does not ask image2 to redraw original uploaded document figures", () => {
    const prompts = createImagePrompts(
      [
        {
          slideId: "slide_1",
          title: "RocketKV source evidence",
          backgroundColor: "#FFFFFF",
          layers: [
            {
              id: "page-visual",
              name: "Complete page",
              type: "image",
              x: 0,
              y: 0,
              w: 1,
              h: 1,
              zIndex: 0,
              content: "data:image/png;base64,PAGE",
              editable: true,
              visible: true,
              editHint: "complete image2 page"
            },
            {
              id: "source-figure-source_image_1",
              name: "Original document figure",
              type: "image",
              x: 0.65,
              y: 0.2,
              w: 0.25,
              h: 0.32,
              zIndex: 1,
              content: "data:image/png;base64,ORIGINAL",
              editable: true,
              visible: true,
              editHint: "original uploaded document figure"
            }
          ]
        } satisfies SlideLayerPlan
      ],
      designSystem()
    );

    expect(prompts).toEqual([]);
  });
});

function designSystem(): DesignSystem {
  return {
    name: "Research Brief",
    fontFamily: "Microsoft YaHei",
    titleSize: 30,
    bodySize: 14,
    colors: {
      background: "#FFFFFF",
      surface: "#FFFFFF",
      primary: "#17324D",
      accent: "#16C7B7",
      text: "#101824",
      muted: "#697586"
    },
    spacingRule: "Use a clean grid.",
    shapeStyle: "Restrained technical report.",
    imageStyle: "Readable research illustration."
  };
}
