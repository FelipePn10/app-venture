import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type ParametrosDeArquivos, type SituacaoNoEspaco, type UsoDoEspaco,
  obterParametrosDeArquivos, obterUsoDoEspaco, removerConteudoObsoleto, tamanhoLegivel,
} from "@/services/arquivosService";
import { errMessage } from "@/services/fiscalShared";
import { useAuthStore } from "@/store/authStore";
import { pedirTexto } from "@/components/ui/dialogos";
import { RoscaDeUso, type ParteDaRosca } from "@/components/arquivos/RoscaDeUso";

type FeedbackState = { type: "success" | "error" | "info"; message: string } | null;

// Cor fixa por parte (nunca pela posição): a mesma situação tem sempre a mesma
// cor, mesmo quando outra some. Paleta categórica validada para daltonismo.
const COR: Record<string, string> = {
  VIGENTE: "#257de0", RASCUNHO: "#f2a600", OBSOLETA_EM_OF: "#00b894", OBSOLETA_REMOVIVEL: "#f47230",
  SEM_VINCULO: "#9aa3ab", ENVIO_EM_ANDAMENTO: "#6a4ce2",
};
const COR_NEUTRA = "#9aa3ab"; // enviado sem vínculo: some sozinho em 24 h
const CORES_TIPO = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17"];
const MAX_FATIAS_TIPO = 5; // o resto vira "Outros"

const ROTULO_SITUACAO: Record<SituacaoNoEspaco, [string, string]> = {
  VIGENTE: ["vigente", "erp-badge-green"], RASCUNHO: ["rascunho", "erp-badge-amber"],
  OBSOLETA_EM_OF: ["obsoleta em OF", "erp-badge-gray"], OBSOLETA_REMOVIVEL: ["obsoleta", "erp-badge-gray"],
  SEM_VINCULO: ["sem vínculo", "erp-badge-gray"], ENVIO_EM_ANDAMENTO: ["enviando", "erp-badge-gray"],
};
const dataBR = (s?: string) => (s ? new Date(s).toLocaleDateString("pt-BR") : "—");

function Barra({ usado, total }: { usado: number; total: number }): JSX.Element {
  const pct = total > 0 ? Math.min(100, (usado / total) * 100) : 0;
  const cor = pct >= 95 ? "var(--v-err)" : pct >= 80 ? "var(--v-warn)" : "var(--v-green)";
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Uso da cota"
      style={{ height: 12, borderRadius: 6, background: "var(--v-surface-3)", overflow: "hidden" }}>
      <div style={{ width: `${pct}%`, height: "100%", background: cor, transition: "width .3s" }} />
    </div>
  );
}

/** VADM0300 — espaço para arquivos: uso da empresa e liberação de espaço. Os limites são da VentureERP. */
export function Vadm0300Page(): JSX.Element {
  const isAdmin = useAuthStore((state) => state.user?.role?.toUpperCase() === "ADMIN");
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [busy, setBusy] = useState(false);
  const [p, setP] = useState<ParametrosDeArquivos | null>(null);
  const [uso, setUso] = useState<UsoDoEspaco | null>(null);
  const [marcados, setMarcados] = useState<Set<number>>(new Set());

  const recarregar = useCallback(async () => {
    setBusy(true);
    try {
      const [par, u] = await Promise.all([obterParametrosDeArquivos(), obterUsoDoEspaco()]);
      setP(par); setUso(u);
      setMarcados((m) => new Set([...m].filter((id) => u.removiveis.some((r) => r.vinculo_id === id))));
    } catch (e) {
      setFeedback({ type: "error", message: errMessage(e, "Falha ao carregar o espaço para arquivos.") });
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => { void recarregar(); }, [recarregar]);

  const partesSituacao: ParteDaRosca[] = useMemo(() => (uso?.por_situacao ?? []).map((f) => ({ ...f, cor: COR[f.chave] ?? "#6a4ce2" })), [uso]);
  const partesTipo: ParteDaRosca[] = useMemo(() => {
    // "Sem documento" (enviado e ainda não vinculado) fica sempre cinza, no fim:
    // não é um tipo e não deve disputar cor com os tipos de verdade.
    const todos = uso?.por_tipo ?? [];
    const lista = todos.filter((f) => f.chave !== "SEM_DOCUMENTO");
    const principais = lista.slice(0, MAX_FATIAS_TIPO).map((f, i) => ({ ...f, cor: CORES_TIPO[i] }));
    const resto = lista.slice(MAX_FATIAS_TIPO);
    if (resto.length) {
      principais.push({ chave: "OUTROS", rotulo: `Outros (${resto.length} tipos)`, cor: CORES_TIPO[MAX_FATIAS_TIPO],
        bytes: resto.reduce((s, f) => s + f.bytes, 0), arquivos: resto.reduce((s, f) => s + f.arquivos, 0) });
    }
    const solto = todos.find((f) => f.chave === "SEM_DOCUMENTO");
    if (solto) principais.push({ ...solto, cor: COR_NEUTRA });
    return principais;
  }, [uso]);

  const removiveis = useMemo(() => uso?.removiveis ?? [], [uso]);
  // Bytes que voltam com a seleção: cada conteúdo conta uma vez.
  const selecionadoBytes = useMemo(() => {
    const vistos = new Set<string>();
    return removiveis.filter((r) => marcados.has(r.vinculo_id)).reduce((s, r) => {
      if (vistos.has(r.arquivo_id)) return s;
      vistos.add(r.arquivo_id);
      return s + r.tamanho;
    }, 0);
  }, [removiveis, marcados]);

  const alternar = (id: number) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const todos = removiveis.length > 0 && removiveis.every((r) => marcados.has(r.vinculo_id));

  const remover = async () => {
    const alvos = removiveis.filter((r) => marcados.has(r.vinculo_id));
    if (!alvos.length) return;
    const motivo = await pedirTexto({
      titulo: "Remover conteúdo de revisões obsoletas",
      mensagem: "Os arquivos saem do servidor e não podem ser recuperados pela tela. As revisões continuam no histórico do documento (código, revisão, quem aprovou), marcadas como \"conteúdo removido\". Revisão vigente, rascunho e revisão usada em ordem de produção nunca saem.",
      assunto: `${alvos.length} arquivo${alvos.length === 1 ? "" : "s"} · libera ${tamanhoLegivel(selecionadoBytes)}`,
      rotulo: "Motivo (fica no histórico de cada revisão)", minimo: 5, maximo: 500, multilinha: true,
      rotuloConfirmar: "Remover", tom: "perigo",
    });
    if (motivo === null) return;
    setBusy(true); setFeedback(null);
    try {
      const r = await removerConteudoObsoleto(alvos.map((a) => a.vinculo_id), motivo);
      setMarcados(new Set());
      setFeedback({ type: "success", message: `${r.removidos} arquivo${r.removidos === 1 ? "" : "s"} removido${r.removidos === 1 ? "" : "s"}; ${tamanhoLegivel(r.liberado_bytes)} liberados.` });
      await recarregar();
    } catch (e) {
      setFeedback({ type: "error", message: errMessage(e, "Falha ao remover.") });
      setBusy(false);
    }
  };

  const usoPct = p && p.cota_bytes > 0 ? (p.usado_bytes / p.cota_bytes) * 100 : 0;
  const discoNoLimite = !!p?.disco_total && p.disco_reserva != null && (p.disco_livre ?? 0) <= p.disco_reserva;

  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs"><span className="erp-crumb-mut">Cadastros</span><span className="erp-crumb-sep">›</span><span className="erp-crumb-cur">Espaço para Arquivos</span><span className="erp-crumb-code">VADM0300</span></nav>
        <div className="erp-titlebar-spacer" />
      </header>

      <div className="erp-toolbar">
        <div className="erp-tgroup">
          <span className="erp-tgroup-label">Espaço</span>
          <button className="erp-btn" onClick={() => void recarregar()} disabled={busy}>Atualizar</button>
        </div>
      </div>

      <div className="erp-content">
        <section className="erp-detail-panel">
          <div className="erp-detail-body">
          {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
          {p && !p.armazenamento_ativo && <div className="erp-feedback error">O envio de arquivos não está ligado neste servidor. Fale com o suporte VentureERP.</div>}
          {discoNoLimite && (
            <div className="erp-feedback error" data-testid="disco-no-limite">O espaço para arquivos do servidor chegou ao limite: nenhum arquivo novo é aceito, mesmo com cota livre. Os arquivos atuais continuam disponíveis. Avise o suporte VentureERP.</div>
          )}

          {p && (
            <div className="erp-fieldset"><div className="erp-fieldset-head">Uso da empresa</div><div className="erp-fieldset-body">
              <div className="erp-field erp-c12">
                <Barra usado={p.usado_bytes} total={p.cota_bytes} />
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 13, flexWrap: "wrap", gap: 8 }}>
                  <span data-testid="uso-arquivos"><strong>{tamanhoLegivel(p.usado_bytes)}</strong> de {tamanhoLegivel(p.cota_bytes)} ({usoPct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)</span>
                  <span>{p.arquivos.toLocaleString("pt-BR")} arquivo{p.arquivos === 1 ? "" : "s"} · livre {tamanhoLegivel(Math.max(0, p.cota_bytes - p.usado_bytes))}</span>
                </div>
              </div>
              {uso && (
                <div className="erp-field erp-c12">
                  <div className="erp-roscas">
                    <RoscaDeUso titulo="Por situação" partes={partesSituacao} centro={tamanhoLegivel(p.usado_bytes)} subCentro="em uso" />
                    <RoscaDeUso titulo="Por tipo de documento" partes={partesTipo} centro={tamanhoLegivel(p.usado_bytes)} subCentro="em uso" />
                  </div>
                </div>
              )}
              <div className="erp-field erp-c12"><div className="erp-note" data-testid="limites-arquivos">
                Limites da empresa: <strong>{tamanhoLegivel(p.cota_bytes)}</strong> no total e <strong>{tamanhoLegivel(p.tamanho_maximo)}</strong> por arquivo
                {p.personalizado ? `, definidos pela VentureERP em ${dataBR(p.atualizado_em)}` : " (padrão do plano)"}.
                {" "}Para ampliar, fale com o suporte VentureERP. O mesmo desenho anexado em vários itens conta uma vez só.
              </div></div>
            </div></div>
          )}

          {uso && uso.maiores.length > 0 && (
            <div className="erp-fieldset"><div className="erp-fieldset-head">O que mais ocupa</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
              <table className="erp-grid" data-testid="maiores-arquivos">
                <thead><tr><th>Arquivo</th><th>Documento</th><th>Situação</th><th style={{ textAlign: "right" }}>Tamanho</th><th style={{ textAlign: "right" }}>Usado em</th></tr></thead>
                <tbody>
                  {uso.maiores.map((m) => (
                    <tr key={m.arquivo_id + m.vinculo_id}>
                      <td>{m.formato} · {m.nome}</td>
                      <td>{m.documento_codigo} rev. {m.revisao} — {m.documento_titulo}</td>
                      <td><span className={`erp-badge ${ROTULO_SITUACAO[m.situacao][1]}`}>{ROTULO_SITUACAO[m.situacao][0]}</span></td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{tamanhoLegivel(m.tamanho)}</td>
                      <td style={{ textAlign: "right" }}>{m.usos} revis{m.usos === 1 ? "ão" : "ões"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div></div></div>
          )}

          {uso && (
            <div className="erp-fieldset"><div className="erp-fieldset-head">Liberar espaço {removiveis.length > 0 && <span style={{ fontWeight: 400, opacity: 0.7 }}>— até {tamanhoLegivel(uso.removiveis_bytes)}</span>}</div><div className="erp-fieldset-body">
              <div className="erp-field erp-c12"><div className="erp-note">
                Só aparece aqui o arquivo de <strong>revisão obsoleta que nenhuma ordem de produção usa</strong> e que não está em outra revisão.
                A revisão vigente, os rascunhos e as revisões congeladas em OF ficam protegidos. A revisão removida continua no histórico do documento.
              </div></div>
              {removiveis.length === 0 ? (
                <div className="erp-field erp-c12"><div className="erp-note" data-testid="nada-a-remover">Nada a remover: todos os arquivos guardados estão em uso.</div></div>
              ) : (
                <>
                  <div className="erp-field erp-c12">
                    <table className="erp-grid" data-testid="removiveis">
                      <thead><tr>
                        <th style={{ width: 32 }}>{isAdmin && <input type="checkbox" aria-label="Marcar todos" checked={todos} disabled={busy}
                          onChange={() => setMarcados(todos ? new Set() : new Set(removiveis.map((r) => r.vinculo_id)))} />}</th>
                        <th>Documento</th><th>Revisão</th><th>Arquivo</th><th>Obsoleta desde</th><th style={{ textAlign: "right" }}>Tamanho</th>
                      </tr></thead>
                      <tbody>
                        {removiveis.map((r) => (
                          <tr key={r.vinculo_id}>
                            <td>{isAdmin && <input type="checkbox" aria-label={`Marcar ${r.nome}`} checked={marcados.has(r.vinculo_id)} disabled={busy} onChange={() => alternar(r.vinculo_id)} />}</td>
                            <td>{r.documento_codigo} — {r.documento_titulo}</td>
                            <td>rev. {r.revisao}</td>
                            <td>{r.formato} · {r.nome}</td>
                            <td>{dataBR(r.obsoleta_em)}</td>
                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{tamanhoLegivel(r.tamanho)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="erp-field erp-c12" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    {isAdmin ? (
                      <>
                        <button className="erp-btn erp-btn-danger" disabled={busy || marcados.size === 0} onClick={() => void remover()}>
                          Remover selecionados
                        </button>
                        <span>{marcados.size ? `${marcados.size} selecionado${marcados.size === 1 ? "" : "s"} · libera ${tamanhoLegivel(selecionadoBytes)}` : "Marque os arquivos que quer remover."}</span>
                      </>
                    ) : (
                      <span className="erp-note">Somente o administrador da empresa remove arquivos.</span>
                    )}
                  </div>
                </>
              )}
            </div></div>
          )}
          </div>
        </section>
      </div>
    </div>
  );
}
