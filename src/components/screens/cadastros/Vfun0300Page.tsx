import { baixarPdf } from "@/services/impressaoService";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ConfigPonto, type Espelho, type Fechamento, type Importacao, type Jornada, type ResumoMes,
  atribuirJornada, configPonto, csvDoFechamento, desconsiderarBatida, espelho, excluirJornada, fechamento, fechamentos, fecharMes,
  horas, importacoes, importarAFD, incluirBatida, jornadas, layoutContador, reabrirFechamento, resumoDoMes, salvarConfigPonto, salvarJornada,
  salvarLayoutContador, variaveisDoFechamento, type LayoutContador,
} from "@/services/pontoService";
import { errMessage } from "@/services/fiscalShared";
import { LookupField } from "@/components/ui/LookupField";
import { confirmar, pedirTexto } from "@/components/ui/dialogos";
import { loadEmployees } from "@/services/lookups";
import { hojeLocal } from "@/utils/dataLocal";
import { JornadaEditor, type JornadaForm } from "./JornadaEditor";
import { SEGUNDA_FIXA, descreverJornada, horasSemana } from "@/utils/jornada";

type Aba = "mes" | "importar" | "jornadas" | "fechamentos";
type Feedback = { type: "success" | "error" | "info"; message: string } | null;

const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dataBR = (iso?: string) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const hora = (iso: string) => iso.slice(11, 16); // hora local da empresa, como veio
const mesBR = (c: string) => { const [a, m] = c.slice(0, 7).split("-"); return `${m}/${a}`; };
const mesAnterior = () => { const [a, m] = hojeLocal().split("-").map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`; };
const diaDaSemana = (iso: string) => SEMANA[new Date(`${iso.slice(0, 10)}T12:00:00`).getDay()];
const cor = (m: number) => (m > 0 ? "#2f7d47" : m < 0 ? "#b3261e" : undefined);

function baixar(nome: string, b: Blob) {
  const url = URL.createObjectURL(b);
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Ponto e banco de horas: importa o AFD do relógio, apura o dia a dia pela
 * jornada (feriados do calendário e ausências do cadastro), deixa tratar as
 * marcações com motivo, fecha o mês e gera o arquivo para o contador.
 */
export function Vfun0300Page(): JSX.Element {
  const [aba, setAba] = useState<Aba>("mes");
  const [mes, setMes] = useState(mesAnterior);
  const [resumo, setResumo] = useState<ResumoMes | null>(null);
  const [esp, setEsp] = useState<Espelho | null>(null);
  const [inc, setInc] = useState({ dia: "", hora: "", motivo: "" });
  const [imps, setImps] = useState<Importacao[]>([]);
  const [ultima, setUltima] = useState<Importacao | null>(null);
  const [js, setJs] = useState<Jornada[]>([]);
  const [cfg, setCfg] = useState<ConfigPonto | null>(null);
  const [lay, setLay] = useState<LayoutContador | null>(null);
  const JORNADA_NOVA: JornadaForm = { id: 0, nome: "", ciclo: [528, 528, 528, 528, 528, 0, 0], ancora: SEGUNDA_FIXA };
  const [form, setForm] = useState<JornadaForm>(JORNADA_NOVA);
  const [chaveForm, setChaveForm] = useState(0); // remonta o editor ao trocar de jornada
  const novaJornada = (j: JornadaForm = JORNADA_NOVA) => { setForm(j); setChaveForm((k) => k + 1); };
  const [pessoa, setPessoa] = useState<number | undefined>();
  const [jornadaDaPessoa, setJornadaDaPessoa] = useState("");
  const [ano, setAno] = useState(() => Number(hojeLocal().slice(0, 4)));
  const [fechs, setFechs] = useState<Fechamento[]>([]);
  const [aberto, setAberto] = useState<Fechamento | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const executar = (fn: () => Promise<string | void>) => {
    setBusy(true); setFeedback(null);
    fn().then((m) => { if (m) setFeedback({ type: "success", message: m }); })
      .catch((e) => setFeedback({ type: "error", message: errMessage(e) })).finally(() => setBusy(false));
  };
  // Trocar de mês depressa dispara várias consultas: só a do mês escolhido por último vale.
  const mesPedido = useRef(mes);
  const carregarMes = useCallback(async () => {
    mesPedido.current = mes;
    const r = await resumoDoMes(mes);
    if (mesPedido.current === mes) setResumo(r);
  }, [mes]);
  const abrirEspelho = async (code: number) => { setEsp(await espelho(code, mes)); setInc({ dia: "", hora: "", motivo: "" }); };

  useEffect(() => {
    setFeedback(null);
    const f = aba === "mes" ? async () => { setEsp(null); await carregarMes(); }
      : aba === "importar" ? async () => setImps(await importacoes())
        : aba === "jornadas" ? async () => { setJs(await jornadas()); setCfg(await configPonto()); setLay(await layoutContador()); }
          // Ano apagado ou incompleto no campo não vira consulta (ano 0).
          : async () => { setAberto(null); if (ano >= 2000 && ano <= 2100) setFechs(await fechamentos(ano)); };
    f().catch((e) => setFeedback({ type: "error", message: errMessage(e) }));
  }, [aba, carregarMes, ano]);

  // ── Mês ──────────────────────────────────────────────────────────────
  const fechar = async () => {
    if (!resumo) return;
    if (!(await confirmar({ titulo: "Fechar o mês do ponto", assunto: mesBR(mes), rotulo: "Fechar",
      mensagem: "O banco de horas do mês fica gravado para o contador. Depois disso o mês não aceita tratamento nem importação, até ser reaberto." }))) return;
    executar(async () => { await fecharMes(mes); await carregarMes(); return `Mês ${mesBR(mes)} fechado. O arquivo para o contador está em Fechamentos.`; });
  };
  const incluir = () => executar(async () => {
    if (!esp) return;
    await incluirBatida(esp.code, `${inc.dia}T${inc.hora}`, inc.motivo);
    await abrirEspelho(esp.code); await carregarMes();
    return `Marcação de ${dataBR(inc.dia)} às ${inc.hora} incluída.`;
  });
  const desconsiderar = async (id: number, quando: string) => {
    const motivo = await pedirTexto({ titulo: "Desconsiderar marcação", assunto: `${dataBR(quando)} às ${hora(quando)}`, rotulo: "Motivo", minimo: 5, maximo: 200,
      dica: "A marcação do relógio não é apagada: fica no espelho, riscada, com este motivo.", rotuloConfirmar: "Desconsiderar" });
    if (!motivo || !esp) return;
    executar(async () => { await desconsiderarBatida(id, motivo); await abrirEspelho(esp.code); await carregarMes(); return "Marcação desconsiderada."; });
  };

  // ── Importar ─────────────────────────────────────────────────────────
  const importar = (f: File | undefined) => {
    if (!f) return;
    executar(async () => {
      const r = await importarAFD(f.name, await f.text());
      setUltima(r); setImps(await importacoes());
      return `${r.imported} marcação(ões) nova(s) de ${r.punches} no arquivo.`;
    });
  };

  // ── Jornadas ─────────────────────────────────────────────────────────
  const gravarJornada = (j: JornadaForm) => executar(async () => {
    await salvarJornada(j.id || null, { name: j.nome, cycle_minutes: j.ciclo, anchor: j.ancora });
    setJs(await jornadas()); novaJornada();
    return `Jornada "${j.nome}" gravada.`;
  });
  const apagarJornada = async (j: Jornada) => {
    if (!(await confirmar({ titulo: "Excluir jornada", assunto: j.name, rotulo: "Excluir", tom: "perigo", mensagem: "A jornada sai do cadastro." }))) return;
    executar(async () => { await excluirJornada(j.id); setJs(await jornadas()); return "Jornada excluída."; });
  };
  const ligar = () => executar(async () => {
    if (!pessoa) return;
    await atribuirJornada(pessoa, jornadaDaPessoa ? Number(jornadaDaPessoa) : null); setJs(await jornadas());
    return jornadaDaPessoa ? "Jornada atribuída ao funcionário." : "Funcionário sem jornada: vale a padrão (horas semanais ÷ 5 dias).";
  });
  const gravarLayout = () => executar(async () => { if (lay) { setLay(await salvarLayoutContador(lay)); return "Layout do contador gravado."; } });
  const gravarConfig = () => executar(async () => { if (cfg) { await salvarConfigPonto({ ...cfg, start_date: cfg.start_date ? cfg.start_date.slice(0, 10) : null }); return "Regras do banco de horas gravadas."; } });

  // ── Fechamentos ──────────────────────────────────────────────────────
  const reabrir = async (f: Fechamento) => {
    if (!(await confirmar({ titulo: "Reabrir o mês", assunto: mesBR(f.month), rotulo: "Reabrir", tom: "perigo",
      mensagem: "O mês volta a aceitar tratamento. Se o arquivo já foi para o contador, feche e envie de novo." }))) return;
    executar(async () => { await reabrirFechamento(f.id); setAberto(null); setFechs(await fechamentos(ano)); return `Mês ${mesBR(f.month)} reaberto.`; });
  };

  const pendentes = resumo?.lines.reduce((s, l) => s + l.pending, 0) ?? 0;
  return (
    <div className="erp-screen">
      <div className="erp-content">
        <section className="erp-detail-panel">
          <div className="erp-tabs">
            {([["mes", "Apuração do mês"], ["importar", "Importar AFD"], ["jornadas", "Jornadas e regras"], ["fechamentos", "Fechamentos"]] as [Aba, string][]).map(([k, r]) => (
              <button key={k} className={`erp-tab${aba === k ? " active" : ""}`} onClick={() => setAba(k)}>{r}</button>
            ))}
          </div>
          <div className="erp-detail-body">
            {feedback && <div className={`erp-feedback ${feedback.type}`} role={feedback.type === "error" ? "alert" : undefined}>{feedback.message}</div>}

            {aba === "mes" && (<>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Banco de horas do mês</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c2"><label className="erp-label" htmlFor="pt-mes">Mês</label>
                  <input id="pt-mes" className="erp-input" type="month" value={mes} onChange={(e) => setMes(e.target.value)} /></div>
                <div className="erp-field erp-c6" style={{ alignSelf: "end", display: "flex", gap: 8, alignItems: "center" }}>
                  {resumo?.closed ? <span className="erp-badge ok">Mês fechado</span>
                    : <button className="erp-btn erp-btn-primary" disabled={busy || !resumo || resumo.lines.length === 0} onClick={() => void fechar()}>Fechar mês</button>}
                  {!!pendentes && !resumo?.closed && <span className="erp-badge erp-badge-amber">{pendentes} dia(s) a tratar</span>}
                </div>
                {resumo && resumo.lines.length > 0 && ([
                  ["Funcionários", String(resumo.lines.length)],
                  ["Dias a tratar", String(pendentes)],
                  ["Extra a pagar", horas(resumo.lines.reduce((t, l) => t + l.to_pay, 0), false) || "0:00"],
                  ["A descontar", horas(resumo.lines.reduce((t, l) => t + l.to_discount, 0), false) || "0:00"],
                  ["Faltas (dias)", String(resumo.lines.reduce((t, l) => t + l.absences, 0))],
                ] as [string, string][]).map(([r, v]) => (
                  <div key={r} className="erp-field erp-c2"><div className="erp-metric"><div className="erp-metric-label">{r}</div><div className="erp-metric-value" aria-label={r}>{v}</div></div></div>
                ))}
                <span className="erp-hint erp-c12">Saldo do dia = trabalhado − jornada, com a tolerância de até 10 min. Crédito e débito se compensam do mais antigo para o mais novo; o que passa de {resumo?.validity_months ?? 6} meses vence: crédito vira hora extra a pagar, débito vira desconto.</span>
                <div className="erp-field erp-c12">
                  <table className="erp-grid" aria-label="Banco de horas do mês">
                    <thead><tr><th>Funcionário</th><th>Jornada</th><th className="num">Saldo anterior</th><th className="num">Créditos</th><th className="num">Débitos</th>
                      <th className="num">Extra a pagar</th><th className="num">A descontar</th><th className="num">Saldo</th><th className="num">Faltas</th><th>Situação</th></tr></thead>
                    <tbody>
                      {resumo?.lines.length === 0 && <tr><td colSpan={10} className="erp-grid-empty">Ninguém com ponto em {mesBR(mes)}: importe o AFD ou atribua as jornadas.</td></tr>}
                      {resumo?.lines.map((l) => (
                        <tr key={l.code} className={esp?.code === l.code ? "selected" : undefined} style={{ cursor: "pointer" }} onClick={() => executar(() => abrirEspelho(l.code))}>
                          <td>{l.code} · {l.name}</td><td>{l.schedule}{l.default_schedule && <span className="erp-hint"> (sem jornada cadastrada)</span>}</td>
                          <td className="num">{horas(l.prior_balance)}</td><td className="num">{horas(l.credits)}</td><td className="num">{horas(-l.debits)}</td>
                          <td className="num">{l.to_pay ? horas(l.to_pay, false) : "—"}</td><td className="num">{l.to_discount ? horas(l.to_discount, false) : "—"}</td>
                          <td className="num" style={{ fontWeight: 600, color: cor(l.final_balance) }}>{horas(l.final_balance)}</td><td className="num">{l.absences || "—"}</td>
                          <td>{l.pending ? <span className="erp-badge erp-badge-amber">{l.pending} a tratar</span> : <span className="erp-badge ok">OK</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div></div>

              {esp && (
                <div className="erp-fieldset"><div className="erp-fieldset-head" style={{ display: "flex", alignItems: "center", gap: 8 }}>Espelho de ponto — {esp.name} ({mesBR(mes)})
                  <button className="erp-btn" style={{ marginLeft: "auto" }} disabled={busy} onClick={() => executar(async () => `${await baixarPdf(`/api/employee-rh/ponto/month/${esp.code}/pdf`, `espelho-de-ponto-${esp.code}-${mes}.pdf`, { month: mes })} salvo: imprima para a pessoa conferir e assinar.`)}>Imprimir espelho (PDF)</button></div><div className="erp-fieldset-body">
                  {!esp.closed && (<>
                    <div className="erp-field erp-c2"><label className="erp-label" htmlFor="pt-inc-dia">Dia</label>
                      <input id="pt-inc-dia" className="erp-input" type="date" value={inc.dia} min={`${mes}-01`} max={esp.days[esp.days.length - 1]?.date.slice(0, 10)} onChange={(e) => setInc({ ...inc, dia: e.target.value })} /></div>
                    <div className="erp-field erp-c2"><label className="erp-label" htmlFor="pt-inc-hora">Hora</label>
                      <input id="pt-inc-hora" className="erp-input" type="time" value={inc.hora} onChange={(e) => setInc({ ...inc, hora: e.target.value })} /></div>
                    <div className="erp-field erp-c5"><label className="erp-label" htmlFor="pt-inc-motivo">Motivo</label>
                      <input id="pt-inc-motivo" className="erp-input" maxLength={200} value={inc.motivo} placeholder="Ex.: esqueceu de marcar a saída" onChange={(e) => setInc({ ...inc, motivo: e.target.value })} /></div>
                    <div className="erp-field erp-c3" style={{ alignSelf: "end" }}>
                      <button className="erp-btn" disabled={busy || !inc.dia || !inc.hora || inc.motivo.trim().length < 5} onClick={incluir}>Incluir marcação</button></div>
                  </>)}
                  <div className="erp-field erp-c12">
                    <table className="erp-grid" aria-label="Espelho de ponto">
                      <thead><tr><th>Dia</th><th>Marcações</th><th className="num">Jornada</th><th className="num">Trabalhado</th><th className="num">Saldo</th><th>Ocorrências</th><th style={{ width: 40 }} /></tr></thead>
                      <tbody>
                        {esp.days.map((d) => (
                          <tr key={d.date} style={d.pending ? { background: "rgba(214,158,46,.12)" } : undefined}>
                            <td style={{ whiteSpace: "nowrap" }}>{dataBR(d.date).slice(0, 5)} {diaDaSemana(d.date)}</td>
                            <td>{(d.punches ?? []).map((b) => (
                              <span key={b.id} style={{ marginRight: 6, whiteSpace: "nowrap" }} title={b.source === "MANUAL" ? `Incluída: ${b.reason}` : "Relógio"}>
                                {hora(b.at)}{b.source === "MANUAL" && "*"}
                                {!esp.closed && <button className="erp-btn erp-btn-sm" style={{ padding: "0 4px", marginLeft: 2 }} aria-label={`Desconsiderar ${hora(b.at)} de ${dataBR(d.date)}`}
                                  disabled={busy} onClick={() => void desconsiderar(b.id, b.at)}>×</button>}
                              </span>))}</td>
                            <td className="num">{d.expected ? horas(d.expected, false) : "—"}</td>
                            <td className="num">{d.worked ? horas(d.worked, false) : "—"}</td>
                            <td className="num" style={{ color: cor(d.balance) }}>{d.balance ? horas(d.balance) : ""}</td>
                            <td>{[d.excused, ...(d.warnings ?? [])].filter(Boolean).join(" · ")}</td>
                            <td>{!esp.closed && d.pending && <button className="erp-btn erp-btn-sm" aria-label={`Tratar ${dataBR(d.date)}`} onClick={() => setInc({ ...inc, dia: d.date.slice(0, 10) })}>+</button>}</td>
                          </tr>
                        ))}
                        <tr style={{ fontWeight: 600 }}><td colSpan={4}>Saldo anterior {horas(esp.bank.prior_balance)} · créditos {horas(esp.bank.credits)} · débitos {horas(-esp.bank.debits)}
                          {esp.bank.to_pay ? ` · vencido a pagar ${horas(esp.bank.to_pay, false)}` : ""}{esp.bank.to_discount ? ` · vencido a descontar ${horas(esp.bank.to_discount, false)}` : ""}</td>
                          <td className="num" aria-label="Saldo do banco" style={{ color: cor(esp.bank.final_balance) }}>{horas(esp.bank.final_balance)}</td><td colSpan={2} /></tr>
                      </tbody>
                    </table>
                    <span className="erp-hint">* incluída manualmente. Dia sem marcação: lance a ausência (falta, atestado, folga) no cadastro do funcionário › RH ou inclua as marcações. Ausência do tipo Folga desconta do banco.</span>
                  </div>
                  {esp.disregarded.length > 0 && (
                    <div className="erp-field erp-c12">
                      <table className="erp-grid" aria-label="Marcações desconsideradas">
                        <thead><tr><th>Marcação desconsiderada</th><th>Origem</th><th>Motivo</th></tr></thead>
                        <tbody>{esp.disregarded.map((b) => <tr key={b.id}><td><s>{dataBR(b.at)} {hora(b.at)}</s></td><td>{b.source === "AFD" ? "Relógio" : "Manual"}</td><td>{b.reason}</td></tr>)}</tbody>
                      </table>
                    </div>
                  )}
                </div></div>
              )}
            </>)}

            {aba === "importar" && (
              <div className="erp-fieldset"><div className="erp-fieldset-head">AFD do relógio de ponto</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c6"><label className="erp-label" htmlFor="pt-afd">Arquivo AFD (Portaria 671 ou 1510)</label>
                  <input id="pt-afd" className="erp-input" type="file" accept=".txt,.afd,text/plain" disabled={busy} onChange={(e) => { importar(e.target.files?.[0]); e.target.value = ""; }} /></div>
                <span className="erp-hint erp-c12">Exporte o AFD pelo próprio relógio ou pelo programa dele. Pode mandar o arquivo inteiro de novo: a marcação que já entrou não entra duas vezes. A pessoa é reconhecida pelo CPF (ou pelo PIS no relógio antigo) do cadastro.</span>
                {ultima && (
                  <div className="erp-field erp-c12" aria-label="Resultado da importação">
                    <div className="erp-feedback info">
                      {ultima.file_name}: {ultima.punches} marcação(ões) — {ultima.imported} nova(s), {ultima.duplicated} já importada(s)
                      {ultima.closed_period ? `, ${ultima.closed_period} em mês fechado (não entraram)` : ""}
                      {ultima.unmatched ? `, ${ultima.unmatched} de CPF/PIS sem cadastro: ${(ultima.unknown ?? []).join(", ")}` : ""}.
                    </div>
                  </div>
                )}
                <div className="erp-field erp-c12">
                  <table className="erp-grid" aria-label="Arquivos importados">
                    <thead><tr><th>Importado em</th><th>Arquivo</th><th>Portaria</th><th className="num">Marcações</th><th className="num">Novas</th><th className="num">Repetidas</th><th className="num">Sem cadastro</th><th>Período</th></tr></thead>
                    <tbody>
                      {imps.length === 0 && <tr><td colSpan={8} className="erp-grid-empty">Nenhum AFD importado.</td></tr>}
                      {imps.map((i) => (
                        <tr key={i.id}><td>{new Date(i.created_at).toLocaleString("pt-BR")}</td><td>{i.file_name}</td><td>{i.format}</td>
                          <td className="num">{i.punches}</td><td className="num">{i.imported}</td><td className="num">{i.duplicated}</td><td className="num">{i.unmatched || "—"}</td>
                          <td>{i.first_at ? `${new Date(i.first_at).toLocaleDateString("pt-BR")} a ${new Date(i.last_at!).toLocaleDateString("pt-BR")}` : "—"}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div></div>
            )}

            {aba === "jornadas" && (<>
              <div className="erp-fieldset"><div className="erp-fieldset-head">{form.id ? `Alterar a jornada "${form.nome}"` : "Nova jornada"}</div><div className="erp-fieldset-body">
                <JornadaEditor key={chaveForm} inicial={form} busy={busy} onGravar={gravarJornada} onNova={() => novaJornada()} />
              </div></div>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Jornadas cadastradas</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c12">
                  <table className="erp-grid" aria-label="Jornadas">
                    <thead><tr><th>Jornada</th><th>Horas</th><th className="num">Por semana</th><th className="num">Pessoas</th><th style={{ width: 150 }} /></tr></thead>
                    <tbody>
                      {js.length === 0 && <tr><td colSpan={5} className="erp-grid-empty">Nenhuma jornada: vale a padrão (horas semanais do cadastro ÷ 5 dias).</td></tr>}
                      {js.map((j) => (
                        <tr key={j.id} className={form.id === j.id ? "selected" : undefined}><td style={{ fontWeight: 600 }}>{j.name}</td>
                          <td>{descreverJornada(j.cycle_minutes, j.anchor)}{j.cycle_minutes.length !== 7 && <span className="erp-hint"> — desde {dataBR(j.anchor)} ({diaDaSemana(j.anchor)})</span>}</td>
                          <td className="num">{horasSemana(j.cycle_minutes)}</td><td className="num">{j.people}</td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <button className="erp-btn erp-btn-sm" onClick={() => novaJornada({ id: j.id, nome: j.name, ciclo: j.cycle_minutes, ancora: j.anchor.slice(0, 10) })}>Editar</button>{" "}
                            <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => void apagarJornada(j)}>Excluir</button></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div></div>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Jornada de cada funcionário</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c5"><label className="erp-label">Funcionário</label>
                  <LookupField value={pessoa} loader={loadEmployees} entityLabel="funcionário" placeholder="Buscar funcionário" allowManualCode={false}
                    onChange={(c) => setPessoa(c ? Number(c) : undefined)} /></div>
                <div className="erp-field erp-c4"><label className="erp-label" htmlFor="pt-j-pessoa">Jornada</label>
                  <select id="pt-j-pessoa" className="erp-input" value={jornadaDaPessoa} onChange={(e) => setJornadaDaPessoa(e.target.value)}>
                    <option value="">Padrão (horas semanais do cadastro ÷ 5)</option>{js.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></div>
                <div className="erp-field erp-c3" style={{ alignSelf: "end" }}><button className="erp-btn" disabled={busy || !pessoa} onClick={ligar}>Atribuir</button></div>
              </div></div>
              {cfg && (
                <div className="erp-fieldset"><div className="erp-fieldset-head">Regras do banco de horas</div><div className="erp-fieldset-body">
                  <div className="erp-field erp-c3"><label className="erp-label" htmlFor="pt-validade">Validade</label>
                    <select id="pt-validade" className="erp-input" value={cfg.validity_months} onChange={(e) => setCfg({ ...cfg, validity_months: Number(e.target.value) as 6 | 12 })}>
                      <option value={6}>6 meses (acordo individual)</option><option value={12}>12 meses (acordo/convenção coletiva)</option></select></div>
                  <div className="erp-field erp-c2"><label className="erp-label" htmlFor="pt-tol">Tolerância (min/dia)</label>
                    <input id="pt-tol" className="erp-input" type="number" min={0} max={10} value={cfg.tolerance_minutes} onChange={(e) => setCfg({ ...cfg, tolerance_minutes: Number(e.target.value) })} /></div>
                  <div className="erp-field erp-c2"><label className="erp-label" htmlFor="pt-inicio">Início do banco</label>
                    <input id="pt-inicio" className="erp-input" type="month" value={cfg.start_date?.slice(0, 7) ?? ""} onChange={(e) => setCfg({ ...cfg, start_date: e.target.value ? `${e.target.value}-01` : null })} /></div>
                  <div className="erp-field erp-c2" style={{ alignSelf: "end" }}><button className="erp-btn" disabled={busy || !cfg.start_date} onClick={gravarConfig}>Gravar regras</button></div>
                  <span className="erp-hint erp-c12">Sem início gravado, o banco começa no mês da primeira marcação importada.</span>
                </div></div>
              )}
              {lay && (
                <div className="erp-fieldset"><div className="erp-fieldset-head">Arquivo para a folha do contador</div><div className="erp-fieldset-body">
                  <span className="erp-hint erp-c12">No fechamento, o sistema gera um arquivo com uma linha por funcionário e verba — matrícula, verba, competência (MM/AAAA) e quantidade — para o sistema de folha do escritório (Domínio, Questor, Alterdata, Fortes…) importar. Peça ao escritório os códigos das verbas e o separador; a matrícula de cada um fica em Dados pessoais (sem ela, vai o código do funcionário).</span>
                  <div className="erp-field erp-c2"><label className="erp-label" htmlFor="ct-empresa">Código da empresa no escritório</label>
                    <input id="ct-empresa" className="erp-input" maxLength={20} value={lay.office_company_code} placeholder="opcional" onChange={(e) => setLay({ ...lay, office_company_code: e.target.value })} /></div>
                  <div className="erp-field erp-c2"><label className="erp-label" htmlFor="ct-he">Verba de hora extra</label>
                    <input id="ct-he" className="erp-input" maxLength={10} value={lay.event_overtime} onChange={(e) => setLay({ ...lay, event_overtime: e.target.value })} /></div>
                  <div className="erp-field erp-c2"><label className="erp-label" htmlFor="ct-desc">Verba de horas a descontar</label>
                    <input id="ct-desc" className="erp-input" maxLength={10} value={lay.event_hours_discount} onChange={(e) => setLay({ ...lay, event_hours_discount: e.target.value })} /></div>
                  <div className="erp-field erp-c2"><label className="erp-label" htmlFor="ct-falta">Verba de falta (dias)</label>
                    <input id="ct-falta" className="erp-input" maxLength={10} value={lay.event_absence} onChange={(e) => setLay({ ...lay, event_absence: e.target.value })} /></div>
                  <div className="erp-field erp-c2"><label className="erp-label" htmlFor="ct-sep">Separador</label>
                    <select id="ct-sep" className="erp-input" value={lay.separator} onChange={(e) => setLay({ ...lay, separator: e.target.value as LayoutContador["separator"] })}>
                      <option value=";">; (ponto e vírgula)</option><option value="|">| (barra vertical)</option><option value=",">, (vírgula)</option></select></div>
                  <div className="erp-field erp-c2"><label className="erp-label" htmlFor="ct-horas">Horas</label>
                    <select id="ct-horas" className="erp-input" value={lay.hours_format} onChange={(e) => setLay({ ...lay, hours_format: e.target.value as LayoutContador["hours_format"] })}>
                      <option value="DECIMAL">Decimal (1,50)</option><option value="HHMM">Horas (01:30)</option></select></div>
                  <label className="erp-field erp-c3" style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                    <input type="checkbox" checked={lay.with_header} onChange={(e) => setLay({ ...lay, with_header: e.target.checked })} /> Primeira linha com os nomes das colunas</label>
                  <div className="erp-field erp-c2" style={{ alignSelf: "end" }}><button className="erp-btn" disabled={busy} onClick={gravarLayout}>Gravar layout</button></div>
                  {!lay.configured && <span className="erp-hint erp-c12">Ainda não configurado: o fechamento só gera a planilha (CSV) para conferência.</span>}
                </div></div>
              )}
            </>)}

            {aba === "fechamentos" && (
              <div className="erp-fieldset"><div className="erp-fieldset-head">Fechamentos do banco de horas</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c2"><label className="erp-label" htmlFor="pt-ano">Ano</label>
                  <input id="pt-ano" className="erp-input" type="number" value={ano} onChange={(e) => setAno(Number(e.target.value))} /></div>
                <div className="erp-field erp-c12">
                  <table className="erp-grid" aria-label="Fechamentos">
                    <thead><tr><th>Mês</th><th>Situação</th><th>Fechado em</th><th style={{ width: 220 }} /></tr></thead>
                    <tbody>
                      {fechs.length === 0 && <tr><td colSpan={4} className="erp-grid-empty">Nenhum mês fechado em {ano}.</td></tr>}
                      {fechs.map((f) => (
                        <tr key={f.id}><td style={{ fontWeight: 600 }}>{mesBR(f.month)}</td>
                          <td>{f.status === "FECHADO" ? <span className="erp-badge ok">Fechado</span> : <span className="erp-badge erp-badge-gray">Reaberto</span>}</td>
                          <td>{new Date(f.created_at).toLocaleString("pt-BR")}</td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => executar(async () => setAberto(await fechamento(f.id)))}>Ver</button>{" "}
                            {f.status === "FECHADO" && <>
                              <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => executar(async () => { baixar(`banco-de-horas-${f.month.slice(0, 7)}.csv`, await csvDoFechamento(f.id)); return "Planilha do banco de horas baixada."; })}>Planilha (CSV)</button>{" "}
                              <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => executar(async () => { baixar(`variaveis-folha-${f.month.slice(0, 7)}.txt`, await variaveisDoFechamento(f.id)); return "Arquivo para a folha do contador baixado."; })}>Arquivo da folha</button>{" "}
                              <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => void reabrir(f)}>Reabrir</button></>}
                          </td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {aberto && (
                  <div className="erp-field erp-c12">
                    <table className="erp-grid" aria-label="Banco de horas fechado">
                      <thead><tr><th>Funcionário</th><th className="num">Saldo anterior</th><th className="num">Créditos</th><th className="num">Débitos</th><th className="num">Extra a pagar</th><th className="num">A descontar</th><th className="num">Faltas</th><th className="num">Saldo</th></tr></thead>
                      <tbody>{(aberto.lines ?? []).map((l) => (
                        <tr key={l.code}><td>{l.code} · {l.name}</td><td className="num">{horas(l.prior_balance)}</td><td className="num">{horas(l.credits)}</td><td className="num">{horas(-l.debits)}</td>
                          <td className="num">{l.to_pay ? horas(l.to_pay, false) : "—"}</td><td className="num">{l.to_discount ? horas(l.to_discount, false) : "—"}</td><td className="num">{l.absences || "—"}</td>
                          <td className="num" style={{ fontWeight: 600, color: cor(l.final_balance) }}>{horas(l.final_balance)}</td></tr>))}</tbody>
                    </table>
                  </div>
                )}
              </div></div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
