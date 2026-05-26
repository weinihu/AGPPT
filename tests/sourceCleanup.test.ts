import { describe, expect, it } from "vitest";
import { parseSource } from "../src/server/stages/parseSource";

describe("source document cleanup", () => {
  it("removes repeated PDF page markers before chunking and outlining", () => {
    const source = parseSource({
      fileName: "rocketkv.pdf",
      kind: "pdf",
      text: [
        "RocketKV",
        "-- 1 of 35 --",
        "RocketKV introduces a training-free two-stage KV compression method.",
        "",
        "-- 2 of 35 --",
        "The first stage permanently evicts low-value historical tokens.",
        "",
        "Page 3 of 35",
        "The second stage applies dynamic sparse attention."
      ].join("\n")
    });

    expect(source.text).not.toContain("-- 1 of 35 --");
    expect(source.text).not.toContain("-- 2 of 35 --");
    expect(source.text).not.toContain("Page 3 of 35");
    expect(source.summary).not.toContain("-- 1 of 35 --");
    expect(source.text).toContain("training-free two-stage KV compression");
  });

  it("removes repeated PDF running title lines even when they include a colon", () => {
    const source = parseSource({
      fileName: "rocketkv.pdf",
      kind: "pdf",
      text: [
        "RocketKV: Accelerating Long-Context LLM Inference via",
        "Two-Stage KV Cache Compression",
        "Abstract content about KV cache.",
        "",
        "RocketKV: Accelerating Long-Context LLM Inference via",
        "Two-Stage KV Cache Compression",
        "Figure content about sparse attention.",
        "",
        "RocketKV: Accelerating Long-Context LLM Inference via",
        "Two-Stage KV Cache Compression",
        "Experiment content about speedup."
      ].join("\n")
    });

    expect(source.text).not.toContain("RocketKV: Accelerating Long-Context LLM Inference via");
    expect(source.text).not.toContain("Two-Stage KV Cache Compression");
    expect(source.text).toContain("Abstract content about KV cache.");
    expect(source.text).toContain("Experiment content about speedup.");
  });

  it("removes repeated long paper title headers collapsed onto one line", () => {
    const title = "RocketKV: Accelerating Long-Context LLM Inference via Two-Stage KV Cache Compression";
    const source = parseSource({
      fileName: "rocketkv.pdf",
      kind: "pdf",
      text: [
        title,
        "Abstract content about KV cache.",
        "",
        title,
        "Figure content about sparse attention.",
        "",
        title,
        "Experiment content about speedup."
      ].join("\n")
    });

    expect(source.text).not.toContain(title);
    expect(source.text).toContain("Figure content about sparse attention.");
  });
});
