import { useEffect, useRef, useState } from "react";
import { GlobalWorkerOptions, getDocument, type PDFDocumentLoadingTask, type PDFDocumentProxy } from "pdfjs-dist";

// O worker vai junto do build (mesma origem): funciona no app desktop sem
// internet e dentro da política de segurança do Tauri.
GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

const ZOOMS = [0.75, 1, 1.25, 1.5, 2, 3];

export default function VisualizadorPdf({ conteudo }: { conteudo: Blob }): JSX.Element {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pagina, setPagina] = useState(1);
  const [zoom, setZoom] = useState(1.25);
  const [erro, setErro] = useState("");
  const tela = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let vivo = true;
    let tarefa: PDFDocumentLoadingTask | null = null;
    // Outro arquivo: nada do anterior (erro, páginas) fica na tela.
    setPdf(null); setErro(""); setPagina(1);
    void conteudo.arrayBuffer().then((buf) => {
      if (!vivo) return;
      tarefa = getDocument({ data: new Uint8Array(buf) });
      return tarefa.promise.then((d) => { if (vivo) { setPdf(d); setPagina(1); } });
    }).catch(() => { if (vivo) setErro("O PDF não pôde ser aberto (protegido ou corrompido). Baixe e abra no leitor de PDF."); });
    return () => { vivo = false; void (tarefa as PDFDocumentLoadingTask | null)?.destroy(); };
  }, [conteudo]);

  useEffect(() => {
    if (!pdf || !tela.current) return;
    let tarefa: { cancel: () => void; promise: Promise<void> } | null = null;
    let vivo = true;
    void pdf.getPage(pagina).then((p) => {
      if (!vivo || !tela.current) return;
      const canvas = tela.current;
      const viewport = p.getViewport({ scale: zoom });
      const escala = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * escala);
      canvas.height = Math.floor(viewport.height * escala);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      tarefa = p.render({ canvas, viewport, transform: escala !== 1 ? [escala, 0, 0, escala, 0, 0] : undefined });
      tarefa.promise.catch(() => undefined);
    }).catch(() => { if (vivo) setErro("Esta página do PDF não pôde ser exibida. Baixe e abra no leitor de PDF."); });
    return () => { vivo = false; tarefa?.cancel(); };
  }, [pdf, pagina, zoom]);

  if (erro) return <div className="erp-empty">{erro}</div>;
  if (!pdf) return <div className="erp-empty">Abrindo o PDF…</div>;
  const iZoom = ZOOMS.indexOf(zoom);
  return (
    <div className="erp-visualizador-pdf">
      <div className="erp-visualizador-barra">
        <button type="button" className="erp-btn erp-btn-sm" disabled={pagina <= 1} onClick={() => setPagina((n) => n - 1)}>‹ Anterior</button>
        <span>Página {pagina} de {pdf.numPages}</span>
        <button type="button" className="erp-btn erp-btn-sm" disabled={pagina >= pdf.numPages} onClick={() => setPagina((n) => n + 1)}>Próxima ›</button>
        <span style={{ marginLeft: 16 }} />
        <button type="button" className="erp-btn erp-btn-sm" disabled={iZoom <= 0} onClick={() => setZoom(ZOOMS[iZoom - 1])}>−</button>
        <span>{Math.round(zoom * 100)}%</span>
        <button type="button" className="erp-btn erp-btn-sm" disabled={iZoom >= ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[iZoom + 1])}>+</button>
      </div>
      <div className="erp-visualizador-folha"><canvas ref={tela} /></div>
    </div>
  );
}
