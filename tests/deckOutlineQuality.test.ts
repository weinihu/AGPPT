import { describe, expect, it } from "vitest";
import { createDeckOutline } from "../src/server/stages/createDeckOutline";
import type { ContentBrief, ContentChunk, ResearchPack } from "../src/shared/workflowSchema";

describe("deck outline quality", () => {
  it("does not repeat the paper title for every slide when PDF chunks carry running headers", () => {
    const outline = createDeckOutline({
      brief: {
        topic: "RocketKV",
        audience: "technical reviewers",
        coreClaims: ["RocketKV reduces KV cache pressure for long-context inference."],
        informationHierarchy: ["problem", "method", "evaluation"],
        keyTakeaways: ["two-stage compression", "training-free deployment", "dynamic sparse attention"]
      } satisfies ContentBrief,
      chunks: [
        chunk(1, "RocketKV", "Long-context inference makes KV Cache grow linearly with input length and slows decoding."),
        chunk(2, "RocketKV", "RocketKV proposes a training-free two-stage KV compression framework."),
        chunk(3, "RocketKV", "The first stage permanently evicts low-value historical tokens."),
        chunk(4, "RocketKV", "The second stage applies dynamic sparse attention to preserve important context."),
        chunk(5, "RocketKV", "Experiments show lower memory pressure while preserving answer quality.")
      ],
      researchPack: researchPack(),
      slideCount: 5
    });

    const titles = outline.slides.map((slide) => slide.title);

    expect(new Set(titles).size).toBeGreaterThan(3);
    expect(titles[0]).toContain("RocketKV");
    expect(titles.filter((title) => title === "RocketKV")).toHaveLength(0);
    expect(titles.join(" ")).toContain("KV Cache");
    expect(titles.join(" ")).toContain("两阶段");
    expect(titles.join(" ")).toContain("动态稀疏");
    expect(titles.join(" ")).not.toMatch(/To address|Page 1|Exact-TopK|Sadhukhan|\.\.\./);
  });

  it("uses a coherent RocketKV narrative instead of raw PDF fragments", () => {
    const outline = createDeckOutline({
      brief: {
        topic: "RocketKV",
        audience: "technical reviewers",
        coreClaims: ["RocketKV compresses KV cache for long-context inference."],
        informationHierarchy: ["problem", "method", "results"],
        keyTakeaways: ["KV cache pressure", "two-stage compression", "speedup"]
      },
      chunks: [
        chunk(1, "RocketKV", "KV Cache grows with input length and creates memory pressure."),
        chunk(2, "RocketKV", "To address this challenge, we present RocketKV, a training-free KV cache compression strategy."),
        chunk(3, "attention matrix for estimating block", "attention matrix for estimating block-level importance."),
        chunk(4, "Page 1 Page 2", "Page 1 Page 2 K Page 3 Page 4 Element retrieval."),
        chunk(5, "Full-KV Exact-TopK DuoAttention SnapKV", "Full-KV Exact-TopK DuoAttention SnapKV baselines."),
        chunk(6, "Sadhukhan", "Reference list fragment from the extracted PDF.")
      ],
      researchPack: researchPack(),
      slideCount: 8
    });

    const titles = outline.slides.map((slide) => slide.title);

    expect(titles).toContain("两阶段训练无关压缩框架");
    expect(titles).toContain("第一阶段：永久淘汰低价值 token");
    expect(titles).toContain("第二阶段：动态稀疏注意力");
    expect(titles.join(" ")).not.toMatch(/To address|Page 1|Exact-TopK|Sadhukhan|attention matrix/);
  });
});

function chunk(id: number, title: string, text: string): ContentChunk {
  return {
    id: `chunk_${id}`,
    title,
    summary: text,
    text,
    startOffset: id * 100,
    endOffset: id * 100 + text.length,
    importance: "high"
  };
}

function researchPack(): ResearchPack {
  return {
    status: "source-only",
    query: "RocketKV",
    citations: [],
    notes: []
  };
}
