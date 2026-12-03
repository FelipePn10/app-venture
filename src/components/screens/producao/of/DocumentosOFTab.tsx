import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { pedirTexto } from "@/components/ui/dialogos";
import { VisualizadorDeArquivo, type ArquivoParaVer } from "@/components/arquivos/VisualizadorDeArquivo";
import { tamanhoLegivel } from "@/services/arquivosService";
import { ROTULO_TIPO_DOCUMENTO } from "@/services/qualidadeDocsService";
import {
  atualizarDocumentosDaOF, cienciaPendente, darCiencia, eventosDosDocumentosDaOF, revisaoNova, urlArquivoDaOF,
  type DocumentoDaOF, type EventoDocumentoDaOF,
} from "@/services/ofDocumentosService";

const dataHora = (s?: string) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");

/**
 * Documentos da OF no posto: o desenho, o modelo 3D e a instrução de cada
 * etapa, na revisão congelada quando a OF foi liberada. O operador confirma a
 * leitura (ciência) antes de começar a etapa que pede; revisão nova aprovada
 * depois da liberação aparece como aviso até o PCP atualizar a OF.
 */
export function DocumentosOFTab({ ordem, status, gestor, documentos, onMudou }: {
  ordem: number;
  status?: string;
  gestor: boolean;
  documentos: DocumentoDaOF[];
  onMudou: (docs?: DocumentoDaOF[]) => Promise<void> | void;
}): JSX.Element {
  const [vendo, setVendo] = useState<ArquivoParaVer | null>(null);
  const [eventos, setEventos] = useState<EventoDocumentoDaOF[]>([]);
  const [aviso, setAviso] = useState<{ tipo: "success" | "error"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const aberta = status === "OPEN";
  const visiveis = documentos.filter((d) => d.mostrar_no_posto || d.imprimir_com_of || d.exige_ciencia);
  const novas = visiveis.filter(revisaoNova);

  useEffect(() => {
    if (!gestor || aberta) { setEventos([]); return; }
    void eventosDosDocumentosDaOF(ordem).then(setEventos).catch(() => setEventos([]));
  }, [ordem, gestor, aberta, documentos]);

  async function executar(fn: () => Promise<void>) {
    setOcupado(true); setAviso(null);
    try { await fn(); } catch (e) { setAviso({ tipo: "error", texto: e instanceof Error ? e.message : "Falha na operação." }); } finally { setOcupado(false); }
  }

  const ciencia = (d: DocumentoDaOF) => executar(async () => {
    const docs = await darCiencia(ordem, d.id);
    await onMudou(docs);
    setAviso({ tipo: "success", texto: `Leitura de ${d.codigo} rev. ${d.revisao} registrada.` });
  });

  const atualizar = () => executar(async () => {
    const motivo = await pedirTexto({
      titulo: "Atualizar documentos da OF",
      mensagem: "A OF passa a usar a revisão vigente de cada documento que mudou. Quem já confirmou a leitura precisa ler de novo a revisão nova.",
      assunto: novas.map((d) => `${d.codigo}: rev. ${d.revisao} → ${d.revisao_vigente}`).join(" · "),
      rotulo: "Motivo (fica no histórico da OF)", minimo: 5, multilinha: true, rotuloConfirmar: "Atualizar",
    });
    if (motivo === null) return;
    const r = await atualizarDocumentosDaOF(ordem, motivo);
    await onMudou(r.documentos);
    setAviso({ tipo: "success", texto: r.atualizados ? `${r.atualizados} documento(s) atualizado(s) na OF.` : "Nada mudou: os documentos já estavam na revisão vigente." });
  });

  function ver(d: DocumentoDaOF, a: DocumentoDaOF["arquivos"][number]) {
    setVendo({ nome: a.nome, formato: a.formato, tamanho: a.tamanho, url: urlArquivoDaOF(ordem, d.documento_id, a.id), legenda: `${d.codigo} rev. ${d.revisao}` });
  }

  // Agrupa: OF toda primeiro, depois por etapa na sequência.
  const grupos = new Map<string, DocumentoDaOF[]>();
  for (const d of [...visiveis].sort((a, b) => (a.sequencia ?? -1) - (b.sequencia ?? -1) || a.codigo.localeCompare(b.codigo))) {
    const k = d.etapa_id ? `Etapa ${d.sequencia ?? ""} · ${d.etapa_nome ?? ""}` : "Vale para a OF toda";
    grupos.set(k, [...(grupos.get(k) ?? []), d]);
  }

  return (
    <div>
      {aviso && <div className={`erp-feedback ${aviso.tipo}`}>{aviso.texto}</div>}
      {aberta && (
        <div className="erp-feedback info">
          Prévia: estas são as revisões vigentes hoje. Ao iniciar a OF elas ficam congeladas nela — revisão aprovada depois não troca a OF sozinha.
        </div>
      )}
      {!aberta && novas.length > 0 && (
        <div className="erp-feedback error" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ flex: 1 }}>Saiu revisão nova de {novas.map((d) => `${d.codigo} (rev. ${d.revisao_vigente})`).join(", ")}. A OF continua com a revisão da liberação até o PCP atualizar.</span>
          {gestor && status === "IN_PROGRESS" && <button className="erp-btn erp-btn-primary" disabled={ocupado} onClick={() => void atualizar()}>Atualizar documentos da OF</button>}
        </div>
      )}
      {visiveis.length === 0 ? (
        <div className="erp-empty">Nenhum documento para esta OF. Os documentos vêm do item, das etapas do roteiro e dos planos de inspeção (marcados para o posto ou para a OF).</div>
      ) : [...grupos.entries()].map(([titulo, docs]) => (
        <div key={titulo} className="erp-fieldset">
          <div className="erp-fieldset-head">{titulo}</div>
          <div style={{ padding: 12 }} className="erp-docs-lista">
            {docs.map((d) => (
              <div key={`${d.documento_id}-${d.etapa_id ?? 0}`} className="erp-docs-item">
                <div className="erp-docs-item-head">
                  <strong>{d.codigo}</strong><span>{d.titulo}</span><span style={{ opacity: 0.7 }}>{ROTULO_TIPO_DOCUMENTO[d.tipo] ?? d.tipo}</span>
                  {d.revisao_id ? <Badge variant={revisaoNova(d) ? "warning" : "success"} size="sm">rev. {d.revisao}</Badge> : <Badge variant="error" size="sm">sem revisão vigente</Badge>}
                  {d.imprimir_com_of && <Badge variant="neutral" size="sm">sai na OF impressa</Badge>}
                  <span style={{ flex: 1 }} />
                  {cienciaPendente(d) && <button className="erp-btn erp-btn-primary erp-btn-sm" disabled={ocupado} onClick={() => void ciencia(d)}>Li e entendi</button>}
                  {d.exige_ciencia && d.ciencia_em && <Badge variant="success" size="sm">lido em {dataHora(d.ciencia_em)}</Badge>}
                  {d.exige_ciencia && aberta && <span className="erp-field-hint">pede leitura antes da etapa</span>}
                </div>
                {d.arquivos.length > 0 && (
                  <div className="erp-docs-arquivos">
                    {d.arquivos.map((a) => (
                      <button key={a.id} type="button" className="erp-docs-arquivo" onClick={() => ver(d, a)}>
                        <strong>{a.formato}</strong> {a.nome} <span style={{ opacity: 0.6 }}>{tamanhoLegivel(a.tamanho)}</span>
                      </button>
                    ))}
                  </div>
                )}
                {d.conteudo && <div style={{ marginTop: 6, fontSize: 13, whiteSpace: "pre-wrap" }}>{d.conteudo}</div>}
                {cienciaPendente(d) && <div className="erp-docs-aviso">A etapa só pode ser iniciada depois da confirmação de leitura.</div>}
              </div>
            ))}
          </div>
        </div>
      ))}
      {eventos.length > 0 && (
        <div className="erp-fieldset"><div className="erp-fieldset-head">Histórico de atualização dos documentos</div><div style={{ padding: 12 }}>
          <table className="erp-grid">
            <thead><tr><th>Quando</th><th>Documento</th><th>Revisão</th><th>Motivo</th><th>Quem</th></tr></thead>
            <tbody>{eventos.map((e, i) => (
              <tr key={i}><td>{dataHora(e.em)}</td><td>{e.codigo}</td><td>{e.revisao_de ?? "—"} → {e.revisao_para}</td><td>{e.motivo}</td><td>{e.usuario || "—"}</td></tr>
            ))}</tbody>
          </table>
        </div></div>
      )}
      {vendo && <VisualizadorDeArquivo arquivo={vendo} onFechar={() => setVendo(null)} />}
    </div>
  );
}
