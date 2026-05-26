import { describe, expect, it } from "vitest";
import { chunkContent } from "../src/server/stages/chunkContent";
import type { SourceDocument } from "../src/shared/workflowSchema";

describe("content chunking", () => {
  it("attaches markdown heading-only paragraphs to the following content chunk", () => {
    const chunks = chunkContent(
      sourceDocument(`# AGCPPT 产品汇报

AGCPPT 将文档解析、内容策划、局部图片生成和 PPTX 原生图层合成串成一条交付链路。

最终 PPT 不能把整页烘焙成图片，标题、正文和图片素材都需要保持可编辑。`)
    );

    expect(chunks[0].title).toBe("AGCPPT 产品汇报");
    expect(chunks[0].summary).toContain("文档解析");
    expect(chunks[0].text).not.toMatch(/^# AGCPPT 产品汇报$/);
    expect(chunks.some((chunk) => chunk.summary === "# AGCPPT 产品汇报")).toBe(false);
  });

  it("keeps extracted slide-like source lines as separate content chunks", () => {
    const chunks = chunkContent(
      sourceDocument(
        [
          "Slide 1: SLIDE 01 | 主题概览 | - 介绍研究背景 | - 说明问题",
          "Slide 2: SLIDE 02 | 方法总览 | - 提出核心方法 | - 说明连接方式",
          "Slide 3: SLIDE 03 | 性能问题 | - 分析性能退化 | - 铺垫优化方案",
          "Slide 4: SLIDE 04 | 结论与下一步 | - 总结机制 | - 给出后续行动"
        ].join("\n")
      )
    );

    expect(chunks).toHaveLength(4);
    expect(chunks.map((chunk) => chunk.title)).toEqual(["主题概览", "方法总览", "性能问题", "结论与下一步"]);
    expect(chunks.every((chunk) => chunk.importance === "high")).toBe(true);
  });
  it("derives semantic titles for dense long paragraphs instead of generic module labels", () => {
    const chunks = chunkContent(
      sourceDocument(`# AGCPPT 产品方案

AGCPPT 面向需要快速做正式汇报的产品经理、咨询顾问和技术团队。

用户上传 Word、PDF、Markdown、TXT 后，系统先解析资料，再提炼主题、受众、核心论点和关键结论。系统要按页生成汇报内容提示词，并用 GPT-5.5 产出每页的大纲、讲解要点和页面内容。

核心工作流：先根据每页完整内容生成整页视觉提示词，再调用 gpt-image-2 生成 1920×1080 比例的整页视觉参考图。视觉参考图必须包含该页标题、关键文字、图形关系和整体版式，不能出现水印、伪文字、乱码、虚构指标或 unsupported file formats。`)
    );

    expect(chunks.map((chunk) => chunk.title)).not.toContain("内容模块 2");
    expect(chunks.map((chunk) => chunk.title)).not.toContain("内容模块 3");
    expect(chunks[1].title).toBe("资料解析与页级内容生成");
    expect(chunks[2].title).toBe("整页视觉生成与质量约束");
  });
});

function sourceDocument(text: string): SourceDocument {
  return {
    id: "source_test",
    fileName: "test.md",
    kind: "markdown",
    text,
    charCount: text.length,
    lineCount: text.split(/\n/).length,
    summary: text.slice(0, 80)
  };
}
