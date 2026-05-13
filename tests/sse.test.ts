import { describe, expect, it } from "vitest";
import { createSseDecoder } from "../src/client/sse";

describe("SSE decoder", () => {
  it("parses events split across chunks", () => {
    const events: Array<{ event: string; data: unknown }> = [];
    const decoder = createSseDecoder((event) => events.push(event));

    decoder.push('event: status\ndata: {"message":"draft');
    decoder.push(' ready"}\n\nevent: deck\ndata: {"mode":"draft"}\n\n');

    expect(events).toEqual([
      { event: "status", data: { message: "draft ready" } },
      { event: "deck", data: { mode: "draft" } }
    ]);
  });

  it("flushes a final event without a trailing blank line", () => {
    const events: Array<{ event: string; data: unknown }> = [];
    const decoder = createSseDecoder((event) => events.push(event));

    decoder.push('event: done\ndata: {"ok":true}');
    decoder.flush();

    expect(events).toEqual([{ event: "done", data: { ok: true } }]);
  });
});
