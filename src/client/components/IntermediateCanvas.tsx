import { Layers, Loader2 } from "lucide-react";
import type { WorkflowRun } from "../../shared/workflowSchema";
import { getSlideCustomerPreview } from "../workflowView";

export function IntermediateCanvas({
  run,
  selectedSlide,
  setSelectedSlide
}: {
  run: WorkflowRun;
  selectedSlide: number;
  setSelectedSlide: (index: number) => void;
}) {
  const slideContents = run.artifacts.slideContents ?? [];
  const layerPlans = run.artifacts.slideLayerPlans ?? [];
  
  // Choose the best available skeleton data
  const hasLayers = layerPlans.length > 0;
  const hasContents = slideContents.length > 0;
  const slideCount = Math.max(run.slideCount, hasLayers ? layerPlans.length : slideContents.length);
  
  const currentSlideIndex = Math.min(selectedSlide, slideCount - 1);
  const currentContent = slideContents[currentSlideIndex];
  const currentPlan = layerPlans[currentSlideIndex];
  const currentPreview = getSlideCustomerPreview(run, currentSlideIndex);

  // If we have nothing yet, show a global loading state
  if (!hasContents && !hasLayers) {
    return (
      <div className="empty-state streaming-state">
        <div className="streaming-pulse"><Loader2 size={42} className="spin" /></div>
        <h2>正在读取资料...</h2>
        <p>正在整理重点，并规划 {run.slideCount} 页内容。</p>
      </div>
    );
  }

  return (
    <div className="preview-workbench progressive-workbench">
      <div className="slide-rail" aria-label="页面缩略导航">
        {Array.from({ length: slideCount }).map((_, index) => {
          const content = slideContents[index];
          const plan = layerPlans[index];
          const isActive = index === currentSlideIndex;
          return (
            <button
              className={`slide-thumb ${isActive ? "active" : ""} ${plan ? "has-plan" : content ? "has-content" : "pending"}`}
              type="button"
              key={index}
              onClick={() => setSelectedSlide(index)}
            >
              <span>{String(index + 1).padStart(2, "0")}</span>
              <strong>{plan?.title || content?.title || `第 ${index + 1} 页`}</strong>
            </button>
          );
        })}
      </div>
      
      <div className="stage-area progressive-stage">
        <div className="slide-canvas skeleton-canvas">
          {currentPreview.previewKind === "visual-reference" && currentPreview.imageUrl ? (
            <div className="slide-visual-reference-preview">
              <img src={currentPreview.imageUrl} alt={currentPreview.title} />
              <div className="visual-reference-caption">
                <strong>{currentPreview.title}</strong>
                <span>{currentPreview.statusLabel}</span>
              </div>
            </div>
          ) : currentPlan ? (
            // Render layer plan skeletons
            currentPlan.layers.map((layer) => (
              <div
                key={layer.id}
                className={`skeleton-layer ${layer.type}`}
                style={{
                  left: `${layer.x * 100}%`,
                  top: `${layer.y * 100}%`,
                  width: `${layer.w * 100}%`,
                  height: `${layer.h * 100}%`,
                  zIndex: layer.zIndex
                }}
              >
                {layer.type === "text" && <div className="skeleton-text-lines" />}
                {layer.type === "image" && <div className="skeleton-image-placeholder" />}
                {layer.type === "chart" && <div className="skeleton-chart-placeholder" />}
              </div>
            ))
          ) : currentContent ? (
            // Render content text layout
            <div className="skeleton-content-layout">
              <h2 className="skeleton-title">{currentContent.title}</h2>
              <ul className="skeleton-bullets">
                {currentContent.bullets.map((bullet, i) => (
                  <li key={i}>{bullet}</li>
                ))}
              </ul>
              {currentContent.chartSuggestion && (
                <div className="skeleton-chart-hint">建议图表：{currentContent.chartSuggestion}</div>
              )}
            </div>
          ) : (
             <div className="skeleton-waiting">
               <Loader2 className="spin" size={24} />
               <span>等待生成这一页</span>
             </div>
          )}
        </div>
      </div>
      
      <div className="deck-summary skeleton-summary">
        <div className="metric">
           <span>当前进度</span>
           <strong>{hasLayers ? "正在整理页面结构" : "正在生成页面内容"}</strong>
        </div>
      </div>
    </div>
  );
}
