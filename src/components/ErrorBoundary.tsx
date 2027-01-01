import { Component, type ReactNode } from 'react';

interface Props { children: ReactNode }
interface State { error: Error | null }

export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 40, fontFamily: 'Inter, sans-serif', maxWidth: 700, margin: '0 auto' }}>
          <h1 style={{ color: '#EF4444', fontSize: 28 }}>⚠ Ошибка рендеринга</h1>
          <div style={{ background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: 12, padding: 20, marginTop: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>{this.state.error.name}</div>
            <div style={{ color: '#7F1D1D', fontSize: 14 }}>{this.state.error.message}</div>
          </div>
          <pre style={{ background: '#1A1D23', color: '#E5E7EB', borderRadius: 12, padding: 16, marginTop: 16, fontSize: 12, overflow: 'auto', maxHeight: 400 }}>
            {this.state.error.stack}
          </pre>
          <button
            onClick={() => window.location.reload()}
            style={{ marginTop: 20, padding: '12px 24px', background: '#4F46E5', color: 'white', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
          >
            Перезагрузить
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
