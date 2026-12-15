import { useCallback, useEffect, useRef, useState } from "react";
import {
  type Ausencia, type ExameASO, type PeriodoAquisitivo, type CompanyUser, TIPOS_AUSENCIA, TIPOS_ASO, RESULTADOS_ASO, SITUACAO_PERIODO,
  periodosAquisitivos, listCompanyUsers, listAusencias, lancarAusencia, apagarAusencia, urlArquivoAusencia, listExames, registrarExame, apagarExame, urlArquivoExame,
} from "@/services/employeeService";
import { enviarArquivo, type FormatoArquivo } from "@/services/arquivosService";
import { VisualizadorDeArquivo, type ArquivoParaVer } from "@/components/arquivos/VisualizadorDeArquivo";
import { confirmar } from "@/components/ui/dialogos";
import { errMessage } from "@/services/fiscalShared";
import { hojeLocal } from "@/utils/dataLocal";
import { EfeitoDaAusenciaPanel } from "./EfeitoDaAusenciaPanel";

const data = (d?: string) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");
const ACEITOS = ".pdf,.jpg,.jpeg,.png,.webp";
const formatoDo = (nome: string): FormatoArquivo => (/\.pdf$/i.test(nome) ? "PDF" : "IMAGEM");
const rotulo = (lista: [string, string][], k: string) => lista.find(([v]) => v === k)?.[1] ?? k;
const semPermissao = (e: unknown) => (e as { response?: { status?: number } })?.response?.status === 403;
const NOVA_AUS = { kind: "FERIAS", starts_on: "", ends_on: "", notes: "", acquisition_start: "", substituto: "" };
const COR_PERIODO: Record<PeriodoAquisitivo["status"], string> = {
  EM_AQUISICAO: "erp-badge-gray", A_GOZAR: "ok", VENCENDO: "erp-badge-amber", VENCIDO: "erp-badge-red", QUITADO: "erp-badge-gray",
};
const periodoCurto = (p: { start: string; end: string }) => `${data(p.start)} a ${data(p.end)}`;
const novoAso = (hoje: string) => ({ kind: "PERIODICO", exam_date: hoje, valid_until: "", result: "APTO", restrictions: "", physician: "", crm: "", notes: "" });

const SITUACAO: Record<string, [string, string]> = {
  EM_DIA: ["Em dia", "ok"], VENCE_EM_30: ["Vence em até 30 dias", "erp-badge-amber"], VENCIDO: ["Vencido", "erp-badge-red"],
};

/**
 * Férias, atestados, licenças e afastamentos (tiram a pessoa da capacidade do
 * posto nesses dias) e o ASO da NR-7, com o arquivo guardado no sistema. É dado
 * de saúde: só quem tem o módulo Recursos humanos vê.
 */
export function AusenciasAsoPanel({ code }: { code: number }): JSX.Element {
  const hoje = hojeLocal();
  const [ausencias, setAusencias] = useState<Ausencia[]>([]);
  const [exames, setExames] = useState<ExameASO[]>([]);
  const [periodos, setPeriodos] = useState<PeriodoAquisitivo[]>([]);
  const [logins, setLogins] = useState<CompanyUser[]>([]);
  const [a, setA] = useState(NOVA_AUS);
  const [x, setX] = useState(() => novoAso(hoje));
  const [arqAus, setArqAus] = useState<File | null>(null);
  const [arqAso, setArqAso] = useState<File | null>(null);
  const [negado, setNegado] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progresso, setProgresso] = useState("");
  const [vendo, setVendo] = useState<ArquivoParaVer | null>(null);
  const [efeito, setEfeito] = useState<{ de: string; ate: string; titulo: string } | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const inAus = useRef<HTMLInputElement>(null);
  const inAso = useRef<HTMLInputElement>(null);

  const reload = useCallback(async () => {
    try {
      const [l, e, p] = await Promise.all([listAusencias(code), listExames(code), periodosAquisitivos(code)]);
      setAusencias(l); setExames(e); setPeriodos(p);
    } catch (e) { if (semPermissao(e)) setNegado(true); else setFeedback({ type: "error", message: errMessage(e) }); }
  }, [code]);
  // Quem pode aprovar em nome da pessoa: funcionário ativo com login (lista do RH; sem ela, o campo some).
  useEffect(() => { listCompanyUsers().then((u) => setLogins(u.filter((x) => x.active && x.employee_code && x.employee_code !== code))).catch(() => setLogins([])); }, [code]);
  useEffect(() => { void reload(); }, [reload]);

  if (negado) return <div className="erp-feedback info">Ausências e ASO são dados de saúde e ficam no módulo Recursos humanos. Peça ao administrador para incluí-lo no seu perfil de acesso.</div>;

  const subir = async (f: File) => {
    const r = await enviarArquivo(f, (p) => setProgresso(`Enviando ${f.name}… ${Math.round((p.enviado / Math.max(p.total, 1)) * 100)}%`));
    setProgresso("");
    return r.id;
  };
  const executar = (fn: () => Promise<string>) => {
    setBusy(true); setFeedback(null);
    fn().then((m) => setFeedback({ type: "success", message: m }))
      .catch((e) => { setProgresso(""); setFeedback({ type: "error", message: errMessage(e) }); })
      .finally(() => setBusy(false));
  };
  const lancar = () => {
    if (!a.starts_on) { setFeedback({ type: "error", message: "Informe o início da ausência." }); return; }
    executar(async () => {
      const arquivo = arqAus ? await subir(arqAus) : undefined;
      const fim = a.ends_on || a.starts_on;
      const gravada = await lancarAusencia(code, {
        kind: a.kind, starts_on: a.starts_on, ends_on: fim, notes: a.notes, arquivo_id: arquivo,
        acquisition_start: a.kind === "FERIAS" && a.acquisition_start ? a.acquisition_start : undefined,
        approval_substitute_code: a.substituto ? Number(a.substituto) : undefined,
      });
      setEfeito({ de: a.starts_on, ate: fim, titulo: `${rotulo(TIPOS_AUSENCIA, a.kind)} de ${data(a.starts_on)} a ${data(fim)}` });
      setA(NOVA_AUS); setArqAus(null); if (inAus.current) inAus.current.value = "";
      await reload();
      const periodo = gravada.acquisition_start ? ` Saiu do período aquisitivo que começou em ${data(gravada.acquisition_start)}.` : "";
      const subst = gravada.approval_substitute_name ? ` ${gravada.approval_substitute_name} aprova em nome dela nesses dias.` : "";
      const aviso = gravada.warning ? ` Atenção: ${gravada.warning}.` : "";
      return `Ausência lançada.${periodo}${subst}${aviso} Nesses dias a pessoa não conta na capacidade do posto e não pode apontar produção (férias e afastamentos). Veja abaixo o que muda.`;
    });
  };
  const registrar = () => {
    if (!x.exam_date) { setFeedback({ type: "error", message: "Informe a data do exame." }); return; }
    executar(async () => {
      const arquivo = arqAso ? await subir(arqAso) : undefined;
      await registrarExame(code, { ...x, arquivo_id: arquivo });
      setX(novoAso(hoje)); setArqAso(null); if (inAso.current) inAso.current.value = "";
      await reload();
      return "ASO registrado.";
    });
  };
  const apagar = async (tipo: "ausência" | "ASO", id: number, assunto: string) => {
    if (!(await confirmar({ titulo: `Excluir ${tipo}`, assunto, mensagem: "O lançamento e o arquivo ligado a ele deixam de valer.", rotulo: "Excluir", tom: "perigo" }))) return;
    executar(async () => { await (tipo === "ASO" ? apagarExame(code, id) : apagarAusencia(code, id)); await reload(); return `${tipo === "ASO" ? "ASO" : "Ausência"} excluído.`; });
  };
  const ver = (nome: string | undefined, url: string, legenda: string) =>
    setVendo({ nome: nome || "arquivo", formato: formatoDo(nome ?? ""), tamanho: 0, url, legenda });
  const vigente = (l: Ausencia) => l.starts_on <= hoje && l.ends_on >= hoje;

  return (<>
    {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
    <div className="erp-fieldset"><div className="erp-fieldset-head">Ausências (férias, atestados, licenças e afastamentos)</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c3"><label className="erp-label erp-req" htmlFor="aus-tipo">Tipo</label>
        <select id="aus-tipo" className="erp-input" value={a.kind} onChange={(e) => setA({ ...a, kind: e.target.value })}>
          {TIPOS_AUSENCIA.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></div>
      <div className="erp-field erp-c2"><label className="erp-label erp-req" htmlFor="aus-ini">De</label>
        <input id="aus-ini" className="erp-input" type="date" value={a.starts_on} onChange={(e) => setA({ ...a, starts_on: e.target.value })} /></div>
      <div className="erp-field erp-c2"><label className="erp-label" htmlFor="aus-fim">Até</label>
        <input id="aus-fim" className="erp-input" type="date" value={a.ends_on} min={a.starts_on || undefined} onChange={(e) => setA({ ...a, ends_on: e.target.value })} /></div>
      <div className="erp-field erp-c4"><label className={`erp-label ${a.kind === "OUTRO" ? "erp-req" : ""}`} htmlFor="aus-obs">Observação</label>
        <input id="aus-obs" className="erp-input" value={a.notes} onChange={(e) => setA({ ...a, notes: e.target.value })} /></div>
      <div className="erp-field erp-c1" style={{ alignSelf: "end" }}><button className="erp-btn erp-btn-primary" disabled={busy} onClick={lancar}>Lançar</button></div>
      {a.kind === "FERIAS" && (
        <div className="erp-field erp-c4"><label className="erp-label" htmlFor="aus-periodo">Período aquisitivo</label>
          <select id="aus-periodo" className="erp-input" value={a.acquisition_start} onChange={(e) => setA({ ...a, acquisition_start: e.target.value })}>
            <option value="">Automático (o mais antigo com saldo)</option>
            {periodos.filter((p) => p.status !== "QUITADO").map((p) => (
              <option key={p.start} value={p.start}>{periodoCurto(p)} — saldo {p.balance} dia(s)</option>
            ))}
          </select></div>
      )}
      {logins.length > 0 && (
        <div className="erp-field erp-c4"><label className="erp-label" htmlFor="aus-subst">Substituto nas aprovações</label>
          <select id="aus-subst" className="erp-input" value={a.substituto} onChange={(e) => setA({ ...a, substituto: e.target.value })}>
            <option value="">Ninguém (as aprovações esperam)</option>
            {logins.map((u) => <option key={u.user_id} value={u.employee_code}>{u.employee_name || u.name}</option>)}
          </select></div>
      )}
      <div className="erp-field erp-c6"><label className="erp-label" htmlFor="aus-arq">Atestado ou aviso (PDF ou foto)</label>
        <input id="aus-arq" ref={inAus} className="erp-input" type="file" accept={ACEITOS} onChange={(e) => setArqAus(e.target.files?.[0] ?? null)} /></div>
      <span className="erp-hint erp-c6" style={{ alignSelf: "end" }}>{progresso || "Sem \"até\", vale um dia só. Nos dias de ausência a pessoa não conta na capacidade do posto (Equipe do centro de trabalho)."}</span>
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Tipo</th><th>De</th><th>Até</th><th className="num">Dias</th><th>Observação</th><th>Arquivo</th><th>Efeitos</th><th /></tr></thead>
          <tbody>
            {ausencias.length === 0 && <tr><td colSpan={8} className="erp-grid-empty">Nenhuma ausência lançada.</td></tr>}
            {ausencias.map((l) => (
              <tr key={l.id}>
                <td>{rotulo(TIPOS_AUSENCIA, l.kind)} {vigente(l) && <span className="erp-badge erp-badge-amber">Ausente hoje</span>}</td>
                <td>{data(l.starts_on)}</td><td>{data(l.ends_on)}</td><td className="num">{l.days}</td>
                <td>{l.notes || "—"}
                  {l.acquisition_start && <><br /><small>Período aquisitivo de {data(l.acquisition_start)}</small></>}
                  {l.approval_substitute_name && <><br /><small>Aprova por ela: {l.approval_substitute_name}</small></>}</td>
                <td>{l.arquivo_id ? <button className="erp-btn erp-btn-sm" onClick={() => ver(l.file_name, urlArquivoAusencia(code, l.id), `${rotulo(TIPOS_AUSENCIA, l.kind)} de ${data(l.starts_on)} a ${data(l.ends_on)}`)}>Ver</button> : "—"}</td>
                <td><button className="erp-btn erp-btn-sm" aria-label={`Efeitos da ausência de ${data(l.starts_on)}`}
                  onClick={() => setEfeito({ de: l.starts_on.slice(0, 10), ate: l.ends_on.slice(0, 10), titulo: `${rotulo(TIPOS_AUSENCIA, l.kind)} de ${data(l.starts_on)} a ${data(l.ends_on)}` })}>Ver</button></td>
                <td><button className="erp-btn erp-btn-sm" disabled={busy} aria-label={`Excluir ausência de ${data(l.starts_on)}`}
                  onClick={() => void apagar("ausência", l.id, `${rotulo(TIPOS_AUSENCIA, l.kind)} de ${data(l.starts_on)} a ${data(l.ends_on)}`)}>×</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">Períodos aquisitivos de férias</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Período aquisitivo</th><th className="num">Faltas</th><th className="num">Direito</th><th>Partes lançadas</th><th className="num">Saldo</th><th>Gozar até</th><th>Situação</th></tr></thead>
          <tbody>
            {periodos.length === 0 && <tr><td colSpan={7} className="erp-grid-empty">Sem data de admissão no vínculo: informe-a para controlar as férias.</td></tr>}
            {[...periodos].reverse().map((p) => (
              <tr key={p.start}>
                <td>{periodoCurto(p)}</td><td className="num">{p.absences}</td><td className="num">{p.right}</td>
                <td>{p.fractions.length ? p.fractions.map((f) => `${f} dias`).join(" + ") : "—"}</td>
                <td className="num">{p.status === "EM_AQUISICAO" ? "—" : p.balance}</td><td>{data(p.limit)}</td>
                <td><span className={`erp-badge ${COR_PERIODO[p.status]}`}>{SITUACAO_PERIODO[p.status]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        <small>Cada 12 meses desde a admissão dão até 30 dias, menos pelas faltas injustificadas (CLT art. 130), gozados em até 3 partes — uma de 14 dias ou mais, as outras de 5 ou mais — até o "gozar até"; depois disso o saldo é pago em dobro (art. 137). O sistema avisa 60 dias antes (Notificações › Férias a vencer).</small>
      </div>
    </div></div>

    {efeito && <EfeitoDaAusenciaPanel key={`${efeito.de}-${efeito.ate}`} code={code} titulo={efeito.titulo} de={efeito.de} ate={efeito.ate} onFechar={() => setEfeito(null)} />}

    <div className="erp-fieldset"><div className="erp-fieldset-head">ASO — exame médico ocupacional (NR-7)</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c3"><label className="erp-label erp-req" htmlFor="aso-tipo">Exame</label>
        <select id="aso-tipo" className="erp-input" value={x.kind} onChange={(e) => setX({ ...x, kind: e.target.value })}>
          {TIPOS_ASO.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></div>
      <div className="erp-field erp-c2"><label className="erp-label erp-req" htmlFor="aso-data">Data do exame</label>
        <input id="aso-data" className="erp-input" type="date" value={x.exam_date} onChange={(e) => setX({ ...x, exam_date: e.target.value })} /></div>
      <div className="erp-field erp-c2"><label className="erp-label" htmlFor="aso-validade">Próximo exame até</label>
        <input id="aso-validade" className="erp-input" type="date" value={x.valid_until} disabled={x.kind === "DEMISSIONAL"}
          onChange={(e) => setX({ ...x, valid_until: e.target.value })} /></div>
      <div className="erp-field erp-c2"><label className="erp-label erp-req" htmlFor="aso-resultado">Resultado</label>
        <select id="aso-resultado" className="erp-input" value={x.result} onChange={(e) => setX({ ...x, result: e.target.value })}>
          {RESULTADOS_ASO.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></div>
      <div className="erp-field erp-c2"><label className="erp-label" htmlFor="aso-medico">Médico</label>
        <input id="aso-medico" className="erp-input" maxLength={120} value={x.physician} onChange={(e) => setX({ ...x, physician: e.target.value })} /></div>
      <div className="erp-field erp-c1"><label className="erp-label" htmlFor="aso-crm">CRM</label>
        <input id="aso-crm" className="erp-input" maxLength={20} value={x.crm} onChange={(e) => setX({ ...x, crm: e.target.value })} /></div>
      {x.result === "APTO_RESTRICAO" && (
        <div className="erp-field erp-c12"><label className="erp-label erp-req" htmlFor="aso-restricoes">Restrições</label>
          <input id="aso-restricoes" className="erp-input" value={x.restrictions} placeholder="Ex.: não trabalhar em altura; carga até 10 kg"
            onChange={(e) => setX({ ...x, restrictions: e.target.value })} /></div>
      )}
      <div className="erp-field erp-c6"><label className="erp-label" htmlFor="aso-arq">ASO assinado (PDF ou foto)</label>
        <input id="aso-arq" ref={inAso} className="erp-input" type="file" accept={ACEITOS} onChange={(e) => setArqAso(e.target.files?.[0] ?? null)} /></div>
      <span className="erp-hint erp-c5" style={{ alignSelf: "end" }}>{progresso || "O sistema avisa 30 dias antes de vencer (Notificações › ASO vencendo)."}</span>
      <div className="erp-field erp-c1" style={{ alignSelf: "end" }}><button className="erp-btn erp-btn-primary" disabled={busy} onClick={registrar}>Registrar</button></div>
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Exame</th><th>Data</th><th>Próximo até</th><th>Situação</th><th>Resultado</th><th>Médico</th><th>Arquivo</th><th /></tr></thead>
          <tbody>
            {exames.length === 0 && <tr><td colSpan={8} className="erp-grid-empty">Nenhum ASO registrado.</td></tr>}
            {exames.map((e, i) => {
              const s = i === 0 && e.status ? SITUACAO[e.status] : undefined; // só o último exame vale
              return (
                <tr key={e.id}>
                  <td>{rotulo(TIPOS_ASO, e.kind)}</td><td>{data(e.exam_date)}</td><td>{data(e.valid_until)}</td>
                  <td>{s ? <span className={`erp-badge ${s[1]}`}>{s[0]}</span> : "—"}</td>
                  <td>{rotulo(RESULTADOS_ASO, e.result)}{e.restrictions ? ` — ${e.restrictions}` : ""}</td>
                  <td>{e.physician ? `${e.physician}${e.crm ? ` (CRM ${e.crm})` : ""}` : "—"}</td>
                  <td>{e.arquivo_id ? <button className="erp-btn erp-btn-sm" onClick={() => ver(e.file_name, urlArquivoExame(code, e.id), `ASO ${rotulo(TIPOS_ASO, e.kind)} de ${data(e.exam_date)}`)}>Ver</button> : "—"}</td>
                  <td><button className="erp-btn erp-btn-sm" disabled={busy} aria-label={`Excluir ASO de ${data(e.exam_date)}`}
                    onClick={() => void apagar("ASO", e.id, `${rotulo(TIPOS_ASO, e.kind)} de ${data(e.exam_date)}`)}>×</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div></div>
    {vendo && <VisualizadorDeArquivo arquivo={vendo} onFechar={() => setVendo(null)} />}
  </>);
}
