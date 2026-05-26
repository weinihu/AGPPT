import { Component, type ErrorInfo, type ReactNode } from "react";

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  error: Error | null;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("AGCPPT render error", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <main className="app-error-boundary" role="alert">
        <div className="app-error-boundary__card">
          <span>AGCPPT</span>
          <h1>页面遇到问题</h1>
          <p>页面显示遇到问题，但不会再出现纯白屏。请刷新后重试；如果刚才正在生成，后台任务不会被误标为完成。</p>
          <pre>{this.state.error.message}</pre>
          <div className="app-error-boundary__actions">
            <button type="button" onClick={() => window.location.reload()}>刷新页面</button>
            <button
              type="button"
              onClick={() => {
                window.history.pushState(null, "", "/");
                window.location.reload();
              }}
            >
              返回首页
            </button>
          </div>
        </div>
      </main>
    );
  }
}
