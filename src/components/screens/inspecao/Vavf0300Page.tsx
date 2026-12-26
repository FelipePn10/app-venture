import { useCallback, useEffect, useMemo, useState } from "react";
import { usePode } from "@/store/acessoStore";
import {
  baixarRelatorioIqf, computeScorecard, corrigirIqf, createHomologation, detalheRecebimentoIqf, generateSupplierItems, iqfCriterios, iqfDoFornecedor, iqfRanking,
  listSupplierHomologations, listSupplierScorecards, removerCorrecaoIqf, responderChecklistIqf, salvarIqfCriterios,
  type IQFChecklist, type IQFCriterio, type IQFDetalheRecebimento, type IQFCriterios, type IQFFornecedor, type IQFNota, type IQFRanking, type IQFRecebimento,
} from "@/services/procurementService";
import { errMessage, parseNum, parseStr, type Obj } from "@/services/fiscalShared";
import { ExportButton } from "@/components/ui/ExportButton";
import { LookupField } from "@/components/ui/LookupField";
import { loadSuppliers } from "@/services/lookups";
import { confirmar } from "@/components/ui/dialogos";
import { ClasseIqf } from "./iqfClasse";
import { CLASSE_COR } from "./iqfCores";
import { DetalheRecebimento } from "./DetalheRecebimento";

/*
 * VAVF0300 — Avaliação de Fornecedores (ISO 9001, 8.4): cada recebimento é
 * avaliado em prazo (data prometida no pedido), quantidade (nada acima do saldo
 * do pedido; entrega parcial não perde), qualidade (lote de inspeção), preço
 * (acima do pedido), documentação (XML da NF-e e certificado/laudo exigido) e
 * atendimento (checklist do recebimento). O IQF é a média ponderada pelos
 * critérios da empresa — por valor e recência, quando ligado — menos a
 * penalidade por RNC, e classifica o fornecedor em A, B, C ou D; abaixo do
 * mínimo de recebimentos ele fica "em avaliação". A classe vale nas compras
 * (aviso na B, autorização na C, bloqueio opcional na D). O avaliador pode
 * corrigir uma nota com motivo; o histórico gravado e a homologação usam o
 * mesmo cálculo.
 */
type Feedback = { type: "success" | "error" | "info"; message: string } | null;
const TIPO_RECEBIMENTO: Record<IQFRecebimento["tipo"], string> = {
  NOTA: "Nota de entrada aprovada",
  RECEBIMENTO: "Recebimento físico pelo pedido de compra",
  DIVERGENCIA: "Divergência registrada no recebimento (Aviso de Recebimento)",
};
type Aba = "painel" | "recebimentos" | "gravado" | "homologacao" | "criterios";
type CampoNota = "prazo" | "quantidade" | "qualidade" | "preco" | "documentacao";
const CRITERIOS: { chave: IQFCriterio; campo: CampoNota; rotulo: string }[] = [
  { chave: "PRAZO", campo: "prazo", rotulo: "Prazo" },
  { chave: "QUANTIDADE", campo: "quantidade", rotulo: "Quantidade" },
  { chave: "QUALIDADE", campo: "qualidade", rotulo: "Qualidade" },
  { chave: "PRECO", campo: "preco", rotulo: "Preço" },
  { chave: "DOCUMENTACAO", campo: "documentacao", rotulo: "Documentação" },
];
const CHECKLIST: { campo: keyof Omit<IQFChecklist, "observacao">; rotulo: string }[] = [
  { campo: "embalagem", rotulo: "Embalagem e acondicionamento conformes" },
  { campo: "identificacao", rotulo: "Identificação do material e da nota conformes" },
  { campo: "agendamento", rotulo: "Entrega no horário/agendamento combinado" },
];
const CLASSES = ["A", "B", "C", "D", "EM_AVALIACAO"] as const;
const ROTULO_CLASSE: Record<string, string> = { A: "A · aprovado", B: "B · com ressalva", C: "C · restrito", D: "D · reprovado", EM_AVALIACAO: "Em avaliação" };
const fmt = (n?: number | null) => (n == null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
const pct = (n?: number | null) => (n == null ? "—" : `${fmt(n)}%`);
// Nota de critério gravada: vazia (null) é critério sem avaliação no período — mostra "—", não 0%.
const notaDe = (o: Obj, campo: string) => (o[campo] == null || o[campo] === "" ? null : Number(o[campo]));
const moeda = (n?: number | null) => (n ? n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—");
const data = (s?: string) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const mesBR = (m: string) => { const [a, mm] = m.split("-"); return `${mm}/${a.slice(2)}`; };
const SITUACAO: Record<string, string> = { HOMOLOGATED: "Homologado", CONDITIONAL: "Condicional", REJECTED: "Reprovado", PENDING: "Pendente", SUSPENDED: "Suspenso" };

function NotaCelula({ nota, onClick, dica }: { nota: IQFNota; onClick?: () => void; dica?: string }): JSX.Element {
  const cor = nota.valor == null ? undefined : nota.valor >= 80 ? undefined : nota.valor >= 60 ? "var(--erp-warn, #b7791f)" : "var(--erp-danger, #c53030)";
  return (
    <td className="num" style={{ cursor: onClick ? "pointer" : undefined, color: cor }} title={(nota.motivo ?? "") + (nota.corrigida ? " (corrigida pelo avaliador)" : "") + (dica ?? "")} onClick={onClick}>
      {nota.valor == null ? "—" : fmt(nota.valor)}{nota.corrigida && <sup> ✎</sup>}
    </td>
  );
}

function Tendencia({ v }: { v: number | null }): JSX.Element {
  if (v == null) return <span title="Sem dado para comparar">—</span>;
  const cor = v > 0.05 ? "#38a169" : v < -0.05 ? "#c53030" : undefined;
  return <span style={{ color: cor }} title="IQF dos últimos 3 meses menos o do período">{v > 0.05 ? "▲" : v < -0.05 ? "▼" : "■"} {fmt(Math.abs(v))}</span>;
}

const vazio: IQFCriterios = {
  peso_prazo: 30, peso_quantidade: 10, peso_qualidade: 35, peso_preco: 10, peso_documentacao: 5, peso_comercial: 5, peso_atendimento: 5,
  tolerancia_atraso_dias: 0, pontos_por_dia_atraso: 10, pontos_por_pct_preco: 5, penalidade_rnc: 5, faixa_a: 85, faixa_b: 70, faixa_c: 50,
  janela_meses: 12, minimo_recebimentos: 3, ponderar_por_valor: true, decaimento_mensal: 5,
  efeito_aviso_b: true, efeito_autorizacao_c: true, efeito_bloqueio_d: false,
};

// O que cada aba faz, em uma frase, no topo dela.
const EXPLICACAO: Record<Aba, { titulo: string; texto: string }> = {
  painel: { titulo: "Painel — como estão todos os fornecedores",
    texto: "Uma linha por fornecedor que entregou no período, do maior IQF ao menor, com a nota de cada critério e a tendência. Use para ver quem precisa de atenção. Escolha um fornecedor na barra (ou clique na linha) para abrir a ficha dele." },
  recebimentos: { titulo: "Recebimentos — de onde sai a nota do fornecedor",
    texto: "Cada entrega do período: o recebimento pelo pedido, a nota de entrada e a divergência registrada no recebimento. Cada uma tira uma nota de 0 a 100 por critério, calculada dos lançamentos. Clique no documento para ver o que chegou e quem avaliou; clique numa nota para corrigi-la com motivo; clique no atendimento para responder o checklist." },
  gravado: { titulo: "IQF gravado — o histórico oficial",
    texto: "O IQF muda a cada entrega. Aqui você guarda uma foto do período (para auditoria da ISO 9001 ou para enviar ao fornecedor), somando a nota comercial e de atendimento quando quiser. Todo começo de mês o sistema grava sozinho a foto do mês anterior." },
  homologacao: { titulo: "Homologação — aprovar ou não o fornecedor",
    texto: "A decisão formal de que o fornecedor pode fornecer: homologado, condicional ou reprovado, com validade. Pode sair do IQF do período ou ser escolhida à mão, com justificativa. Reprovado pode ficar impedido de entrar em pedido, conforme os critérios." },
  criterios: { titulo: "Critérios — as regras do cálculo",
    texto: "Valem para todos os fornecedores da empresa: o peso de cada critério, as tolerâncias, as faixas das classes A, B, C e D e o que cada classe faz nas compras. Só o administrador grava. Mudar aqui recalcula o IQF de todos na próxima consulta." },
};
function Explicacao({ aba }: { aba: Aba }): JSX.Element {
  const e = EXPLICACAO[aba];
  return <div className="erp-feedback info" style={{ marginBottom: 8 }}><strong>{e.titulo}.</strong> {e.texto}</div>;
}

export function Vavf0300Page(): JSX.Element {
  const [fornecedor, setFornecedor] = useState<number | undefined>();
  const [aba, setAba] = useState<Aba>("painel");
  const [ficha, setFicha] = useState<IQFFornecedor | null>(null);
  const [ranking, setRanking] = useState<IQFRanking | null>(null);
  const [filtroClasse, setFiltroClasse] = useState("");
  const [scorecards, setScorecards] = useState<Obj[]>([]);
  const [homologacoes, setHomologacoes] = useState<Obj[]>([]);
  const [periodo, setPeriodo] = useState({ de: "", ate: "" });
  const [notas, setNotas] = useState({ comercial: "", atendimento: "" });
  const [calculo, setCalculo] = useState<Obj | null>(null);
  const [hom, setHom] = useState({ homologado: "", condicional: "", status: "", categoria: "", validade: "", obs: "" });
  const [correcao, setCorrecao] = useState<{ rec: IQFRecebimento; criterio: IQFCriterio; nota: string; motivo: string } | null>(null);
  const [checklist, setChecklist] = useState<{ rec: IQFRecebimento; c: IQFChecklist } | null>(null);
  const [detalhe, setDetalhe] = useState<IQFDetalheRecebimento | null>(null);
  const [criterios, setCriterios] = useState<IQFCriterios>(vazio);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setFeedback(null);
    try { await fn(); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }, []);
  useEffect(() => { void run(async () => setCriterios(await iqfCriterios())); }, [run]);

  const carregarRanking = useCallback((de: string, ate: string, classe: string) => run(async () => {
    const r = await iqfRanking(de, ate, classe);
    setRanking(r);
    setPeriodo((p) => (p.de && p.ate ? p : { de: r.de, ate: r.ate }));
  }), [run]);
  useEffect(() => { if (!fornecedor && aba === "painel") void carregarRanking(periodo.de, periodo.ate, filtroClasse); },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- o período só recarrega no botão Avaliar
    [fornecedor, aba, filtroClasse, carregarRanking]);

  const carregarFicha = useCallback(async (s: number, de: string, ate: string) => {
    const f = await iqfDoFornecedor(s, de, ate);
    setFicha(f);
    setPeriodo((p) => (p.de && p.ate ? p : { de: f.de, ate: f.ate }));
  }, []);
  const carregar = useCallback((s?: number) => run(async () => {
    setFicha(null); setCorrecao(null); setChecklist(null); setDetalhe(null);
    if (!s) { setScorecards([]); setHomologacoes([]); return; }
    const [sc, hm] = await Promise.all([listSupplierScorecards(s), listSupplierHomologations(s)]);
    setScorecards(sc); setHomologacoes(hm);
    await carregarFicha(s, periodo.de, periodo.ate);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- troca de fornecedor mantém o período escolhido
  }), [run, carregarFicha]);
  useEffect(() => {
    setCalculo(null);
    if (fornecedor && aba === "painel") setAba("recebimentos");
    if (!fornecedor && aba !== "criterios") setAba("painel");
    void carregar(fornecedor);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reage só à troca de fornecedor
  }, [fornecedor, carregar]);

  const periodoValido = () => periodo.de && periodo.ate && periodo.ate >= periodo.de;
  const atualizarPeriodo = () => {
    if (!periodoValido()) { setFeedback({ type: "error", message: "Escolha um período válido." }); return; }
    if (!fornecedor) { void carregarRanking(periodo.de, periodo.ate, filtroClasse); return; }
    void run(async () => carregarFicha(fornecedor, periodo.de, periodo.ate));
  };
  const nota0a100 = (v: string): number | null | "erro" => {
    if (v.trim() === "") return null;
    const n = Number(v.replace(",", "."));
    return Number.isNaN(n) || n < 0 || n > 100 ? "erro" : n;
  };

  const calcular = (gravar: boolean) => run(async () => {
    if (!fornecedor || !periodoValido()) { setFeedback({ type: "error", message: "Escolha o fornecedor e um período válido." }); return; }
    const com = nota0a100(notas.comercial), ate = nota0a100(notas.atendimento);
    if (com === "erro" || ate === "erro") { setFeedback({ type: "error", message: "As notas comercial e de atendimento vão de 0 a 100 (em branco: não entra no IQF)." }); return; }
    const r = await computeScorecard({ supplier_code: fornecedor, period_start: periodo.de, period_end: periodo.ate, commercial_score: com, service_score: ate, persist: gravar });
    setCalculo(r);
    if (gravar) { setScorecards(await listSupplierScorecards(fornecedor)); setFeedback({ type: "success", message: "IQF gravado no histórico do fornecedor." }); }
  });
  const homologar = () => run(async () => {
    if (!fornecedor) { setFeedback({ type: "error", message: "Escolha o fornecedor." }); return; }
    const h = hom.homologado ? Number(hom.homologado) : 0, c = hom.condicional ? Number(hom.condicional) : 0;
    if (Number.isNaN(h) || Number.isNaN(c) || (h && c && c > h)) { setFeedback({ type: "error", message: "O mínimo para condicional não pode passar do mínimo para homologar." }); return; }
    if (!hom.status && !periodoValido()) { setFeedback({ type: "error", message: "Escolha o período do IQF ou informe a situação." }); return; }
    if (hom.status && !hom.obs.trim()) { setFeedback({ type: "error", message: "Situação escolhida à mão exige a justificativa na observação." }); return; }
    await createHomologation({ supplier_code: fornecedor, period_start: periodo.de, period_end: periodo.ate, homologated_min: h, conditional_min: c,
      status: hom.status, category: hom.categoria.trim() || null, valid_until: hom.validade || null, notes: hom.obs.trim() || null });
    setHomologacoes(await listSupplierHomologations(fornecedor));
    setFeedback({ type: "success", message: "Homologação registrada." });
  });
  const gerarItens = async () => {
    if (!fornecedor || !(await confirmar({ titulo: "Gerar itens do fornecedor", mensagem: "Cria o vínculo item × fornecedor (VSUP0130) de todos os itens já comprados dele. Vínculos existentes ficam como estão.", rotulo: "Gerar" }))) return;
    void run(async () => { const r = await generateSupplierItems(fornecedor); setFeedback({ type: "success", message: `Vínculos gerados: ${parseNum(r, "created", "generated", "count")}.` }); });
  };
  const baixarPdf = () => run(async () => {
    if (!fornecedor) return;
    await baixarRelatorioIqf(fornecedor, periodo.de, periodo.ate);
  });

  // Corrigir a nota à mão e homologar são decisões de quem aprova em Qualidade.
  const decideQualidade = usePode("qualidade", "APROVAR");
  const abrirCorrecao = (rec: IQFRecebimento, criterio: IQFCriterio) => {
    if (!decideQualidade) { setFeedback({ type: "info", message: "Corrigir a nota do IQF é de quem tem a permissão de aprovar em Qualidade." }); return; }
    const campo = CRITERIOS.find((c) => c.chave === criterio)!.campo;
    setChecklist(null);
    setCorrecao({ rec, criterio, nota: rec[campo].valor == null ? "" : String(rec[campo].valor), motivo: rec[campo].corrigida ? rec[campo].motivo ?? "" : "" });
  };
  const salvarCorrecao = () => run(async () => {
    if (!correcao || !fornecedor) return;
    const n = nota0a100(correcao.nota);
    if (n === null || n === "erro") { setFeedback({ type: "error", message: "Informe a nota de 0 a 100." }); return; }
    if (!correcao.motivo.trim()) { setFeedback({ type: "error", message: "Informe o motivo: ele fica no registro da avaliação." }); return; }
    await corrigirIqf(correcao.rec.recebimento, correcao.criterio, n, correcao.motivo.trim());
    setCorrecao(null);
    await carregarFicha(fornecedor, periodo.de, periodo.ate);
    setFeedback({ type: "success", message: "Nota corrigida; o IQF foi recalculado." });
  });
  const removerCorrecao = () => run(async () => {
    if (!correcao || !fornecedor) return;
    await removerCorrecaoIqf(correcao.rec.recebimento, correcao.criterio);
    setCorrecao(null);
    await carregarFicha(fornecedor, periodo.de, periodo.ate);
    setFeedback({ type: "success", message: "Correção removida: vale a nota calculada." });
  });
  const abrirRecebimento = (rec: IQFRecebimento) => run(async () => setDetalhe(await detalheRecebimentoIqf(rec.recebimento)));
  const abrirChecklist = (rec: IQFRecebimento) => {
    if (rec.tipo === "DIVERGENCIA") return;
    setCorrecao(null);
    setChecklist({ rec, c: rec.checklist ?? { embalagem: true, identificacao: true, agendamento: true, observacao: "" } });
  };
  const salvarChecklist = () => run(async () => {
    if (!checklist || !fornecedor) return;
    await responderChecklistIqf(checklist.rec.recebimento, { ...checklist.c, observacao: checklist.c.observacao?.trim() ?? "" });
    setChecklist(null);
    await carregarFicha(fornecedor, periodo.de, periodo.ate);
    setFeedback({ type: "success", message: "Checklist gravado; o atendimento entrou no IQF." });
  });

  const somaPesos = useMemo(() => criterios.peso_prazo + criterios.peso_quantidade + criterios.peso_qualidade + criterios.peso_preco
    + criterios.peso_documentacao + criterios.peso_comercial + criterios.peso_atendimento, [criterios]);
  const salvarCriterios = () => run(async () => {
    if (Math.abs(somaPesos - 100) > 0.001) { setFeedback({ type: "error", message: `Os pesos somam ${fmt(somaPesos)}; precisam somar 100.` }); return; }
    if (!(criterios.faixa_a > criterios.faixa_b && criterios.faixa_b > criterios.faixa_c)) { setFeedback({ type: "error", message: "As faixas precisam seguir A > B > C." }); return; }
    if (criterios.efeito_bloqueio_d && !(await confirmar({ titulo: "Bloquear a classe D", mensagem: "Fornecedor classe D deixa de aceitar pedido, cotação e geração por requisição/sugestão até ser liberado por uma homologação com justificativa. Gravar?", rotulo: "Gravar" }))) return;
    setCriterios(await salvarIqfCriterios(criterios));
    if (fornecedor) await carregarFicha(fornecedor, periodo.de, periodo.ate);
    setFeedback({ type: "success", message: "Critérios gravados; valem para todos os fornecedores." });
  });
  const campoCriterio = (chave: keyof IQFCriterios, rotulo: string, dica?: string, inteiro = false) => (
    <div className="erp-field erp-c3"><label className="erp-label">{rotulo}</label>
      <input className="erp-input num" inputMode={inteiro ? "numeric" : "decimal"} value={String(criterios[chave])}
        onChange={(e) => { const v = Number(e.target.value.replace(",", ".")); setCriterios((c) => ({ ...c, [chave]: Number.isNaN(v) ? 0 : v })); }} />
      {dica && <span className="erp-field-hint">{dica}</span>}</div>
  );
  const chave = (campo: keyof IQFCriterios, rotulo: string, dica: string) => (
    <div className="erp-field erp-c6"><label className="erp-check"><input type="checkbox" checked={Boolean(criterios[campo])}
      onChange={(e) => setCriterios((c) => ({ ...c, [campo]: e.target.checked }))} /> {rotulo}</label>
      <span className="erp-field-hint">{dica}</span></div>
  );

  const resumo = ficha?.resumo;
  const maiorMes = Math.max(1, ...(ficha?.meses ?? []).map((m) => m.recebimentos));

  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs"><span className="erp-crumb-mut">Inspeção</span><span className="erp-crumb-sep">›</span><span className="erp-crumb-cur">Avaliação de Fornecedores</span><span className="erp-crumb-code">VAVF0300</span></nav>
        <div className="erp-titlebar-spacer" />
        <span className="erp-titlebar-meta">prazo {criterios.peso_prazo} · quantidade {criterios.peso_quantidade} · qualidade {criterios.peso_qualidade} · preço {criterios.peso_preco} · documentação {criterios.peso_documentacao} · comercial {criterios.peso_comercial} · atendimento {criterios.peso_atendimento}</span>
      </header>
      <div className="erp-toolbar">
        <div className="erp-tgroup"><span className="erp-tgroup-label">Fornecedor</span>
          <div className="erp-tlookup" style={{ minWidth: 320 }}><LookupField value={fornecedor} loader={loadSuppliers} entityLabel="fornecedor" placeholder="Todos (painel)" clearable onChange={(c) => setFornecedor(c ? Number(c) : undefined)} /></div></div>
        <div className="erp-tgroup"><span className="erp-tgroup-label">Período</span>
          <input className="erp-input" type="date" value={periodo.de} onChange={(e) => setPeriodo((p) => ({ ...p, de: e.target.value }))} />
          <input className="erp-input" type="date" value={periodo.ate} onChange={(e) => setPeriodo((p) => ({ ...p, ate: e.target.value }))} />
          <button className="erp-btn" onClick={atualizarPeriodo} disabled={busy}>Avaliar</button></div>
        <div className="erp-tspacer" />
        {fornecedor && <div className="erp-tgroup"><button className="erp-btn" onClick={() => void baixarPdf()} disabled={busy} title="Relatório de desempenho no papel timbrado da empresa, para enviar ao fornecedor">Relatório PDF</button></div>}
        <div className="erp-tgroup"><ExportButton title="VAVF0300 — Avaliação de Fornecedores" filename="vavf0300" /></div>
      </div>
      <div className="erp-content">
        {feedback && <div className={`erp-feedback ${feedback.type}`}>{busy && <span className="erp-spin" />}{feedback.message}</div>}

        {fornecedor && resumo && <section className="erp-fieldset"><div className="erp-fieldset-head">IQF de {data(ficha?.de)} a {data(ficha?.ate)}{ficha?.supplier_name ? ` — ${ficha.supplier_name}` : ""}</div><div className="erp-fieldset-body">
          <div className="erp-field erp-c3"><label className="erp-label">IQF</label>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}><strong style={{ fontSize: 28 }}>{fmt(resumo.iqf)}</strong><ClasseIqf classe={resumo.classe} situacao={resumo.situacao} emAvaliacao={resumo.em_avaliacao} /></div>
            <span className="erp-field-hint">{resumo.recebimentos} recebimento(s){resumo.divergencias ? ` · ${resumo.divergencias} divergência(s) no recebimento` : ""}{resumo.rnc > 0 ? ` · ${resumo.rnc} RNC (−${fmt(resumo.rnc * criterios.penalidade_rnc)})` : ""}{resumo.em_avaliacao ? ` · ${resumo.situacao}` : ""}</span></div>
          {CRITERIOS.map((c) => <div key={c.chave} className="erp-field erp-c1"><label className="erp-label">{c.rotulo}</label><strong className="num">{pct(resumo[c.campo])}</strong></div>)}
          <div className="erp-field erp-c2"><label className="erp-label">Atendimento</label><strong className="num">{pct(resumo.atendimento)}</strong></div>
          <div className="erp-field erp-c1"><label className="erp-label">RNC</label><strong className="num">{resumo.rnc}</strong></div>
        </div></section>}

        <section className="erp-detail-panel">
          <div className="erp-tabs">
            {!fornecedor && <button className={`erp-tab${aba === "painel" ? " active" : ""}`} title="Todos os fornecedores, do melhor ao pior IQF" onClick={() => setAba("painel")}>Painel ({ranking?.linhas.length ?? 0})</button>}
            {fornecedor && <>
              <button className={`erp-tab${aba === "recebimentos" ? " active" : ""}`} title="Cada entrega do fornecedor e a nota que ela tirou" onClick={() => setAba("recebimentos")}>Recebimentos ({ficha?.recebimentos.length ?? 0})</button>
              <button className={`erp-tab${aba === "gravado" ? " active" : ""}`} title="As fotos do IQF guardadas para histórico e auditoria" onClick={() => setAba("gravado")}>IQF gravado ({scorecards.length})</button>
              <button className={`erp-tab${aba === "homologacao" ? " active" : ""}`} title="A decisão formal de aprovar, condicionar ou reprovar o fornecedor" onClick={() => setAba("homologacao")}>Homologação ({homologacoes.length})</button>
            </>}
            <button className={`erp-tab${aba === "criterios" ? " active" : ""}`} title="As regras do cálculo, iguais para todos os fornecedores" onClick={() => setAba("criterios")}>Critérios</button>
          </div>
          <div className="erp-detail-body">
            <Explicacao aba={aba} />
            {!fornecedor && aba === "painel" && <div className="erp-fieldset"><div className="erp-fieldset-head">Fornecedores avaliados de {data(ranking?.de)} a {data(ranking?.ate)}</div><div className="erp-fieldset-body">
              <div className="erp-field erp-c12" style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                <button className={`erp-btn erp-btn-sm${filtroClasse === "" ? " erp-btn-primary" : ""}`} onClick={() => setFiltroClasse("")}>Todas</button>
                {CLASSES.map((c) => <button key={c} className={`erp-btn erp-btn-sm${filtroClasse === c ? " erp-btn-primary" : ""}`} onClick={() => setFiltroClasse(c)}
                  style={c in CLASSE_COR && filtroClasse !== c ? { borderColor: CLASSE_COR[c], color: CLASSE_COR[c] } : undefined}>{ROTULO_CLASSE[c]} ({ranking?.por_classe[c] ?? 0})</button>)}
              </div>
              <div className="erp-field erp-c12"><table className="erp-grid">
                <thead><tr><th className="num">#</th><th>Fornecedor</th><th className="num">Receb.</th>{CRITERIOS.map((c) => <th key={c.chave} className="num">{c.rotulo}</th>)}<th className="num">Atend.</th><th className="num">RNC</th><th className="num">IQF</th><th>Tendência</th><th>Classe</th></tr></thead>
                <tbody>
                  {(ranking?.linhas.length ?? 0) === 0 && <tr><td colSpan={13} className="erp-grid-empty">Nenhum fornecedor com recebimento avaliado no período{filtroClasse ? " nesta classe" : ""}.</td></tr>}
                  {ranking?.linhas.map((l) => <tr key={l.supplier_code} style={{ cursor: "pointer" }} onClick={() => setFornecedor(l.supplier_code)} title="Abrir a ficha do fornecedor">
                    <td className="num">{l.posicao}</td><td>{l.supplier_code} — {l.supplier_name}</td><td className="num">{l.recebimentos}</td>
                    {CRITERIOS.map((c) => <td key={c.chave} className="num">{fmt(l[c.campo])}</td>)}
                    <td className="num">{fmt(l.atendimento)}</td><td className="num">{l.rnc}</td><td className="num" style={{ fontWeight: 700 }}>{fmt(l.iqf)}</td>
                    <td><Tendencia v={l.tendencia} /></td><td><ClasseIqf classe={l.classe} situacao={l.situacao} emAvaliacao={l.em_avaliacao} /></td>
                  </tr>)}
                </tbody>
              </table>
              <span className="erp-field-hint">Do maior IQF para o menor; fornecedor com menos de {criterios.minimo_recebimentos} recebimento(s) no período fica “em avaliação”, sem classe. A tendência compara os últimos 3 meses com o período. Clique na linha para abrir a ficha.</span></div>
            </div></div>}

            {fornecedor && ficha && aba === "recebimentos" && <>
              <div className="erp-fieldset"><div className="erp-fieldset-head">IQF mês a mês</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <div style={{ display: "flex", gap: 6, alignItems: "flex-end", minHeight: 96 }}>
                  {ficha.meses.map((m) => (
                    <div key={m.mes} style={{ flex: 1, textAlign: "center", fontSize: 11 }} title={`${mesBR(m.mes)}: ${m.recebimentos} recebimento(s), IQF ${fmt(m.iqf)}${m.rnc ? `, ${m.rnc} RNC` : ""}`}>
                      <div>{m.iqf == null ? "—" : fmt(m.iqf)}</div>
                      <div style={{ height: m.iqf == null ? 2 : Math.max(4, (m.iqf / 100) * 60), background: CLASSE_COR[m.classe] ?? "#cbd5e0", borderRadius: 2, opacity: 0.4 + 0.6 * (m.recebimentos / maiorMes) }} />
                      <div style={{ color: "var(--erp-muted, #718096)" }}>{mesBR(m.mes)}</div>
                    </div>
                  ))}
                </div>
                <span className="erp-field-hint">Cada mês com os recebimentos dele; a cor é a classe (A verde, B amarelo, C vermelho, D vinho) e a intensidade, o volume.</span>
              </div></div></div>

              <div className="erp-fieldset"><div className="erp-fieldset-head">Avaliação de cada recebimento</div><div className="erp-fieldset-body"><div className="erp-field erp-c12"><table className="erp-grid">
                <thead><tr><th>Recebimento</th><th>Data</th><th>Prometida</th><th className="num">Atraso</th><th className="num">Valor</th>{CRITERIOS.map((c) => <th key={c.chave} className="num">{c.rotulo}</th>)}<th className="num">Atendimento</th><th className="num">Nota</th></tr></thead>
                <tbody>
                  {ficha.recebimentos.length === 0 && <tr><td colSpan={12} className="erp-grid-empty">Nenhum recebimento do fornecedor no período (nota aprovada, recebimento pelo pedido ou divergência no recebimento).</td></tr>}
                  {ficha.recebimentos.map((r) => <tr key={r.recebimento}>
                    <td title={`${TIPO_RECEBIMENTO[r.tipo]} — clique para abrir o recebimento`}><button type="button" className="erp-link" style={{ background: "none", border: 0, padding: 0, color: "var(--v-accent, #2b6cb0)", textDecoration: "underline", cursor: "pointer", font: "inherit" }}
                      onClick={() => void abrirRecebimento(r)} disabled={busy}>{r.documento}</button>{r.tipo === "DIVERGENCIA" && r.purchase_order_code ? ` (pedido ${r.purchase_order_code})` : ""}</td><td>{data(r.data_entrada)}</td><td>{data(r.data_prometida)}</td>
                    <td className="num">{r.data_prometida ? `${r.dias_atraso} d` : "—"}</td><td className="num">{moeda(r.valor)}</td>
                    {CRITERIOS.map((c) => <NotaCelula key={c.chave} nota={r[c.campo]} onClick={() => abrirCorrecao(r, c.chave)} dica=" — clique para corrigir" />)}
                    <NotaCelula nota={r.atendimento} onClick={r.tipo === "DIVERGENCIA" ? undefined : () => abrirChecklist(r)} dica={r.tipo === "DIVERGENCIA" ? "" : " — clique para responder o checklist"} />
                    <td className="num" style={{ fontWeight: 700 }}>{fmt(r.nota)}</td>
                  </tr>)}
                </tbody>
              </table>
              <span className="erp-field-hint">Material que chega pelo pedido antes da nota é avaliado no recebimento (prazo, quantidade e inspeção); a nota avalia preço e documentação. A divergência registrada no recebimento (VAVR0200) com “Afeta IQF” zera o critério dela. “—” é critério sem avaliação e não pesa. Clique no documento para abrir o recebimento (o que chegou, a inspeção e quem avaliou). Passe o mouse sobre a nota para ver o motivo; clique para corrigir. ✎ marca nota corrigida. O atendimento vem do checklist do recebimento (clique na coluna).</span></div>

              {correcao && <>
                <div className="erp-field erp-c12"><strong>Corrigir {CRITERIOS.find((c) => c.chave === correcao.criterio)?.rotulo.toLowerCase()} — {correcao.rec.documento}</strong></div>
                <div className="erp-field erp-c2"><label className="erp-label erp-req">Nota (0 a 100)</label><input className="erp-input num" inputMode="decimal" value={correcao.nota} onChange={(e) => setCorrecao((c) => c && { ...c, nota: e.target.value })} /></div>
                <div className="erp-field erp-c6"><label className="erp-label erp-req">Motivo</label><input className="erp-input" maxLength={500} value={correcao.motivo} onChange={(e) => setCorrecao((c) => c && { ...c, motivo: e.target.value })} placeholder="Ex.: atraso combinado com compras; XML recebido por e-mail" /></div>
                <div className="erp-field erp-c4" style={{ flexDirection: "row", gap: 8, alignItems: "flex-end", justifyContent: "flex-end" }}>
                  <button className="erp-btn" onClick={() => setCorrecao(null)} disabled={busy}>Cancelar</button>
                  {CRITERIOS.some((c) => c.chave === correcao.criterio && correcao.rec[c.campo].corrigida) && <button className="erp-btn" onClick={() => void removerCorrecao()} disabled={busy}>Voltar à calculada</button>}
                  <button className="erp-btn erp-btn-primary" onClick={() => void salvarCorrecao()} disabled={busy}>Gravar correção</button></div>
              </>}

              {checklist && <>
                <div className="erp-field erp-c12"><strong>Checklist de atendimento — {checklist.rec.documento}</strong></div>
                {CHECKLIST.map((i) => <div key={i.campo} className="erp-field erp-c4"><label className="erp-check"><input type="checkbox" checked={checklist.c[i.campo]}
                  onChange={(e) => setChecklist((c) => c && { ...c, c: { ...c.c, [i.campo]: e.target.checked } })} /> {i.rotulo}</label></div>)}
                <div className="erp-field erp-c8"><label className="erp-label">Observação</label><input className="erp-input" maxLength={500} value={checklist.c.observacao ?? ""}
                  onChange={(e) => setChecklist((c) => c && { ...c, c: { ...c.c, observacao: e.target.value } })} placeholder="Ex.: palete quebrado; chegou fora da janela" /></div>
                <div className="erp-field erp-c4" style={{ flexDirection: "row", gap: 8, alignItems: "flex-end", justifyContent: "flex-end" }}>
                  <button className="erp-btn" onClick={() => setChecklist(null)} disabled={busy}>Cancelar</button>
                  <button className="erp-btn erp-btn-primary" onClick={() => void salvarChecklist()} disabled={busy}>Gravar checklist</button></div>
                <div className="erp-field erp-c12"><span className="erp-field-hint">Desmarque o que não estava conforme; cada item vale um terço da nota de atendimento.</span></div>
              </>}
              </div></div>
            </>}

            {fornecedor && aba === "gravado" && <>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Gravar o IQF do período no histórico</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c3"><label className="erp-label">Nota comercial (0 a 100)</label><input className="erp-input num" inputMode="decimal" placeholder="em branco: não avalia" value={notas.comercial} onChange={(e) => setNotas((n) => ({ ...n, comercial: e.target.value }))} /></div>
                <div className="erp-field erp-c3"><label className="erp-label">Nota de atendimento (0 a 100)</label><input className="erp-input num" inputMode="decimal" placeholder="em branco: vale o checklist" value={notas.atendimento} onChange={(e) => setNotas((n) => ({ ...n, atendimento: e.target.value }))} /></div>
                <div className="erp-field erp-c6" style={{ flexDirection: "row", gap: 8, alignItems: "flex-end", justifyContent: "flex-end" }}>
                  <button className="erp-btn" onClick={() => void calcular(false)} disabled={busy}>Calcular (prévia)</button>
                  <button className="erp-btn erp-btn-primary" onClick={() => void calcular(true)} disabled={busy}>Calcular e gravar</button></div>
                <div className="erp-field erp-c12"><span className="erp-field-hint">Prazo, quantidade, qualidade, preço e documentação vêm dos recebimentos do período (aba Recebimentos, já com as correções); comercial é a nota do avaliador e o atendimento informado aqui substitui a média dos checklists. No começo de cada mês o sistema grava sozinho a foto do mês anterior (marcada “automática”).</span></div>
                {calculo && <div className="erp-field erp-c12"><table className="erp-grid"><thead><tr><th className="num">Prazo</th><th className="num">Quantidade</th><th className="num">Qualidade</th><th className="num">Preço</th><th className="num">Documentação</th><th className="num">Comercial</th><th className="num">Atendimento</th><th className="num">RNC</th><th className="num">IQF</th><th>Classe</th></tr></thead>
                  <tbody><tr><td className="num">{pct(notaDe(calculo, "delivery_score"))}</td><td className="num">{pct(notaDe(calculo, "quantity_score"))}</td><td className="num">{pct(notaDe(calculo, "quality_score"))}</td><td className="num">{pct(notaDe(calculo, "price_score"))}</td><td className="num">{pct(notaDe(calculo, "documentation_score"))}</td>
                    <td className="num">{pct(notaDe(calculo, "commercial_score"))}</td><td className="num">{pct(notaDe(calculo, "service_score"))}</td>
                    <td className="num">{parseNum(calculo, "rnc_count")}</td><td className="num" style={{ fontWeight: 700 }}>{fmt(parseNum(calculo, "overall_score"))}</td><td><ClasseIqf classe={parseStr(calculo, "classe")} situacao={parseStr(calculo.resumo as Obj ?? {}, "situacao")} emAvaliacao={Boolean((calculo.resumo as Obj | undefined)?.em_avaliacao)} /></td></tr></tbody></table></div>}
              </div></div>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Histórico do IQF</div><div className="erp-fieldset-body"><div className="erp-field erp-c12"><table className="erp-grid">
                <thead><tr><th>Período</th><th className="num">Prazo</th><th className="num">Quantidade</th><th className="num">Qualidade</th><th className="num">Preço</th><th className="num">Documentação</th><th className="num">Comercial</th><th className="num">Atendimento</th><th className="num">Receb.</th><th className="num">RNC</th><th className="num">IQF</th><th>Classe</th><th>Origem</th></tr></thead>
                <tbody>
                  {scorecards.length === 0 && <tr><td colSpan={13} className="erp-grid-empty">Nenhum IQF gravado.</td></tr>}
                  {scorecards.map((s, i) => <tr key={i}><td>{data(parseStr(s, "period_start"))} a {data(parseStr(s, "period_end"))}</td><td className="num">{pct(notaDe(s, "delivery_score"))}</td><td className="num">{pct(notaDe(s, "quantity_score"))}</td><td className="num">{pct(notaDe(s, "quality_score"))}</td><td className="num">{pct(notaDe(s, "price_score"))}</td><td className="num">{pct(notaDe(s, "documentation_score"))}</td><td className="num">{pct(notaDe(s, "commercial_score"))}</td><td className="num">{pct(notaDe(s, "service_score"))}</td><td className="num">{parseNum(s, "total_receipts")}</td><td className="num">{parseNum(s, "rnc_count")}</td><td className="num" style={{ fontWeight: 700 }}>{fmt(parseNum(s, "overall_score"))}</td><td>{parseStr(s, "classe") || "—"}</td><td>{s.automatico ? "Automática" : "Avaliador"}</td></tr>)}
                </tbody>
              </table></div></div></div>
            </>}

            {fornecedor && aba === "homologacao" && <>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Nova homologação</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c2"><label className="erp-label">Homologa a partir de (IQF)</label><input className="erp-input num" inputMode="decimal" placeholder={String(criterios.faixa_a)} value={hom.homologado} onChange={(e) => setHom((h) => ({ ...h, homologado: e.target.value }))} /></div>
                <div className="erp-field erp-c2"><label className="erp-label">Condicional a partir de</label><input className="erp-input num" inputMode="decimal" placeholder={String(criterios.faixa_c)} value={hom.condicional} onChange={(e) => setHom((h) => ({ ...h, condicional: e.target.value }))} /></div>
                <div className="erp-field erp-c3"><label className="erp-label">Situação</label><select className="erp-input" value={hom.status} onChange={(e) => setHom((h) => ({ ...h, status: e.target.value }))}><option value="">Pelo IQF do período</option><option value="HOMOLOGATED">Homologado</option><option value="CONDITIONAL">Condicional</option><option value="REJECTED">Reprovado</option></select></div>
                <div className="erp-field erp-c2"><label className="erp-label">Categoria</label><input className="erp-input" maxLength={20} placeholder="A, B, C…" value={hom.categoria} onChange={(e) => setHom((h) => ({ ...h, categoria: e.target.value }))} /></div>
                <div className="erp-field erp-c3"><label className="erp-label">Válida até</label><input className="erp-input" type="date" value={hom.validade} onChange={(e) => setHom((h) => ({ ...h, validade: e.target.value }))} /></div>
                <div className="erp-field erp-c9"><label className={`erp-label${hom.status ? " erp-req" : ""}`}>{hom.status ? "Justificativa" : "Observação"}</label><input className="erp-input" value={hom.obs} onChange={(e) => setHom((h) => ({ ...h, obs: e.target.value }))} placeholder={hom.status ? "Ex.: único fornecedor do aço especial; plano de ação aprovado" : ""} /></div>
                <div className="erp-field erp-c3" style={{ justifyContent: "flex-end" }}><button className="erp-btn erp-btn-primary" onClick={() => void homologar()} disabled={busy || !decideQualidade} title={decideQualidade ? undefined : "Homologar é de quem tem a permissão de aprovar em Qualidade"}>Registrar homologação</button></div>
                <div className="erp-field erp-c12"><span className="erp-field-hint">Pelo IQF, a situação sai do período da barra: classe A homologa, B e C ficam condicionais, D reprova (faixas em branco usam as dos critérios). Situação escolhida à mão exige justificativa — e é ela, homologado ou condicional e dentro da validade, que libera a compra de fornecedor classe D quando o bloqueio está ligado.</span></div>
              </div></div>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Homologações do fornecedor</div><div className="erp-fieldset-body"><div className="erp-field erp-c12"><table className="erp-grid">
                <thead><tr><th>Decidida em</th><th>Situação</th><th className="num">IQF</th><th>Categoria</th><th>Válida até</th><th>Observação</th></tr></thead>
                <tbody>
                  {homologacoes.length === 0 && <tr><td colSpan={6} className="erp-grid-empty">Nenhuma homologação.</td></tr>}
                  {homologacoes.map((h, i) => <tr key={i}><td>{data(parseStr(h, "decided_at"))}</td><td>{SITUACAO[parseStr(h, "status")] ?? parseStr(h, "status")}</td><td className="num">{h.iqf_score != null ? fmt(parseNum(h, "iqf_score")) : "à mão"}</td><td>{parseStr(h, "category") || "—"}</td><td>{data(parseStr(h, "valid_until"))}</td><td>{parseStr(h, "notes") || "—"}</td></tr>)}
                </tbody>
              </table></div>
              <div className="erp-field erp-c12"><button className="erp-btn erp-btn-sm" onClick={() => void gerarItens()} disabled={busy}>Gerar os vínculos item × fornecedor pelo histórico de compras</button></div>
              </div></div>
            </>}

            {aba === "criterios" && <>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Pesos (valem para todos os fornecedores da empresa)</div><div className="erp-fieldset-body">
                {campoCriterio("peso_prazo", "Peso do prazo")}
                {campoCriterio("peso_quantidade", "Peso da quantidade")}
                {campoCriterio("peso_qualidade", "Peso da qualidade")}
                {campoCriterio("peso_preco", "Peso do preço", "preço da nota acima do pedido")}
                {campoCriterio("peso_documentacao", "Peso da documentação", "XML da NF-e e certificado/laudo")}
                {campoCriterio("peso_comercial", "Peso comercial", "nota do avaliador")}
                {campoCriterio("peso_atendimento", "Peso do atendimento", "checklist do recebimento")}
                <div className="erp-field erp-c12"><span className="erp-field-hint" style={{ color: Math.abs(somaPesos - 100) > 0.001 ? "var(--erp-danger, #c53030)" : undefined }}>Soma dos pesos: {fmt(somaPesos)} (precisa dar 100). Critério sem avaliação no período sai da conta e os demais são reponderados.</span></div>
              </div></div>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Cálculo</div><div className="erp-fieldset-body">
                {campoCriterio("tolerancia_atraso_dias", "Tolerância de atraso (dias)", "atraso até aqui não perde pontos", true)}
                {campoCriterio("pontos_por_dia_atraso", "Pontos perdidos por dia de atraso")}
                {campoCriterio("pontos_por_pct_preco", "Pontos perdidos por 1% acima do preço")}
                {campoCriterio("penalidade_rnc", "Penalidade por RNC", "pontos tirados do IQF por RNC de fornecedor")}
                {campoCriterio("janela_meses", "Janela padrão (meses)", "período das listas, do painel e da ficha sem datas", true)}
                {campoCriterio("minimo_recebimentos", "Mínimo de recebimentos", "abaixo disso: em avaliação, sem classe", true)}
                {campoCriterio("decaimento_mensal", "Decaimento por mês (%)", "peso perdido por mês de idade do recebimento")}
                {chave("ponderar_por_valor", "Ponderar pelo valor do recebimento", "o recebimento de maior valor pesa mais no IQF")}
              </div></div>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Classes e efeitos nas compras</div><div className="erp-fieldset-body">
                {campoCriterio("faixa_a", "Classe A a partir de", "aprovado")}
                {campoCriterio("faixa_b", "Classe B a partir de", "aprovado com ressalva")}
                {campoCriterio("faixa_c", "Classe C a partir de", "restrito; abaixo: classe D")}
                <div className="erp-field erp-c3" />
                {chave("efeito_aviso_b", "Classe B: avisar o comprador", "o pedido é aprovado com o aviso")}
                {chave("efeito_autorizacao_c", "Classe C: pedido pede autorização", "o pedido vai para a autorização da alçada")}
                {chave("efeito_bloqueio_d", "Classe D: bloquear novos pedidos", "desligado, a D pede autorização como a C; ligado, só uma homologação com justificativa libera")}
              </div></div>
              <div className="erp-field erp-c12" style={{ alignItems: "flex-end" }}><button className="erp-btn erp-btn-primary" onClick={() => void salvarCriterios()} disabled={busy}>Gravar critérios</button></div>
            </>}
          </div>
        </section>
      </div>
      <footer className="erp-statusbar">
        {fornecedor
          ? <><div className="erp-status-item">IQF: <strong>{fmt(resumo?.iqf)}</strong></div><div className="erp-status-item">Classe: <strong>{resumo?.classe || (resumo?.em_avaliacao ? "em avaliação" : "—")}</strong></div><div className="erp-status-item">IQF gravados: <strong>{scorecards.length}</strong></div></>
          : <><div className="erp-status-item">Fornecedores avaliados: <strong>{Object.values(ranking?.por_classe ?? {}).reduce((a, b) => a + b, 0)}</strong></div>{["A", "B", "C", "D"].map((c) => <div key={c} className="erp-status-item">{c}: <strong>{ranking?.por_classe[c] ?? 0}</strong></div>)}</>}
        <div className="erp-status-spacer" /><span className="erp-status-brand">GRUPO VENTURE LTDA — VentureERP</span></footer>
      {detalhe && <DetalheRecebimento detalhe={detalhe} onFechar={() => setDetalhe(null)} />}
    </div>
  );
}
