import { AlertTriangle, BarChart3, ChevronDown, Circle, FileText, Image, Layers, Loader2, RefreshCw, Square, Type } from "lucide-react";
import type { ReactNode } from "react";
import type { DeckSpec, Layer, LayerGroup } from "../../shared/schema";
import type { WorkflowRun } from "../../shared/workflowSchema";
import { getArtifactSummaries, compactArtifact } from "../utils/workflowUtils";
import { getImageAssetSummary, getRetryableWorkflowStages } from "../workflowView";

export function InspectorSection(props: { children: ReactNode; icon: ReactNode; title: string }) {
  return (
    <section className="inspector-section">
      <div className="section-title">
        {props.icon}
        <span>{props.title}</span>
      </div>
      {props.children}
    </section>
  );
}

export function ReviewPanel({ deck, slideId, workflowRun }: { deck: DeckSpec; slideId: string; workflowRun: WorkflowRun | null }) {
  const slideReview = deck.workflow?.slideReviews.find((review) => review.slideId === slideId);
  const logicIssues = workflowRun?.artifacts.logicReview?.issues.filter((issue) => !issue.slideId || issue.slideId === slideId) ?? [];
  const visualIssues = workflowRun?.artifacts.visualReview?.issues.filter((issue) => !issue.slideId || issue.slideId === slideId) ?? [];
  const workflowIssues = [...logicIssues, ...visualIssues];

  if (!slideReview && deck.reviewChecklist.length === 0 && workflowIssues.length === 0) {
    return <p className="muted-copy">暂无审查记录。</p>;
  }

  return (
    <div className="review-panel">
      {workflowIssues.map((issue) => (
        <div className={`review-item ${issue.severity === "error" ? "fail" : issue.severity}`} key={issue.id}>
          <span>{issue.severity}</span>
          <strong>{issue.layerId ? `${issue.slideId ?? "全局"} / ${issue.layerId}` : issue.slideId ?? "全局"}</strong>
          <p>{issue.message}</p>
          <p>{issue.suggestion}</p>
        </div>
      ))}
      {slideReview?.checks.map((check) => (
        <div className={`review-item ${check.status}`} key={check.name}>
          <span>{check.status}</span>
          <strong>{check.name}</strong>
          <p>{check.note}</p>
        </div>
      ))}
      {slideReview?.repairPlan && <p className="repair-plan">{slideReview.repairPlan}</p>}
      {!slideReview &&
        deck.reviewChecklist.map((item, index) => (
          <div className="review-item pass" key={`${item}-${index}`}>
            <span>check</span>
            <strong>{item}</strong>
          </div>
        ))}
    </div>
  );
}

export function BriefPanel({ run }: { run: WorkflowRun }) {
  const brief = run.artifacts.contentBrief;
  if (!brief) return <p className="muted-copy">等待主题提炼完成。</p>;
  return (
    <div className="artifact-panel">
      <strong>{brief.topic}</strong>
      <p>目标受众：{brief.audience}</p>
      <ul>
        {brief.coreClaims.slice(0, 3).map((claim) => (
          <li key={claim}>{claim}</li>
        ))}
      </ul>
    </div>
  );
}

export function ResearchPanel({ run }: { run: WorkflowRun }) {
  const research = run.artifacts.researchPack;
  if (!research) return <p className="muted-copy">等待联网研究完成。</p>;
  return (
    <div className={`artifact-panel research-status-${research.status}`}>
      <strong>
        {research.status === "completed"
          ? "研究资料已整理"
          : research.status === "source-only"
            ? "外部搜索失败，已使用原文依据"
            : research.status === "failed"
              ? "联网研究失败"
              : "研究已跳过"}
      </strong>
      {research.error && <p>{research.error}</p>}
      {research.citations.length === 0 && <p>暂无可引用资料；系统保留失败或空结果状态，不会假装完成。</p>}
      <div className="citation-list">
        {research.citations.slice(0, 4).map((citation) => (
          <a href={citation.url} target="_blank" rel="noreferrer" key={citation.id}>
            <span>{citation.source}</span>
            <strong>{citation.title}</strong>
            <p>{citation.usablePoint}</p>
          </a>
        ))}
      </div>
    </div>
  );
}

export function ImageAssetsPanel({
  run,
  retryingKey,
  onRetry
}: {
  run: WorkflowRun;
  retryingKey: string;
  onRetry: (slideId: string, layerId: string) => void;
}) {
  const assets = run.artifacts.generatedAssets ?? [];
  const prompts = run.artifacts.imagePrompts ?? [];
  const summary = getImageAssetSummary(run);
  return (
    <div className="asset-panel">
      <div className="asset-summary">
        <span>{summary.generated} 已生成</span>
        <span>{summary.error} 失败</span>
        <span>{summary.skipped} 未开启</span>
      </div>
      {prompts.slice(0, 6).map((prompt) => {
        const asset = assets.find((item) => item.slideId === prompt.slideId && item.layerId === prompt.layerId);
        return (
          <details className={`asset-item ${asset?.status ?? "pending"}`} key={prompt.id}>
            <summary>
              <Image size={15} />
              <strong>{prompt.slideId} / {prompt.layerId}</strong>
              <span>{asset?.status ?? "pending"}</span>
            </summary>
            <button
              className="asset-retry-button"
              type="button"
              disabled={retryingKey === `${prompt.slideId}/${prompt.layerId}`}
              onClick={() => onRetry(prompt.slideId, prompt.layerId)}
            >
              {retryingKey === `${prompt.slideId}/${prompt.layerId}` ? <Loader2 className="spin" size={13} /> : <RefreshCw size={13} />}
              重试此素材层
            </button>
            {asset?.url && (
              <div className="asset-thumb">
                <img src={asset.url} alt={prompt.alt} />
              </div>
            )}
            <p>{prompt.prompt}</p>
            <small>{prompt.negativePrompt}</small>
            {asset?.error && <p>{asset.error}</p>}
          </details>
        );
      })}
    </div>
  );
}

export function RepairPanel({ run }: { run: WorkflowRun }) {
  const patches = run.artifacts.repairPatches ?? [];
  if (patches.length === 0) return <p className="muted-copy">暂无修复记录。</p>;
  return (
    <div className="repair-list">
      {patches.map((patch) => (
        <div className={`repair-item ${patch.status}`} key={patch.id}>
          <span>{patch.status}</span>
          <strong>{patch.slideId ? `${patch.slideId}${patch.layerId ? ` / ${patch.layerId}` : ""}` : "全局"}</strong>
          <p>{patch.reason}</p>
          <p>{patch.changeSummary}</p>
        </div>
      ))}
    </div>
  );
}

export function ArtifactPanel({ run }: { run: WorkflowRun }) {
  return (
    <div className="artifact-json-list">
      {getArtifactSummaries(run).map((artifact) => (
        <details className={`artifact-json ${artifact.status}`} key={artifact.key}>
          <summary>
            <strong>{artifact.key}</strong>
            <span>{String(artifact.status)}</span>
          </summary>
          <p>{artifact.summary}</p>
          {artifact.data ? <pre>{JSON.stringify(compactArtifact(artifact.data), null, 2)}</pre> : null}
        </details>
      ))}
    </div>
  );
}

export function WorkflowRunPanel({
  run,
  retryingStageId,
  onRetryStage
}: {
  run: WorkflowRun;
  retryingStageId: string;
  onRetryStage: (stageId: string) => void;
}) {
  const completedCount = run.stages.filter((stage) => stage.status === "completed").length;
  const attentionCount = run.stages.filter((stage) => stage.status === "warning" || stage.status === "failed").length;
  const retryableStageIds = new Set(getRetryableWorkflowStages(run).map((stage) => stage.id));
  return (
    <details className="workflow-panel" open>
      <summary>
        <div className="section-title">
          <Layers size={17} />
          <span>20 阶段主控流水线</span>
        </div>
        <div className="workflow-summary">
          <span>{completedCount}/{run.stages.length} 完成</span>
          {attentionCount > 0 && <span>{attentionCount} 个需关注</span>}
        </div>
        <ChevronDown className="summary-chevron" size={16} />
      </summary>
        <div className="workflow-body">
        <div className="workflow-stages">
          {run.stages.map((stage) => (
            <div className={`workflow-stage ${stage.status}`} key={stage.id}>
              <span>{stage.status}</span>
              <strong>{stage.name}</strong>
              <p>{stage.owner}</p>
              <p>{stage.error || stage.summary}</p>
              {retryableStageIds.has(stage.id) && (
                <button
                  className="stage-retry-button"
                  type="button"
                  disabled={Boolean(retryingStageId)}
                  onClick={() => onRetryStage(stage.id)}
                >
                  {retryingStageId === stage.id ? <Loader2 className="spin" size={12} /> : <RefreshCw size={12} />}
                  {retryingStageId === stage.id ? "重跑中" : "从此阶段重跑"}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}

export function LayerList({
  layers,
  groups,
  slideId,
  onTextLayerEdit,
  hoveredLayerId,
  onLayerHover
}: {
  layers: Layer[];
  groups: LayerGroup[];
  slideId: string;
  onTextLayerEdit: (slideId: string, layerId: string, value: string) => void;
  hoveredLayerId?: string | null;
  onLayerHover?: (id: string | null) => void;
}) {
  const layerById = new Map(layers.map((layer) => [layer.id, layer]));
  return (
    <div className="layer-list" onMouseLeave={() => onLayerHover?.(null)}>
      {groups.map((group) => (
        <div key={group.id} className="layer-group">
          <div className="group-heading">
            <strong>{group.name}</strong>
            <span>{group.layerIds.length} 层</span>
          </div>
          <p>{group.purpose}</p>
          {group.layerIds
            .map((id) => layerById.get(id))
            .filter((layer): layer is Layer => Boolean(layer))
            .map((layer) => (
              <details
                key={layer.id}
                className={`layer-item ${hoveredLayerId === layer.id ? "hovered" : ""}`}
                onMouseEnter={() => onLayerHover?.(layer.id)}
              >
                <summary>
                  {layer.kind === "text" && <Type size={15} />}
                  {layer.kind === "shape" && <Square size={15} />}
                  {layer.kind === "image" && <Image size={15} />}
                  {layer.kind === "chart" && <BarChart3 size={15} />}
                  <span>{layer.order}</span>
                  <strong>{layer.name}</strong>
                </summary>
                <div className="layer-detail">
                  <p className="layer-prompt">{layer.layerPrompt}</p>
                  <p>
                    {layer.kind === "text" && layer.text}
                    {layer.kind === "shape" && `${layer.shape} ${layer.fill ?? ""}`}
                    {layer.kind === "image" && layer.prompt}
                    {layer.kind === "chart" && `${layer.chartType} ${layer.categories.join(" / ")}`}
                  </p>
                  {layer.kind === "text" && (
                    <label className="layer-edit-field">
                      <span>编辑此文本层</span>
                      <textarea
                        value={layer.text}
                        onChange={(event) => onTextLayerEdit(slideId, layer.id, event.target.value)}
                      />
                    </label>
                  )}
                </div>
              </details>
            ))}
        </div>
      ))}
    </div>
  );
}

export function Metric(props: { label: string; value: string }) {
  return (
    <div className="metric">
      <span>{props.label}</span>
      <strong>{props.value}</strong>
    </div>
  );
}
