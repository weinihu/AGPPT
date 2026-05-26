import { describe, expect, it } from "vitest";
import { reviewVisual } from "../src/server/stages/reviewVisual";
import { GeneratedAsset, SlideLayerPlan, SlideVisualReference } from "../src/shared/workflowSchema";

describe("visual review stage", () => {
  it("does not flag intentional decorative rules or hidden speaker notes as visual defects", () => {
    const review = reviewVisual([baseLayerPlan()]);

    expect(review.status).toBe("pass");
    expect(review.issues).toHaveLength(0);
  });

  it("still flags genuinely tiny visible content layers", () => {
    const plan = baseLayerPlan();
    plan.layers.push({
      id: "tiny-title",
      name: "Tiny title",
      type: "text",
      x: 0.4,
      y: 0.4,
      w: 0.03,
      h: 0.018,
      zIndex: 12,
      content: "Unreadable",
      editable: true,
      editHint: "Tiny visible text layer"
    });

    const review = reviewVisual([plan]);

    expect(review.status).toBe("warning");
    expect(review.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "visual_tiny_slide_1_tiny-title",
          slideId: "slide_1",
          layerId: "tiny-title"
        })
      ])
    );
  });

  it("flags layers that extend outside the editable slide canvas", () => {
    const plan = baseLayerPlan();
    plan.layers.push({
      id: "wide-image",
      name: "Out of bounds image",
      type: "image",
      x: 0.82,
      y: 0.18,
      w: 0.26,
      h: 0.4,
      zIndex: 5,
      content: "image prompt",
      editable: true,
      editHint: "image asset"
    });

    const review = reviewVisual([plan]);

    expect(review.status).toBe("warning");
    expect(review.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "visual_bounds_slide_1_wide-image",
          slideId: "slide_1",
          layerId: "wide-image"
        })
      ])
    );
  });

  it("flags overlapping editable content layers instead of silently passing layout collisions", () => {
    const plan = baseLayerPlan();
    plan.layers.push(textLayer("title", 0.2, 0.2, 0.35, 0.12, 5));
    plan.layers.push(textLayer("body", 0.28, 0.24, 0.38, 0.18, 6));

    const review = reviewVisual([plan]);

    expect(review.status).toBe("warning");
    expect(review.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "visual_overlap_slide_1_title_body",
          slideId: "slide_1"
        })
      ])
    );
  });

  it("flags image layers whose generated asset failed or is still missing", () => {
    const plan = baseLayerPlan();
    plan.layers.push({
      id: "hero-image",
      name: "Hero image",
      type: "image",
      x: 0.62,
      y: 0.18,
      w: 0.28,
      h: 0.34,
      zIndex: 5,
      content: "hero image prompt",
      editable: true,
      editHint: "AI image asset"
    });
    const assets: GeneratedAsset[] = [
      {
        id: "asset_hero",
        slideId: "slide_1",
        layerId: "hero-image",
        status: "error",
        error: "timeout"
      }
    ];

    const review = reviewVisual({ layerPlans: [plan], generatedAssets: assets });

    expect(review.status).toBe("fail");
    expect(review.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "visual_asset_slide_1_hero-image",
          severity: "error",
          slideId: "slide_1",
          layerId: "hero-image"
        })
      ])
    );
  });

  it("accepts direct source-document image layers without requiring image2 asset status", () => {
    const plan = baseLayerPlan();
    plan.layers.push({
      id: "source-figure-source_image_1",
      name: "Original document figure",
      type: "image",
      x: 0.62,
      y: 0.18,
      w: 0.28,
      h: 0.34,
      zIndex: 5,
      content: "data:image/png;base64,SOURCE_DOCUMENT_FIGURE",
      editable: true,
      editHint: "Original uploaded document figure"
    });

    const review = reviewVisual({ layerPlans: [plan], generatedAssets: [] });

    expect(review.status).toBe("pass");
    expect(review.issues).toEqual([]);
  });

  it("flags final image layers that reuse a full-slide visual reference image", () => {
    const plan = baseLayerPlan();
    plan.layers.push({
      id: "visual",
      name: "Image asset",
      type: "image",
      x: 0.62,
      y: 0.18,
      w: 0.28,
      h: 0.34,
      zIndex: 5,
      content: "local supporting illustration",
      editable: true,
      editHint: "独立局部图片素材，不是整页视觉参考图"
    });
    const references: SlideVisualReference[] = [
      {
        id: "reference_slide_1",
        slideId: "slide_1",
        layerId: "visual-reference",
        status: "generated",
        url: "data:image/png;base64,REFERENCE",
        mimeType: "image/png"
      }
    ];
    const assets: GeneratedAsset[] = [
      {
        id: "asset_visual",
        slideId: "slide_1",
        layerId: "visual",
        status: "generated",
        url: "data:image/png;base64,REFERENCE",
        mimeType: "image/png"
      }
    ];

    const review = reviewVisual({ layerPlans: [plan], generatedAssets: assets, slideVisualReferences: references });

    expect(review.status).toBe("fail");
    expect(review.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "visual_full_reference_slide_1_visual",
          severity: "error",
          slideId: "slide_1",
          layerId: "visual"
        })
      ])
    );
  });
});

function textLayer(id: string, x: number, y: number, w: number, h: number, zIndex: number): SlideLayerPlan["layers"][number] {
  return {
    id,
    name: id,
    type: "text",
    x,
    y,
    w,
    h,
    zIndex,
    content: "Editable text layer",
    editable: true,
    editHint: "Editable text"
  };
}

function baseLayerPlan(): SlideLayerPlan {
  return {
    slideId: "slide_1",
    title: "AGCPPT",
    backgroundColor: "#F7F8FA",
    layers: [
      {
        id: "background",
        name: "Background",
        type: "shape",
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        zIndex: 0,
        content: "#F7F8FA",
        editable: true,
        editHint: "Background"
      },
      {
        id: "accent",
        name: "Accent rule",
        type: "shape",
        x: 0.1,
        y: 0.15,
        w: 0.012,
        h: 0.68,
        zIndex: 2,
        content: "#E07A4F",
        editable: true,
        editHint: "Decorative rule"
      },
      {
        id: "caption-rule",
        name: "Caption separator",
        type: "shape",
        x: 0.72,
        y: 0.67,
        w: 0.2,
        h: 0.012,
        zIndex: 8,
        content: "#E07A4F",
        editable: true,
        editHint: "Decorative separator"
      },
      {
        id: "speaker-note",
        name: "Speaker note",
        type: "note",
        x: 0.02,
        y: 0.02,
        w: 0.01,
        h: 0.01,
        zIndex: 11,
        content: "Hidden note.",
        editable: false,
        editHint: "Speaker notes"
      }
    ]
  };
}
