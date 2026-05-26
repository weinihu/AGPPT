import { CheckCircle2, FileText, Layers, Presentation, RefreshCw, Route, Upload } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { DeckSpec, GenerationMode } from "../../shared/schema";
import type { AppRoute } from "../App";
import {
  DEFAULT_REQUIREMENT_IDS,
  GenerationSetupForm
} from "../components/GenerationSetupForm";

/* ── Static data ── */
const steps = [
  { icon: <Upload size={18} />, label: "上传", desc: "解析文档内容" },
  { icon: <FileText size={18} />, label: "理解", desc: "提炼核心观点" },
  { icon: <Layers size={18} />, label: "策划", desc: "规划叙事大纲" },
  { icon: <Layers size={18} />, label: "合成", desc: "生成分层页面" },
  { icon: <CheckCircle2 size={18} />, label: "审查", desc: "双重审查" },
  { icon: <CheckCircle2 size={18} />, label: "交付", desc: "可编辑 PPTX" }
];

const features: { icon: ReactNode; title: string; desc: string; accent: string; metric: string }[] = [
  { icon: <Layers size={22} />, title: "图层级可编辑", desc: "每页拆成独立图层，在 PowerPoint 中直接修改任意元素", accent: "#635bff", metric: "可组合 PPTX" },
  { icon: <Route size={22} />, title: "流程编排", desc: "从资料整理到审查交付，阶段清晰、结果可追踪", accent: "#7c3aed", metric: "阶段可见" },
  { icon: <CheckCircle2 size={22} />, title: "交付前审查", desc: "检查逻辑、画面可读性和风格一致性，失败页单独返工", accent: "#ec4899", metric: "审查门禁" },
  { icon: <RefreshCw size={22} />, title: "实时页面预览", desc: "每完成一页就更新画布，用户能看到当前结果", accent: "#06b6d4", metric: "逐页可见" }
];

interface LandingPageProps {
  onNavigate: (route: AppRoute) => void;
  onStartGeneration?: (opts: {
    text: string;
    file: File | null;
    slideCount: number;
    slideCountMode: "auto" | "manual";
    style: string;
    generationMode?: GenerationMode;
    pptTypeId?: string;
    requirementIds?: string[];
    refineWithOpenAI: boolean;
    generateImages: boolean;
  }) => void;
}

export function LandingPage({ onNavigate, onStartGeneration }: LandingPageProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const [activeStep, setActiveStep] = useState(0);

  /* Form state */
  const [text, setText] = useState("");
  const [slideCount, setSlideCount] = useState(5);
  const [slideCountMode, setSlideCountMode] = useState<"auto" | "manual">("auto");
  const [style, setStyle] = useState<DeckSpec["style"]>("product");
  const [generationMode, setGenerationMode] = useState<GenerationMode>("standard");
  const [selectedPptTypeId, setSelectedPptTypeId] = useState("product-proposal");
  const [selectedRequirementIds, setSelectedRequirementIds] = useState<string[]>(DEFAULT_REQUIREMENT_IDS);
  const [refineWithOpenAI, setRefineWithOpenAI] = useState(true);
  const [generateImages, setGenerateImages] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadNotice, setUploadNotice] = useState("");

  /* Scroll reveal */
  useEffect(() => {
    const root = shellRef.current;
    if (!root) return;
    const targets = root.querySelectorAll<HTMLElement>(".reveal");
    if (!targets.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("revealed");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.1, rootMargin: "0px 0px -40px 0px" }
    );
    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  /* Auto-cycle workflow steps */
  useEffect(() => {
    const timer = setInterval(() => setActiveStep((s) => (s + 1) % steps.length), 2800);
    return () => clearInterval(timer);
  }, []);

  async function acceptUploadFile(file: File) {
    setSelectedFile(file);
    setUploadNotice(`${file.name} 已就绪，生成时由服务端解析正文。可补充 PPT 生成要求。`);
  }

  function clearFile() {
    setSelectedFile(null);
    setUploadNotice("");
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (onStartGeneration) {
      onStartGeneration({
        text,
        file: selectedFile,
        slideCount,
        slideCountMode,
        style,
        generationMode,
        pptTypeId: selectedPptTypeId,
        requirementIds: selectedRequirementIds,
        refineWithOpenAI,
        generateImages
      });
    } else {
      onNavigate("workspace");
    }
  }

  return (
    <div className="lp" ref={shellRef}>
      {/* ── Ambient background ── */}
      <div className="lp-aurora" aria-hidden="true">
        <div className="lp-aurora__blob lp-aurora__blob--1" />
        <div className="lp-aurora__blob lp-aurora__blob--2" />
        <div className="lp-aurora__blob lp-aurora__blob--3" />
        <div className="lp-aurora__blob lp-aurora__blob--4" />
      </div>
      <div className="lp-grid-bg" aria-hidden="true" />

      {/* ── Navbar ── */}
      <header className="lp-nav">
        <button className="lp-logo" type="button" onClick={() => onNavigate("home")}>
          <span className="lp-logo__mark"><Layers size={16} /></span>
          <span className="lp-logo__text">AGCPPT</span>
        </button>
        <nav className="lp-nav__links">
          <a href="#create">创建</a>
          <a href="#how">工作流</a>
          <a href="#features">能力</a>
        </nav>
        <button className="lp-nav__cta" type="button" onClick={() => document.getElementById("create")?.scrollIntoView({ behavior: "smooth" })}>
          <Presentation size={14} />
          开始创建
        </button>
      </header>

      {/* ══════════════════════════════════════════════
          HERO — Big statement + animated pipeline
       ══════════════════════════════════════════════ */}
      <section className="lp-hero">
        <div className="lp-hero__inner">
          <div className="lp-hero__badge">
            <span className="lp-status-dot" />
            <span className="lp-badge-shimmer" />
            可组合 PPTX · 分层交付
          </div>
          <h1 className="lp-hero__h1">
            <span>自动生成可编辑 PPT</span>
            <span className="lp-grad">按页预览与交付</span>
          </h1>
          <p className="lp-hero__sub">
            上传 Word、PDF 或 Markdown，生成可组合 PPTX。每页拆成独立图层，页面预览、审查结果和下载状态都能在工作流中确认。
          </p>

          <div className="lp-hero__visual" aria-hidden="true" />

          {/* Pipeline with format labels */}
          <div className="lp-pipeline">
            <div className="lp-pipeline__step">
              <FileText size={16} />
              <span>Word / PDF / MD</span>
            </div>
            <div className="lp-pipeline__arrow">
              <div className="lp-pipeline__particles" />
            </div>
            <div className="lp-pipeline__step lp-pipeline__step--ai">
              <Route size={16} />
              <span>编排流程</span>
            </div>
            <div className="lp-pipeline__arrow">
              <div className="lp-pipeline__particles" />
            </div>
            <div className="lp-pipeline__step">
              <Layers size={16} />
              <span>可编辑 PPTX</span>
            </div>
          </div>

          <div className="lp-hero__actions-hidden">
            <button className="lp-btn-primary" type="button" onClick={() => document.getElementById("create")?.scrollIntoView({ behavior: "smooth" })}>
              <Presentation size={16} />
              开始创建
            </button>
            <a className="lp-btn-ghost" href="#how">
              <Route size={15} />
              了解工作流
            </a>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════
          CREATE — Single-column: Preview banner + Form
       ══════════════════════════════════════════════ */}
      <section id="create" className="lp-create reveal">
        <div className="lp-create__inner">
          {/* Live Preview banner */}
          <div className="lp-create__preview">
            <ProductPreview activeStep={activeStep} />
            <div className="lp-slides">
              <div className="lp-slides__title"><Layers size={10} /> 页面预览</div>
              <div className="lp-mini-slide"><span className="lp-mini-slide__label">Cover</span><div className="lp-mini-slide__bar lp-mini-slide__bar--accent" /><div className="lp-mini-slide__bar lp-mini-slide__bar--short" /></div>
              <div className="lp-mini-slide"><span className="lp-mini-slide__label">Chart</span><div className="lp-mini-slide__bar lp-mini-slide__bar--short" /><div className="lp-mini-slide__chart"><i /><i /><i /><i /></div></div>
              <div className="lp-mini-slide"><span className="lp-mini-slide__label">List</span><div className="lp-mini-slide__bar lp-mini-slide__bar--accent lp-mini-slide__bar--med" /><div className="lp-mini-slide__dots"><i /><i /><i /></div></div>
              <div className="lp-mini-slide"><span className="lp-mini-slide__label">Summary</span><div className="lp-mini-slide__bar" /><div className="lp-mini-slide__bar lp-mini-slide__bar--accent lp-mini-slide__bar--short" /></div>
            </div>
          </div>

          {/* Form card */}
          <div className="lp-create__form-wrap">
            <div className="lp-create__header">
              <div className="lp-create__icon"><Presentation size={18} /></div>
              <div><h2>创建演示文稿</h2><p>上传文档或粘贴文本，生成可预览的汇报页面</p></div>
            </div>
            <GenerationSetupForm
              text={text}
              selectedFile={selectedFile}
              uploadNotice={uploadNotice}
              slideCount={slideCount}
              slideCountMode={slideCountMode}
              style={style}
              generationMode={generationMode}
              selectedPptTypeId={selectedPptTypeId}
              selectedRequirementIds={selectedRequirementIds}
              refineWithOpenAI={refineWithOpenAI}
              generateImages={generateImages}
              onTextChange={setText}
              onFileAccepted={acceptUploadFile}
              onUploadNoticeChange={setUploadNotice}
              onClearFile={clearFile}
              onSlideCountChange={setSlideCount}
              onSlideCountModeChange={setSlideCountMode}
              onStyleChange={setStyle}
              onGenerationModeChange={setGenerationMode}
              onPptTypeIdChange={setSelectedPptTypeId}
              onRequirementIdsChange={setSelectedRequirementIds}
              onRefineWithOpenAIChange={setRefineWithOpenAI}
              onGenerateImagesChange={setGenerateImages}
              onSubmit={handleSubmit}
            />
          </div>
        </div>
      </section>


      {/* ══════════════════════════════════════════════
          HOW IT WORKS — Horizontal animated timeline
       ══════════════════════════════════════════════ */}
      <section id="how" className="lp-how reveal">
        <div className="lp-how__inner">
          <div className="lp-section-header lp-section-header--center">
            <p className="lp-kicker">自动化工作流</p>
            <h2 className="lp-section__h2">六步生成流程</h2>
            <p className="lp-section__desc">每一步都有可见状态和可审查产物</p>
          </div>

          {/* Timeline with connecting line */}
          <div className="lp-timeline">
            <div className="lp-timeline__track">
              <div className="lp-timeline__progress" style={{ width: `${((activeStep + 1) / steps.length) * 100}%` }} />
            </div>
            <div className="lp-timeline__nodes">
              {steps.map((step, index) => (
                <button
                  type="button"
                  className={`lp-tl-node ${index === activeStep ? "active" : ""} ${index < activeStep ? "done" : ""}`}
                  key={step.label}
                  onClick={() => setActiveStep(index)}
                >
                  <div className="lp-tl-node__dot">
                    {step.icon}
                  </div>
                  <strong>{step.label}</strong>
                  <span>{step.desc}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════
          FEATURES — Bento grid
       ══════════════════════════════════════════════ */}
      <section id="features" className="lp-features reveal">
        <div className="lp-features__inner">
          <div className="lp-section-header lp-section-header--center">
            <p className="lp-kicker">核心能力</p>
            <h2 className="lp-section__h2">为可编辑交付而设计</h2>
          </div>
          <div className="lp-bento">
            {features.map((feature, i) => (
              <article className={`lp-bento__card`} key={feature.title}>
                <div className="lp-bento__icon" style={{ "--feat-accent": feature.accent } as React.CSSProperties}>
                  {feature.icon}
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.desc}</p>
                <span className="lp-bento__metric">{feature.metric}</span>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA — Full-width gradient band ── */}
      <section className="lp-final-cta reveal">
        <div className="lp-final-cta__inner">
          <Presentation size={28} className="lp-final-cta__sparkle" />
          <h2>生成可交付的演示文稿</h2>
          <p>先看页面预览，再下载可继续编辑的 PPTX。</p>
          <button className="lp-btn-primary lp-btn--lg" type="button" onClick={() => document.getElementById("create")?.scrollIntoView({ behavior: "smooth" })}>
            <Presentation size={18} />
            开始创建
          </button>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="lp-footer">
        <div className="lp-footer__top">
          <div className="lp-footer__brand">
            <span className="lp-logo__mark"><Layers size={14} /></span>
            <strong>AGCPPT</strong>
          </div>
          <nav className="lp-footer__nav">
            <a href="#create">创建</a>
            <a href="#how">工作流</a>
            <a href="#features">能力</a>
          </nav>
        </div>
        <div className="lp-footer__bottom">
          <span>© 2026 AGCPPT. All rights reserved.</span>
          <span>Composable PPTX · Editable Delivery</span>
        </div>
      </footer>
    </div>
  );
}

/* ── Product Preview Component ── */
function ProductPreview({ activeStep }: { activeStep: number }) {
  const stageLabels = ["文件解析中...", "资料整理中...", "页面规划中...", "页面生成中...", "质量审查中...", "准备交付"];
  return (
    <div className="lp-window">
      <div className="lp-window__bar">
        <div className="lp-dots"><i /><i /><i /></div>
        <span>AGCPPT Workspace</span>
        <span className="lp-badge-live">Live</span>
      </div>
      <div className="lp-window__body">
        <div className="lp-demo-left">
          <div className="lp-demo-slide">
            <span className="lp-demo-num">SLIDE 04</span>
            <strong>行业竞争力分析</strong>
            <p>系统拆解为标题、图表、文本、素材图层和备注。</p>
            <div className="lp-demo-bars">
              <div className="lp-bar lp-bar--a"><span>Q1</span></div>
              <div className="lp-bar lp-bar--b"><span>Q2</span></div>
              <div className="lp-bar lp-bar--c"><span>Q3</span></div>
              <div className="lp-bar lp-bar--d"><span>Q4</span></div>
            </div>
          </div>
        </div>
        <div className="lp-demo-right">
          <div className="lp-demo-progress">
            <div className="lp-demo-progress-bar" style={{ width: `${((activeStep + 1) / steps.length) * 100}%` }} />
          </div>
          <span className="lp-demo-status">{stageLabels[activeStep]}</span>
          {["标题文本", "原生图表", "图片素材", "讲者备注", "审查批注"].map((name, index) => (
            <div className={`lp-layer-chip ${index <= activeStep ? "active" : ""}`} key={name}>
              <span className="lp-layer-n">{String(index + 1).padStart(2, "0")}</span>
              {name}
              {index <= activeStep && <CheckCircle2 size={12} className="lp-chip-check" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
