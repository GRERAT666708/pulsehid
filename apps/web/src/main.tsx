import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, I18nProvider } from '@pulsehid/web-ui';

interface ErrorBoundaryState {
  error: Error | null;
}

class RootErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[PulseHID] Uncaught render error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      const isZh = (navigator.language || '').toLowerCase().startsWith('zh');
      return (
        <div
          style={{
            minHeight: '100vh',
            padding: 32,
            fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
            background: '#141518',
            color: '#f5f5f7',
          }}
        >
          <h2 style={{ marginTop: 0 }}>
            {isZh ? 'PulseHID 界面渲染异常' : 'PulseHID Rendering Error'}
          </h2>
          <pre
            style={{
              padding: 14,
              borderRadius: 10,
              background: '#1d1f24',
              overflow: 'auto',
              fontSize: 12.5,
              color: '#ff8a80',
            }}
          >
            {this.state.error.stack || this.state.error.message}
          </pre>
          <button
            onClick={() => window.location.reload()}
            style={{
              marginTop: 12,
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              background: '#0a84ff',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            {isZh ? '重新加载界面' : 'Reload App'}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <I18nProvider>
        <App />
      </I18nProvider>
    </RootErrorBoundary>
  </StrictMode>,
);
