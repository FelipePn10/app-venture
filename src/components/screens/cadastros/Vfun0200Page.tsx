import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EncargosPanel } from "./EncargosPanel";
import { ProvisaoPanel } from "./ProvisaoPanel";
import {
  type ArquivoDaFolha, type Folha, type LinhaFolha, type PessoaDaFolha, type TipoArquivoFolha, type TipoFolha, TIPOS_GUIA,
  cancelarFolha, lancarFolha, listarFolhas, obterFolha, sugestaoDaFolha, urlArquivoDaFolha,
} from "@/services/folhaService";
import { enviarArquivo } from "@/services/arquivosService";
import { type GuiaLida, type HoleritePaginas, type LiquidoLido, lerCnab240, lerPaginas, pareceCnab240 } from "@/utils/leitorFolha";
import { BarraEmPartes, GraficoBarras } from "@/components/ui/GraficoBarras";
import { VisualizadorDeArquivo, type ArquivoParaVer } from "@/components/arquivos/VisualizadorDeArquivo";
import { VINCULOS } from "@/services/employeeService";
import { errMessage } from "@/services/fiscalShared";
import { LookupField } from "@/components/ui/LookupField";
import { confirmar } from "@/components/ui/dialogos";
import { loadChartOfAccounts } from "@/services/lookups";
import { hojeLocal } from "@/utils/dataLocal";
import { openErpScreenWindow } from "@/utils/windowManager";

type Feedback = { type: "success" | "error" | "info"; message: string } | null;

/** "1.234,56" ou "1234.56" → centavos; null se não for valor com até 2 casas. */
function centavos(v: string): number | null {
  const t = v.trim();
  const s = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t; // "1.234,56" (tela) ou "1234.56" (servidor)
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [int, frac = ""] = s.split(".");
  return Number(int) * 100 + Number(frac.padEnd(2, "0"));
}
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const paraApi = (c: number) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
/** Campo opcional de valor: vazio = undefined; inválido = null. */
const paraDecimal = (v: string): string | undefined | null => { if (!v.trim()) return undefined; const c = centavos(v); return c == null ? null : paraApi(c); };
const dataBR = (d?: string) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");
const mesBR = (c: string) => { const [a, m] = c.slice(0, 7).split("-"); return `${m}/${a}`; };
const mesAnterior = () => { const [a, m] = hojeLocal().split("-").map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`; };
const rotuloVinculo = (v: string) => VINCULOS.find(([k]) => k === v)?.[1] ?? v;
const SITUACAO: Record<string, [string, string]> = {
  PENDENTE: ["erp-badge-amber", "A pagar"], APROVADO: ["", "Aprovado"], PAGO: ["ok", "Pago"], VENCIDO: ["erp-badge-red", "Vencido"], CANCELADO: ["erp-badge-gray", "Cancelado"],
};

type LinhaPessoa = PessoaDaFolha & { valor: string; vencimento: string; origem?: string };
type LinhaGuia = { kind: TipoFolha; description: string; valor: string; vencimento: string; barcode?: string; origem?: string };
type Importacao = { casados: number; naoCasadas: string[]; duvidas: string[]; guias: number; avisos: string[]; holerites: number };
const virgula = (c: number) => `${Math.floor(c / 100)},${String(c % 100).padStart(2, "0")}`;
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const COR_LIQUIDO = "#2f7d47", COR_GUIAS = "#3b5ea8"; // validadas (daltonismo e contraste)
const COR_A_PAGAR = "#8f99a6"; // neutro (contraste 2,9:1: a legenda traz o valor e a tabela de títulos vem logo abaixo)
const ROTULO_ARQUIVO: Record<TipoArquivoFolha, string> = { LIQUIDOS: "Líquidos", GUIA: "Guia", CNAB: "Remessa CNAB", OUTRO: "Outro" };

export function Vfun0200Page(): JSX.Element {
  const [ano, setAno] = useState(() => Number(hojeLocal().slice(0, 4)));
  const [folhas, setFolhas] = useState<Folha[]>([]);
  const [aberta, setAberta] = useState<Folha | null>(null);
  const [nova, setNova] = useState(false);
  const [competencia, setCompetencia] = useState(mesAnterior);
  const [contaSalario, setContaSalario] = useState<number | undefined>();
  const [contaEncargos, setContaEncargos] = useState<number | undefined>();
  const [obs, setObs] = useState("");
  // Quanto da folha foi de férias e 13º (vem do resumo do contador): baixa a provisão.
  const [feriasPagas, setFeriasPagas] = useState("");
  const [decimoPago, setDecimoPago] = useState("");
  const [pessoas, setPessoas] = useState<LinhaPessoa[] | null>(null);
  const [guias, setGuias] = useState<LinhaGuia[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [arquivos, setArquivos] = useState<{ file: File; kind: TipoArquivoFolha; payslips?: HoleritePaginas[] }[]>([]);
  const [importacao, setImportacao] = useState<Importacao | null>(null);
  const [vendo, setVendo] = useState<ArquivoParaVer | null>(null);
  const seletor = useRef<HTMLInputElement>(null);

  const recarregar = useCallback(async () => {
    try { setFolhas(await listarFolhas(ano)); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }, [ano]);
  useEffect(() => { void recarregar(); }, [recarregar]);

  async function carregarPessoas() {
    setBusy(true); setFeedback(null);
    try {
      const s = await sugestaoDaFolha(competencia);
      setPessoas(s.people.map((p) => ({ ...p, valor: p.last_net ? p.last_net.replace(".", ",") : "", vencimento: s.due_dates.LIQUIDO })));
      setArquivos([]); setImportacao(null);
      setGuias((["FGTS", "INSS", "IRRF"] as TipoFolha[]).map((k) => ({ kind: k, description: "", valor: "", vencimento: s.due_dates[k] })));
      if (s.people.some((p) => p.last_net)) setFeedback({ type: "info", message: "Os líquidos vieram da última folha lançada: confira com o resumo do contador." });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  // Totais em centavos (inteiros), nunca em ponto flutuante.
  const resumo = useMemo(() => {
    let liquido = 0, encargos = 0, invalidos = 0, semValor = 0, comValor = 0;
    for (const p of pessoas ?? []) {
      if (!p.valor.trim()) { semValor++; continue; }
      const c = centavos(p.valor); if (c === null || c === 0) { invalidos++; continue; }
      liquido += c; comValor++;
    }
    for (const g of guias) {
      if (!g.valor.trim()) continue;
      const c = centavos(g.valor); if (c === null || c === 0) { invalidos++; continue; }
      encargos += c;
    }
    return { liquido, encargos, invalidos, semValor, comValor };
  }, [pessoas, guias]);

  // Lê os arquivos do contador e preenche a tela; nada é lançado sem conferir.
  async function importar(lista: FileList | null) {
    if (!lista?.length || !pessoas) return;
    setBusy(true); setFeedback(null);
    const casar = pessoas.map((p) => ({ employee_id: p.employee_id, name: p.name, cpf: p.cpf }));
    const liq: LiquidoLido[] = [], gs: GuiaLida[] = [], nao: string[] = [], duv: string[] = [], avisos: string[] = [];
    const novos: { file: File; kind: TipoArquivoFolha; payslips?: HoleritePaginas[] }[] = [];
    for (const f of Array.from(lista)) {
      try {
        if (/\.pdf$/i.test(f.name)) {
          const { linhasDoPdf } = await import("@/utils/textoDoPdf");
          const paginas = await linhasDoPdf(f);
          if (paginas.every((p) => p.length === 0)) { avisos.push(`${f.name}: PDF sem texto (escaneado) — guardado, mas digite os valores.`); novos.push({ file: f, kind: "OUTRO" }); continue; }
          const r = lerPaginas(paginas, casar, f.name);
          liq.push(...r.liquidos); gs.push(...r.guias); nao.push(...r.naoCasadas); duv.push(...r.duvidas);
          novos.push({ file: f, kind: r.temLiquidos ? "LIQUIDOS" : r.temGuia ? "GUIA" : "OUTRO", payslips: r.holerites.length ? r.holerites : undefined });
          if (!r.temLiquidos && r.guias.length === 0) avisos.push(`${f.name}: nenhum funcionário nem guia reconhecido.`);
        } else {
          const t = await f.text();
          if (!pareceCnab240(t)) { avisos.push(`${f.name}: formato não reconhecido (esperado PDF ou remessa CNAB 240).`); continue; }
          const r = lerCnab240(t, casar, f.name);
          liq.push(...r.liquidos); nao.push(...r.naoCasadas);
          novos.push({ file: f, kind: "CNAB" });
        }
      } catch (e) { avisos.push(`${f.name}: não foi possível ler (${errMessage(e)}).`); }
    }
    const porPessoa = new Map<number, LiquidoLido>();
    for (const l of liq) {
      const ja = porPessoa.get(l.employee_id);
      if (!ja) { porPessoa.set(l.employee_id, { ...l }); continue; }
      if (ja.centavos !== l.centavos) duv.push(`${pessoas.find((p) => p.employee_id === l.employee_id)?.name}: ${ja.origem} traz ${reais(ja.centavos)} e ${l.origem} traz ${reais(l.centavos)} — ficou o primeiro.`);
      if (!ja.vencimento && l.vencimento) ja.vencimento = l.vencimento;
    }
    // Quem veio do arquivo sobe para o topo (sort estável: o resto mantém a ordem).
    setPessoas((ps) => ps?.map((p) => { const l = porPessoa.get(p.employee_id); return l ? { ...p, valor: virgula(l.centavos), vencimento: l.vencimento ?? p.vencimento, origem: l.origem } : p; })
      .sort((a, b) => Number(!a.origem) - Number(!b.origem)) ?? null);
    setGuias((atuais) => {
      const out = [...atuais];
      for (const g of gs) {
        const i = g.kind === "OUTRO" ? -1 : out.findIndex((x) => x.kind === g.kind && !x.origem);
        const base = i >= 0 ? out[i] : { kind: g.kind as TipoFolha, description: g.descricao ?? "", valor: "", vencimento: out[0]?.vencimento ?? "" };
        const linha: LinhaGuia = { ...base, valor: virgula(g.centavos), vencimento: g.vencimento ?? base.vencimento, barcode: g.barcode, origem: g.origem };
        if (i >= 0) out[i] = linha; else out.push(linha);
      }
      return out;
    });
    setArquivos((a) => [...a.filter((x) => !novos.some((n) => n.file.name === x.file.name)), ...novos]);
    // O mesmo estranho vem do holerite e da remessa: mostra uma vez só.
    setImportacao({ casados: porPessoa.size, naoCasadas: [...new Set(nao.map((n) => n.toUpperCase()))], duvidas: duv, guias: gs.length, avisos, holerites: novos.reduce((n, a) => n + (a.payslips?.length ?? 0), 0) });
    if (seletor.current) seletor.current.value = "";
    setBusy(false);
  }

  async function lancar() {
    if (!pessoas) return;
    if (resumo.invalidos > 0) { setFeedback({ type: "error", message: `${resumo.invalidos} valor(es) inválido(s): use números com até duas casas (ex.: 2.345,67).` }); return; }
    if (guias.some((g) => g.kind === "OUTRO" && g.valor.trim() && !g.description.trim())) { setFeedback({ type: "error", message: "Descreva o lançamento \"Outro\"." }); return; }
    const linhas: LinhaFolha[] = [
      ...pessoas.filter((p) => p.valor.trim()).map((p) => ({ kind: "LIQUIDO" as TipoFolha, employee_id: p.employee_id, amount: paraApi(centavos(p.valor)!), due_date: p.vencimento })),
      ...guias.filter((g) => g.valor.trim()).map((g) => ({ kind: g.kind, description: g.description.trim() || undefined, amount: paraApi(centavos(g.valor)!), due_date: g.vencimento, barcode: g.barcode })),
    ];
    if (linhas.length === 0) { setFeedback({ type: "error", message: "Informe ao menos um valor." }); return; }
    if (paraDecimal(feriasPagas) === null || paraDecimal(decimoPago) === null) {
      setFeedback({ type: "error", message: "Férias ou 13º pagos: valor inválido (use 1.234,56)." }); return;
    }
    const ok = await confirmar({
      titulo: "Lançar a folha no contas a pagar", assunto: `Folha ${mesBR(competencia)} — ${reais(resumo.liquido + resumo.encargos)}`, rotulo: "Lançar",
      mensagem: `Serão gerados ${linhas.length} título(s): ${resumo.comValor} líquido(s) (${reais(resumo.liquido)}) e ${linhas.length - resumo.comValor} guia(s) (${reais(resumo.encargos)}).`
        + (resumo.semValor ? ` ${resumo.semValor} funcionário(s) sem valor ficam fora.` : "") + " Os títulos seguem a aprovação do contas a pagar."
        + (arquivos.length ? ` ${arquivos.length} arquivo(s) do contador ficam guardados com a folha.` : ""),
    });
    if (!ok) return;
    setBusy(true); setFeedback(null);
    try {
      const files: ArquivoDaFolha[] = [];
      for (const a of arquivos) files.push({ arquivo_id: (await enviarArquivo(a.file)).id, kind: a.kind, payslips: a.payslips });
      const f = await lancarFolha({ competence: competencia, salary_account_id: contaSalario, charges_account_id: contaEncargos, notes: obs.trim() || undefined, lines: linhas, files,
        vacation_paid: paraDecimal(feriasPagas) ?? undefined, thirteenth_paid: paraDecimal(decimoPago) ?? undefined });
      setFeriasPagas(""); setDecimoPago("");
      setNova(false); setPessoas(null); setAberta(f); setArquivos([]); setImportacao(null);
      setAno(Number(competencia.slice(0, 4))); await recarregar();
      setFeedback({ type: "success", message: `Folha ${mesBR(competencia)} lançada: ${f.lines?.length ?? 0} título(s) no contas a pagar.` });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function abrir(id: number) {
    setBusy(true); setFeedback(null);
    try { setAberta(await obterFolha(id)); setNova(false); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }
  async function cancelar(f: Folha) {
    const ok = await confirmar({
      titulo: "Cancelar folha", assunto: `Folha ${mesBR(f.competence)}`, rotulo: "Cancelar folha", tom: "perigo",
      mensagem: "Todos os títulos desta folha são cancelados no contas a pagar. Se algum já foi pago, o cancelamento é recusado: estorne a baixa antes.",
    });
    if (!ok) return;
    setBusy(true); setFeedback(null);
    try { await cancelarFolha(f.id); await recarregar(); setAberta(await obterFolha(f.id)); setFeedback({ type: "success", message: "Folha cancelada; a competência pode ser lançada de novo." }); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  // Gráfico do ano: só folhas lançadas (cancelada não é custo).
  const porMes = useMemo(() => {
    const v = Array(12).fill(0) as number[];
    for (const f of folhas) if (f.status === "LANCADA") v[Number(f.competence.slice(5, 7)) - 1] += centavos(f.total) ?? 0;
    const lancados = v.map((x, i) => [x, i] as const).filter(([x]) => x > 0);
    const [ult, ant] = [lancados[lancados.length - 1]?.[0], lancados[lancados.length - 2]?.[0]];
    return {
      barras: v.map((x, i) => ({ chave: String(i), rotulo: MESES[i], valor: x })),
      total: v.reduce((a, b) => a + b, 0), meses: Math.max(1, lancados.length),
      variacao: ult && ant ? ((ult - ant) / ant) * 100 : null,
    };
  }, [folhas]);

  const mudaPessoa = (id: number, patch: Partial<LinhaPessoa>) => setPessoas((ps) => ps?.map((p) => (p.employee_id === id ? { ...p, ...patch } : p)) ?? null);
  const mudaGuia = (i: number, patch: Partial<LinhaGuia>) => setGuias((gs) => gs.map((g, j) => (j === i ? { ...g, ...patch } : g)));

  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs"><span className="erp-crumb-mut">Financeiro</span><span className="erp-crumb-sep">›</span><span className="erp-crumb-cur">Folha do Mês</span><span className="erp-crumb-code">VFUN0200</span></nav>
        <div className="erp-titlebar-spacer" />
      </header>

      <div className="erp-toolbar">
        <div className="erp-tgroup"><span className="erp-tgroup-label">Folha</span>
          <button className="erp-btn erp-btn-new" disabled={busy} onClick={() => { setNova(true); setAberta(null); setPessoas(null); setFeedback(null); }}>+ Lançar folha</button>
        </div>
        <div className="erp-tgroup"><span className="erp-tgroup-label">Ano</span>
          <input className="erp-tinput" type="number" aria-label="Ano" style={{ width: 90 }} value={ano} onChange={(e) => setAno(Number(e.target.value) || ano)} />
        </div>
        <div className="erp-tgroup"><span className="erp-tgroup-label">Ir para</span>
          <button className="erp-btn" onClick={() => void openErpScreenWindow("VFIN0200")}>Contas a pagar</button>
          <button className="erp-btn" onClick={() => void openErpScreenWindow("VFUN0100")}>Funcionários</button>
        </div>
      </div>

      <div className="erp-content">
        <section className="erp-detail-panel">
          <div className="erp-detail-body">
            {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
            <span className="erp-hint">O sistema não calcula a folha: lance aqui o resumo que vem do contador (o líquido de cada pessoa e as guias). Cada valor vira um título no contas a pagar, com o vencimento e o centro de custo da pessoa; as guias são rateadas pelos centros de custo na proporção dos líquidos.</span>

            {nova && (<>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Nova folha</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c2"><label className="erp-label erp-req" htmlFor="fl-comp">Competência</label>
                  <input id="fl-comp" className="erp-input" type="month" value={competencia} onChange={(e) => { setCompetencia(e.target.value); setPessoas(null); }} /></div>
                <div className="erp-field erp-c4"><label className="erp-label">Conta de salários (plano de contas)</label>
                  <LookupField value={contaSalario} loader={loadChartOfAccounts} entityLabel="conta" clearable onChange={(c) => setContaSalario(c ? Number(c) : undefined)} /></div>
                <div className="erp-field erp-c4"><label className="erp-label">Conta dos encargos (guias)</label>
                  <LookupField value={contaEncargos} loader={loadChartOfAccounts} entityLabel="conta" clearable placeholder="A mesma dos salários" onChange={(c) => setContaEncargos(c ? Number(c) : undefined)} /></div>
                <div className="erp-field erp-c2" style={{ alignSelf: "end" }}><button className="erp-btn erp-btn-primary" disabled={busy || !competencia} onClick={() => void carregarPessoas()}>{pessoas ? "Recarregar" : "Carregar funcionários"}</button></div>
                <div className="erp-field erp-c12"><label className="erp-label" htmlFor="fl-obs">Observação</label>
                  <input id="fl-obs" className="erp-input" value={obs} onChange={(e) => setObs(e.target.value)} /></div>
              </div></div>

              {pessoas && (<>
                <div className="erp-fieldset"><div className="erp-fieldset-head">Arquivos do contador</div><div className="erp-fieldset-body">
                  <div className="erp-field erp-c8">
                    <span className="erp-hint">Envie o PDF da relação de líquidos (ou dos holerites), os PDFs das guias (DARF/DCTFWeb, FGTS Digital) e, se tiver, a remessa CNAB 240 do banco. O sistema casa cada pessoa pelo CPF ou pelo nome, lê o valor e o vencimento de cada guia pelo código de barras e preenche a tela para você conferir. Os arquivos ficam guardados com a folha.</span>
                  </div>
                  <div className="erp-field erp-c4" style={{ alignSelf: "center" }}>
                    <input ref={seletor} type="file" multiple hidden accept=".pdf,.txt,.rem,.ret" aria-label="Arquivos do contador" onChange={(e) => void importar(e.target.files)} />
                    <button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => seletor.current?.click()}>{busy ? "Lendo…" : "Importar arquivos do contador"}</button>
                  </div>
                  {arquivos.length > 0 && <div className="erp-field erp-c12" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {arquivos.map((a) => (
                      <span key={a.file.name} className="erp-badge">{ROTULO_ARQUIVO[a.kind]} · {a.file.name}
                        <button className="erp-btn erp-btn-sm" aria-label={`Tirar ${a.file.name}`} onClick={() => setArquivos((x) => x.filter((y) => y !== a))} style={{ marginLeft: 6, height: 20, padding: "0 6px" }}>×</button></span>
                    ))}
                  </div>}
                  {importacao && (
                    <div className="erp-field erp-c12">
                      <div className={`erp-feedback ${importacao.naoCasadas.length || importacao.duvidas.length || importacao.avisos.length ? "info" : "success"}`}>
                        Lido: <b>{importacao.casados}</b> de {pessoas.length} funcionário(s) com valor do arquivo e <b>{importacao.guias}</b> guia(s).
                        {importacao.holerites > 0 && <> Holerites separados: <b>{importacao.holerites}</b> (ficam na ficha de cada um, aba Dados pessoais).</>}
                        {(() => {
                          const fora = pessoas.filter((p) => !p.origem);
                          const semValor = fora.filter((p) => !p.valor.trim()).length, digitados = fora.length - semValor;
                          return <>
                            {semValor > 0 && ` ${semValor} funcionário(s) não estão nos arquivos: ficam sem valor e fora da folha (digite o valor se alguém recebe).`}
                            {digitados > 0 && ` ${digitados} com valor digitado à mão: mantido.`}
                          </>;
                        })()}
                        {(importacao.avisos.length > 0 || importacao.duvidas.length > 0 || importacao.naoCasadas.length > 0) && (
                          <ul style={{ margin: "6px 0 0 18px" }}>
                            {importacao.avisos.map((x) => <li key={x}>{x}</li>)}
                            {importacao.duvidas.map((x) => <li key={x}>Conferir: {x}</li>)}
                            {importacao.naoCasadas.slice(0, 15).map((x) => <li key={x}>Não achei no cadastro: {x}</li>)}
                            {importacao.naoCasadas.length > 15 && <li>… e mais {importacao.naoCasadas.length - 15} linha(s) sem funcionário.</li>}
                          </ul>
                        )}
                      </div>
                    </div>
                  )}
                </div></div>

                <div className="erp-fieldset"><div className="erp-fieldset-head">Líquido de cada funcionário ({pessoas.length})</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                  <span className="erp-hint">Entram os ativos no mês com vínculo CLT, aprendiz, estágio, temporário ou sócio (pró-labore). Terceiro, PJ e autônomo pagam por nota. Deixe em branco quem não recebe neste mês.</span>
                  <table className="erp-grid" aria-label="Líquidos da folha">
                    <thead><tr><th>Funcionário</th><th>Vínculo</th><th>Centro de custo</th><th>Pagamento</th><th className="num" style={{ width: 160 }}>Líquido (R$)</th><th style={{ width: 160 }}>Vencimento</th></tr></thead>
                    <tbody>
                      {pessoas.length === 0 && <tr><td colSpan={6} className="erp-grid-empty">Nenhum funcionário ativo nesta competência.</td></tr>}
                      {pessoas.map((p) => {
                        const invalido = p.valor.trim() !== "" && !centavos(p.valor);
                        return (
                          <tr key={p.employee_id}>
                            <td>{p.employee_code} · {p.name} {p.origem && <span className="erp-badge ok" title={`Valor lido de ${p.origem}`}>do arquivo</span>}</td><td>{rotuloVinculo(p.contract_type)}</td>
                            <td>{p.cost_center_name || <span className="erp-badge erp-badge-amber">Sem centro</span>}</td>
                            <td>{p.has_bank_data ? "Conta/PIX no cadastro" : <span className="erp-badge erp-badge-amber" title="Cadastre em Funcionário › Dados pessoais (RH)">Sem dados bancários</span>}</td>
                            <td><input className={`erp-input num${invalido ? " erp-input-error" : ""}`} inputMode="decimal" aria-label={`Líquido de ${p.name}`} value={p.valor} onChange={(e) => mudaPessoa(p.employee_id, { valor: e.target.value })} /></td>
                            <td><input className="erp-input" type="date" aria-label={`Vencimento de ${p.name}`} value={p.vencimento} onChange={(e) => mudaPessoa(p.employee_id, { vencimento: e.target.value })} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div></div></div>

                <div className="erp-fieldset"><div className="erp-fieldset-head">Guias e encargos</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                  <table className="erp-grid" aria-label="Guias da folha">
                    <thead><tr><th style={{ width: 180 }}>Guia</th><th>Descrição</th><th className="num" style={{ width: 160 }}>Valor (R$)</th><th style={{ width: 160 }}>Vencimento</th><th style={{ width: 40 }} /></tr></thead>
                    <tbody>
                      {guias.map((g, i) => (
                        <tr key={i}>
                          <td>{g.kind === "OUTRO" ? "Outro" : TIPOS_GUIA.find(([k]) => k === g.kind)?.[1]}</td>
                          <td title={g.barcode ? `Código de barras: ${g.barcode}` : undefined}>{g.origem && <span className="erp-badge ok" style={{ marginBottom: 3 }}>{g.barcode ? "lida pelo código de barras" : "do arquivo"}</span>}<input className="erp-input" aria-label={`Descrição da guia ${i + 1}`} placeholder={g.kind === "OUTRO" ? "Ex.: Vale-transporte" : "Opcional"} value={g.description} onChange={(e) => mudaGuia(i, { description: e.target.value })} /></td>
                          <td><input className={`erp-input num${g.valor.trim() && !centavos(g.valor) ? " erp-input-error" : ""}`} inputMode="decimal" aria-label={`Valor ${g.kind}`} value={g.valor} onChange={(e) => mudaGuia(i, { valor: e.target.value })} /></td>
                          <td><input className="erp-input" type="date" aria-label={`Vencimento ${g.kind}`} value={g.vencimento} onChange={(e) => mudaGuia(i, { vencimento: e.target.value })} /></td>
                          <td>{g.kind === "OUTRO" && <button className="erp-btn erp-btn-sm erp-btn-danger" aria-label="Remover lançamento" onClick={() => setGuias((gs) => gs.filter((_, j) => j !== i))}>×</button>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <button className="erp-btn erp-btn-sm" style={{ marginTop: 6 }} onClick={() => setGuias((gs) => [...gs, { kind: "OUTRO", description: "", valor: "", vencimento: gs[0]?.vencimento ?? "" }])}>+ Outro lançamento</button>
                  <span className="erp-hint">Vencimentos sugeridos: líquido no 5º dia útil do mês seguinte; FGTS, INSS (DCTFWeb) e IRRF no dia 20, antecipado se cair no fim de semana. Feriados não entram na conta: confira.</span>
                </div></div></div>

                <div className="erp-fieldset"><div className="erp-fieldset-body">
                  <div className="erp-field erp-c12"><BarraEmPartes titulo="Composição do que vai ao contas a pagar" partes={[{ rotulo: "Líquidos", valor: resumo.liquido, cor: COR_LIQUIDO }, { rotulo: "Guias", valor: resumo.encargos, cor: COR_GUIAS }]} /></div>
                  <div className="erp-field erp-c3"><label className="erp-label">Líquidos ({resumo.comValor})</label><strong>{reais(resumo.liquido)}</strong></div>
                  <div className="erp-field erp-c3"><label className="erp-label">Guias</label><strong>{reais(resumo.encargos)}</strong></div>
                  <div className="erp-field erp-c3"><label className="erp-label">Total a pagar</label><strong>{reais(resumo.liquido + resumo.encargos)}</strong></div>
                  <div className="erp-field erp-c3" style={{ alignSelf: "end" }}><button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => void lancar()}>Lançar no contas a pagar</button></div>
                  <div className="erp-field erp-c3"><label className="erp-label" htmlFor="fl-ferias">Desta folha, férias pagas (R$)</label>
                    <input id="fl-ferias" className="erp-input num" inputMode="decimal" placeholder="0,00" value={feriasPagas} onChange={(e) => setFeriasPagas(e.target.value)} /></div>
                  <div className="erp-field erp-c3"><label className="erp-label" htmlFor="fl-13">Desta folha, 13º pago (R$)</label>
                    <input id="fl-13" className="erp-input num" inputMode="decimal" placeholder="0,00" value={decimoPago} onChange={(e) => setDecimoPago(e.target.value)} /></div>
                  <span className="erp-hint erp-c6" style={{ alignSelf: "end" }}>Está no resumo do contador. Esses valores baixam a provisão de férias e 13º na contabilidade (deixe em branco se a folha não teve).</span>
                </div></div>
              </>)}
            </>)}

            {aberta && (
              <div className="erp-fieldset"><div className="erp-fieldset-head">Folha {mesBR(aberta.competence)} {aberta.status === "CANCELADA" && <span className="erp-badge erp-badge-gray" style={{ marginLeft: 8 }}>Cancelada</span>}</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                {aberta.notes && <div className="erp-hint" style={{ marginBottom: 6 }} aria-label="Observação da folha"><b>Observação:</b> {aberta.notes}</div>}
                {(Number(aberta.vacation_paid) > 0 || Number(aberta.thirteenth_paid) > 0) && (
                  <div className="erp-hint" style={{ marginBottom: 6 }}>Desta folha, férias {reais(centavos(aberta.vacation_paid ?? "0") ?? 0)} e 13º {reais(centavos(aberta.thirteenth_paid ?? "0") ?? 0)} baixaram a provisão.</div>
                )}
                <div className="erp-graficos" style={{ marginBottom: 10 }}>
                  <BarraEmPartes titulo="Líquidos × guias" partes={[
                    { rotulo: "Líquidos", valor: (aberta.lines ?? []).filter((l) => l.kind === "LIQUIDO").reduce((s, l) => s + (centavos(l.amount) ?? 0), 0), cor: COR_LIQUIDO },
                    { rotulo: "Guias", valor: (aberta.lines ?? []).filter((l) => l.kind !== "LIQUIDO").reduce((s, l) => s + (centavos(l.amount) ?? 0), 0), cor: COR_GUIAS },
                  ]} />
                  <BarraEmPartes titulo="Situação dos títulos" partes={[
                    { rotulo: "Pagos", valor: (aberta.lines ?? []).filter((l) => l.payable_status === "PAGO").reduce((s, l) => s + (centavos(l.amount) ?? 0), 0), cor: COR_LIQUIDO },
                    { rotulo: "A pagar", valor: (aberta.lines ?? []).filter((l) => l.payable_status !== "PAGO" && l.payable_status !== "CANCELADO").reduce((s, l) => s + (centavos(l.amount) ?? 0), 0), cor: COR_A_PAGAR },
                  ]} />
                </div>
                {(aberta.files ?? []).length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8, alignItems: "center" }}>
                    <span className="erp-label">Arquivos do contador:</span>
                    {(aberta.files ?? []).map((f) => (
                      <button key={f.arquivo_id} className="erp-btn erp-btn-sm" onClick={() => setVendo({ nome: f.name || "arquivo", formato: /\.pdf$/i.test(f.name ?? "") ? "PDF" : "TEXTO", tamanho: 0, url: urlArquivoDaFolha(aberta.id, f.arquivo_id), legenda: `Folha ${mesBR(aberta.competence)} — ${ROTULO_ARQUIVO[f.kind]}` })}>
                        {ROTULO_ARQUIVO[f.kind]} · {f.name}</button>
                    ))}
                  </div>
                )}
                <table className="erp-grid" aria-label="Títulos da folha">
                  <thead><tr><th>Lançamento</th><th className="num">Valor</th><th>Vencimento</th><th>Título</th><th>Situação no contas a pagar</th></tr></thead>
                  <tbody>
                    {(aberta.lines ?? []).map((l) => {
                      const [cls, txt] = SITUACAO[l.payable_status ?? ""] ?? ["", l.payable_status || "—"];
                      return (
                        <tr key={l.id}>
                          <td>{l.kind === "LIQUIDO" ? `Líquido · ${l.employee_code} ${l.employee_name}` : l.kind === "OUTRO" ? l.description : TIPOS_GUIA.find(([k]) => k === l.kind)?.[1]}
                            {l.barcode && <div className="erp-hint" style={{ fontFamily: "var(--v-mono, monospace)", fontSize: 11 }}>{l.barcode.replace(/(\d{12})(?=\d)/g, "$1 ")}</div>}</td>
                          <td className="num">{reais(centavos(l.amount) ?? 0)}</td><td>{dataBR(l.due_date)}</td><td>{l.conta_pagar_id ?? "—"}</td>
                          <td><span className={`erp-badge ${cls}`}>{txt}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button className="erp-btn" onClick={() => setAberta(null)}>Fechar</button>
                  {aberta.status === "LANCADA" && <button className="erp-btn erp-btn-danger" disabled={busy} onClick={() => void cancelar(aberta)}>Cancelar folha</button>}
                </div>
              </div></div></div>
            )}

            {!nova && !aberta && <EncargosPanel />}
            {!nova && !aberta && <ProvisaoPanel ano={ano} />}

            <div className="erp-fieldset"><div className="erp-fieldset-head">Folhas de {ano}</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
              {porMes.total > 0 && (
                <div className="erp-graficos" style={{ marginBottom: 10 }}>
                  <GraficoBarras titulo={`Custo da folha por mês (líquidos + guias) — ${ano}`} barras={porMes.barras} />
                  <div className="erp-metrics" style={{ alignContent: "flex-start" }}>
                    <div className="erp-metric"><div className="erp-metric-label">Total no ano</div><div className="erp-metric-value">{reais(porMes.total)}</div></div>
                    <div className="erp-metric"><div className="erp-metric-label">Média por mês lançado</div><div className="erp-metric-value">{reais(Math.round(porMes.total / porMes.meses))}</div></div>
                    {porMes.variacao !== null && <div className="erp-metric"><div className="erp-metric-label">Último mês × anterior</div><div className="erp-metric-value">{porMes.variacao > 0 ? "▲" : porMes.variacao < 0 ? "▼" : ""} {Math.abs(porMes.variacao).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</div></div>}
                  </div>
                </div>
              )}
              <table className="erp-grid" aria-label="Folhas lançadas">
                <thead><tr><th>Competência</th><th>Situação</th><th className="num">Pessoas</th><th className="num">Total</th><th className="num">Títulos pagos</th><th>Lançada em</th><th style={{ width: 90 }} /></tr></thead>
                <tbody>
                  {folhas.length === 0 && <tr><td colSpan={7} className="erp-grid-empty">Nenhuma folha lançada neste ano.</td></tr>}
                  {folhas.map((f) => (
                    <tr key={f.id}>
                      <td style={{ fontWeight: 600 }}>{mesBR(f.competence)}</td>
                      <td>{f.status === "LANCADA" ? <span className="erp-badge ok">Lançada</span> : <span className="erp-badge erp-badge-gray">Cancelada</span>}</td>
                      <td className="num">{f.people}</td><td className="num">{reais(centavos(f.total) ?? 0)}</td><td className="num">{f.paid}</td>
                      <td>{new Date(f.created_at).toLocaleDateString("pt-BR")}</td>
                      <td><button className="erp-btn erp-btn-sm" onClick={() => void abrir(f.id)}>Abrir</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div></div></div>
          </div>
        </section>
      </div>
      {vendo && <VisualizadorDeArquivo arquivo={vendo} onFechar={() => setVendo(null)} />}
    </div>
  );
}
