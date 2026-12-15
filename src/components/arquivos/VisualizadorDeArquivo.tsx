import { lazy, Suspense, useEffect, useState } from "react";
import { baixarConteudo, tamanhoLegivel, visualizavel, type FormatoArquivo } from "@/services/arquivosService";
import { downloadBlob } from "@/services/fileDownload";

// Os visualizadores pesados (PDF, 3D, DXF) só carregam quando alguém abre um
// arquivo daquele tipo: a tela comum não paga o peso das bibliotecas.
const VisualizadorPdf = lazy(() => import("./VisualizadorPdf"));
const Visualizador3D = lazy(() => import("./Visualizador3D"));
const VisualizadorDxf = lazy(() => import("./VisualizadorDxf"));

export interface ArquivoParaVer {
  nome: string;
  formato: FormatoArquivo;
  tamanho: number;
  tipo_conteudo?: string;
  /** Endereço autenticado do conteúdo (rota .../download). */
  url: string;
  /** Linha de identificação: documento e revisão. */
  legenda?: string;
}

function extensao(nome: string): string {
  return nome.toLowerCase().split(".").pop() ?? "";
}

export function VisualizadorDeArquivo({ arquivo, onFechar }: { arquivo: ArquivoParaVer; onFechar: () => void }): JSX.Element {
  const [conteudo, setConteudo] = useState<Blob | null>(null);
  const [erro, setErro] = useState("");
  const podeVer = visualizavel(arquivo);

  useEffect(() => {
    // Fechar ou trocar de arquivo interrompe o download (arquivo de CAD é grande).
    const ctl = new AbortController();
    setConteudo(null);
    setErro("");
    baixarConteudo(arquivo.url, ctl.signal)
      .then((b) => { if (!ctl.signal.aborted) setConteudo(b); })
      .catch((e: unknown) => { if (!ctl.signal.aborted) setErro(e instanceof Error ? e.message : "Não foi possível abrir o arquivo."); });
    return () => ctl.abort();
  }, [arquivo.url]);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onFechar(); } };
    window.addEventListener("keydown", aoTeclar, true);
    return () => window.removeEventListener("keydown", aoTeclar, true);
  }, [onFechar]);

  // Criado e revogado no MESMO efeito: com useMemo, o StrictMode revogava a URL
  // ainda em uso e a recriação vazava.
  const [urlLocal, setUrlLocal] = useState("");
  useEffect(() => {
    if (!conteudo) { setUrlLocal(""); return; }
    const u = URL.createObjectURL(conteudo);
    setUrlLocal(u);
    return () => URL.revokeObjectURL(u);
  }, [conteudo]);

  function corpo(): JSX.Element {
    if (erro) return <div className="erp-empty">{erro}</div>;
    if (!conteudo) return <div className="erp-empty">Carregando {arquivo.nome} ({tamanhoLegivel(arquivo.tamanho)})…</div>;
    // A URL local nasce num efeito, um render DEPOIS do conteúdo: sem ela o
    // visualizador DXF recebia url "" e falhava (QA-058).
    const precisaDeUrl = arquivo.formato === "IMAGEM" || arquivo.formato === "VIDEO" || arquivo.formato === "DXF";
    if (podeVer && precisaDeUrl && !urlLocal) return <div className="erp-empty">Abrindo {arquivo.nome}…</div>;
    if (!podeVer) {
      return (
        <div className="erp-empty">
          Este formato não abre no visualizador do ERP. Baixe o arquivo e abra no programa próprio (CAD, planilha etc.).
        </div>
      );
    }
    switch (arquivo.formato) {
      case "PDF":
        return <VisualizadorPdf conteudo={conteudo} />;
      case "IMAGEM":
        return <div className="erp-visualizador-imagem"><img src={urlLocal} alt={arquivo.nome} /></div>;
      case "VIDEO":
        return <video className="erp-visualizador-video" src={urlLocal} controls />;
      case "DXF":
        return <VisualizadorDxf url={urlLocal} />;
      default:
        return <Visualizador3D conteudo={conteudo} extensao={extensao(arquivo.nome)} />;
    }
  }

  return (
    <div className="erp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="erp-modal erp-modal-lg erp-visualizador" role="dialog" aria-modal="true" aria-label={`Arquivo ${arquivo.nome}`}>
        <div className="erp-modal-head">
          <div>
            <strong>{arquivo.nome}</strong>
            <div style={{ fontSize: 12, opacity: 0.7 }}>{[arquivo.legenda, tamanhoLegivel(arquivo.tamanho)].filter(Boolean).join(" · ")}</div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="erp-btn" disabled={!conteudo} onClick={() => conteudo && downloadBlob(conteudo, arquivo.nome)}>Baixar</button>
            <button type="button" className="erp-btn" onClick={onFechar}>Fechar</button>
          </div>
        </div>
        <div className="erp-modal-body erp-visualizador-corpo">
          <Suspense fallback={<div className="erp-empty">Preparando o visualizador…</div>}>{corpo()}</Suspense>
        </div>
      </div>
    </div>
  );
}
