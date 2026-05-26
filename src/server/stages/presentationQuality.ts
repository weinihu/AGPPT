import type { LogicReview, SlideContent, SlideVisualPrompt, VisualReferenceReview } from "../../shared/workflowSchema";

type ReviewIssue = LogicReview["issues"][number];
type VisualPromptIssue = VisualReferenceReview["issues"][number];

const genericTitlePattern = /^(主题概览|主题总览|内容模块|核心主题|核心观点|总结页|概述|概要|title|untitled|slide|content module)\s*\d*$/i;
const chatResiduePattern = /(当然|下面是|根据你的要求|希望.*有帮助|请告诉我|我来帮你|以下是)/;
const corruptTextPattern = /(�|锟|\?{2,}|銆|鐨|绛夊緟|姝ｅ湪|鐢熸垚|闂|浠ｇ悊)/;
const emojiPattern = /\p{Extended_Pictographic}/u;
const aiSlopPattern = /(一键|赋能|极致|黑科技|颠覆|引领未来|重塑|革新体验|智能化闭环|无缝衔接|全链路自动化|自动完成剩余工作)/;

export function reviewSlideContentQuality(slideContents: SlideContent[]): ReviewIssue[] {
  const issues: ReviewIssue[] = [];

  for (const slide of slideContents) {
    if (isGenericPresentationTitle(slide.title)) {
      issues.push({
        id: `quality_generic_title_${slide.slideId}`,
        severity: "error",
        slideId: slide.slideId,
        message: "页面标题过于通用，无法支撑正式汇报。",
        suggestion: "改成与原文论点直接相关的具体标题。"
      });
    }

    pushTextQualityIssues(issues, {
      slideId: slide.slideId,
      partId: "title",
      text: slide.title,
      role: "标题"
    });

    slide.bullets.forEach((bullet, index) => {
      pushTextQualityIssues(issues, {
        slideId: slide.slideId,
        partId: `bullet_${index}`,
        text: bullet,
        role: "正文要点"
      });
      if (bullet.length > 58) {
        issues.push({
          id: `quality_dense_${slide.slideId}_bullet_${index}`,
          severity: "warning",
          slideId: slide.slideId,
          message: "正文要点偏长，image2 容易生成小字或裁切。",
          suggestion: "压缩为一句可讲的短句，必要时拆到下一页。"
        });
      }
    });

    if (chatResiduePattern.test(slide.speakerNotes)) {
      issues.push({
        id: `quality_chat_residue_${slide.slideId}_notes`,
        severity: "error",
        slideId: slide.slideId,
        layerId: "speaker-note",
        message: "讲者备注包含聊天式残留，不适合作为汇报交付物。",
        suggestion: "改成面向汇报人的讲解提示，不要出现“下面是”“根据你的要求”等句式。"
      });
    }

    if (hasCorruptText(slide.speakerNotes)) {
      issues.push({
        id: `quality_corrupt_${slide.slideId}_notes`,
        severity: "error",
        slideId: slide.slideId,
        layerId: "speaker-note",
        message: "讲者备注疑似包含乱码或编码破损文本。",
        suggestion: "回到内容生成阶段重新生成该页备注。"
      });
    }
  }

  return issues;
}

export function reviewSlideVisualPromptQuality(prompts: SlideVisualPrompt[]): VisualPromptIssue[] {
  const issues: VisualPromptIssue[] = [];

  for (const prompt of prompts) {
    const combined = `${prompt.prompt}\n${prompt.negativePrompt}\n${prompt.style}`;
    if (emojiPattern.test(prompt.prompt)) {
      issues.push({
        id: `visual_prompt_emoji_${prompt.slideId}`,
        severity: "error",
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        message: "整页视觉 prompt 中出现 emoji，容易生成贴纸感图标。",
        suggestion: "改用同一套矢量线性图标语言，并在负面样例中禁止 emoji icons。"
      });
    }

    if (hasCorruptText(prompt.prompt)) {
      issues.push({
        id: `visual_prompt_corrupt_${prompt.slideId}`,
        severity: "error",
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        message: "整页视觉 prompt 包含乱码或破损文本。",
        suggestion: "先重新生成页面文案，再创建 image2 prompt。"
      });
    }

    if (!/1920x1080/.test(combined)) {
      issues.push({
        id: `visual_prompt_missing_size_${prompt.slideId}`,
        severity: "error",
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        message: "整页视觉 prompt 未明确 1920x1080 输出尺寸。",
        suggestion: "补充 1920x1080、16:9 和完整页面图要求。"
      });
    }

    if (!/shared style contract/i.test(combined) || !/same icon family/i.test(combined)) {
      issues.push({
        id: `visual_prompt_missing_style_contract_${prompt.slideId}`,
        severity: "error",
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        message: "整页视觉 prompt 缺少跨页面一致性的硬约束。",
        suggestion: "补充 shared style contract：统一标题锚点、页脚、分割线、图标族、配色、间距和标点。"
      });
    }

    if (
      !/PPT_MASTER_STYLE_LOCK/i.test(prompt.prompt) ||
      !/template_id:/i.test(prompt.prompt) ||
      !/title_anchor:/i.test(prompt.prompt) ||
      !/palette_roles:/i.test(prompt.prompt)
    ) {
      issues.push({
        id: `visual_prompt_missing_ppt_master_lock_${prompt.slideId}`,
        severity: "error",
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        message: "Full-page visual prompt is missing the PPT Master style lock, so slide-to-slide style can drift.",
        suggestion: "Add PPT_MASTER_STYLE_LOCK with template_id, title_anchor, palette_roles, icon_system and footer_policy."
      });
    }

    if (/same footer position/i.test(prompt.prompt) && /no visible footer/i.test(prompt.prompt)) {
      issues.push({
        id: `visual_prompt_conflicting_footer_policy_${prompt.slideId}`,
        severity: "error",
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        message: "Full-page visual prompt has conflicting footer instructions.",
        suggestion: "Use same footer policy plus footer_policy: no visible footer when the deck should not show footers."
      });
    }

    if (!/style drift/i.test(prompt.negativePrompt) || !/changed title anchor/i.test(prompt.negativePrompt)) {
      issues.push({
        id: `visual_prompt_missing_drift_negative_${prompt.slideId}`,
        severity: "warning",
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        message: "negativePrompt does not explicitly block template or title-anchor drift.",
        suggestion: "Add style drift, different template family, changed title anchor and changed palette to negativePrompt."
      });
    }

    if (!/no emoji icons/i.test(combined)) {
      issues.push({
        id: `visual_prompt_missing_icon_rule_${prompt.slideId}`,
        severity: "error",
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        message: "整页视觉 prompt 未禁止 emoji 图标。",
        suggestion: "在正向约束和 negativePrompt 中都加入 no emoji icons。"
      });
    }

    if (!/Positive examples/i.test(prompt.prompt) || !/Negative examples/i.test(prompt.prompt)) {
      issues.push({
        id: `visual_prompt_missing_examples_${prompt.slideId}`,
        severity: "warning",
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        message: "整页视觉 prompt 缺少正反样例，模型不容易稳定学到风格边界。",
        suggestion: "加入可学习的正面样例和负面样例。"
      });
    }
    if (!/Semantic adaptation/i.test(prompt.prompt) || !/Do not force this slide into a fixed template/i.test(prompt.prompt)) {
      issues.push({
        id: `visual_prompt_missing_semantic_adaptation_${prompt.slideId}`,
        severity: "warning",
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        message: "Full-page image prompt lacks semantic adaptation rules and may collapse into a fixed template.",
        suggestion: "Add semantic adaptation guidance: understand the slide concept first, then choose composition, typography, metaphor, color and rhythm from that meaning."
      });
    }

    if (!/Single-slide regeneration contract/i.test(prompt.prompt) || !/self-contained/i.test(prompt.prompt)) {
      issues.push({
        id: `visual_prompt_missing_single_slide_contract_${prompt.slideId}`,
        severity: "warning",
        slideId: prompt.slideId,
        layerId: prompt.layerId,
        message: "Full-page image prompt is not explicitly self-contained for single-slide regeneration.",
        suggestion: "Add a single-slide regeneration contract so one failed page can be regenerated without changing the whole deck."
      });
    }
  }

  return issues;
}

export function isGenericPresentationTitle(title: string): boolean {
  return genericTitlePattern.test(title.replace(/\s+/g, " ").trim());
}

export function hasCorruptText(value: string): boolean {
  return corruptTextPattern.test(value);
}

function pushTextQualityIssues(
  issues: ReviewIssue[],
  input: {
    slideId: string;
    partId: string;
    text: string;
    role: string;
  }
): void {
  const layerId = input.partId === "title" ? "title" : undefined;
  if (emojiPattern.test(input.text)) {
    issues.push({
      id: `quality_emoji_${input.slideId}_${input.partId}`,
      severity: "error",
      slideId: input.slideId,
      layerId,
      message: `${input.role}包含 emoji，不符合正式汇报的图标语言。`,
      suggestion: "改用产品内矢量图标或直接删除装饰符号。"
    });
  }

  if (hasCorruptText(input.text)) {
    issues.push({
      id: `quality_corrupt_${input.slideId}_${input.partId}`,
      severity: "error",
      slideId: input.slideId,
      layerId,
      message: `${input.role}疑似包含乱码或编码破损文本。`,
      suggestion: "回到内容生成阶段重新生成该页文案。"
    });
  }

  if (aiSlopPattern.test(input.text)) {
    issues.push({
      id: `quality_ai_slop_${input.slideId}_${input.partId}`,
      severity: "warning",
      slideId: input.slideId,
      layerId,
      message: `${input.role}有明显模板化或宣传腔表达。`,
      suggestion: "改成可验证、可汇报的具体表达，避免空泛承诺。"
    });
  }

  if (chatResiduePattern.test(input.text)) {
    issues.push({
      id: `quality_chat_residue_${input.slideId}_${input.partId}`,
      severity: "error",
      slideId: input.slideId,
      layerId,
      message: `${input.role}包含聊天式残留。`,
      suggestion: "删除“下面是”“根据你的要求”等对话语气。"
    });
  }
}
