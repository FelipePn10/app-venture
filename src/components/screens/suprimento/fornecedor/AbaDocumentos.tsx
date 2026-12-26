import { useCallback, useEffect, useRef, useState } from "react";
import {
  type SupplierDocumentDTO, listDocuments, saveDocument, deactivateDocument, urlArquivoDocumento,
} from "@/services/supplierService";
import { enviarArquivo } from "@/services/arquivosService";
import { confirmar } from "@/components/ui/dialogos";
import { VisualizadorDeArquivo, type ArquivoParaVer } from "@/components/arquivos/VisualizadorDeArquivo";
import { TIPOS_DOCUMENTO, rotuloTipoDocumento, rotuloSituacaoDocumento, corSituacaoDocumento } from "./formato";
import { dataBr, type AbaProps } from "./contexto";

const VAZIO: SupplierDocumentDTO = { doc_type: "CND_FEDERAL" };
const t = (v?: string) => (v && v.trim() ? v.trim() : undefined);

/** Certidões, certificações e licenças, com validade e o arquivo anexado. */
export function AbaDocumentos({ form, busy, run, setFeedback }: AbaProps): JSX.Element {
  const [docs, setDocs] = useState<SupplierDocumentDTO[]>([]);
  const [d, setD] = useState<SupplierDocumentDTO>(VAZIO);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [progresso, setProgresso] = useState("");
  const [vendo, setVendo] = useState<ArquivoParaVer | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const code = form.code;
  const recarregar = useCallback(async () => { if (code) setDocs(await listDocuments(code).catch(() => [])); }, [code]);
  useEffect(() => { void recarregar(); }, [recarregar]);
  const set = <K extends keyof SupplierDocumentDTO>(k: K, v: SupplierDocumentDTO[K]) => setD((p) => ({ ...p, [k]: v }));

  function limpar() { setD(VAZIO); setArquivo(null); if (entrada.current) entrada.current.value = ""; }

  function gravar() {
    if (d.doc_type === "OUTRO" && !t(d.description)) { setFeedback({ type: "error", message: "Descreva o documento do tipo outro." }); return; }
    if (d.issued_at && d.valid_until && d.valid_until < d.issued_at) { setFeedback({ type: "error", message: "A validade é anterior à emissão." }); return; }
    void run(async () => {
      let arquivoId = d.arquivo_id;
      if (arquivo) {
        const r = await enviarArquivo(arquivo, (p) => setProgresso(`Enviando ${arquivo.name}… ${Math.round((p.enviado / Math.max(p.total, 1)) * 100)}%`));
        arquivoId = r.id;
        setProgresso("");
      }
      await saveDocument({
        id: d.id, supplier_code: code, doc_type: d.doc_type, description: t(d.description), number: t(d.number),
        issued_at: d.issued_at || undefined, valid_until: d.valid_until || undefined, arquivo_id: arquivoId,
      });
      limpar(); await recarregar();
    }, d.id ? "Documento atualizado." : "Documento cadastrado.");
  }

  async function inativar(doc: SupplierDocumentDTO) {
    if (!doc.id) return;
    if (!(await confirmar({ titulo: "Inativar documento", assunto: rotuloTipoDocumento(doc.doc_type), mensagem: "O documento sai da lista e deixa de gerar aviso de vencimento.", rotulo: "Inativar", tom: "perigo" }))) return;
    void run(async () => { await deactivateDocument(doc.id!); await recarregar(); }, "Documento inativado.");
  }

  const ver = (doc: SupplierDocumentDTO) => {
    const nome = doc.arquivo_nome || "documento";
    setVendo({ nome, formato: /\.pdf$/i.test(nome) ? "PDF" : "IMAGEM", tamanho: 0, url: urlArquivoDocumento(doc.id!), legenda: `${rotuloTipoDocumento(doc.doc_type)}${doc.number ? ` nº ${doc.number}` : ""}` });
  };

  return (<>
    <div className="erp-fieldset"><div className="erp-fieldset-head">{d.id ? `Editando: ${rotuloTipoDocumento(d.doc_type)}` : "Novo documento"}</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c3"><label className="erp-label erp-req">Tipo</label><select className="erp-input" value={d.doc_type} onChange={(e) => set("doc_type", e.target.value)}>{TIPOS_DOCUMENTO.map((x) => <option key={x.valor} value={x.valor}>{x.rotulo}</option>)}</select></div>
      <div className="erp-field erp-c4"><label className={`erp-label${d.doc_type === "OUTRO" ? " erp-req" : ""}`}>Descrição</label><input className="erp-input" value={d.description ?? ""} onChange={(e) => set("description", e.target.value)} /></div>
      <div className="erp-field erp-c2"><label className="erp-label">Número</label><input className="erp-input" value={d.number ?? ""} onChange={(e) => set("number", e.target.value)} /></div>
      <div className="erp-field erp-c3" />
      <div className="erp-field erp-c2"><label className="erp-label">Emissão</label><input className="erp-input" type="date" value={d.issued_at ?? ""} onChange={(e) => set("issued_at", e.target.value || undefined)} /></div>
      <div className="erp-field erp-c2"><label className="erp-label">Validade</label><input className="erp-input" type="date" value={d.valid_until ?? ""} onChange={(e) => set("valid_until", e.target.value || undefined)} /></div>
      <div className="erp-field erp-c5"><label className="erp-label">Arquivo</label>
        <input ref={entrada} className="erp-input" type="file" accept=".pdf,image/*" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
        <span className="erp-field-hint">{progresso || (d.id && d.arquivo_nome && !arquivo ? `Anexado: ${d.arquivo_nome}. Escolha outro para substituir.` : "PDF ou imagem da certidão.")}</span>
      </div>
      <div className="erp-field erp-c3" style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        <button className="erp-btn erp-btn-primary" onClick={gravar} disabled={busy}>{d.id ? "Atualizar" : "+ Documento"}</button>
        {d.id && <button className="erp-btn" onClick={limpar} disabled={busy}>Cancelar</button>}
      </div>
    </div></div>

    <div className="erp-grid-wrap"><table className="erp-grid"><thead><tr><th>Documento</th><th>Número</th><th>Emissão</th><th>Validade</th><th>Situação</th><th>Arquivo</th><th style={{ width: 170 }} /></tr></thead><tbody>
      {docs.length === 0 && <tr><td colSpan={7} className="erp-grid-empty">Nenhum documento. Certidões com validade avisam antes de vencer.</td></tr>}
      {docs.map((x) => (
        <tr key={x.id}>
          <td style={{ fontWeight: 600 }}>{rotuloTipoDocumento(x.doc_type)}{x.description ? <div style={{ fontWeight: 400, color: "var(--v-text-3)" }}>{x.description}</div> : null}</td>
          <td>{x.number || "—"}</td><td>{dataBr(x.issued_at)}</td><td>{dataBr(x.valid_until)}</td>
          <td><span className={`erp-badge ${corSituacaoDocumento(x.situacao ?? "")}`}>{rotuloSituacaoDocumento(x.situacao ?? "")}</span></td>
          <td>{x.arquivo_id ? <button className="erp-btn erp-btn-sm" onClick={() => ver(x)}>Ver</button> : "—"}</td>
          <td style={{ display: "flex", gap: 6 }}>
            <button className="erp-btn erp-btn-sm" onClick={() => { setD({ ...x }); setArquivo(null); }} disabled={busy}>Editar</button>
            <button className="erp-btn erp-btn-sm erp-btn-danger" onClick={() => void inativar(x)} disabled={busy}>Inativar</button>
          </td>
        </tr>
      ))}
    </tbody></table></div>
    {vendo && <VisualizadorDeArquivo arquivo={vendo} onFechar={() => setVendo(null)} />}
  </>);
}
