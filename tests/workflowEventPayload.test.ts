import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp, createWorkflowEventPayloadForClient, createWorkflowRunPayloadForClient } from "../src/server/app";
import { saveWorkflowRun } from "../src/server/workflow/store";
import { DeckSpecSchema } from "../src/shared/schema";
import { createInitialWorkflowRun, type WorkflowEvent } from "../src/shared/workflowSchema";

describe("workflow event payloads", () => {
  it("keeps streaming progress lightweight and exposes final deck images through routes", () => {
    const dataUrl = `data:image/png;base64,${"a".repeat(1200)}`;
    const run = createInitialWorkflowRun({
      inputName: "brief.md",
      slideCount: 1,
      style: "product"
    });
    run.artifacts.slideVisualReferences = [
      {
        id: "reference_slide_1",
        slideId: "slide_1",
        layerId: "visual-reference",
        status: "generated",
        url: dataUrl,
        mimeType: "image/png"
      }
    ];
    run.artifacts.generatedAssets = [
      {
        id: "asset_slide_1_visual",
        slideId: "slide_1",
        layerId: "visual",
        status: "generated",
        url: dataUrl,
        mimeType: "image/png"
      }
    ];
    run.artifacts.deckSpec = createDeck(dataUrl);
    run.artifacts.slidePageBlueprints = [createBlueprint(dataUrl)];
    run.artifacts.slideLayerPlans = [createLayerPlan(dataUrl)];

    const progressPayload = createWorkflowEventPayloadForClient({
      type: "artifact.updated",
      runId: run.id,
      stageId: "generate-slide-visual-references",
      artifactKey: "slideVisualReferences",
      message: "slide_1 generated",
      run
    } satisfies WorkflowEvent);

    expect(JSON.stringify(progressPayload)).not.toContain(dataUrl);
    expect(JSON.stringify(progressPayload.run?.artifacts.slidePageBlueprints)).not.toContain("data:image");
    expect(JSON.stringify(progressPayload.run?.artifacts.slideLayerPlans)).not.toContain("data:image");

    const finalPayload = createWorkflowEventPayloadForClient({
      type: "workflow.completed",
      runId: run.id,
      message: "done",
      run
    } satisfies WorkflowEvent);

    expect(finalPayload.run?.artifacts.deckSpec?.slides[0]?.layers[0]?.kind).toBe("image");
    expect(JSON.stringify(finalPayload.run?.artifacts.deckSpec)).not.toContain(dataUrl);
    expect(JSON.stringify(finalPayload.run?.artifacts.deckSpec)).toContain("/api/workflows/");
    expect(JSON.stringify(finalPayload.run?.artifacts.deckSpec)).toContain("/page-image");
    expect(JSON.stringify(finalPayload.run?.artifacts.slideVisualReferences)).not.toContain(dataUrl);
  });

  it("returns one compact run payload for non-stream API responses without duplicate image artifacts", () => {
    const dataUrl = `data:image/png;base64,${"b".repeat(1200)}`;
    const run = createInitialWorkflowRun({
      inputName: "brief.md",
      slideCount: 1,
      style: "product"
    });
    run.artifacts.slideVisualReferences = [
      {
        id: "reference_slide_1",
        slideId: "slide_1",
        layerId: "visual-reference",
        status: "generated",
        url: dataUrl
      }
    ];
    run.artifacts.deckSpec = createDeck(dataUrl);
    run.artifacts.slidePageBlueprints = [createBlueprint(dataUrl)];
    run.artifacts.slideLayerPlans = [createLayerPlan(dataUrl)];

    const payload = createWorkflowRunPayloadForClient(run, { includeDeckImages: true });

    expect(JSON.stringify(payload.artifacts.deckSpec)).not.toContain(dataUrl);
    expect(JSON.stringify(payload.artifacts.deckSpec)).toContain("/page-image");
    expect(JSON.stringify(payload.artifacts.slideVisualReferences)).not.toContain(dataUrl);
    expect(JSON.stringify(payload.artifacts.slidePageBlueprints)).not.toContain("data:image");
    expect(JSON.stringify(payload.artifacts.slideLayerPlans)).not.toContain("data:image");
  });

  it("serves stored slide page images from the lightweight image route", async () => {
    const dataUrl = `data:image/png;base64,${Buffer.from("fake-png").toString("base64")}`;
    const run = createInitialWorkflowRun({
      inputName: "brief.md",
      slideCount: 1,
      style: "product"
    });
    run.artifacts.deckSpec = createDeck(dataUrl);
    saveWorkflowRun(run);

    const response = await request(createApp()).get(`/api/workflows/${run.id}/slides/slide_1/page-image`);

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("image/png");
    expect(response.body.toString()).toBe("fake-png");
  });
});

function createDeck(assetUrl: string) {
  return DeckSpecSchema.parse({
    id: "deck_test",
    title: "Test Deck",
    sourceSummary: "A test deck",
    audience: "测试用户",
    style: "product",
    language: "zh",
    outline: ["Slide 1"],
    theme: {
      name: "Modern",
      background: "#f8fafc",
      surface: "#ffffff",
      primary: "#2563eb",
      accent: "#14b8a6",
      text: "#0f172a",
      mutedText: "#64748b"
    },
    slides: [
      {
        id: "slide_1",
        title: "Slide 1",
        purpose: "Test",
        layout: "cover",
        backgroundColor: "#f8fafc",
        visualPrompt: "Create one complete clean slide page.",
        speakerNotes: "Notes",
        layerGroups: [
          {
            id: "group",
            name: "Main",
            purpose: "Preview",
            layerIds: ["visual"]
          }
        ],
        layers: [
          {
            id: "visual",
            name: "Full slide visual",
            kind: "image",
            order: 0,
            x: 0,
            y: 0,
            w: 1,
            h: 1,
            layerPrompt: "Full page image2 slide visual.",
            prompt: "Create one complete 16:9 presentation slide image.",
            negativePrompt: "no watermark",
            alt: "Full slide",
            assetUrl,
            assetStatus: "generated",
            fit: "cover",
            opacity: 1
          }
        ]
      }
    ],
    workflow: {
      orchestrator: "test",
      stages: [
        {
          id: "stage",
          name: "Stage",
          owner: "agent",
          status: "complete",
          output: "done"
        }
      ],
      agents: [
        {
          role: "agent",
          responsibility: "test",
          scope: "test"
        }
      ],
      slideReviews: []
    },
    reviewChecklist: []
  });
}

function createBlueprint(content: string) {
  return {
    id: "page_blueprint_slide_1",
    slideId: "slide_1",
    title: "Slide 1",
    sourceImageId: "reference_slide_1",
    sourceImageStatus: "generated" as const,
    decompositionMode: "image-guided" as const,
    layoutIntent: "full-page visual",
    regions: [
      {
        id: "page-visual",
        name: "Complete image2 slide page",
        type: "image" as const,
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        zIndex: 0,
        content,
        editable: true,
        editHint: "complete page",
        visualRole: "page image",
        confidence: 0.98
      }
    ],
    warnings: []
  };
}

function createLayerPlan(content: string) {
  return {
    slideId: "slide_1",
    title: "Slide 1",
    backgroundColor: "#f8fafc",
    layers: [
      {
        id: "page-visual",
        name: "Complete image2 slide page",
        type: "image" as const,
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        zIndex: 0,
        content,
        editable: true,
        editHint: "complete page"
      }
    ]
  };
}
