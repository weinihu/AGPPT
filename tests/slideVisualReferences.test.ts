import { describe, expect, it } from "vitest";
import { createSlideVisualPrompts } from "../src/server/stages/createSlideVisualPrompts";
import { reviewVisualReferences } from "../src/server/stages/reviewVisualReferences";
import { planSlideLayers } from "../src/server/stages/planSlideLayers";
import type { DesignSystem, SlideContent, SlideStoryboard, SourceDocumentImage } from "../src/shared/workflowSchema";

const designSystem: DesignSystem = {
  name: "Product System",
  fontFamily: "Aptos",
  titleSize: 28,
  bodySize: 13,
  colors: {
    background: "#F7F8FA",
    surface: "#FFFFFF",
    primary: "#245B73",
    accent: "#D2875B",
    text: "#17212B",
    muted: "#65717C"
  },
  spacingRule: "16:9 canvas with generous whitespace.",
  shapeStyle: "crisp editorial cards and fine dividers",
  imageStyle: "premium product presentation visual language"
};

const storyboards: SlideStoryboard[] = [
  {
    slideId: "slide_1",
    goal: "Introduce the product workflow",
    title: "Composable PPT Generation",
    sequence: ["source", "visual target", "editable layers"],
    keyMessage: "AGCPPT uses a visual target before composition.",
    visualExpression: "polished full-slide product system overview",
    speakerNoteDirection: "Explain why report-ready output matters."
  }
];

const slideContents: SlideContent[] = [
  {
    slideId: "slide_1",
    title: "Composable PPT Generation",
    bullets: ["Parse documents", "Create a visual target", "Deliver a report-ready page"],
    chartSuggestion: "Workflow maturity comparison",
    speakerNotes: "Use this slide to explain the v2 pipeline.",
    citationIds: []
  }
];

const sourceImages: SourceDocumentImage[] = [
  {
    id: "source_image_1",
    source: "pdf",
    mimeType: "image/png",
    dataUrl: "data:image/png;base64,AA",
    alt: "Original chart from uploaded paper",
    page: 2,
    byteLength: 128
  }
];

describe("slide visual reference stages", () => {
  it("creates one full-slide visual prompt that asks image2 to render the page text and visuals together", () => {
    const prompts = createSlideVisualPrompts({ designSystem, storyboards, slideContents });

    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toMatchObject({
      slideId: "slide_1",
      layerId: "visual-reference",
      aspectRatio: "16:9"
    });
    expect(prompts[0].prompt).toContain("complete full-page 16:9 PPT visual image");
    expect(prompts[0].prompt).toContain("Render exact readable slide text inside the page image");
    expect(prompts[0].prompt).toContain("Composable PPT Generation");
    expect(prompts[0].prompt).toContain("Parse documents");
    expect(prompts[0].prompt).toContain("Positive examples");
    expect(prompts[0].prompt).toContain("Negative examples");
    expect(prompts[0].prompt).toContain("finished slide");
    expect(prompts[0].prompt).toContain("not background");
    expect(prompts[0].prompt).toContain("placeholder");
    expect(prompts[0].prompt).toContain("PPT_MASTER_STYLE_LOCK");
    expect(prompts[0].prompt).toContain("template_id:");
    expect(prompts[0].prompt).toContain("title_anchor:");
    expect(prompts[0].prompt).toContain("palette_roles:");
    expect(prompts[0].prompt).toContain("footer_policy: no visible footer");
    expect(prompts[0].prompt).toContain("same footer policy");
    expect(prompts[0].prompt).not.toContain("same footer position");
    expect(prompts[0].prompt).toContain("Allowed visible text only");
    expect(prompts[0].prompt).toContain("Do not invent extra labels");
    expect(prompts[0].prompt).toContain("No ellipsis or clipped text");
    expect(prompts[0].prompt).toContain("Never create abbreviated partial labels");
    expect(prompts[0].prompt).toContain("Do not render any visible footer");
    expect(prompts[0].prompt).toContain("no page number");
    expect(prompts[0].prompt).toContain("Never render the word Approved");
    expect(prompts[0].prompt).not.toContain("Footer:");
    expect(prompts[0].prompt).not.toContain("Render the footer exactly");
    expect(prompts[0].prompt).toContain("Do not add generic section headers");
    expect(prompts[0].prompt).toContain("No placeholder bars or line-only panels");
    expect(prompts[0].prompt).toContain("unprovided file formats");
    expect(prompts[0].prompt).toContain("unprovided metrics");
    expect(prompts[0].prompt).toContain("1920x1080");
    expect(prompts[0].prompt).toContain("no AGCPPT logo");
    expect(prompts[0].prompt).not.toContain("AGCPPT brand mark");
    expect(prompts[0].negativePrompt).not.toContain("readable text");
    expect(prompts[0].negativePrompt).toContain("garbled text");
    expect(prompts[0].negativePrompt).toContain("clipped text");
    expect(prompts[0].negativePrompt).toContain("style drift");
    expect(prompts[0].negativePrompt).toContain("changed title anchor");
    expect(prompts[0].negativePrompt).toContain("page number");
    expect(prompts[0].negativePrompt).toContain("internal field labels");
  });

  it("reserves a clean area for original document figures instead of asking image2 to invent them", () => {
    const prompts = createSlideVisualPrompts({ designSystem, storyboards, slideContents, sourceImages });

    expect(prompts[0].prompt).toContain("Reserve a clean source-figure area");
    expect(prompts[0].prompt).toContain("source_image_1");
    expect(prompts[0].prompt).toContain("actual uploaded document figure will be overlaid");
    expect(prompts[0].prompt).toContain("do not redraw, reinterpret, or invent the source figure");
  });

  it("matches uploaded document figures to slide topics before falling back to page order", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards: [
        { ...storyboards[0], slideId: "slide_1", title: "RCC 模块概述", keyMessage: "Explain the RCC architecture." },
        { ...storyboards[0], slideId: "slide_2", title: "KV Cache 增长问题", keyMessage: "Explain cache growth." }
      ],
      slideContents: [
        {
          slideId: "slide_1",
          title: "RCC 模块概述",
          bullets: ["模块负责粗筛", "保持上下文稳定"],
          chartSuggestion: "RCC module chart",
          speakerNotes: "Explain RCC.",
          citationIds: []
        },
        {
          slideId: "slide_2",
          title: "KV Cache 增长问题",
          bullets: ["缓存随上下文增长", "显存开销成为瓶颈"],
          chartSuggestion: "KV cache growth curve",
          speakerNotes: "Explain cache pressure.",
          citationIds: []
        }
      ],
      sourceImages: [
        { ...sourceImages[0], id: "source_image_kv", alt: "KV Cache memory growth curve from uploaded document", page: 3 },
        { ...sourceImages[0], id: "source_image_rcc", alt: "RCC module architecture from uploaded document", page: 8 }
      ]
    });

    expect(prompts[1].prompt).toContain("source_image_kv");
    expect(prompts[1].prompt).toContain("KV Cache memory growth");
    expect(prompts[1].prompt).not.toContain("source_image_rcc");
  });

  it("does not block export when the inspector flags an intentionally reserved source-figure area as empty", () => {
    const prompts = createSlideVisualPrompts({ designSystem, storyboards, slideContents, sourceImages });
    const review = reviewVisualReferences(
      [
        {
          id: "reference_slide_1",
          slideId: "slide_1",
          layerId: "visual-reference",
          status: "generated",
          url: "data:image/png;base64,AA",
          mimeType: "image/png",
          qualityIssues: [
            {
              id: "empty_content_panel",
              severity: "error",
              message: "Large blank outlined container reserved for the source figure."
            }
          ]
        }
      ],
      prompts
    );

    expect(review.status).toBe("pass");
    expect(review.issues).toHaveLength(0);
  });

  it("uses short diagram labels so image2 does not render cropped text boxes", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "整页视觉生成与质量约束",
          bullets: [
            "先生成整页视觉提示词",
            "再调用 gpt-image-2 生成参考图",
            "参考图需含标题、文字与版式",
            "交付前必须通过质量审查"
          ],
          chartSuggestion: "流程图",
          speakerNotes: "说明质量门禁。",
          citationIds: []
        }
      ]
    });

    const approvedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Do not invent/)?.[0] ?? "";
    expect(approvedLabels).toContain("image2 出图");
    expect(approvedLabels).toContain("标题文字版式");
    expect(approvedLabels).not.toContain("再调用 gpt-image-");
  });

  it("compresses RocketKV technical bullets into complete short diagram labels", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "RocketKV 的两阶段压缩方案",
          bullets: [
            "显著增加显存与推理开销",
            "长上下文场景更易受限",
            "成为长推理主要瓶颈",
            "先做粗粒度永久缓存筛选",
            "再用稀疏注意力细化保留",
            "两阶段协同平衡压缩与精度"
          ],
          chartSuggestion: "mechanism",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const approvedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Do not invent/)?.[0] ?? "";
    expect(approvedLabels).toContain("显存开销");
    expect(approvedLabels).toContain("长上下文");
    expect(approvedLabels).toContain("推理瓶颈");
    expect(approvedLabels).not.toContain("显著增加显存与推");
    expect(approvedLabels).not.toContain("成为长推理主要瓶");
    expect(prompts[0].prompt).toContain("Body bullet phrases may appear only in the body bullet list");
  });

  it("compresses RocketKV two-stage method labels without truncating Chinese phrases", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "RocketKV 的两阶段压缩框架",
          bullets: ["先做粗粒度永久缓存筛选", "再用稀疏注意力细化保留", "两阶段协同平衡压缩与精度"],
          chartSuggestion: "mechanism",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const approvedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Do not invent/)?.[0] ?? "";
    expect(approvedLabels).toContain("粗粒筛选");
    expect(approvedLabels).toContain("稀疏保留");
    expect(approvedLabels).toContain("压缩精度");
    expect(approvedLabels).not.toContain("先做粗粒度永久缓");
  });

  it("compresses dynamic sparse selection labels without producing partial Chinese fragments", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "RocketKV 的两阶段思路",
          bullets: ["训练-free，直接可用", "第一阶段做粗粒度保留", "第二阶段做动态稀疏选择"],
          chartSuggestion: "two stage pipeline",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const approvedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Do not invent/)?.[0] ?? "";
    expect(approvedLabels).toContain("动态稀疏");
    expect(approvedLabels).not.toContain("第二阶段做动态稀");
  });

  it("compresses conclusion labels into complete short phrases", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "RocketKV的结论与下一步",
          bullets: ["两阶段设计兼顾效率", "先粗后细更易控损失", "适合长上下文推理", "下一页看实验验证"],
          chartSuggestion: "summary cards",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const approvedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Use at most/)?.[0] ?? "";
    expect(approvedLabels).toContain("效率兼顾");
    expect(approvedLabels).toContain("损失可控");
    expect(approvedLabels).not.toContain("两阶段设计兼顾效");
    expect(approvedLabels).not.toContain("先粗后细更易控损");
  });

  it("compresses permanent-pruning labels into complete short phrases", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "第一阶段：永久裁剪缓存",
          bullets: ["对输入序列先做粗筛", "移除低价值历史token", "保留更关键的上下文", "为后续细选减轻负担"],
          chartSuggestion: "matrix",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const allowedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Use at most/)?.[0] ?? "";
    expect(allowedLabels).toContain("永久裁剪");
    expect(allowedLabels).toContain("输入粗筛");
    expect(allowedLabels).toContain("移除低价值");
    expect(allowedLabels).toContain("保留上下文");
    expect(allowedLabels).not.toContain("对输入序列先做粗");
    expect(allowedLabels).not.toContain("移除低价值历史t");
    expect(allowedLabels).not.toContain("保留更关键的上下");
  });

  it("compresses dynamic attention labels into complete short phrases", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "第二阶段：动态稀疏注意力",
          bullets: ["在保留后再做精筛", "按当前请求动态选token", "兼顾精度与效率", "与第一阶段形成互补"],
          chartSuggestion: "comparison",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const allowedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Use at most/)?.[0] ?? "";
    expect(allowedLabels).toContain("动态稀疏");
    expect(allowedLabels).toContain("保留后精筛");
    expect(allowedLabels).toContain("动态选取");
    expect(allowedLabels).toContain("精度效率");
    expect(allowedLabels).not.toContain("在保留后再做精筛");
    expect(allowedLabels).not.toContain("按当前请求动态选");
  });

  it("compresses coarse-to-fine workflow labels into complete short phrases", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "粗筛与细选的协同流程",
          bullets: ["先永久移除低价值token", "再针对重要片段细选", "压缩强度可按需调节", "整体流程更稳定"],
          chartSuggestion: "workflow",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const allowedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Use at most/)?.[0] ?? "";
    expect(allowedLabels).toContain("移除低价值");
    expect(allowedLabels).toContain("片段细选");
    expect(allowedLabels).toContain("压缩可调");
    expect(allowedLabels).not.toContain("再针对重要片段细");
    expect(allowedLabels).not.toContain("压缩强度可按需调");
  });

  it("compresses multi-turn cache labels into complete short phrases", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "多轮对话下的缓存处理",
          bullets: ["对话轮次会累积缓存", "需要区分历史与当前", "组内统计帮助做判断", "适合持续交互场景"],
          chartSuggestion: "matrix",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const allowedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Use at most/)?.[0] ?? "";
    expect(allowedLabels).toContain("多轮缓存");
    expect(allowedLabels).toContain("缓存累积");
    expect(allowedLabels).toContain("历史当前");
    expect(allowedLabels).toContain("组内统计");
    expect(allowedLabels).not.toContain("对话轮次会累积缓");
    expect(allowedLabels).not.toContain("需要区分历史与当");
    expect(allowedLabels).not.toContain("组内统计帮助做判");
  });

  it("compresses cache pressure labels into complete short phrases", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "缓存压力为何更突出",
          bullets: ["上下文越长越耗显存", "注意力计算也更重", "速度与成本同时受影响", "压缩收益随长度放大"],
          chartSuggestion: "summary cards",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const allowedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Use at most/)?.[0] ?? "";
    expect(allowedLabels).toContain("缓存压力");
    expect(allowedLabels).toContain("显存开销");
    expect(allowedLabels).toContain("计算更重");
    expect(allowedLabels).toContain("推理成本");
    expect(allowedLabels).not.toContain("缓存压力为何更突");
    expect(allowedLabels).not.toContain("注意力计算也更重");
  });

  it("compresses long-context pressure labels without using long body phrases as diagram labels", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "长上下文带来的核心压力",
          bullets: ["缓存规模随长度增长", "显存占用持续攀升", "推理吞吐明显下降", "长文本场景更敏感"],
          chartSuggestion: "pressure diagram",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const allowedLabels = prompts[0].prompt.match(/these short diagram labels copied from the source content: ([\s\S]*?)\. Use at most/)?.[1] ?? "";
    expect(allowedLabels).toContain("缓存增长");
    expect(allowedLabels).toContain("显存开销");
    expect(allowedLabels).toContain("吞吐下降");
    expect(allowedLabels).toContain("长上下文");
    expect(allowedLabels).not.toContain("缓存规模随长度增长");
    expect(allowedLabels).not.toContain("显存占用持续攀升");
    expect(allowedLabels).not.toContain("推理吞吐明显下降");
  });

  it("compresses acceleration-method labels into complete short phrases", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "现有加速方法的启发",
          bullets: ["解码阶段是主要瓶颈", "少量token往往更关键", "可利用观测窗口做筛选", "代表方法各有取舍"],
          chartSuggestion: "summary",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const allowedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Use at most/)?.[0] ?? "";
    expect(allowedLabels).toContain("加速启发");
    expect(allowedLabels).toContain("推理瓶颈");
    expect(allowedLabels).toContain("关键token");
    expect(allowedLabels).toContain("观测窗口");
    expect(allowedLabels).not.toContain("现有加速方法的启");
    expect(allowedLabels).not.toContain("少量token往");
    expect(allowedLabels).not.toContain("可利用观测窗口做");
  });

  it("compresses adaptive compression labels into complete short phrases", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "压缩率如何自适应设定",
          bullets: ["总压缩率可拆成两段", "用分裂因子控制配比", "根据需求动态调整", "兼顾效果与资源约束"],
          chartSuggestion: "summary",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const allowedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Use at most/)?.[0] ?? "";
    expect(allowedLabels).toContain("自适应压缩");
    expect(allowedLabels).toContain("两段压缩率");
    expect(allowedLabels).toContain("分裂因子");
    expect(allowedLabels).toContain("动态调整");
    expect(allowedLabels).not.toContain("总压缩率可拆成两");
    expect(allowedLabels).not.toContain("用分裂因子控制配");
  });

  it("does not put ellipsis into image2 prompts because the model may copy it into slide text", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      layoutStyleCandidate: {
        name: "Technical Poster",
        reportCategory: "research",
        layoutSignature: "technical-poster",
        styleContract:
          "same deck style contract: one title lockup, one footer rule, one divider language, one icon family, one color palette, one spacing rhythm and one punctuation style across all pages; central figure with annotations and conclusion tags; no clipped labels and no decorative filler",
        hardConstraints: [
          "same deck style contract: one title lockup, one footer rule, one divider language, one icon family, one color palette, one spacing rhythm and one punctuation style across all pages",
          "same icon family only: clean vector line icons with one stroke width, one corner radius and no emoji icons"
        ],
        softConstraints: [
          "make the difference structural: composition, reading path, information rhythm, figure density and hierarchy should differ from other candidates"
        ],
        positiveExamples: ["Readable technical poster page with complete Chinese labels"],
        negativeExamples: ["No ellipsis or clipped text"]
      },
      slideContents: [
        {
          slideId: "slide_1",
          title: "RocketKV 的两阶段压缩框架",
          bullets: ["先做粗粒度永久缓存筛选", "再用稀疏注意力细化保留", "两阶段协同平衡压缩与精度"],
          chartSuggestion: "mechanism",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    expect(prompts[0].prompt).not.toContain("…");
    expect(prompts[0].prompt).not.toContain("...");
  });

  it("does not mix generic design-system colors into a selected layout candidate palette", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      layoutStyleCandidate: {
        name: "Dark lab contrast",
        displayName: "暗色实验室",
        reportCategory: "research",
        layoutSignature: "dark-lab-mechanism-map-with-verdict-rail",
        palette: "charcoal base, crisp white text, cyan signal lines, violet and lime highlights",
        styleContract: "dark lab mechanism map with one consistent title lockup, one icon family and one palette",
        hardConstraints: ["candidate-specific palette must follow charcoal base and crisp white text"],
        softConstraints: ["dark mode must stay readable"],
        positiveExamples: ["Readable dark technical keynote slide"],
        negativeExamples: ["Do not switch to light editorial palette"]
      },
      slideContents
    });

    const paletteLine = prompts[0].prompt.match(/palette_roles:[^.]+./)?.[0] ?? "";
    expect(paletteLine).toContain("charcoal base");
    expect(paletteLine).toContain("crisp white text");
    expect(paletteLine).not.toContain(`text=${designSystem.colors.text}`);
    expect(paletteLine).not.toContain(`accent=${designSystem.colors.accent}`);
  });

  it("uses an image-safe title when Chinese colon rendering is unreliable", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "RocketKV：长上下文推理压缩方案",
          bullets: ["提出长上下文推理加速问题", "KV Cache 随输入长度线性增长", "训练无关，面向推理解码阶段"],
          chartSuggestion: "technical title page",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    expect(prompts[0].prompt).toContain("Title: RocketKV 长上下文推理压缩方案");
    expect(prompts[0].prompt).toContain("Title punctuation lock");
    expect(prompts[0].prompt).toContain("The source title contains a colon, but the page image must render the image-safe title");
    expect(prompts[0].prompt).not.toContain("Title: RocketKV：长上下文推理压缩方案");
    expect(prompts[0].negativePrompt).toContain("ASCII colon spacing");
  });

  it("compresses KV Cache and inference-cost labels without unsafe clipped fragments", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "KV Cache 随长度线性膨胀",
          bullets: ["输入越长，缓存越大", "显存与带宽压力同步上升", "推理延迟和成本被放大"],
          chartSuggestion: "growth pressure chart",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const approvedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Use at most three body bullets/)?.[0] ?? "";
    expect(approvedLabels).toContain("KV缓存增长");
    expect(approvedLabels).toContain("缓存增长");
    expect(approvedLabels).toContain("显存开销");
    expect(approvedLabels).toContain("推理成本");
    expect(approvedLabels).not.toContain("KVCache随");
    expect(approvedLabels).not.toContain("推理延迟和成本被");
    expect(prompts[0].prompt).toContain("Do not number bullets");
  });

  it("compresses compression-budget bullets into complete diagram labels", () => {
    const prompts = createSlideVisualPrompts({
      designSystem,
      storyboards,
      slideContents: [
        {
          slideId: "slide_1",
          title: "两阶段压缩，平衡效率与精度",
          bullets: ["先做粗粒度永久筛选", "再做混合稀疏注意力", "按阶段分配压缩预算"],
          chartSuggestion: "two-stage budget process",
          speakerNotes: "Explain.",
          citationIds: []
        }
      ]
    });

    const approvedLabels = prompts[0].prompt.match(/Allowed visible text only:[\s\S]*?Do not invent/)?.[0] ?? "";
    expect(approvedLabels).toContain("压缩预算");
    expect(approvedLabels).not.toContain("按阶段分配压缩预");
    expect(prompts[0].prompt).toContain("Never render process labels as cropped fragments like \"按阶段分配压缩预\"");
  });

  it("reviews generated full-slide references before layer planning", () => {
    const review = reviewVisualReferences([
      {
        id: "reference_slide_1",
        slideId: "slide_1",
        layerId: "visual-reference",
        status: "generated",
        url: "data:image/png;base64,AA",
        mimeType: "image/png"
      }
    ]);

    expect(review.status).toBe("pass");
    expect(review.issues).toHaveLength(0);
  });

  it("fails visual reference review when a generated reference is not an image URL", () => {
    const review = reviewVisualReferences([
      {
        id: "reference_slide_1",
        slideId: "slide_1",
        layerId: "visual-reference",
        status: "generated",
        url: "not-an-image",
        mimeType: "text/plain"
      }
    ]);

    expect(review.status).toBe("fail");
    expect(review.issues.map((issue) => issue.id)).toEqual(
      expect.arrayContaining(["visual_reference_invalid_url_slide_1", "visual_reference_invalid_mime_slide_1"])
    );
  });

  it("fails visual reference review when a prompt has no generated page image", () => {
    const prompts = createSlideVisualPrompts({ designSystem, storyboards, slideContents });
    const review = reviewVisualReferences([], prompts);

    expect(review.status).toBe("fail");
    expect(review.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "visual_reference_missing_slide_1",
          slideId: "slide_1",
          layerId: "visual-reference",
          severity: "error"
        })
      ])
    );
  });

  it("flags missing or failed full-slide references as visual reference failures", () => {
    const review = reviewVisualReferences([
      {
        id: "reference_slide_1",
        slideId: "slide_1",
        layerId: "visual-reference",
        status: "error",
        error: "image2 timeout"
      }
    ]);

    expect(review.status).toBe("fail");
    expect(review.issues[0]).toMatchObject({
      slideId: "slide_1",
      layerId: "visual-reference",
      severity: "error"
    });
  });

  it("fails visual reference review when image prompts contain corrupted source text", () => {
    const review = reviewVisualReferences(
      [
        {
          id: "reference_slide_1",
          slideId: "slide_1",
          layerId: "visual-reference",
          status: "generated",
          url: "data:image/png;base64,AA",
          mimeType: "image/png"
        }
      ],
      [
        {
          id: "visual_prompt_slide_1",
          slideId: "slide_1",
          layerId: "visual-reference",
          prompt: "Exact visible text: AGCPPT ???? workflow",
          negativePrompt: "garbled text",
          style: "report",
          aspectRatio: "16:9",
          alt: "slide",
          usage: "Whole-page visual"
        }
      ]
    );

    expect(review.status).toBe("fail");
    expect(review.issues[0]).toMatchObject({
      id: "visual_prompt_corrupt_slide_1",
      slideId: "slide_1",
      layerId: "visual-reference",
      severity: "error"
    });
  });

  it("fails visual reference review when the generated page image reports unreadable visible text", () => {
    const review = reviewVisualReferences([
      {
        id: "reference_slide_1",
        slideId: "slide_1",
        layerId: "visual-reference",
        status: "generated",
        url: "data:image/png;base64,AA",
        mimeType: "image/png",
        qualityIssues: [
          {
            id: "text_clipped",
            severity: "error",
            message: "Visible title is clipped and body text contains pseudo glyphs."
          }
        ]
      }
    ]);

    expect(review.status).toBe("fail");
    expect(review.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "visual_reference_quality_text_clipped_slide_1",
          slideId: "slide_1",
          layerId: "visual-reference",
          severity: "error"
        })
      ])
    );
  });

  it("keeps the full-slide image as the delivered page instead of overlaying duplicate native text", () => {
    const layerPlans = planSlideLayers({
      designSystem,
      slideContents,
      storyboards,
      visualReferences: [
        {
          id: "reference_slide_1",
          slideId: "slide_1",
          layerId: "visual-reference",
          status: "generated",
          url: "data:image/png;base64,AA",
          mimeType: "image/png"
        }
      ]
    });

    const visualLayer = layerPlans[0].layers.find((layer) => layer.id === "page-visual");

    expect(layerPlans).toHaveLength(1);
    expect(visualLayer?.type).toBe("image");
    expect(visualLayer?.content).toBe("data:image/png;base64,AA");
    expect(visualLayer?.editHint).toContain("complete page generated by image2");
    expect(layerPlans[0].layers.map((layer) => layer.id)).toEqual(["page-visual", "speaker-note"]);
  });
});
