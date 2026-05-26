# AGCPPT Core Workflow Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a reliable document-to-editable-PPTX workflow that can generate a presentation suitable for public reporting.

**Architecture:** The orchestrator remains the single controller. Each stage emits structured JSON artifacts and visible status. The core path is `SourceDocument -> ContentChunks -> ContentBrief -> ResearchPack -> DeckOutline -> SlideStoryboard -> SlideContentPrompt -> SlideContent -> DesignSystem -> SlideVisualPrompt -> SlideVisualReference(image2) -> SlideLayerPlan(GPT-5.5 vision) -> ImageLayerPrompt -> GeneratedAsset(image2) -> DeckSpec -> PPTX -> Reviews -> RepairPatch -> ExportResult`.

**Tech Stack:** TypeScript, Express, React, OpenAI-compatible `/v1` gateway, `gpt-5.5`, `gpt-5.4-mini`, `gpt-image-2`, `pptxgenjs`, Vitest, in-app browser validation.

---

### Task 1: Workflow Contract Lock

**Files:**
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/shared/workflowSchema.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/workflow/orchestrator.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/workflowSchemaV1.test.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/workflowOrchestrator.test.ts`

- [ ] Add/verify `SlideContentPrompt` as a required workflow artifact.
- [ ] Assert every run exposes all core artifacts in order, including skipped/error image states.
- [ ] Run: `npm.cmd test -- tests/workflowSchemaV1.test.ts tests/workflowOrchestrator.test.ts`
- [ ] Acceptance: no stage can silently skip, fake-pass, or hide missing artifacts.

### Task 2: OpenAI Gateway Reliability

**Files:**
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/openai/config.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/services/openaiSlideContent.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/services/openaiLayerPlanner.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/services/openaiImage.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/openaiConfig.test.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/openaiImage.test.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/openaiLayerPlanner.test.ts`

- [ ] Ensure current URL is `http://127.0.0.1:8317/v1`.
- [ ] Enforce model roles: content/search/light tasks use `gpt-5.4-mini`; quality/vision planning uses `gpt-5.5`; image uses `gpt-image-2`.
- [ ] Add visible timeout/error messages with base URL, model, stage, and retry count.
- [ ] Run: `npm.cmd test -- tests/openaiConfig.test.ts tests/openaiImage.test.ts tests/openaiLayerPlanner.test.ts`
- [ ] Acceptance: failed OpenAI calls produce explicit warning/error artifacts, never “completed”.

### Task 3: Per-Slide Report Content Prompts

**Files:**
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/createSlideContentPrompts.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/generateSlideContent.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/services/openaiSlideContent.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/slideContentPrompts.test.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/openaiSlideContent.test.ts`

- [ ] For each slide, generate a report-content prompt with `slideId`, `pageGoal`, `reportPrompt`, `sourceChunkIds`, `citationIds`, and constraints.
- [ ] Use this prompt as the primary input for GPT slide copy.
- [ ] Run: `npm.cmd test -- tests/slideContentPrompts.test.ts tests/openaiSlideContent.test.ts`
- [ ] Acceptance: each `SlideContent` is traceable back to its content prompt and citations.

### Task 4: image2 Full-Slide Visual References

**Files:**
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/createSlideVisualPrompts.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/generateSlideVisualReferences.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/reviewVisualReferences.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/slideVisualReferences.test.ts`

- [ ] Build one full-slide visual prompt per slide from `SlideContentPrompt + SlideContent + Storyboard + DesignSystem`.
- [ ] Send those prompts to image2 as reference images only.
- [ ] Store generated/error/skipped status per `slideId`.
- [ ] Run: `npm.cmd test -- tests/slideVisualReferences.test.ts`
- [ ] Acceptance: full-slide references are never inserted as final PPT pages.

### Task 5: GPT-5.5 Reference-to-Layers Planner

**Files:**
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/services/openaiLayerPlanner.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/planSlideLayers.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/openaiLayerPlanner.test.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/workflowOrchestrator.test.ts`

- [ ] Feed GPT-5.5 the slide content, storyboard, design system, and image2 visual reference.
- [ ] Validate output strictly as per-slide editable `SlideLayerPlan[]`.
- [ ] Reject or repair layer plans that use a full-slide screenshot as a final layer.
- [ ] Run: `npm.cmd test -- tests/openaiLayerPlanner.test.ts tests/workflowOrchestrator.test.ts`
- [ ] Acceptance: final layer plans contain editable text/shape/chart/image/footer/note layers.

### Task 6: Local Image Assets

**Files:**
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/createImagePrompts.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/generateImageAssets.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/retryImageAsset.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/generateImageAssets.test.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/retryImageAsset.test.ts`

- [ ] Generate prompts only for `image` layer types.
- [ ] Bind every prompt/asset to `slideId + layerId`.
- [ ] Show `pending/generating/generated/error/skipped`.
- [ ] Run: `npm.cmd test -- tests/generateImageAssets.test.ts tests/retryImageAsset.test.ts`
- [ ] Acceptance: no prompt-only placeholder is displayed as a generated image.

### Task 7: Editable PPTX Export Fidelity

**Files:**
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/composePptx.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/pptx/exportDeck.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/pptx.test.ts`

- [ ] Confirm text, shapes, charts, and images export as separate PPTX objects.
- [ ] Confirm speaker notes are written.
- [ ] Add PPTX ZIP/XML checks for editable text, charts, images, and notes.
- [ ] Run: `npm.cmd test -- tests/pptx.test.ts`
- [ ] Acceptance: PowerPoint/WPS can edit title/body/shape/chart/image layers separately.

### Task 8: Review and Local Repair Loop

**Files:**
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/reviewLogic.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/reviewVisual.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/server/stages/repairIssues.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/reviewVisual.test.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/repairIssues.test.ts`

- [ ] Logic review must detect contradiction, duplication, missing citations, wrong page order, and title/body mismatch.
- [ ] Visual review must detect overflow, overlap, crowding, contrast, bad image status, and full-slide screenshot misuse.
- [ ] Repair only affected slide/layer and rerun reviews on those pages.
- [ ] Run: `npm.cmd test -- tests/reviewVisual.test.ts tests/repairIssues.test.ts`
- [ ] Acceptance: no default all-pass review; issues include concrete `slideId/layerId`.

### Task 9: Workspace Feedback and Download Gate

**Files:**
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/client/workflowView.ts`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/client/views/WorkspacePage.tsx`
- Modify: `C:/Users/admin/Desktop/AutomaticGeneratePPT/src/client/components/*`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/clientWorkflowView.test.ts`
- Test: `C:/Users/admin/Desktop/AutomaticGeneratePPT/tests/workspaceLayout.test.ts`

- [ ] Show current stage, agent, artifact summary, slide preview, layer list, image status, review issues, repair records, and PPTX status.
- [ ] Keep preview embedded in the workspace, not blocking surrounding content.
- [ ] Disable download until `ExportResult.status === "ready"`.
- [ ] Run: `npm.cmd test -- tests/clientWorkflowView.test.ts tests/workspaceLayout.test.ts`
- [ ] Acceptance: users can see exactly what was generated and why a step failed.

### Task 10: End-to-End Public-Report Acceptance

**Files:**
- No source files by default.
- Test/Verify: browser plus generated PPTX artifact.

- [ ] Run full suite: `npm.cmd test`.
- [ ] Run build: `npm.cmd run build`.
- [ ] Restart app on `127.0.0.1:3001`.
- [ ] Browser verify `/` and `/workspace` open.
- [ ] Browser run fast workflow with images disabled; confirm `SlideContentPrompt`, `SlideVisualPrompt`, `DeckSpec`, reviews, repairs, and download.
- [ ] Browser run real image workflow with 1-2 slides and image generation enabled; confirm image2 visual reference status and layer planner status.
- [ ] Download PPTX and inspect it in PowerPoint/WPS.
- [ ] Acceptance: final deck is editable, visually coherent, has no mojibake, no full-slide baked image, and is acceptable for public reporting.
