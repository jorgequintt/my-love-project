import { Component, type ReactNode } from 'react';
import { remoteLog } from '../net/remoteLog';
import { Screen } from './Screen';
import { primaryButton } from './theme';

/**
 * Si algo se rompe al dibujar (por ejemplo, el teléfono no deja crear la escena 3D después de quedarse sin memoria),
 * en vez de quedar la pantalla vacía se avisa y se puede volver a intentar. El error se le cuenta al servidor.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: { componentStack?: string | null }) {
    remoteLog('se rompió', `${error instanceof Error ? `${error.name}: ${error.message}\n${error.stack ?? ''}` : String(error)}\n${info.componentStack ?? ''}`);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Screen style={{ justifyContent: 'center', alignItems: 'center', gap: 16, paddingInline: 24, textAlign: 'center' }}>
        <p style={{ margin: 0 }}>Algo se trabó al abrir el jardín.</p>
        <button style={primaryButton()} onClick={() => location.reload()}>
          Volver a intentar
        </button>
      </Screen>
    );
  }
}
