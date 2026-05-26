import { describe, expect, it } from "vitest";
import { resolveWorkspaceRenderMode } from "../src/client/workspaceRenderState";

describe("workspace render state", () => {
  it("renders an interrupted state instead of a blank page when a workflow exists without a deck", () => {
    expect(
      resolveWorkspaceRenderMode({
        deck: null,
        loading: false,
        workflowRun: { id: "run_1" }
      })
    ).toBe("interrupted");
  });

  it("keeps the normal workspace states distinct", () => {
    expect(resolveWorkspaceRenderMode({ deck: null, loading: false, workflowRun: null })).toBe("idle");
    expect(resolveWorkspaceRenderMode({ deck: null, loading: true, workflowRun: null })).toBe("loading-starting");
    expect(resolveWorkspaceRenderMode({ deck: null, loading: true, workflowRun: { id: "run_1" } })).toBe("loading-live");
    expect(resolveWorkspaceRenderMode({ deck: { slides: [] }, loading: false, workflowRun: null })).toBe("result");
  });
});
