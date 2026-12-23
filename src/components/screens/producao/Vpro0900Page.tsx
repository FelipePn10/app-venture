import { PrintButton } from "@/components/ui/PrintButton";
import { imprimirCustoProducao } from "@/services/impressaoService";
import { errMessage } from "@/services/fiscalShared";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ehNaoEncontrado } from "@/utils/erroHttp";
import {
  type AppointmentDTO, type ConsumptionDTO, type CostDTO, type MaterialAvailability, type MaterialDTO, type OperationDTO, type ProductionChain, type ProductionOrderDTO, type ProductionScanToken,
  filhaPendente, getProductionChain,
  addConsumption, addMaterial, baixarFichaDaOrdem, reapurarCustos, addScrapDestination, advanceOperation, allocateLots, appointProduction, cancelProductionOrder, closeProductionOrder,
  completeProductionOrder, createProductionOrder, createProductionScanToken, explodeOperations, getCost, getMaterialAvailability, getMaterialAvailabilitySummary,
  getProductionOrder, listAppointments, maintainProductionOrder,
  listConsumptions, listMaterials, listOperations, listProductionOrders, scanProductionOrder, scrapReturn, setProductionOrderOrigin, startProductionOrder,
} from "@/services/productionOrderService";
import { ExportButton } from "@/components/ui/ExportButton";
import { LookupField } from "@/components/ui/LookupField";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { pedirTexto } from "@/components/ui/dialogos";
import { loadCostCentersById, loadCustomers, loadEmployees, loadItems, loadMachinesById, loadProjects, loadWarehouses } from "@/services/lookups";
import { type Aba, Abas, Aviso, Cabecalho, Progresso, Rodape, Selo, Vazio } from "../planejamento/planUi";
import { data, duracao, normalizar, num, situacaoOF } from "../planejamento/planFormat";
import { useAcao } from "../planejamento/planHooks";
import {
  CustoTab, ResumoTab, type EntregaForm, type LeituraForm, type MaterialForm, type SerieDaOF,
} from "./of/OfTabs";
import { OPERACAO, SITUACAO_FALTA } from "./of/operacao";
import { IdentificacaoDaOF, LinhaDaOrigem, OrigemDialog } from "./of/OfIdentificacao";
import { ExecucaoTab, type EtapaForm } from "./of/ExecucaoTab";
import { MateriaisOFTab } from "./of/MateriaisOFTab";
import { DocumentosOFTab } from "./of/DocumentosOFTab";
import { cienciaPendente, listarDocumentosDaOF, revisaoNova, type DocumentoDaOF } from "@/services/ofDocumentosService";
import { materiaisDaOF } from "./of/materiais";
import { type LinhaDaArvore, destinoDaPeca, emArvore, itemDaOF, origemDaNecessidade, textoDeBusca } from "./of/identificacao";
import { lerSeries, obterPerfil } from "@/services/posVendaService";
import { hojeLocal } from "@/utils/dataLocal";
import { useBuscaDosItens } from "@/hooks/useBuscaDosItens";
import { useAuthStore } from "@/store/authStore";

/**
 * Ordem de Produção (OF).
 *
 * A tela era uma lista que só aparecia depois de "Listar" e uma capa que
 * repetia em toda aba. Agora é o padrão das outras telas de cadastro: a lista
 * fica à esquerda (com busca, situação e o quanto já foi produzido), a ordem
 * aberta à direita, e as abas seguem o trabalho com a ordem: resumo → apontar
 * → etapas do roteiro → materiais → consumos → custo.
 *
 * Cada OF diz o que fabrica, para quem (cliente, pedido ou demanda), em que
 * projeto e para qual OF a peça dela vai; a árvore mostra o produto final com
 * as OFs dos componentes penduradas. O material sai sozinho no apontamento e
 * na entrega (lista da OF), e o custo real se atualiza a cada movimento.
 */
type AbaOF = "resumo" | "execucao" | "documentos" | "materiais" | "custo";
type FiltroSituacao = "ativas" | "OPEN" | "IN_PROGRESS" | "COMPLETED" | "todas";
const FILTROS: { id: FiltroSituacao; rotulo: string }[] = [
  { id: "ativas", rotulo: "Em aberto" }, { id: "OPEN", rotulo: "Abertas" }, { id: "IN_PROGRESS", rotulo: "Em produção" },
  { id: "COMPLETED", rotulo: "Concluídas" }, { id: "todas", rotulo: "Todas" },
];
const CICLO = [
  { status: "OPEN", rotulo: "Aberta" }, { status: "IN_PROGRESS", rotulo: "Em produção" },
  { status: "COMPLETED", rotulo: "Concluída" }, { status: "CLOSED", rotulo: "Encerrada" },
];

const NOVA_OF: ProductionOrderDTO = { item_code: "", planned_qty: 0, priority: "NORMAL" };
const APONTAMENTO_VAZIO: AppointmentDTO = { production_order_id: 0, produced_qty: 0, scrapped_qty: 0 };
const CONSUMO_VAZIO: ConsumptionDTO = { production_order_id: 0, item_code: "", consumed_qty: 0 };
const MATERIAL_VAZIO: MaterialForm = { item_code: "", quantity: "", automatic_issue: true, substituted_item_code: "" };
const LEITURA_VAZIA: LeituraForm = { token: "", action: "RESOLVER", device_id: "terminal-producao", employee_id: "", good_quantity: "", scrap_quantity: "", hours: "", scrap_reason: "", complete_operation: false };

/** Acima disso o cronômetro não grava sozinho: a etapa provavelmente ficou aberta. */
const ETAPA_ESQUECIDA_H = 12;

export function Vpro0900Page(): JSX.Element {
  const { busy, feedback, setFeedback, run } = useAcao();
  const [ordens, setOrdens] = useState<ProductionOrderDTO[]>([]);
  const [busca, setBusca] = useState("");
  // O posto de trabalho (OPERATOR) aponta etapa, produção e consumo. Criar,
  // iniciar, encerrar, cancelar, entregar ao estoque e apurar custo são do
  // PCP/almoxarifado — o servidor recusa ao operador; a tela não oferece.
  const gestor = useAuthStore((s) => (s.user?.role ?? "").toUpperCase() !== "OPERATOR");
  const administrador = useAuthStore((s) => (s.user?.role ?? "").toUpperCase() === "ADMIN");
  const apelidoDoItem = useBuscaDosItens();
  const [filtro, setFiltro] = useState<FiltroSituacao>("ativas");
  const [of, setOf] = useState<ProductionOrderDTO | null>(null);
  const [aba, setAba] = useState<AbaOF>("resumo");
  const [apontamentos, setApontamentos] = useState<AppointmentDTO[]>([]);
  const [consumos, setConsumos] = useState<ConsumptionDTO[]>([]);
  const [operacoes, setOperacoes] = useState<OperationDTO[]>([]);
  const [materiais, setMateriais] = useState<MaterialDTO[]>([]);
  const [custo, setCusto] = useState<CostDTO | null>(null);
  const [app, setApp] = useState<AppointmentDTO>(APONTAMENTO_VAZIO);
  const [cons, setCons] = useState<ConsumptionDTO>(CONSUMO_VAZIO);
  const [conclusao, setConclusao] = useState<EntregaForm>({ lote: "", quantidade: "", final: true, series: "" });
  // Item com número de série (aba Pós-venda da VENT0200): a entrega leva as séries.
  const [serieDaOF, setSerieDaOF] = useState<SerieDaOF | undefined>();
  useEffect(() => {
    const item = of?.item_code;
    if (!item) { setSerieDaOF(undefined); return; }
    // Série só importa na entrega ao estoque, que é do PCP; o posto não lê o perfil de pós-venda.
    if (!gestor) { setSerieDaOF(undefined); return; }
    obterPerfil(String(item)).then((p) => setSerieDaOF({ controla: p.controla_serie, mascara: Boolean(p.mascara_serie_id) })).catch(() => setSerieDaOF(undefined));
  }, [of?.item_code, gestor]);
  const [etapa, setEtapa] = useState<EtapaForm>({ horas: "", pecas: "", motivo: "" });
  const [matForm, setMatForm] = useState<MaterialForm>(MATERIAL_VAZIO);
  const [token, setToken] = useState<ProductionScanToken | null>(null);
  // Código de barras por etapa: aparece na própria etapa e sai na etiqueta.
  const [tokensEtapa, setTokensEtapa] = useState<Record<number, ProductionScanToken>>({});
  const [leitura, setLeitura] = useState<LeituraForm>(LEITURA_VAZIA);
  const [novaAberta, setNovaAberta] = useState(false);
  const [nova, setNova] = useState<ProductionOrderDTO>(NOVA_OF);
  const [confirmarCancelamento, setConfirmarCancelamento] = useState(false);
  const [sucata, setSucata] = useState<{ material: MaterialDTO; quantidade: string; deposito?: number } | null>(null);

  const [faltas, setFaltas] = useState<MaterialAvailability | null>(null);
  const [faltasLista, setFaltasLista] = useState<Record<number, MaterialAvailability>>({});
  const [confirmarInicio, setConfirmarInicio] = useState(false);
  const [cadeia, setCadeia] = useState<ProductionChain | null>(null);
  const [origemAberta, setOrigemAberta] = useState(false);
  // Lista ou árvore (produto final com as OFs dos componentes): lembrado por usuário neste computador.
  const [arvore, setArvore] = useState<boolean>(() => { try { return localStorage.getItem("vpro0900.arvore") === "1"; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem("vpro0900.arvore", arvore ? "1" : "0"); } catch { /* sem armazenamento: só não lembra */ } }, [arvore]);

  const listar = useCallback(async () => {
    const l = await listProductionOrders();
    setOrdens(l);
    // Selo de falta só para as ordens que ainda vão consumir material. Se a
    // conferência falhar, a lista abre sem o selo — e a tela diz isso, para
    // ninguém achar que "sem selo" quer dizer "sem falta".
    const ativas = l.filter((o) => o.id && (o.status === "OPEN" || o.status === "IN_PROGRESS")).map((o) => o.id as number).slice(0, 500);
    try { setFaltasLista(await getMaterialAvailabilitySummary(ativas)); }
    catch (e) {
      setFaltasLista({});
      setFeedback({ type: "error", message: `Lista carregada, mas não foi possível conferir as faltas de material: ${errMessage(e)}` });
    }
  }, [setFeedback]);
  useEffect(() => { void run(listar); }, [run, listar]);

  const carregarOF = useCallback(async (id: number) => {
    // Custo e materiais podem não existir ainda (404): a falta deles não impede
    // abrir a ordem. Qualquer outra falha abre a ordem e avisa o que não carregou.
    const naoCarregou: string[] = [];
    const parte = async <T,>(nome: string, f: () => Promise<T>, vazio: T): Promise<T> => {
      try { return await f(); }
      catch (e) { if (!ehNaoEncontrado(e)) naoCarregou.push(`${nome} (${errMessage(e)})`); return vazio; }
    };
    // Tudo é buscado junto e a tela troca de uma vez: antes a OF nova aparecia
    // com o custo, os materiais, as faltas e a cadeia da OF anterior enquanto
    // cada parte carregava, e o "Iniciar produção" conferia as filhas da OF errada.
    const [[o, ap, co, ops], custoDaOF, mats, faltasDaOF, cadeiaDaOF] = await Promise.all([
      Promise.all([getProductionOrder(id), listAppointments(id), listConsumptions(id), listOperations(id)]),
      gestor ? parte("custo", () => getCost(id), null) : Promise.resolve(null),
      parte("materiais", () => listMaterials(id), [] as MaterialDTO[]),
      parte("faltas de material", () => getMaterialAvailability(id), null),
      parte("cadeia de fabricação", () => getProductionChain(id), null),
    ]);
    setOf(o); setApontamentos(ap); setConsumos(co); setOperacoes(ops);
    setApp({ ...APONTAMENTO_VAZIO, production_order_id: id }); setCons({ ...CONSUMO_VAZIO, production_order_id: id });
    setCusto(custoDaOF); setMateriais(mats); setFaltas(faltasDaOF); setCadeia(cadeiaDaOF);
    if (naoCarregou.length) setFeedback({ type: "error", message: `Ordem aberta, mas não foi possível carregar: ${naoCarregou.join("; ")}.` });
  }, [setFeedback, gestor]);

  const abrir = (id?: number) => { if (id) void run(async () => { setToken(null); setTokensEtapa({}); await carregarOF(id); }); };
  const recarregar = async () => { if (of?.id) { await carregarOF(of.id); await listar(); } };

  const contagem = useMemo(() => {
    const c: Record<FiltroSituacao, number> = { ativas: 0, OPEN: 0, IN_PROGRESS: 0, COMPLETED: 0, todas: ordens.length };
    for (const o of ordens) {
      if (o.status === "OPEN" || o.status === "IN_PROGRESS") c.ativas += 1;
      if (o.status === "OPEN" || o.status === "IN_PROGRESS" || o.status === "COMPLETED") c[o.status as "OPEN"] += 1;
    }
    return c;
  }, [ordens]);
  // Código de barras da ordem impressa (OF000607): a leitura abre a OF.
  const ofLida = /^OF0*(\d+)$/i.exec(busca.trim())?.[1];
  const visiveis = useMemo(() => {
    const lida = /^OF0*(\d+)$/i.exec(busca.trim())?.[1];
    const q = normalizar(busca.trim());
    return ordens
      .filter((o) => lida !== undefined || filtro === "todas" || (filtro === "ativas" ? o.status === "OPEN" || o.status === "IN_PROGRESS" : o.status === filtro))
      .filter((o) => (lida !== undefined ? String(o.id) === lida : !q || normalizar(`${o.id} ${o.order_number ?? ""} ${o.item_code} ${o.mask ?? ""} ${apelidoDoItem(o.item_code)} ${textoDeBusca(o)}`).includes(q)))
      .sort((a, b) => (a.start_date ?? "9999").localeCompare(b.start_date ?? "9999") || (a.id ?? 0) - (b.id ?? 0));
  }, [ordens, busca, filtro, apelidoDoItem]);
  const linhas = useMemo<LinhaDaArvore[]>(() => (arvore ? emArvore(visiveis) : visiveis.map((o) => ({ tipo: "of" as const, o, nivel: 0 }))), [arvore, visiveis]);

  // ── Ações da ordem ──
  const criar = () => run(async () => {
    if (!nova.item_code) { setFeedback({ type: "error", message: "Escolha o item." }); return; }
    if (!(nova.planned_qty > 0)) { setFeedback({ type: "error", message: "Informe a quantidade a produzir." }); return; }
    const criada = await createProductionOrder({ ...nova, customer_code: nova.customer_code || undefined, project_code: nova.project_code || undefined });
    setNovaAberta(false); setNova(NOVA_OF);
    await listar();
    if (criada.id) { await carregarOF(criada.id); setAba("resumo"); }
    setFeedback({ type: "success", message: `OF ${criada.id} criada.` });
  });
  const transicao = (rotulo: string, fn: (id: number) => Promise<unknown>) => { const id = of?.id; if (!id) return; void run(async () => {
    await fn(id); await recarregar(); setFeedback({ type: "success", message: `OF ${id}: ${rotulo}.` });
  }); };
  // O servidor confere o início (parâmetro de planejamento 52): em "avisar"
  // a ordem começa e volta com os avisos; em "bloquear" ele recusa e diz o quê.
  const iniciar = () => { const id = of?.id; if (!id) return; void run(async () => {
    const r = await startProductionOrder(id); await recarregar();
    setFeedback(r.warnings?.length
      ? { type: "error", message: `OF ${id}: produção iniciada, mas atenção — ${r.warnings.join("; ")}.` }
      : { type: "success", message: `OF ${id}: produção iniciada.` });
  }); };
  const filhasAbertas = (cadeia?.children ?? []).filter(filhaPendente);
  const comFalta = !!faltas && (faltas.status === "PARCIAL" || faltas.status === "SEM_SALDO");
  // O encerramento vale mesmo se a apuração do custo falhar: aí a OF fica com
  // "custo pendente" e a tela diz o motivo.
  const encerrar = () => { const id = of?.id; if (!id) return; void run(async () => {
    const r = await closeProductionOrder(id); await recarregar();
    setFeedback(r.cost_pending
      ? { type: "error", message: `OF ${id} encerrada, mas ${r.cost_pending}. Corrija a causa e o custo se refaz no próximo "Reapurar todas as OFs" (administrador).` }
      : { type: "success", message: `OF ${id}: encerrada.` });
  }); };
  const explodir = () => { const id = of?.id; if (!id) return; void run(async () => {
    const ops = await explodeOperations(id); setOperacoes(ops);
    setFeedback({ type: ops.length ? "success" : "info", message: ops.length ? `${ops.length} etapa(s) do roteiro aplicada(s) à ordem.` : "O item não tem roteiro aprovado: nenhuma etapa criada. Cadastre e aprove o roteiro do item." });
    if (ops.length) setAba("execucao");
  }); };
  const salvarOrigem = (v: { customer_code?: number | null; project_code?: string | null }) => { const id = of?.id; if (!id) return; void run(async () => {
    await setProductionOrderOrigin(id, v); setOrigemAberta(false); await recarregar();
    setFeedback({ type: "success", message: `OF ${id}: cliente e projeto gravados.` });
  }); };

  const reapurarTodas = () => void run(async () => {
    const r = await reapurarCustos();
    if (of?.id) setCusto(await getCost(of.id));
    setFeedback({ type: r.falhas?.length ? "error" : "success", message: `${r.reapuradas} OF(s) reapurada(s) pela regra atual.${r.falhas?.length ? ` Não reapuradas: ${r.falhas.join("; ")}` : ""}` });
  });
  // A observação sai na ficha impressa: vale também com a ordem em produção.
  const editarObservacao = () => { const id = of?.id; if (!id) return; void (async () => {
    const texto = await pedirTexto({
      titulo: "Observação da ordem", assunto: `OF ${id}`,
      mensagem: "Instrução para o operador e para quem acompanha a ordem. Sai na ordem impressa, logo abaixo dos dados da ordem.",
      rotulo: "Observação", valorInicial: of?.notes ?? "", multilinha: true, maximo: 1000, opcional: true, rotuloConfirmar: "Gravar",
    });
    if (texto === null) return;
    await run(async () => { await maintainProductionOrder(id, { notes: texto.trim() }); await recarregar(); setFeedback({ type: "success", message: `OF ${id}: observação gravada.` }); });
  })(); };
  const imprimir = () => { const id = of?.id; if (!id) return; void run(async () => { await baixarFichaDaOrdem(id); setFeedback({ type: "success", message: "Ordem impressa: confira o PDF baixado." }); }); };

  const apontar = () => { const id = of?.id; if (!id) return; void run(async () => {
    if (!app.produced_qty && !app.scrapped_qty) { setFeedback({ type: "error", message: "Informe a quantidade boa e/ou o refugo." }); return; }
    if (!app.employee_id && !app.badge?.trim()) { setFeedback({ type: "error", message: "Informe o operador que produziu (ou o crachá)." }); return; }
    if (app.crew?.some((c) => !c.employee_id)) { setFeedback({ type: "error", message: "Escolha o funcionário de cada ajudante ou tire a linha." }); return; }
    const gravado = await appointProduction({ ...app, production_order_id: id });
    setApp((x) => ({ ...x, pin: "", crew: [] }));
    const avisos = gravado.warnings?.length ? ` Atenção: ${gravado.warnings.join("; ")}.` : "";
    // Só afirma a saída do estoque quando a OF tem material de baixa automática.
    const baixa = linhasMat.some((l) => l.automatica)
      ? "os materiais com baixa automática saíram do estoque e o custo da ordem foi atualizado"
      : "o material desta OF é de baixa manual — lance a saída na aba Materiais";
    await recarregar(); setFeedback({ type: avisos ? "error" : "success", message: `Apontamento registrado: ${baixa}.${avisos}` });
  }); };
  const consumir = () => { const id = of?.id; if (!id) return; void run(async () => {
    if (!cons.item_code || !cons.consumed_qty) { setFeedback({ type: "error", message: "Escolha o insumo e a quantidade." }); return; }
    if (!cons.warehouse_id) { setFeedback({ type: "error", message: "Escolha o depósito de onde o insumo sai." }); return; }
    await addConsumption({ ...cons, production_order_id: id });
    await recarregar(); setFeedback({ type: "success", message: "Consumo registrado: saída do estoque para a ordem (descontada da baixa automática se o material está na lista)." });
  }); };
  // Antes caía no depósito 2 quando nenhum era escolhido — sucata entrava num
  // depósito que a pessoa nem viu. Agora o depósito é obrigatório.
  const retornarSucata = () => { const id = of?.id; if (!id) return; void run(async () => {
    if (!cons.item_code || !cons.consumed_qty || !cons.warehouse_id) { setFeedback({ type: "error", message: "Para retornar sucata, preencha insumo, quantidade e depósito no bloco de consumo." }); return; }
    await scrapReturn(id, { scrap_item_code: cons.item_code, warehouse_id: cons.warehouse_id, quantity: cons.consumed_qty, unit_value: 0, notes: "Retorno de sucata" });
    setFeedback({ type: "success", message: "Sucata devolvida ao estoque." });
  }); };
  // Concluir com material da lista que não saiu do estoque: o custo da OF fica
  // sem esse material e o estoque do componente fica sobrando. A ordem pode ser
  // concluída assim (sobra, troca, perda de cadastro), mas a pessoa decide vendo.
  const naoBaixados = (faltas?.lines ?? []).filter((l) => (l.remaining ?? 0) > 0);
  const [confirmarSemBaixa, setConfirmarSemBaixa] = useState(false);
  const concluir = (mesmoSemBaixa = false) => { const id = of?.id; if (!id || !of) return; void run(async () => {
    if (!conclusao.deposito) { setFeedback({ type: "error", message: "Escolha o depósito de entrada do produto acabado." }); return; }
    if (conclusao.final && !mesmoSemBaixa && naoBaixados.length > 0) { setConfirmarSemBaixa(true); return; }
    const saldo = Math.max(0, (of.planned_qty || 0) - (of.produced_qty || 0));
    const qtd = conclusao.quantidade.trim() ? Number(conclusao.quantidade) : saldo;
    if (!(qtd >= 0) || (!conclusao.final && qtd <= 0)) { setFeedback({ type: "error", message: "Informe a quantidade entregue." }); return; }
    const series = serieDaOF?.controla ? lerSeries(conclusao.series) : [];
    if (serieDaOF?.controla && !serieDaOF.mascara && series.length !== qtd) {
      setFeedback({ type: "error", message: `O item controla número de série: informe ${num(qtd)} série(s), uma por unidade (informadas: ${series.length}).` }); return;
    }
    await completeProductionOrder(id, { warehouseId: conclusao.deposito, lot: conclusao.lote || undefined, quantity: qtd, final: conclusao.final, series });
    setConclusao((c) => ({ ...c, lote: "", quantidade: "", series: "" })); await recarregar();
    const lote = conclusao.lote ? ` no lote ${conclusao.lote}` : "";
    setFeedback({ type: "success", message: conclusao.final
      ? `OF ${id} concluída: ${num(qtd)} peça(s) entraram no estoque${lote}.`
      : `Entrega parcial registrada: ${num(qtd)} peça(s) entraram no estoque${lote}.` });
  }); };

  const alterarEtapa = (opId: number, status: string) => run(async () => {
    if ((status === "PAUSED" || status === "INTERRUPTED") && !etapa.motivo.trim()) { setFeedback({ type: "error", message: "Informe o motivo da pausa ou da interrupção." }); return; }
    // Vazios: as horas vêm do cronômetro da etapa e as peças, da ordem (o servidor calcula).
    const horas = Number(etapa.horas) || 0, pecas = Number(etapa.pecas) || 0;
    // Etapa esquecida em andamento (virou a noite): o cronômetro gravaria o
    // tempo parado como trabalhado. Acima de 12 h corridas, pede as horas.
    const op = operacoes.find((o) => o.id === opId);
    const corridas = op?.status === "IN_PROGRESS" && op.running_since ? (Date.now() - new Date(op.running_since).getTime()) / 3_600_000 : 0;
    if (!horas && status !== "IN_PROGRESS" && corridas > ETAPA_ESQUECIDA_H) {
      setFeedback({ type: "error", message: `A etapa ${op?.sequence ?? ""} está em andamento há ${duracao(corridas * 60)} — parece que ficou aberta. Digite as horas trabalhadas para ${status === "DONE" ? "concluir" : "pausar"}.` });
      return;
    }
    const enviado = etapa;
    const r = await advanceOperation(opId, status, horas, etapa.motivo.trim(), pecas, { employee_id: etapa.operador, pin: etapa.pin });
    // Limpa só o que foi enviado: o operador pode ter digitado o próximo motivo
    // enquanto esta etapa salvava, e esse texto não pode sumir.
    setEtapa((s) => ({
      horas: s.horas === enviado.horas ? "" : s.horas,
      pecas: s.pecas === enviado.pecas ? "" : s.pecas,
      motivo: s.motivo === enviado.motivo ? "" : s.motivo,
      operador: s.operador, pin: "",
    }));
    await recarregar();
    // Ferramenta no limite não é notícia boa: sai como aviso, não como sucesso.
    const alertas = [...(Array.isArray(r.tool_alerts) ? r.tool_alerts : []), ...(Array.isArray(r.qualification_alerts) ? r.qualification_alerts : [])].join(" · ");
    const gravado = [
      Number(r.recorded_hours) > 0 ? `${duracao(Number(r.recorded_hours) * 60)}${r.hours_from_clock ? " pelo cronômetro" : ""}` : "",
      Number(r.recorded_qty) > 0 ? `${num(Number(r.recorded_qty))} peça(s)${r.qty_proposed ? " (quantidade da ordem)" : ""}` : "",
    ].filter(Boolean).join(" · ");
    setFeedback({ type: alertas ? "error" : "success", message: `Etapa ${OPERACAO[status]?.rotulo.toLowerCase() ?? status}${gravado ? `: ${gravado}` : ""}.${alertas ? ` Atenção: ${alertas}` : ""}` });
  });
  const gerarCodigo = (opId?: number) => { const id = of?.id; if (!id) return; void run(async () => {
    const t = await createProductionScanToken({ production_order_id: id, operation_id: opId });
    setToken(t); setLeitura((s) => ({ ...s, token: t.token }));
    if (opId) setTokensEtapa((m) => ({ ...m, [opId]: t }));
    const op = operacoes.find((o) => o.id === opId);
    setFeedback({ type: "success", message: `Código de barras da etapa ${op?.sequence ?? ""} gerado: está na etapa, pronto para imprimir a etiqueta.` });
  }); };
  // Etiquetas de todas as etapas que ainda vão ser feitas no posto (o terceiro anda pela OS).
  const gerarEtiquetas = () => { const id = of?.id; if (!id) return; void run(async () => {
    const alvo = operacoes.filter((o) => o.id && o.status !== "DONE" && o.status !== "SKIPPED" && !o.service_order_code);
    if (!alvo.length) { setFeedback({ type: "error", message: "Não há etapa a fazer no posto para etiquetar." }); return; }
    const novos: Record<number, ProductionScanToken> = {};
    for (const o of alvo) novos[o.id as number] = await createProductionScanToken({ production_order_id: id, operation_id: o.id });
    setTokensEtapa((m) => ({ ...m, ...novos }));
    imprimirEtiquetas(Object.keys(novos).map(Number));
  }); };
  const [etiquetasImpressas, setEtiquetasImpressas] = useState<number[]>([]);
  const imprimirEtiquetas = (ids: number[]) => { setEtiquetasImpressas(ids); window.setTimeout(() => window.print(), 150); };
  const ler = () => run(async () => {
    if (!leitura.token.trim() || !leitura.device_id.trim()) { setFeedback({ type: "error", message: "Leia o código de barras e informe o dispositivo." }); return; }
    const r = await scanProductionOrder({
      token: leitura.token.trim(), action: leitura.action, idempotency_key: `${leitura.device_id}-${crypto.randomUUID()}`, device_id: leitura.device_id.trim(),
      employee_id: leitura.employee_id ? Number(leitura.employee_id) : undefined, good_quantity: leitura.good_quantity || undefined,
      scrap_quantity: leitura.scrap_quantity || undefined, hours: leitura.hours || undefined, scrap_reason: leitura.scrap_reason || undefined,
      complete_operation: leitura.complete_operation,
    });
    if (r.production_order_id) { await carregarOF(r.production_order_id); await listar(); }
    setFeedback({ type: "success", message: r.message || (r.replayed ? "Leitura já processada antes." : "Leitura registrada.") });
  });

  const incluirMaterial = () => { const id = of?.id; if (!id) return; void run(async () => {
    if (!matForm.item_code || !(Number(matForm.quantity) > 0)) { setFeedback({ type: "error", message: "Escolha o item e a quantidade do material." }); return; }
    await addMaterial({ production_order_id: id, kind: "DEMAND", item_code: matForm.item_code.trim(), quantity: matForm.quantity, warehouse_id: matForm.warehouse_id, automatic_issue: matForm.automatic_issue, substituted_item_code: matForm.substituted_item_code || undefined });
    setMatForm(MATERIAL_VAZIO); setMateriais(await listMaterials(id)); setFeedback({ type: "success", message: "Material incluído na ordem." });
  }); };
  const alocar = (m: MaterialDTO) => { const id = of?.id; if (!id || !m.id) return; void run(async () => {
    await allocateLots(m.id!, "REQUISITION", []); // lista vazia = seleção automática por data e código do lote
    setMateriais(await listMaterials(id)); setFeedback({ type: "success", message: `Lotes alocados para ${m.item_code}.` });
  }); };
  const destinarSucata = () => { const id = of?.id; if (!id || !sucata) return; void run(async () => {
    const qtd = Number(sucata.quantidade);
    if (!(qtd > 0) || !sucata.deposito) { setFeedback({ type: "error", message: "Informe a quantidade de sucata e o depósito." }); return; }
    await addScrapDestination({ production_order_id: id, destination_kind: "DEMAND", production_order_material_id: sucata.material.id, scrap_item_code: sucata.material.item_code, warehouse_id: sucata.deposito, scrap_quantity: qtd, destination_date: hojeLocal() });
    setSucata(null); setFeedback({ type: "success", message: `Destino de sucata registrado para ${sucata.material.item_code}.` });
  }); };

  const st = of?.status;
  // Documentos da OF (posto): carregados com a OF para a aba mostrar o que
  // pede leitura ou mudou de revisão.
  const [docsOF, setDocsOF] = useState<DocumentoDaOF[]>([]);
  const ofId = of?.id;
  const recarregarDocs = useCallback(async (docs?: DocumentoDaOF[]) => {
    if (docs) { setDocsOF(docs); return; }
    if (!ofId) { setDocsOF([]); return; }
    setDocsOF(await listarDocumentosDaOF(ofId).catch(() => []));
  }, [ofId]);
  useEffect(() => { void recarregarDocs(); }, [recarregarDocs, st]);
  const docsVisiveis = docsOF.filter((d) => d.mostrar_no_posto || d.imprimir_com_of || d.exige_ciencia);
  const linhasMat = useMemo(() => materiaisDaOF(materiais, faltas, of?.planned_qty ?? 0), [materiais, faltas, of?.planned_qty]);
  const ABAS: Aba<AbaOF>[] = [
    { id: "resumo", label: "Resumo" },
    { id: "execucao", label: "Execução", contador: operacoes.length, hint: "O roteiro na sequência: cada etapa com o material que entra nela, horas e peças; o apontamento da última etapa e a entrega ao estoque" },
    { id: "documentos", label: "Documentos", contador: docsVisiveis.length, alerta: docsVisiveis.some((d) => cienciaPendente(d) || revisaoNova(d)),
      hint: "Desenho, modelo 3D e instruções na revisão congelada na liberação; a leitura (ciência) antes da etapa que pede" },
    { id: "materiais", label: "Materiais", contador: linhasMat.length, alerta: !!faltas && (faltas.status === "PARCIAL" || faltas.status === "SEM_SALDO"), hint: "Tudo o que a ordem consome (da estrutura): por peça, previsto, já saiu, falta sair e saldo; consumo extra ou perda" },
    ...(gestor ? [{ id: "custo" as AbaOF, label: "Custo", hint: "Custo real em dia (atualizado a cada movimento) × padrão" }] : []),
  ];
  const sit = situacaoOF(st);
  const passo = CICLO.findIndex((c) => c.status === st);

  return (
    <div className="erp-screen">
      <Cabecalho modulo="Produção" titulo="Ordem de Produção" codigo="VPRO0900" />

      <div className="erp-toolbar vpl-toolbar">
        {gestor && <button className="erp-btn erp-btn-new" onClick={() => { setNova(NOVA_OF); setNovaAberta(true); }} disabled={busy}>+ Nova OF</button>}
        <div className="erp-tgroup"><button className="erp-btn" onClick={() => void run(async () => { await listar(); if (of?.id) await carregarOF(of.id); })} disabled={busy}>Atualizar</button></div>
        <div className="erp-tspacer" />
        <div className="erp-tgroup"><ExportButton title="VPRO0900 — Ordem de Produção" filename="vpro0900" build={() => ({
          columns: ["OF", "Item", "Descrição", "Cliente", "Projeto", "Atende", "Para a OF", "Planejada", "Produzida", "Refugo", "Situação", "Início", "Término"],
          rows: visiveis.map((o) => [String(o.id), itemDaOF(o).codigo, itemDaOF(o).nome, o.origin?.customer_name ?? "", o.origin?.project_code ?? "", origemDaNecessidade(o.origin),
            destinoDaPeca(o.origin).replace("↳ para ", ""), num(o.planned_qty), num(o.produced_qty ?? 0), num(o.scrapped_qty ?? 0), situacaoOF(o.status).rotulo, data(o.start_date), data(o.end_date)]),
        })} /></div>
      </div>

      <div className="erp-content">
        <div className="erp-main">
          <aside className="erp-list-panel">
            <div className="erp-panel-head">
              <span className="erp-panel-title">Ordens</span><span className="erp-count">{visiveis.length}</span>
              <div className="erp-panel-head-spacer" />
              <input className="erp-search" placeholder="OF, item, cliente, projeto, pedido…" aria-label="Buscar ordem" value={busca} onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && ofLida) abrir(Number(ofLida)); }} title="O código de barras da ordem impressa (OF000607) abre a ordem: leia e tecle Enter" />
            </div>
            <div className="vpl-list-filters">
              {FILTROS.map((f) => <button key={f.id} type="button" className={`erp-chip${filtro === f.id ? " active" : ""}`} onClick={() => setFiltro(f.id)}>{f.rotulo} · {contagem[f.id]}</button>)}
              <span style={{ flex: 1 }} />
              <button type="button" className={`erp-chip${arvore ? " active" : ""}`} aria-pressed={arvore} onClick={() => setArvore((v) => !v)}
                title="Mostra a OF do produto final com as OFs dos componentes fabricados para ela penduradas, na ordem em que começam">{arvore ? "Árvore ✓" : "Árvore"}</button>
            </div>
            <div className="erp-list">
              {visiveis.length === 0 && <div className="erp-list-empty">{ordens.length ? "Nenhuma ordem com esse filtro." : "Nenhuma ordem de produção ainda."}</div>}
              {linhas.map((linha) => {
                if (linha.tipo === "grupo") return (
                  <div key={`g-${linha.chave}`} className="vpro-grupo" style={{ padding: "8px 14px 6px", background: "var(--v-surface-2, #f1f3f1)", borderBottom: "1px solid var(--v-border-soft, #e3e6e3)", fontSize: 12 }}>
                    <strong>{linha.titulo}</strong>{linha.detalhe && <span className="erp-text-muted"> · {linha.detalhe}</span>}
                    <span className="erp-text-muted" style={{ float: "right" }}>{linha.quantidade} OF(s)</span>
                  </div>
                );
                const { o, nivel } = linha;
                const s = situacaoOF(o.status);
                const item = itemDaOF(o);
                const f = o.id ? faltasLista[o.id] : undefined;
                const comFalta = f && (f.status === "PARCIAL" || f.status === "SEM_SALDO");
                return (
                  <div key={o.id} className={`erp-list-row${of?.id === o.id ? " sel" : ""}`} onClick={() => abrir(o.id)} role="button" tabIndex={0}
                    style={nivel ? { paddingLeft: 12 + nivel * 16, borderLeft: "2px solid var(--v-border, #d0d5dd)" } : undefined}
                    onKeyDown={(e) => { if (e.key === "Enter") abrir(o.id); }}>
                    <span className="erp-list-code">{nivel ? "↳ " : ""}OF {o.id}</span>
                    <span className="erp-list-sub" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={item.nome ? `${item.codigo} · ${item.nome}` : item.codigo}>{item.codigo}{item.nome ? <span className="erp-text-muted"> · {item.nome}</span> : null}</span>
                    <span className="vpl-list-row-right">
                      {comFalta && <Selo tom={SITUACAO_FALTA[f.status].tom} title={`${f.missing_items} de ${f.items} material(is) sem saldo suficiente`}>Falta material</Selo>}
                      <Selo tom={s.tom}>{s.rotulo}</Selo></span>
                    <div className="erp-list-meta" style={{ width: "100%" }}>
                      <span className="erp-text-muted" style={{ fontSize: 11.5, whiteSpace: "nowrap" }}>{data(o.start_date)} → {data(o.end_date)}</span>
                      <div style={{ flex: 1 }} title="Entregue ao estoque"><Progresso valor={o.produced_qty ?? 0} total={o.planned_qty || 0} /></div>
                      <span className="erp-list-money">{num(o.produced_qty ?? 0)}/{num(o.planned_qty)}</span>
                    </div>
                    {arvore && nivel > 0 ? <LinhaDaOrigem o={{ ...o, origin: o.origin && { ...o.origin, level: 0 } }} /> : <LinhaDaOrigem o={o} />}
                  </div>
                );
              })}
            </div>
          </aside>

          <section className="erp-detail-panel">
            {!of ? (
              <div className="erp-detail-body"><Aviso feedback={feedback} busy={busy} />
                <Vazio titulo="Escolha uma ordem na lista" texto="Ou crie uma ordem nova. As ordens geradas pelo MRP já aparecem aqui ao serem firmadas."
                  acao={<button className="erp-btn erp-btn-primary" onClick={() => setNovaAberta(true)}>+ Nova OF</button>} />
              </div>
            ) : (<>
              <div style={{ padding: "14px 16px 0" }}>
                <div className="vpl-record">
                  <div className="vpl-record-main">
                    <div className="vpl-record-title">OF {of.id} · {itemDaOF(of).codigo} <Selo tom={sit.tom}>{sit.rotulo}</Selo></div>
                    <div className="vpl-record-sub">{itemDaOF(of).nome ? `${itemDaOF(of).nome} · ` : ""}{of.mask ? `${of.mask} · ` : ""}{num(of.planned_qty)} a produzir · {data(of.start_date)} → {data(of.end_date)}</div>
                    <IdentificacaoDaOF of={of} onAbrirOF={(id) => abrir(id)} onEditar={gestor && st !== "CLOSED" && st !== "CANCELLED" ? () => setOrigemAberta(true) : undefined} />
                    {of.cost_pending && <div style={{ marginTop: 6 }}><Selo tom="danger">Custo não atualizado</Selo> <span className="erp-hint">{of.cost_pending}</span></div>}
                  </div>
                  <div className="vpl-record-actions">
                    {gestor && st === "OPEN" && <button className="erp-btn erp-btn-primary" disabled={busy}
                      onClick={() => (comFalta || filhasAbertas.length ? setConfirmarInicio(true) : iniciar())}>Iniciar produção</button>}
                    {gestor && operacoes.length === 0 && (st === "OPEN" || st === "IN_PROGRESS") && <button className="erp-btn" onClick={explodir} disabled={busy}
                      title="Esta ordem não tem etapas (foi criada antes de o item ter roteiro aprovado). As ordens novas já nascem com as etapas, e iniciar a produção aplica o roteiro sozinho.">Aplicar roteiro</button>}
                    <button className="erp-btn" onClick={imprimir} disabled={busy} title="PDF da ordem para a fábrica: etapas na sequência, quem executa cada uma, material por etapa, ferramentas e serviços em terceiro">Imprimir OP</button>
                    {(st === "COMPLETED" || st === "CLOSED") && of?.id && <PrintButton label="Custo da OF (PDF)" onPrint={() => imprimirCustoProducao({ ordens: [of.id!] })} disabled={busy}
                      title="Composição do custo real × padrão, materiais consumidos e horas de cada etapa (depois de apurar o custo)" />}
                    {gestor && st === "COMPLETED" && <button className="erp-btn erp-btn-primary" onClick={encerrar} disabled={busy}>Encerrar</button>}
                    {gestor && st !== "CLOSED" && st !== "CANCELLED" && <button className="erp-btn erp-btn-danger" onClick={() => setConfirmarCancelamento(true)} disabled={busy}>Cancelar OF</button>}
                  </div>
                </div>
                {st === "OPEN" && filhasAbertas.length > 0 && (
                  <div className="erp-feedback info" style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 10 }}>
                    <span>{filhasAbertas.length} componente(s) fabricado(s) para esta ordem ainda não pronto(s): {filhasAbertas.map((f) => f.production_order_id ? `OF ${f.production_order_id} (${f.business_code || f.item_code})` : `${f.business_code || f.item_code} sem OF`).join(", ")}.</span>
                    <button className="erp-btn erp-btn-sm" onClick={() => setAba("resumo")}>Ver cadeia</button>
                  </div>
                )}
                {(st === "OPEN" || st === "IN_PROGRESS") && comFalta && faltas && (
                  <div className="erp-feedback info" style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 10 }}>
                    <span>Falta material: {faltas.missing_items} de {faltas.items} item(ns) sem saldo suficiente no depósito, contando as ordens que estão na frente.</span>
                    <button className="erp-btn erp-btn-sm" onClick={() => setAba("materiais")}>Ver faltas</button>
                  </div>
                )}
                {st !== "CANCELLED" && (
                  <div className="vpl-steps" style={{ marginTop: 10 }}>
                    {CICLO.map((c, i) => (
                      <div key={c.status} className={`vpl-step${i < passo ? " done" : i === passo ? " current" : ""}`}>
                        <span className="vpl-step-dot">{i < passo ? "✓" : i + 1}</span>{c.rotulo}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div style={{ marginTop: 10 }}><Abas abas={ABAS} ativa={aba} onChange={setAba} /></div>
              <div className="erp-detail-body">
                <Aviso feedback={feedback} busy={busy} />
                {aba === "resumo" && <ResumoTab of={of} operacoes={operacoes} apontamentos={apontamentos} consumos={consumos} cadeia={cadeia} onAbrirOF={(id) => abrir(id)}
                  onEditarObservacao={st === "COMPLETED" || st === "CANCELLED" || st === "CLOSED" ? undefined : editarObservacao} />}
                {aba === "execucao" && <ExecucaoTab key={of.id} of={of} busy={busy} gestor={gestor} operacoes={operacoes} materiais={linhasMat}
                  etapa={etapa} setEtapa={setEtapa} onAlterar={(i, s) => void alterarEtapa(i, s)} onGerarCodigo={gerarCodigo} onExplodir={explodir}
                  tokensEtapa={tokensEtapa} onEtiquetas={gerarEtiquetas} onImprimirEtiqueta={(i) => imprimirEtiquetas([i])} etiquetasImpressas={etiquetasImpressas}
                  app={app} setApp={setApp} onApontar={apontar} apontamentos={apontamentos}
                  conclusao={conclusao} setConclusao={setConclusao} onConcluir={() => concluir()} serie={serieDaOF}
                  token={token} leitura={leitura} setLeitura={setLeitura} onLer={() => void ler()} onVerMateriais={() => setAba("materiais")} />}
                {aba === "documentos" && of.id && <DocumentosOFTab ordem={of.id} status={st} gestor={gestor} documentos={docsOF} onMudou={recarregarDocs} />}
                {aba === "materiais" && <MateriaisOFTab of={of} busy={busy} gestor={gestor} linhas={linhasMat} disponibilidade={faltas}
                  cons={cons} setCons={setCons} onConsumir={consumir} onRetornarSucata={retornarSucata} apontamentos={apontamentos} consumos={consumos}
                  form={matForm} setForm={setMatForm} onIncluir={incluirMaterial} onAlocar={alocar}
                  onSucata={(m) => setSucata({ material: m, quantidade: "", deposito: m.warehouse_id })} />}
                {aba === "custo" && <CustoTab custo={custo} busy={busy} onReapurarTodas={administrador ? reapurarTodas : undefined} />}
              </div>
            </>)}
          </section>
        </div>
      </div>

      <Rodape>
        <div className="erp-status-item">Ordens: <strong>{ordens.length}</strong></div>
        <div className="erp-status-item">Em produção: <strong>{contagem.IN_PROGRESS}</strong></div>
        {of && <div className="erp-status-item">Aberta: <strong>OF {of.id}</strong></div>}
      </Rodape>

      {novaAberta && (
        <div className="erp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="nova-of-titulo" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setNovaAberta(false); }}>
          <div className="erp-modal" style={{ width: "min(640px, 94vw)" }}>
            <div className="erp-modal-head"><div><strong id="nova-of-titulo">Nova ordem de produção</strong><div className="erp-field-hint">A ordem nasce aberta; inicie a produção quando for para o chão de fábrica. Para produzir para estoque, amostra ou projeto com acompanhamento, cadastre a demanda na VPLA0102 e use "Gerar OF agora".</div></div>
              <button className="erp-btn erp-btn-sm" onClick={() => setNovaAberta(false)} disabled={busy}>Fechar</button></div>
            <div className="erp-modal-body">
              <div className="erp-fieldset-body" style={{ padding: 0 }}>
                <div className="erp-field erp-c8"><label className="erp-label erp-req">Item</label>
                  <LookupField value={nova.item_code || undefined} loader={loadItems} entityLabel="item" onChange={(c) => setNova((p) => ({ ...p, item_code: String(c ?? "") }))} /></div>
                <div className="erp-field erp-c4"><label className="erp-label erp-req" htmlFor="nova-qtd">Quantidade</label>
                  <input id="nova-qtd" className="erp-input num" type="number" min={0} value={nova.planned_qty || ""} onChange={(e) => setNova((p) => ({ ...p, planned_qty: Number(e.target.value) }))} /></div>
                <div className="erp-field erp-c6"><label className="erp-label">Cliente</label>
                  <LookupField value={nova.customer_code || undefined} loader={loadCustomers} entityLabel="cliente" clearable placeholder="Sem cliente (estoque)"
                    onChange={(c) => setNova((p) => ({ ...p, customer_code: c ? Number(c) : null }))} /></div>
                <div className="erp-field erp-c6"><label className="erp-label">Projeto</label>
                  <LookupField value={nova.project_code || undefined} loader={loadProjects} entityLabel="projeto" clearable allowManualCode={false} placeholder="Sem projeto" vazio="Nenhum projeto cadastrado — cadastre na VPLA0120"
                    onChange={(c) => setNova((p) => ({ ...p, project_code: c ? String(c) : null }))} /></div>
                <div className="erp-field erp-c6"><label className="erp-label">Máquina</label>
                  <LookupField value={nova.machine_id || undefined} loader={loadMachinesById} entityLabel="máquina" clearable onChange={(c) => setNova((p) => ({ ...p, machine_id: c ? Number(c) : undefined }))} /></div>
                <div className="erp-field erp-c6"><label className="erp-label" htmlFor="nova-ini">Início</label>
                  <input id="nova-ini" className="erp-input" type="date" value={nova.start_date ?? ""} onChange={(e) => setNova((p) => ({ ...p, start_date: e.target.value || null }))} /></div>
                <div className="erp-field erp-c6"><label className="erp-label" htmlFor="nova-fim">Término (necessidade)</label>
                  <input id="nova-fim" className="erp-input" type="date" value={nova.end_date ?? ""} onChange={(e) => setNova((p) => ({ ...p, end_date: e.target.value || null }))} /></div>
                <div className="erp-field erp-c6"><label className="erp-label">Almoxarifado que recebe</label>
                  <LookupField value={nova.warehouse_id || undefined} loader={loadWarehouses} entityLabel="almoxarifado" clearable onChange={(c) => setNova((p) => ({ ...p, warehouse_id: c ? Number(c) : null }))} /></div>
                <div className="erp-field erp-c6"><label className="erp-label">Centro de custo</label>
                  <LookupField value={nova.cost_center_id || undefined} loader={loadCostCentersById} entityLabel="centro de custo" clearable onChange={(c) => setNova((p) => ({ ...p, cost_center_id: c ? Number(c) : null }))} /></div>
                <div className="erp-field erp-c6"><label className="erp-label">Responsável (PCP)</label>
                  <LookupField value={nova.employee_id || undefined} loader={loadEmployees} entityLabel="funcionário" clearable placeholder="O planejador do item" onChange={(c) => setNova((p) => ({ ...p, employee_id: c ? Number(c) : null }))} />
                  <span className="erp-hint">Em branco, fica o planejador do item. No desligamento, a OF aberta aparece para passar a outro.</span></div>
                <div className="erp-field erp-c6"><label className="erp-label" htmlFor="nova-prio">Prioridade</label>
                  <select id="nova-prio" className="erp-input" value={nova.priority ?? "NORMAL"} onChange={(e) => setNova((p) => ({ ...p, priority: e.target.value }))}>
                    <option value="LOW">Baixa</option><option value="NORMAL">Normal</option><option value="HIGH">Alta</option><option value="URGENTE">Urgente</option>
                  </select></div>
                <div className="erp-field erp-c12"><label className="erp-label" htmlFor="nova-obs">Observações</label>
                  <input id="nova-obs" className="erp-input" value={nova.notes ?? ""} onChange={(e) => setNova((p) => ({ ...p, notes: e.target.value }))} /></div>
              </div>
            </div>
            <div className="erp-modal-actions">
              <button className="erp-btn" onClick={() => setNovaAberta(false)} disabled={busy}>Cancelar</button>
              <button className="erp-btn erp-btn-primary" onClick={() => void criar()} disabled={busy}>{busy && <span className="erp-spin" />}Criar OF</button>
            </div>
          </div>
        </div>
      )}

      {origemAberta && of && <OrigemDialog of={of} busy={busy} onSalvar={salvarOrigem} onFechar={() => setOrigemAberta(false)} />}

      {sucata && (
        <div className="erp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sucata-titulo" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setSucata(null); }}>
          <div className="erp-modal" style={{ width: "min(520px, 94vw)" }}>
            <div className="erp-modal-head"><div><strong id="sucata-titulo">Destinar sucata de {sucata.material.item_code}</strong><div className="erp-field-hint">Registra quanto do material virou sucata e para onde vai.</div></div>
              <button className="erp-btn erp-btn-sm" onClick={() => setSucata(null)} disabled={busy}>Fechar</button></div>
            <div className="erp-modal-body">
              <div className="erp-fieldset-body" style={{ padding: 0 }}>
                <div className="erp-field erp-c5"><label className="erp-label erp-req" htmlFor="suc-qtd">Quantidade</label>
                  <input id="suc-qtd" className="erp-input num" type="number" min={0} value={sucata.quantidade} autoFocus onChange={(e) => setSucata((s) => s && ({ ...s, quantidade: e.target.value }))} /></div>
                <div className="erp-field erp-c7"><label className="erp-label erp-req">Depósito</label>
                  <LookupField value={sucata.deposito} loader={loadWarehouses} entityLabel="depósito" onChange={(c) => setSucata((s) => s && ({ ...s, deposito: c ? Number(c) : undefined }))} /></div>
              </div>
            </div>
            <div className="erp-modal-actions">
              <button className="erp-btn" onClick={() => setSucata(null)} disabled={busy}>Cancelar</button>
              <button className="erp-btn erp-btn-primary" onClick={destinarSucata} disabled={busy}>Registrar destino</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog aberto={confirmarInicio} titulo={filhasAbertas.length ? "Iniciar antes de os componentes ficarem prontos?" : "Iniciar a produção com falta de material?"}
        mensagem={[
          filhasAbertas.length ? `Os componentes fabricados para esta ordem ainda não estão prontos: ${filhasAbertas.map((f) => f.production_order_id ? `OF ${f.production_order_id} (${f.business_code || f.item_code}, ${num(f.produced)} de ${num(f.quantity)} entregues)` : `${f.business_code || f.item_code} (ainda sem OF)`).join("; ")}.` : "",
          comFalta ? "Há material sem saldo suficiente no depósito para esta ordem (já contando as ordens que estão na frente)." : "",
          "A produção pode parar na etapa que usa esse material. Se a empresa estiver configurada para bloquear, o sistema não deixa iniciar.",
        ].filter(Boolean).join(" ")}
        assunto={[filhasAbertas.length ? `${filhasAbertas.length} componente(s) em produção` : "", comFalta && faltas ? `${faltas.missing_items} de ${faltas.items} item(ns) com falta` : ""].filter(Boolean).join(" · ") || undefined}
        rotuloConfirmar="Iniciar mesmo assim"
        onCancelar={() => setConfirmarInicio(false)}
        onConfirmar={() => { setConfirmarInicio(false); iniciar(); }} />
      <ConfirmDialog aberto={confirmarSemBaixa} titulo="Concluir a ordem com material não baixado?"
        mensagem={`Estes materiais da lista ainda não saíram do estoque para a ordem: ${naoBaixados.map((l) => `${l.item_code} (falta ${num(l.remaining)} ${l.uom ?? ""})`.trim()).join("; ")}. Os de baixa automática saem agora, na entrega final; os de baixa manual ficam de fora e o custo real da ordem fica sem eles. Registre o consumo na aba Materiais (Consumo extra ou perda) se foram usados.`}
        assunto={`${naoBaixados.length} material(is) sem baixa`} rotuloConfirmar="Concluir mesmo assim"
        onCancelar={() => setConfirmarSemBaixa(false)}
        onConfirmar={() => { setConfirmarSemBaixa(false); concluir(true); }} />
      <ConfirmDialog aberto={confirmarCancelamento} titulo="Cancelar a ordem de produção?"
        mensagem="A ordem deixa de valer para produção e planejamento. Apontamentos e consumos já lançados continuam registrados."
        assunto={of ? `OF ${of.id} · ${of.item_code} · ${num(of.planned_qty)} peça(s)` : undefined} rotuloConfirmar="Cancelar OF"
        onCancelar={() => setConfirmarCancelamento(false)}
        onConfirmar={() => { setConfirmarCancelamento(false); transicao("cancelada", cancelProductionOrder); }} />
    </div>
  );
}
