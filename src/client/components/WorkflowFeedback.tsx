import { AlertTriangle, CheckCircle2, Circle, Clock3, Download, Loader2 } from "lucide-react";
import type { WorkflowRun } from "../../shared/workflowSchema";
import { getCustomerProgressSummary, getImageAssetSummary, getWorkflowArtifactProgress } from "../workflowView";
import type { PptxActionStatus } from "../pptxAction";
import type { GenerationStageState, WorkflowGenerationStage } from "../utils/workflowUtils";

const workflowPhases = [
  { label: "读取资料", range: [0, 3] },
  { label: "规划页面", range: [3, 7] },
  { label: "确定风格", range: [7, 11] },
  { label: "生成预览", range: [11, 14] },
  { label: "检查修改", range: [14, 20] },
  { label: "打包下载", range: [20, 23] }
] as const;

export function GenerationFeedback(props: {
  error: string;
  gptWarning: string;
  messages: string[];
  stages: WorkflowGenerationStage[];
}) {
  const latestMessage = props.messages.at(-1);
  const recentMessages = props.messages.slice(-5);
  const completedCount = props.stages.filter((stage) => stage.state === "done").length;
  const attentionCount = props.stages.filter((stage) => stage.state === "warning" || stage.state === "error").length;
  const progressPercent = Math.round((completedCount / Math.max(1, props.stages.length)) * 100);
  const activeStage =
    props.stages.find((stage) => stage.state === "running") ??
    props.stages.find((stage) => stage.state === "error" || stage.state === "warning") ??
    props.stages.find((stage) => stage.state === "waiting") ??
    props.stages.at(-1);
  const activeStageLabel =
    activeStage?.state === "warning" || activeStage?.state === "error"
      ? "需要处理"
      : activeStage?.state === "done"
        ? "最后一步"
        : "当前步骤";

  return (
    <div className="generation-feedback compact" aria-live="polite">
      <div className="pipeline-compact">
        <div className="pipeline-current">
          <span className={`pipeline-current-icon ${activeStage?.state ?? "waiting"}`}>
            <StageIcon state={activeStage?.state ?? "waiting"} />
          </span>
          <div>
            <span>{activeStageLabel}</span>
            <strong>{activeStage?.title ?? "等待生成"}</strong>
            <p>{activeStage ? activeStage.detail : "等待开始"}</p>
          </div>
        </div>
        <div className="pipeline-score">
          <strong>{progressPercent}%</strong>
          <span>整体进度</span>
          {attentionCount > 0 && <em>{attentionCount} 个问题</em>}
        </div>
      </div>

      <div className="phase-strip" aria-label="生成步骤概览">
        {workflowPhases.map((phase) => {
          const phaseStages = props.stages.slice(phase.range[0], phase.range[1]);
          const phaseState = getPhaseState(phaseStages);
          const finished = phaseStages.filter((stage) => stage.state === "done" || stage.state === "skipped").length;
          return (
            <div className={`phase-card ${phaseState}`} key={phase.label}>
              <span>{phase.label}</span>
              <strong>{formatPhaseStateLabel(phaseState, finished, phaseStages.length)}</strong>
            </div>
          );
        })}
      </div>

      <details className="stage-details">
        <summary>查看详细进度</summary>
        <div className="stage-strip" aria-label="详细执行状态">
          {props.stages.map((stage, index) => (
            <span className={`stage-dot ${stage.state}`} title={`${index + 1}. ${stage.title}: ${stage.detail}`} key={stage.id}>
              {String(index + 1).padStart(2, "0")}
            </span>
          ))}
        </div>
      </details>

      {(latestMessage || props.gptWarning || props.error) && (
        <div className={`activity-strip ${props.error ? "error" : props.gptWarning ? "warning" : ""}`}>
          {props.error || props.gptWarning ? <AlertTriangle size={17} /> : <Clock3 size={17} />}
          <span>{props.error || props.gptWarning || latestMessage}</span>
        </div>
      )}

      {recentMessages.length > 1 && (
        <ol className="activity-feed">
          {recentMessages.map((message, index) => (
            <li key={`${message}-${index}`}>{message}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

function getPhaseState(stages: WorkflowGenerationStage[]): GenerationStageState {
  if (stages.some((stage) => stage.state === "error")) return "error";
  if (stages.some((stage) => stage.state === "warning")) return "warning";
  if (stages.some((stage) => stage.state === "running")) return "running";
  if (stages.length > 0 && stages.every((stage) => stage.state === "done" || stage.state === "skipped")) return "done";
  if (stages.some((stage) => stage.state === "done")) return "running";
  return "waiting";
}

export function ArtifactProgressGrid({ run }: { run: WorkflowRun }) {
  const artifacts = getWorkflowArtifactProgress(run);
  const availableCount = artifacts.filter((artifact) => artifact.status !== "pending").length;
  const attentionCount = artifacts.filter((artifact) => artifact.status === "attention").length;
  return (
    <section className="artifact-progress-card" aria-label="生成结果明细">
      <div className="artifact-progress-head">
        <div>
          <span>生成结果</span>
          <strong>{availableCount}/{artifacts.length} 已更新</strong>
        </div>
        <p>{attentionCount > 0 ? `${attentionCount} 项需关注` : "页面、检查记录和下载文件会自动保留"}</p>
      </div>
      <div className="artifact-progress-grid">
        {artifacts.map((artifact) => (
          <div className={`artifact-progress-item ${artifact.status}`} key={artifact.key} title={artifact.summary}>
            <span>{formatArtifactStatus(artifact.status)}</span>
            <strong>{artifact.label}</strong>
            <p>{artifact.summary}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function CustomerDeliveryPanel({ run }: { run: WorkflowRun }) {
  const summary = getCustomerProgressSummary(run);
  const imageSummary = getImageAssetSummary(run);
  const readySlides = run.artifacts.deckSpec?.slides.length ?? run.artifacts.slideVisualReferences?.filter((item) => item.status === "generated").length ?? 0;
  const issueCount = (run.artifacts.logicReview?.issues.length ?? 0) + (run.artifacts.visualReview?.issues.length ?? 0);
  const progressPercent = Math.round((summary.completedPhaseCount / Math.max(1, summary.totalPhaseCount)) * 100);
  return (
    <section className="customer-delivery-panel" aria-label="生成进度">
      <div className="customer-delivery-head">
        <div>
          <span>当前进度</span>
          <strong>{summary.currentLabel}</strong>
          <p>{summary.currentDetail}</p>
        </div>
        <div className="customer-delivery-score">
          <strong>{progressPercent}%</strong>
          <span>整体进度</span>
        </div>
      </div>
      <div className="customer-phase-row">
        {summary.phaseCards.map((phase) => (
          <div className={`customer-phase ${phase.state}`} key={phase.id}>
            <span>{phase.label}</span>
            <strong>{formatCustomerPhaseLabel(phase.state, phase.completed, phase.total)}</strong>
          </div>
        ))}
      </div>
      <div className="customer-result-row">
        <div>
          <span>页面预览</span>
          <strong>{readySlides}/{run.slideCount}</strong>
          <p>每完成一页，就在中间预览区显示当前结果。</p>
        </div>
        <div>
          <span>补充图片</span>
          <strong>{imageSummary.generated}/{imageSummary.total}</strong>
          <p>图片没有生成成功时，会提示并允许单独重试。</p>
        </div>
        <div>
          <span>待处理问题</span>
          <strong>{issueCount}</strong>
          <p>这里只显示会影响交付的问题。</p>
        </div>
      </div>
    </section>
  );
}

function formatPhaseStateLabel(state: GenerationStageState, _completed: number, _total: number) {
  if (state === "done") return "已完成";
  if (state === "running") return "进行中";
  if (state === "warning") return "需确认";
  if (state === "error") return "需处理";
  if (state === "skipped") return "已跳过";
  return "等待中";
}

function formatCustomerPhaseLabel(state: string, _completed: number, _total: number) {
  if (state === "done") return "已完成";
  if (state === "running") return "进行中";
  if (state === "warning") return "需确认";
  if (state === "error") return "需处理";
  return "等待中";
}

function formatArtifactStatus(status: string) {
  if (status === "ready") return "已完成";
  if (status === "attention") return "需关注";
  return "等待中";
}

export function StageIcon({ state }: { state: GenerationStageState }) {
  if (state === "done") return <CheckCircle2 size={17} />;
  if (state === "running") return <Loader2 className="spin" size={17} />;
  if (state === "warning" || state === "error") return <AlertTriangle size={17} />;
  if (state === "skipped") return <Circle size={17} />;
  return <Clock3 size={17} />;
}

export function PptxStatusCard(props: {
  disabled: boolean;
  fileName: string;
  label: string;
  onDownload: () => void;
  status: PptxActionStatus;
}) {
  const isReady = props.status === "ready";
  const isExporting = props.status === "exporting";
  const title = isReady ? "PPT 文件已生成" : isExporting ? "正在打包 PPT" : "等待打包 PPT";
  const detail = isReady
    ? `${props.fileName} 已准备好，可在 PowerPoint / WPS 中继续编辑。`
    : isExporting
      ? "正在生成可下载文件"
      : "等待生成完成";

  return (
    <div className={`pptx-status-card ${props.status}`}>
      <span className="pptx-status-icon">
        {isReady ? <CheckCircle2 size={18} /> : isExporting ? <Loader2 className="spin" size={18} /> : <Download size={18} />}
      </span>
      <div>
        <strong>{title}</strong>
        <p>{detail}</p>
      </div>
      <button className="secondary-button" type="button" onClick={props.onDownload} disabled={props.disabled}>
        {isExporting ? <Loader2 className="spin" size={16} /> : <Download size={16} />}
        {props.label}
      </button>
    </div>
  );
}
