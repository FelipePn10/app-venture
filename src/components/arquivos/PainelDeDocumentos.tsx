import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { confirmar } from "@/components/ui/dialogos";
import { VisualizadorDeArquivo, type ArquivoParaVer } from "@/components/arquivos/VisualizadorDeArquivo";
import { enviarArquivo, extensoesPermitidas, tamanhoLegivel } from "@/services/arquivosService";
import {
  ROTULO_TIPO_DOCUMENTO, aprovarDocumento, gravarRascunho, listarDocumentos, salvarDocumento,
  urlArquivoDaRevisao, type ArquivoDaRevisao, type DocumentoQ, type FiltroDocumentos, type RevisaoDoc,
  type TipoDocumento, type VinculoDoc,
} from "@/services/qualidadeDocsService";

/**
 * Documentos controlados de um item, de uma etapa do roteiro, de uma operação
 * ou de um plano de inspeção: desenho 2D/3D, instrução de trabalho em PDF,
 * norma… Cada documento tem revisões; o que vai ao posto e à OF é a revisão
 * VIGENTE, aprovada por outra pessoa (VINS0800). O mesmo desenho pode servir a
 * vários itens e etapas — "vincular existente" reaproveita sem duplicar.
 */
export interface PainelDeDocumentosProps {
  /** A que o documento fica vinculado. Sem id (registro ainda não gravado), o painel avisa. */
  vinculo: VinculoDoc | null;
  /** Tipo sugerido no cadastro (ex.: DESENHO no item, IT na etapa). */
  tipoSugerido?: TipoDocumento;
  /** Texto para quando o registro ainda não existe. */
  semRegistro?: string;
}

function filtroDoVinculo(v: VinculoDoc): FiltroDocumentos {
  switch (v.alvo) {
    case "ITEM": return { item: v.item_code };
    case "ETAPA": return { etapa: v.route_operation_id };
    case "OPERACAO": return { operacao: v.operation_id };
    default: return { plano: v.inspection_plan_id };
  }
}

function mesmoAlvo(a: VinculoDoc, b: VinculoDoc): boolean {
  return a.alvo === b.alvo && a.item_code === b.item_code && a.route_operation_id === b.route_operation_id
    && a.operation_id === b.operation_id && a.inspection_plan_id === b.inspection_plan_id;
}

function semDescricao(v: VinculoDoc): VinculoDoc {
  return { alvo: v.alvo, item_code: v.item_code, route_operation_id: v.route_operation_id, operation_id: v.operation_id, inspection_plan_id: v.inspection_plan_id };
}

function mensagem(e: unknown): string {
  return e instanceof Error ? e.message : "Falha na operação.";
}

interface FormRevisao {
  doc: DocumentoQ | null; // null = documento novo
  codigo: string;
  titulo: string;
  tipo: TipoDocumento;
  descricao: string;
  texto: string;
  manter: string[]; // arquivos da revisão atual mantidos
  novos: File[];
}

export function PainelDeDocumentos({ vinculo, tipoSugerido = "DESENHO", semRegistro }: PainelDeDocumentosProps): JSX.Element {
  const [docs, setDocs] = useState<DocumentoQ[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [vendo, setVendo] = useState<ArquivoParaVer | null>(null);
  const [form, setForm] = useState<FormRevisao | null>(null);
  const [progresso, setProgresso] = useState<{ nome: string; pct: number } | null>(null);
  const [extensoes, setExtensoes] = useState<string>("");
  const [busca, setBusca] = useState("");
  const [achados, setAchados] = useState<DocumentoQ[] | null>(null);
  const cancelar = useRef<AbortController | null>(null);
  // Uma ação por vez: duplo clique criava documento/revisão/vínculo em dobro.
  const [busy, setBusy] = useState(false);
  const emCurso = useRef(false);
  const exclusivo = async (fn: () => Promise<void>) => {
    if (emCurso.current) return;
    emCurso.current = true; setBusy(true);
    try { await fn(); } finally { emCurso.current = false; setBusy(false); }
  };

  // Chave estável: a tela costuma passar o vínculo como objeto novo a cada
  // render; recarregar por ele entraria em laço.
  const chave = vinculo ? JSON.stringify(semDescricao(vinculo)) : "";
  const recarregar = useCallback(async () => {
    if (!chave) return;
    setCarregando(true);
    try { setDocs(await listarDocumentos(filtroDoVinculo(JSON.parse(chave) as VinculoDoc))); }
    catch (e) { setAviso({ tipo: "erro", texto: mensagem(e) }); }
    finally { setCarregando(false); }
  }, [chave]);

  useEffect(() => { void recarregar(); }, [recarregar]);
  useEffect(() => { void extensoesPermitidas().then((l) => setExtensoes(l.join(","))).catch(() => undefined); }, []);
  useEffect(() => () => cancelar.current?.abort(), []);

  if (!vinculo) return <div className="erp-empty">{semRegistro ?? "Grave o registro para anexar documentos."}</div>;
  const alvo = vinculo;

  function ver(rev: RevisaoDoc, a: ArquivoDaRevisao, d: DocumentoQ) {
    setVendo({ nome: a.nome, formato: a.formato, tamanho: a.tamanho, tipo_conteudo: a.tipo_conteudo, url: urlArquivoDaRevisao(rev.id, a.id),
      legenda: `${d.codigo} rev. ${rev.revisao}${rev.status === "RASCUNHO" ? " (rascunho, ainda não vale)" : ""}` });
  }

  function abrirNovo() {
    setForm({ doc: null, codigo: "", titulo: "", tipo: tipoSugerido, descricao: "Emissão inicial", texto: "", manter: [], novos: [] });
  }

  function abrirRevisao(d: DocumentoQ) {
    const base = d.rascunho ?? d.vigente;
    setForm({ doc: d, codigo: d.codigo, titulo: d.titulo, tipo: d.tipo, descricao: d.rascunho?.descricao_mudanca ?? "",
      texto: base?.conteudo ?? "", manter: (base?.arquivos ?? []).map((a) => a.id), novos: [] });
  }

  async function gravar() {
    if (!form) return;
    if (!form.doc && (!form.codigo.trim() || !form.titulo.trim())) { setAviso({ tipo: "erro", texto: "Informe o código e o título do documento." }); return; }
    if (!form.descricao.trim()) { setAviso({ tipo: "erro", texto: "Descreva o que mudou nesta revisão." }); return; }
    if (form.manter.length + form.novos.length === 0 && !form.texto.trim()) { setAviso({ tipo: "erro", texto: "Anexe pelo menos um arquivo ou escreva a instrução." }); return; }
    cancelar.current = new AbortController();
    try {
      const doc = form.doc ?? await salvarDocumento(null, { codigo: form.codigo.trim(), titulo: form.titulo.trim(), tipo: form.tipo, vinculos: [semDescricao(alvo)] });
      const ids = [...form.manter];
      for (const f of form.novos) {
        setProgresso({ nome: f.name, pct: 0 });
        const a = await enviarArquivo(f, (p) => setProgresso({ nome: p.arquivo, pct: Math.round((p.enviado / Math.max(p.total, 1)) * 100) }), cancelar.current.signal);
        ids.push(a.id);
      }
      setProgresso(null);
      await gravarRascunho(doc.id, { descricao_mudanca: form.descricao.trim(), conteudo: form.texto.trim() || undefined, arquivo_ids: ids });
      setForm(null);
      setAviso({ tipo: "ok", texto: `Rascunho de ${doc.codigo} gravado. Ele passa a valer no posto e na OF depois de aprovado por outra pessoa (aqui ou no VINS0800).` });
      await recarregar();
    } catch (e) {
      setProgresso(null);
      setAviso({ tipo: "erro", texto: mensagem(e) });
      await recarregar();
    }
  }

  async function aprovar(d: DocumentoQ) {
    if (!(await confirmar({ titulo: "Aprovar revisão", mensagem: "A revisão aprovada passa a valer no posto e nas próximas OFs liberadas. As OFs já liberadas continuam com a revisão anterior até o PCP atualizar.", assunto: `${d.codigo} rev. ${d.rascunho?.revisao}`, rotulo: "Aprovar" }))) return;
    try { await aprovarDocumento(d.id); setAviso({ tipo: "ok", texto: `${d.codigo} aprovado e vigente.` }); await recarregar(); }
    catch (e) { setAviso({ tipo: "erro", texto: mensagem(e) }); }
  }

  async function desvincular(d: DocumentoQ) {
    if (!(await confirmar({ titulo: "Desvincular documento", mensagem: "O documento continua cadastrado (e vinculado aos outros registros); só deixa de valer aqui.", assunto: d.codigo, rotulo: "Desvincular", tom: "aviso" }))) return;
    try {
      await salvarDocumento(d.id, { codigo: d.codigo, titulo: d.titulo, tipo: d.tipo, vinculos: d.vinculos.filter((v) => !mesmoAlvo(v, alvo)).map(semDescricao) });
      await recarregar();
    } catch (e) { setAviso({ tipo: "erro", texto: mensagem(e) }); }
  }

  async function procurar() {
    try { setAchados((await listarDocumentos({ busca: busca.trim() })).filter((d) => !docs.some((x) => x.id === d.id))); }
    catch (e) { setAviso({ tipo: "erro", texto: mensagem(e) }); }
  }

  async function vincular(d: DocumentoQ) {
    try {
      await salvarDocumento(d.id, { codigo: d.codigo, titulo: d.titulo, tipo: d.tipo, vinculos: [...d.vinculos.map(semDescricao), semDescricao(alvo)] });
      setAchados(null); setBusca("");
      await recarregar();
    } catch (e) { setAviso({ tipo: "erro", texto: mensagem(e) }); }
  }

  function arquivos(rev: RevisaoDoc, d: DocumentoQ) {
    if (!rev.arquivos?.length) return null;
    return (
      <div className="erp-docs-arquivos">
        {rev.arquivos.map((a) => (
          <button key={a.id} type="button" className="erp-docs-arquivo" onClick={() => ver(rev, a, d)} title="Abrir">
            <strong>{a.formato}</strong> {a.nome} <span style={{ opacity: 0.6 }}>{tamanhoLegivel(a.tamanho)}</span>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="erp-docs">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <button type="button" className="erp-btn erp-btn-primary" onClick={abrirNovo} disabled={!!form}>Novo documento</button>
        <input className="erp-input" style={{ maxWidth: 220 }} placeholder="Código ou título de um existente" value={busca} onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void procurar(); }} />
        <button type="button" className="erp-btn" onClick={() => void procurar()} disabled={!busca.trim()}>Vincular existente</button>
        <button type="button" className="erp-btn" onClick={() => void recarregar()} disabled={carregando}>Atualizar</button>
      </div>
      {aviso && <div className={`erp-feedback ${aviso.tipo === "ok" ? "success" : "error"}`} role="status">{aviso.texto}</div>}

      {achados && (
        <div className="erp-docs-item" style={{ marginBottom: 10 }}>
          <div className="erp-docs-item-head"><strong>Documentos encontrados</strong><button type="button" className="erp-btn erp-btn-sm" onClick={() => setAchados(null)}>Fechar</button></div>
          {achados.length === 0 ? <div className="erp-empty">Nenhum documento com esse código ou título.</div> : achados.slice(0, 15).map((d) => (
            <div key={d.id} className="erp-docs-item-head" style={{ marginTop: 6 }}>
              <span style={{ fontWeight: 600 }}>{d.codigo}</span><span>{d.titulo}</span><span style={{ opacity: 0.7 }}>{ROTULO_TIPO_DOCUMENTO[d.tipo]}</span>
              <button type="button" className="erp-btn erp-btn-sm" disabled={busy} onClick={() => void exclusivo(() => vincular(d))}>Vincular aqui</button>
            </div>
          ))}
        </div>
      )}

      {form && (
        <div className="erp-docs-item" style={{ marginBottom: 10 }}>
          <div className="erp-docs-item-head"><strong>{form.doc ? `Nova revisão de ${form.doc.codigo}` : "Novo documento"}</strong></div>
          <div className="erp-fieldset-body" style={{ padding: "8px 0" }}>
            {!form.doc && <>
              <div className="erp-field erp-c3"><label className="erp-label">Código</label><input className="erp-input" value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value.toUpperCase() })} placeholder="DES-1001" /></div>
              <div className="erp-field erp-c6"><label className="erp-label">Título</label><input className="erp-input" value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} /></div>
              <div className="erp-field erp-c3"><label className="erp-label">Tipo</label>
                <select className="erp-input" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoDocumento })}>
                  {Object.entries(ROTULO_TIPO_DOCUMENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></div>
            </>}
            <div className="erp-field erp-c12"><label className="erp-label">O que mudou nesta revisão</label><input className="erp-input" value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} /></div>
            {form.doc && (form.doc.rascunho ?? form.doc.vigente)?.arquivos?.length ? (
              <div className="erp-field erp-c12"><label className="erp-label">Arquivos da revisão atual (desmarque o que sai)</label>
                {(form.doc.rascunho ?? form.doc.vigente)!.arquivos.map((a) => (
                  <label key={a.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
                    <input type="checkbox" checked={form.manter.includes(a.id)} onChange={(e) => setForm({ ...form, manter: e.target.checked ? [...form.manter, a.id] : form.manter.filter((x) => x !== a.id) })} />
                    {a.nome} <span style={{ opacity: 0.6 }}>{tamanhoLegivel(a.tamanho)}</span>
                  </label>
                ))}</div>
            ) : null}
            <div className="erp-field erp-c12"><label className="erp-label">Anexar arquivos (PDF, imagem, vídeo, DXF/DWG, STEP/IGES/STL…, até o limite da empresa)</label>
              <input type="file" multiple accept={extensoes || undefined} onChange={(e) => setForm({ ...form, novos: Array.from(e.target.files ?? []) })} />
              {form.novos.length > 0 && <div style={{ fontSize: 12, opacity: 0.75 }}>{form.novos.map((f) => `${f.name} (${tamanhoLegivel(f.size)})`).join(" · ")}</div>}
            </div>
            <div className="erp-field erp-c12"><label className="erp-label">Instrução em texto (opcional — sai impressa na OF quando o documento é marcado para isso)</label>
              <textarea className="erp-input" rows={3} value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} /></div>
          </div>
          {progresso && (
            <div style={{ margin: "8px 0" }}>
              <div style={{ fontSize: 12 }}>Enviando {progresso.nome} — {progresso.pct}%</div>
              <div className="erp-docs-progresso"><span style={{ width: `${progresso.pct}%` }} /></div>
            </div>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button type="button" className="erp-btn erp-btn-primary" onClick={() => void exclusivo(gravar)} disabled={busy || !!progresso}>Gravar rascunho</button>
            <button type="button" className="erp-btn" onClick={() => { cancelar.current?.abort(); setProgresso(null); setForm(null); }}>{progresso ? "Cancelar envio" : "Voltar"}</button>
          </div>
        </div>
      )}

      {carregando && docs.length === 0 ? <div className="erp-empty">Carregando…</div> : docs.length === 0 ? (
        <div className="erp-empty">Nenhum documento vinculado. Anexe o desenho, o modelo 3D ou a instrução de trabalho.</div>
      ) : (
        <div className="erp-docs-lista">
          {docs.map((d) => (
            <div key={d.id} className="erp-docs-item">
              <div className="erp-docs-item-head">
                <strong>{d.codigo}</strong><span>{d.titulo}</span><span style={{ opacity: 0.7 }}>{ROTULO_TIPO_DOCUMENTO[d.tipo]}</span>
                {d.vigente ? <Badge variant="success" size="sm">rev. {d.vigente.revisao} vigente</Badge> : <Badge variant="warning" size="sm">sem revisão vigente</Badge>}
                {d.rascunho && <Badge variant="info" size="sm">rev. {d.rascunho.revisao} em rascunho</Badge>}
                {!d.ativo && <Badge variant="neutral" size="sm">inativo</Badge>}
                {d.mostrar_no_posto && <Badge variant="neutral" size="sm">posto</Badge>}
                {d.imprimir_com_of && <Badge variant="neutral" size="sm">imprime na OF</Badge>}
                {d.exige_ciencia && <Badge variant="neutral" size="sm">pede ciência</Badge>}
                {d.exige_vigente_para_of && <Badge variant="neutral" size="sm">exige vigente na liberação</Badge>}
                <span style={{ flex: 1 }} />
                <button type="button" className="erp-btn erp-btn-sm" onClick={() => abrirRevisao(d)} disabled={!!form}>{d.rascunho ? "Editar rascunho" : "Nova revisão"}</button>
                {d.rascunho && <button type="button" className="erp-btn erp-btn-sm" disabled={busy} onClick={() => void exclusivo(() => aprovar(d))}>Aprovar</button>}
                <button type="button" className="erp-btn erp-btn-sm" disabled={busy} onClick={() => void exclusivo(() => desvincular(d))}>Desvincular</button>
              </div>
              {d.vigente && arquivos(d.vigente, d)}
              {d.vigente?.conteudo && <div style={{ marginTop: 6, fontSize: 13, whiteSpace: "pre-wrap" }}>{d.vigente.conteudo}</div>}
              {d.rascunho && <>
                <div style={{ marginTop: 8, fontSize: 12, opacity: 0.75 }}>Rascunho rev. {d.rascunho.revisao}: {d.rascunho.descricao_mudanca}</div>
                {arquivos(d.rascunho, d)}
              </>}
              {d.exige_vigente_para_of && !d.vigente && <div className="erp-docs-aviso">Sem revisão vigente, a OF deste item não pode ser liberada.</div>}
            </div>
          ))}
        </div>
      )}
      {vendo && <VisualizadorDeArquivo arquivo={vendo} onFechar={() => setVendo(null)} />}
    </div>
  );
}
