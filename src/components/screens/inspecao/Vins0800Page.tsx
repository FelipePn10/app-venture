import { useCallback, useEffect, useRef, useState } from "react";
import {
  ROTULO_TIPO_DOCUMENTO, type ArquivoDaRevisao, type Distribuicao, type DocumentoQ, type RevisaoDoc, type TipoDocumento, type VinculoDoc,
  aprovarDocumento, baixarArquivoRevisao, descartarRascunho, gravarRascunho, listarDocumentos, obterDocumento, salvarDocumento, urlArquivoDaRevisao,
} from "@/services/qualidadeDocsService";
import { enviarArquivo, extensoesPermitidas, tamanhoLegivel } from "@/services/arquivosService";
import { usuariosDaEmpresa } from "@/services/capaService";
import { errMessage } from "@/services/fiscalShared";
import { ExportButton } from "@/components/ui/ExportButton";
import { VisualizadorDeArquivo, type ArquivoParaVer } from "@/components/arquivos/VisualizadorDeArquivo";
import { useAcessoStore } from "@/store/acessoStore";
import { useAuthStore } from "@/store/authStore";
import { confirmar } from "@/components/ui/dialogos";

type FeedbackState = { type: "success" | "error" | "info"; message: string } | null;
const TIPOS = Object.entries(ROTULO_TIPO_DOCUMENTO) as [TipoDocumento, string][];
const dataBR = (s?: string) => (s ? new Date(s).toLocaleDateString("pt-BR") : "—");

/** O mesmo padrão do servidor para documento novo (o usuário pode mudar). */
function distribuicaoPadrao(tipo: string): Distribuicao {
  const d: Distribuicao = { mostrar_no_posto: false, imprimir_com_of: false, exige_ciencia: false, exige_vigente_para_of: false };
  switch (tipo) {
    case "DESENHO": return { ...d, mostrar_no_posto: true, imprimir_com_of: true, exige_vigente_para_of: true };
    case "IT": return { ...d, mostrar_no_posto: true, imprimir_com_of: true, exige_ciencia: true };
    case "MODELO_3D": case "PLANO_INSPECAO": case "FISPQ": return { ...d, mostrar_no_posto: true };
    default: return d;
  }
}

const DISTRIBUICAO: [keyof Distribuicao, string, string][] = [
  ["mostrar_no_posto", "Mostrar no posto", "o operador vê o documento na tela da OF"],
  ["imprimir_com_of", "Imprimir com a OF", "PDF, imagem e texto saem junto da OF impressa, carimbados como cópia controlada"],
  ["exige_ciencia", "Exigir ciência", "a etapa só começa depois que o operador confirmar a leitura da revisão"],
  ["exige_vigente_para_of", "Exigir revisão vigente para liberar a OF", "sem revisão aprovada a OF não é liberada"],
];

function semDescricao(v: VinculoDoc): VinculoDoc {
  return { alvo: v.alvo, item_code: v.item_code, route_operation_id: v.route_operation_id, operation_id: v.operation_id, inspection_plan_id: v.inspection_plan_id };
}

const ROTULO_ALVO: Record<VinculoDoc["alvo"], string> = { ITEM: "Item", ETAPA: "Etapa do roteiro", OPERACAO: "Operação", PLANO_INSPECAO: "Plano de inspeção" };

type Cabecalho = Distribuicao & { id: number | null; codigo: string; titulo: string; tipo: TipoDocumento; area: string; vinculos: VinculoDoc[] };
const CAB_VAZIO = (): Cabecalho => ({ id: null, codigo: "", titulo: "", tipo: "IT", area: "", vinculos: [], ...distribuicaoPadrao("IT") });

export function Vins0800Page(): JSX.Element {
  const isAdmin = useAuthStore((s) => s.user?.role?.toUpperCase() === "ADMIN");
  const acesso = useAcessoStore((s) => s.acesso);
  const podeAprovar = !acesso?.restrito || isAdmin || acesso.permissoes.some((p) => p.modulo === "qualidade" && p.acao === "APROVAR");
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [busy, setBusy] = useState(false);
  const [lista, setLista] = useState<DocumentoQ[]>([]);
  const [filtro, setFiltro] = useState({ tipo: "", busca: "" });
  const [cab, setCab] = useState<Cabecalho>(CAB_VAZIO());
  const [novoItem, setNovoItem] = useState("");
  const [aberto, setAberto] = useState<DocumentoQ | null>(null);
  const [rasc, setRasc] = useState({ descricao: "", conteudo: "" });
  const [manter, setManter] = useState<string[]>([]);
  const [novos, setNovos] = useState<File[]>([]);
  const [progresso, setProgresso] = useState("");
  const [extensoes, setExtensoes] = useState("");
  const [vendo, setVendo] = useState<ArquivoParaVer | null>(null);
  const [nomes, setNomes] = useState<Record<string, string>>({});

  const recarregar = useCallback(async () => {
    setBusy(true);
    try { setLista(await listarDocumentos({ tipo: filtro.tipo, busca: filtro.busca })); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e, "Falha ao carregar os documentos.") }); }
    finally { setBusy(false); }
  }, [filtro]);
  useEffect(() => { void recarregar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void extensoesPermitidas().then((l) => setExtensoes(l.join(","))).catch(() => undefined); }, []);
  useEffect(() => { usuariosDaEmpresa().then((u) => setNomes(Object.fromEntries(u.map((x) => [x.user_id, x.nome])))).catch(() => setNomes({})); }, []);

  function mostrar(d: DocumentoQ) {
    setAberto(d);
    setCab({ id: d.id, codigo: d.codigo, titulo: d.titulo, tipo: d.tipo, area: d.area ?? "", vinculos: d.vinculos ?? [],
      mostrar_no_posto: d.mostrar_no_posto, imprimir_com_of: d.imprimir_com_of, exige_ciencia: d.exige_ciencia, exige_vigente_para_of: d.exige_vigente_para_of });
    setRasc({ descricao: d.rascunho?.descricao_mudanca ?? "", conteudo: d.rascunho?.conteudo ?? d.vigente?.conteudo ?? "" });
    // A revisão nova parte dos arquivos da atual; o usuário tira o que sai.
    setManter(((d.rascunho ?? d.vigente)?.arquivos ?? []).map((a) => a.id));
    setNovos([]);
    setCampoArquivo((k) => k + 1); // o campo de arquivo esvazia junto com a lista
  }

  // Fechar a tela interrompe o envio: senão ele seguia em segundo plano e
  // deixava a reserva de espaço presa.
  const envio = useRef<AbortController | null>(null);
  const [campoArquivo, setCampoArquivo] = useState(0);
  useEffect(() => () => envio.current?.abort(), []);

  async function executar(fn: () => Promise<DocumentoQ>, msg: (d: DocumentoQ) => string) {
    setBusy(true); setFeedback(null);
    try {
      const d = await fn();
      mostrar(d); await recarregar();
      setFeedback({ type: "success", message: msg(d) });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function gravarCab() {
    await executar(() => salvarDocumento(cab.id, {
      codigo: cab.codigo, titulo: cab.titulo, tipo: cab.tipo, area: cab.area || undefined, vinculos: cab.vinculos.map(semDescricao),
      mostrar_no_posto: cab.mostrar_no_posto, imprimir_com_of: cab.imprimir_com_of, exige_ciencia: cab.exige_ciencia, exige_vigente_para_of: cab.exige_vigente_para_of,
    }), (d) => `Documento ${d.codigo} gravado.`);
  }

  async function gravarRasc() {
    if (!aberto) return;
    envio.current = new AbortController();
    const sinal = envio.current.signal;
    await executar(async () => {
      const ids = [...manter];
      for (const f of novos) {
        setProgresso(`Enviando ${f.name}…`);
        const a = await enviarArquivo(f, (p) => setProgresso(`Enviando ${p.arquivo}: ${Math.round((p.enviado / Math.max(p.total, 1)) * 100)}%`), sinal);
        ids.push(a.id);
      }
      setProgresso("");
      return gravarRascunho(aberto.id, { descricao_mudanca: rasc.descricao, conteudo: rasc.conteudo || undefined, arquivo_ids: ids });
    }, (d) => `Rascunho da revisão ${d.rascunho?.revisao ?? ""} gravado.`);
    setProgresso("");
  }

  function ver(r: RevisaoDoc, a: ArquivoDaRevisao) {
    setVendo({ nome: a.nome, formato: a.formato, tamanho: a.tamanho, url: urlArquivoDaRevisao(r.id, a.id), legenda: `${cab.codigo} rev. ${r.revisao} · ${r.status.toLowerCase()}` });
  }

  const linhaRev = (r: RevisaoDoc) => (
    <tr key={r.id}>
      <td style={{ fontWeight: 600 }}>{r.revisao}</td>
      <td><span className={`erp-badge ${r.status === "VIGENTE" ? "erp-badge-green" : r.status === "RASCUNHO" ? "erp-badge-amber" : "erp-badge-gray"}`}>{r.status.toLowerCase()}</span></td>
      <td>{r.descricao_mudanca}</td><td>{nomes[r.elaborado_por] ?? "—"}</td><td>{r.aprovado_por ? nomes[r.aprovado_por] ?? "—" : "—"}</td>
      <td>{dataBR(r.vigente_desde)}</td><td>{dataBR(r.obsoleta_em)}</td>
      <td>
        {(r.arquivos ?? []).map((a) => (a.removido_em ? (
          <span key={a.id} className="erp-docs-arquivo erp-docs-arquivo-removido" style={{ marginRight: 4 }} data-testid="arquivo-removido"
            title={`Conteúdo removido em ${dataBR(a.removido_em)}${a.removido_por ? ` por ${a.removido_por}` : ""}${a.removido_motivo ? `: ${a.removido_motivo}` : ""}`}>
            {a.formato} · {a.nome} — removido
          </span>
        ) : (
          <button key={a.id} className="erp-docs-arquivo" style={{ marginRight: 4 }} onClick={() => ver(r, a)} title="Abrir">{a.formato} · {a.nome}</button>
        )))}
        {r.tem_arquivo && <button className="erp-btn erp-btn-sm" onClick={() => void baixarArquivoRevisao(r).catch((e) => setFeedback({ type: "error", message: errMessage(e) }))}>{r.arquivo_nome ?? "Arquivo"}</button>}
      </td>
    </tr>
  );

  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs"><span className="erp-crumb-mut">Inspeção</span><span className="erp-crumb-sep">›</span><span className="erp-crumb-cur">Documentos da Qualidade</span><span className="erp-crumb-code">VINS0800</span></nav>
        <div className="erp-titlebar-spacer" />
      </header>
      <div className="erp-toolbar">
        <div className="erp-tgroup"><span className="erp-tgroup-label">Consulta</span><button className="erp-btn" onClick={() => void recarregar()} disabled={busy}>Atualizar</button></div>
        <div className="erp-tgroup"><span className="erp-tgroup-label">Documento</span>
          <button className="erp-btn erp-btn-new" onClick={() => { setAberto(null); setCab(CAB_VAZIO()); }}>Novo documento</button></div>
        <div className="erp-tgroup"><span className="erp-tgroup-label">Relatório</span><ExportButton title="VINS0800 — Documentos da Qualidade" filename="vins0800" /></div>
      </div>
      <div className="erp-content">
        <section className="erp-detail-panel">
          <div className="erp-detail-body">
            {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}

            <div className="erp-fieldset"><div className="erp-fieldset-head">Documentos — <span style={{ fontWeight: 400, opacity: 0.65 }}>{lista.length}</span></div><div className="erp-fieldset-body">
              <div className="erp-field erp-c3"><label className="erp-label">Tipo</label>
                <select className="erp-input" value={filtro.tipo} onChange={(e) => setFiltro((f) => ({ ...f, tipo: e.target.value }))}>
                  <option value="">Todos</option>{TIPOS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></div>
              <div className="erp-field erp-c4"><label className="erp-label">Busca</label>
                <input className="erp-input" value={filtro.busca} onChange={(e) => setFiltro((f) => ({ ...f, busca: e.target.value }))} placeholder="código ou título" /></div>
              <div className="erp-field erp-c2"><label className="erp-label">&nbsp;</label><button className="erp-btn" onClick={() => void recarregar()} disabled={busy}>Consultar</button></div>
              <div className="erp-field erp-c12" style={{ overflowX: "auto" }}>
                <table className="erp-grid">
                  <thead><tr><th>Código</th><th>Título</th><th>Tipo</th><th>Vínculos</th><th>Revisão vigente</th><th>Desde</th><th>Rascunho</th><th style={{ width: 80 }} /></tr></thead>
                  <tbody>
                    {lista.length === 0 && <tr><td colSpan={8} className="erp-grid-empty">Nenhum documento.</td></tr>}
                    {lista.map((d) => (
                      <tr key={d.id}>
                        <td style={{ fontWeight: 600 }}>{d.codigo}</td><td>{d.titulo}</td><td>{ROTULO_TIPO_DOCUMENTO[d.tipo] ?? d.tipo}</td><td>{d.vinculos?.length ? `${d.vinculos[0].descricao ?? ROTULO_ALVO[d.vinculos[0].alvo]}${d.vinculos.length > 1 ? ` +${d.vinculos.length - 1}` : ""}` : "—"}</td>
                        <td>{d.vigente ? `rev. ${d.vigente.revisao}` : <span className="erp-badge erp-badge-amber">sem revisão vigente</span>}</td>
                        <td>{dataBR(d.vigente?.vigente_desde)}</td><td>{d.rascunho ? "em elaboração" : "—"}</td>
                        <td><button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => void obterDocumento(d.id).then(mostrar).catch((e) => setFeedback({ type: "error", message: errMessage(e) }))}>Abrir</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div></div>

            <div className="erp-fieldset"><div className="erp-fieldset-head">{cab.id ? `Documento ${cab.codigo}` : "Novo documento"}</div><div className="erp-fieldset-body">
              <div className="erp-field erp-c2"><label className="erp-label erp-req">Código</label><input className="erp-input" value={cab.codigo} onChange={(e) => setCab((c) => ({ ...c, codigo: e.target.value }))} /></div>
              <div className="erp-field erp-c5"><label className="erp-label erp-req">Título</label><input className="erp-input" value={cab.titulo} onChange={(e) => setCab((c) => ({ ...c, titulo: e.target.value }))} /></div>
              <div className="erp-field erp-c3"><label className="erp-label">Tipo</label>
                <select className="erp-input" value={cab.tipo} onChange={(e) => {
                  const tipo = e.target.value as TipoDocumento;
                  setCab((c) => (c.id ? { ...c, tipo } : { ...c, tipo, ...distribuicaoPadrao(tipo) }));
                }}>{TIPOS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div className="erp-field erp-c2"><label className="erp-label">Área</label><input className="erp-input" value={cab.area} onChange={(e) => setCab((c) => ({ ...c, area: e.target.value }))} /></div>
              <div className="erp-field erp-c12"><label className="erp-label">Onde o documento vale (distribuição)</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px" }}>
                  {DISTRIBUICAO.map(([k, rotulo, dica]) => (
                    <label key={k} className="erp-check" title={dica}><input type="checkbox" checked={cab[k]} onChange={(e) => setCab((c) => ({ ...c, [k]: e.target.checked }))} /> {rotulo}</label>
                  ))}
                </div></div>
              <div className="erp-field erp-c12"><label className="erp-label">Vínculos — <span style={{ textTransform: "none", fontWeight: 400 }}>etapas e planos se vinculam pela própria tela (VENT0202 e Planos de inspeção)</span></label>
                <table className="erp-grid">
                  <tbody>
                    {cab.vinculos.length === 0 && <tr><td className="erp-grid-empty">Sem vínculos: o documento não aparece no item, no posto nem na OF.</td></tr>}
                    {cab.vinculos.map((v, i) => (
                      <tr key={`${v.alvo}-${i}`}><td style={{ width: 160 }}>{ROTULO_ALVO[v.alvo]}</td><td>{v.descricao ?? v.item_code ?? v.route_operation_id ?? v.operation_id ?? v.inspection_plan_id}</td>
                        <td style={{ width: 90 }}><button className="erp-btn erp-btn-sm" onClick={() => setCab((c) => ({ ...c, vinculos: c.vinculos.filter((_, j) => j !== i) }))}>Remover</button></td></tr>
                    ))}
                  </tbody>
                </table>
                <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                  <input className="erp-input" style={{ maxWidth: 220 }} placeholder="Código do item" value={novoItem} onChange={(e) => setNovoItem(e.target.value)} />
                  <button className="erp-btn erp-btn-sm" disabled={!novoItem.trim()} onClick={() => { setCab((c) => ({ ...c, vinculos: [...c.vinculos, { alvo: "ITEM", item_code: novoItem.trim() }] })); setNovoItem(""); }}>Vincular item</button>
                  <span className="erp-field-hint">Grave o documento para valer.</span>
                </div></div>
              <div className="erp-field erp-c2"><label className="erp-label">&nbsp;</label><button className="erp-btn erp-btn-primary" onClick={() => void gravarCab()} disabled={busy || !cab.codigo || !cab.titulo}>Gravar</button></div>
            </div></div>

            {aberto && (
              <>
                <div className="erp-fieldset"><div className="erp-fieldset-head">{aberto.rascunho ? `Rascunho da revisão ${aberto.rascunho.revisao}` : `Nova revisão`}</div><div className="erp-fieldset-body">
                  <div className="erp-field erp-c12"><label className="erp-label erp-req">O que muda nesta revisão</label>
                    <input className="erp-input" value={rasc.descricao} onChange={(e) => setRasc((r) => ({ ...r, descricao: e.target.value }))} /></div>
                  <div className="erp-field erp-c12"><label className="erp-label">Texto</label>
                    <textarea className="erp-input" rows={8} value={rasc.conteudo} onChange={(e) => setRasc((r) => ({ ...r, conteudo: e.target.value }))} /></div>
                  {((aberto.rascunho ?? aberto.vigente)?.arquivos ?? []).length > 0 && (
                    <div className="erp-field erp-c12"><label className="erp-label">Arquivos que seguem nesta revisão (desmarque o que sai)</label>
                      {(aberto.rascunho ?? aberto.vigente)!.arquivos.map((a) => (
                        <label key={a.id} className="erp-check"><input type="checkbox" checked={manter.includes(a.id)}
                          onChange={(e) => setManter((m) => (e.target.checked ? [...m, a.id] : m.filter((x) => x !== a.id)))} /> {a.nome} <span style={{ opacity: 0.6 }}>{tamanhoLegivel(a.tamanho)}</span></label>
                      ))}</div>
                  )}
                  <div className="erp-field erp-c12"><label className="erp-label">Anexar arquivos (PDF, imagem, vídeo, DXF/DWG, STEP/IGES/STL…)</label>
                    <input key={campoArquivo} className="erp-input" type="file" multiple accept={extensoes || undefined} onChange={(e) => setNovos(Array.from(e.target.files ?? []))} />
                    {novos.length > 0 && <span className="erp-field-hint">{novos.map((f) => `${f.name} (${tamanhoLegivel(f.size)})`).join(" · ")}</span>}
                    {progresso && <span className="erp-field-hint">{progresso}</span>}</div>
                  <div className="erp-field erp-c12" style={{ display: "flex", gap: 8 }}>
                    <button className="erp-btn erp-btn-primary" onClick={() => void gravarRasc()} disabled={busy || !rasc.descricao.trim()}>Gravar rascunho</button>
                    {aberto.rascunho && <>
                      <button className="erp-btn" onClick={() => void executar(() => aprovarDocumento(aberto.id), (d) => `Revisão ${d.vigente?.revisao} aprovada e vigente.`)} disabled={busy || !podeAprovar}>Aprovar revisão</button>
                      <button className="erp-btn erp-btn-danger" onClick={() => void confirmar({ titulo: "Descartar rascunho", mensagem: "A revisão em elaboração e os arquivos anexados a ela são descartados. A revisão vigente não muda.", assunto: `${aberto.codigo} rev. ${aberto.rascunho?.revisao ?? ""}`, rotulo: "Descartar", tom: "perigo" }).then((ok) => { if (ok) void executar(() => descartarRascunho(aberto.id), () => "Rascunho descartado."); })} disabled={busy}>Descartar rascunho</button>
                    </>}
                  </div>
                  <div className="erp-field erp-c12"><small>Quem elaborou a revisão não pode aprová-la. Aprovar torna a revisão vigente e a anterior obsoleta; a revisão aprovada não muda mais.</small></div>
                </div></div>
                <div className="erp-fieldset"><div className="erp-fieldset-head">Revisões</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                  <table className="erp-grid">
                    <thead><tr><th>Rev.</th><th>Situação</th><th>Mudança</th><th>Elaborou</th><th>Aprovou</th><th>Vigente desde</th><th>Obsoleta em</th><th>Arquivos</th></tr></thead>
                    <tbody>{(aberto.revisoes ?? []).map(linhaRev)}</tbody>
                  </table>
                  {aberto.vigente?.conteudo && <pre style={{ whiteSpace: "pre-wrap", marginTop: 8 }}>{aberto.vigente.conteudo}</pre>}
                </div></div></div>
              </>
            )}
          </div>
        </section>
      </div>
      {vendo && <VisualizadorDeArquivo arquivo={vendo} onFechar={() => setVendo(null)} />}
    </div>
  );
}
