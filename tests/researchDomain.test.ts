import { describe, expect, it } from "vitest";
import { ContentBrief, ContentChunk, ResearchPackSchema, SourceDocument } from "../src/shared/workflowSchema";
import { researchDomain } from "../src/server/stages/researchDomain";

describe("research domain query planning", () => {
  it("searches the uploaded document domain instead of forcing every topic into PPT automation", async () => {
    const brief: ContentBrief = {
      topic: "追航智轨智能泊船轨迹预测系统",
      audience: "项目评审专家",
      coreClaims: ["系统需要说明轨迹预测、碰撞预警和可视化监控价值", "文档应解释产品能力和部署场景"],
      hierarchy: ["背景", "能力", "落地"],
      keyTakeaways: ["用业务价值串起技术说明"]
    };
    let capturedQuery = "";

    await researchDomain(brief, async (query) => {
      capturedQuery = query;
      return ResearchPackSchema.parse({
        status: "completed",
        query,
        citations: [],
        notes: []
      });
    });

    expect(capturedQuery).toContain("追航智轨智能泊船轨迹预测系统");
    expect(capturedQuery).toContain("轨迹预测");
    expect(capturedQuery).not.toContain("PPT automation editable presentation workflow");
  });

  it("falls back to source-document evidence when external research is unavailable", async () => {
    const brief: ContentBrief = {
      topic: "RocketKV 长上下文推理压缩方案",
      audience: "技术评审团队",
      coreClaims: ["KV Cache 随输入长度线性增长，需要用分阶段压缩降低推理成本"],
      informationHierarchy: ["问题", "方法", "限制"],
      keyTakeaways: ["先解释问题规模，再说明 RocketKV 的分阶段处理逻辑"]
    };
    const chunks: ContentChunk[] = [
      {
        id: "chunk_problem",
        title: "KV Cache 增长问题",
        summary: "长上下文推理会让 KV Cache 占用随序列长度增长，带来显存与延迟压力。",
        text: "KV Cache 在长上下文推理中随输入长度线性增长，成为推理成本的重要来源。",
        startOffset: 0,
        endOffset: 42,
        importance: "high"
      },
      {
        id: "chunk_method",
        title: "RocketKV 分阶段压缩",
        summary: "RocketKV 使用相似度与粒度筛选，将训练无关压缩拆成两个阶段。",
        text: "RocketKV 先做粗粒度剔除，再做细粒度筛选，用训练无关方式保留关键上下文。",
        startOffset: 43,
        endOffset: 96,
        importance: "high"
      }
    ];
    const sourceDocument: SourceDocument = {
      id: "source_rocketkv",
      fileName: "RocketKV.pdf",
      kind: "pdf",
      text: chunks.map((chunk) => chunk.text).join("\n"),
      charCount: 96,
      lineCount: 2,
      summary: "RocketKV 论文材料",
      images: []
    };

    const pack = await researchDomain(
      brief,
      async (query) =>
        ResearchPackSchema.parse({
          status: "failed",
          query,
          citations: [],
          notes: [],
          error: "DuckDuckGo: timeout；Bing: no relevant result"
        }),
      { chunks, sourceDocument }
    );

    expect(pack.status).toBe("source-only");
    expect(pack.error).toContain("DuckDuckGo: timeout");
    expect(pack.notes.join(" ")).toContain("外部搜索失败");
    expect(pack.citations).toHaveLength(2);
    expect(pack.citations[0]).toMatchObject({
      id: "source_chunk_problem",
      title: "KV Cache 增长问题",
      source: "上传文档",
      usablePoint: "长上下文推理会让 KV Cache 占用随序列长度增长，带来显存与延迟压力。"
    });
    expect(pack.citations[0]?.url).toBe("https://agcppt.local/source-document/source_rocketkv#chunk_problem");
  });
});
