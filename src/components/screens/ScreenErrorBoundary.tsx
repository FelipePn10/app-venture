import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * Falha ao carregar ou desenhar a tela (rede caiu no meio do carregamento,
 * erro de renderização) mostra um aviso com saída, em vez de deixar a janela
 * inteira em branco.
 */
export class ScreenErrorBoundary extends Component<{ children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null };

  static getDerivedStateFromError(erro: Error) {
    return { erro };
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error("Falha na tela:", erro, info.componentStack);
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="erp-empty" role="alert" style={{ padding: 24 }}>
        <p>Esta tela não pôde ser aberta. Verifique a conexão com o servidor e tente de novo.</p>
        {/* O carregamento que falhou fica guardado pelo navegador: só recarregar a janela tenta de novo. */}
        <button type="button" className="erp-btn erp-btn-primary" onClick={() => window.location.reload()}>Recarregar a janela</button>
      </div>
    );
  }
}
