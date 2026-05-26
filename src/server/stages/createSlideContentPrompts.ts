import {
  ContentChunk,
  ResearchPack,
  SlideContentPrompt,
  SlideContentPromptSchema,
  SlideStoryboard
} from "../../shared/workflowSchema";
import type { PresentationProfile } from "../../shared/schema";
import { truncateText, uniqueItems } from "./textHelpers";

export function createSlideContentPrompts(input: {
  chunks: ContentChunk[];
  researchPack: ResearchPack;
  storyboards: SlideStoryboard[];
  presentationProfile?: PresentationProfile;
}): SlideContentPrompt[] {
  const profile = input.presentationProfile;
  return input.storyboards.map((storyboard, index) => {
    const primaryChunk = input.chunks[index % input.chunks.length] ?? input.chunks[0];
    const supportingChunk = input.chunks[(index + 1) % Math.max(1, input.chunks.length)];
    const chunks = uniqueItems([primaryChunk?.id, supportingChunk?.id].filter((item): item is string => Boolean(item)));
    const citation = input.researchPack.citations[index % Math.max(1, input.researchPack.citations.length)];
    const evidence = [
      primaryChunk?.summary,
      citation?.usablePoint
    ].filter((item): item is string => Boolean(item));

    return SlideContentPromptSchema.parse({
      id: `content_prompt_${storyboard.slideId}`,
      slideId: storyboard.slideId,
      title: storyboard.title,
      pageGoal: storyboard.goal,
      reportPrompt: [
        `为第 ${index + 1} 页生成每页汇报内容提示词。`,
        `页面标题：${storyboard.title}。`,
        `页面目标：${storyboard.goal}。`,
        `讲述顺序：${storyboard.sequence.join(" → ")}。`,
        `核心观点：${storyboard.keyMessage}。`,
        evidence.length ? `可用证据：${evidence.map((item) => truncateText(item, 80)).join("；")}。` : "",
        profile
          ? `页面表达策略：文字密度 ${profile.contentDensity}；${profile.textStrategy}；视觉表达优先级：${profile.visualStrategy}；审查重点：${profile.reviewStrategy}。`
          : "",
        "输出适合 PPT 展示的标题、2-4 条短要点、图表建议和讲者备注；不要直接复制原文，不要写成长段正文。"
      ].filter(Boolean).join(" "),
      sourceChunkIds: chunks.length ? chunks : [primaryChunk?.id ?? "chunk_1"],
      citationIds: citation ? [citation.id] : [],
      constraints: [
        "正文要点 2-4 条，每条不超过 34 个中文字符",
        "标题必须服务于本页页面目标",
        "图表建议必须能转成 PPT 原生图表或局部图片素材",
        "讲者备注只解释讲述方式，不塞进页面正文",
        ...(profile?.contentDensity === "explanatory"
          ? ["技术页允许保留必要背景、机制、路径和限制说明，但必须用短段或结构化图解承载。"]
          : []),
        ...(profile?.contentDensity === "visual-led"
          ? ["视觉主导页必须用大标题、短判断和少量证据点表达，避免解释型长文字。"]
          : []),
        ...(profile?.contentDensity === "structured"
          ? ["步骤讲解页必须按路径、步骤、案例或复盘模块组织，避免散点堆叠。"]
          : [])
      ]
    });
  });
}
