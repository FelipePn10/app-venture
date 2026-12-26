import fs from 'node:fs';
import path from 'node:path';

// Validações da rodada de suprimentos/compras. Rode com: npm run test:suprimentos
const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const checks = [];
const check = (name, condition) => {
  if (!condition) throw new Error(`Falhou: ${name}`);
  checks.push(name);
  console.log(`✓ ${name}`);
};

const vpct = read('src/components/screens/suprimento/Vpct0100Page.tsx');
const routineCatalog = read('src/components/screens/operationalRoutines.ts');
const routinePage = read('src/components/screens/OperationalRoutinePage.tsx');
const enumLabels = read('src/utils/enumLabels.ts');

check('VPCT0100 "avaliar" mostra resultado legível (não JSON cru)', !/JSON\.stringify\(evResult/.test(vpct) && /Resultado da avaliação/.test(vpct));
check('VPCT0100 fornecedor usa modal', /loader=\{loadSuppliers\}/.test(vpct));
{
  // VSUP0630 duplicava a VPCT0100 como rotina genérica (com applies_to RECEIPT,
  // valor que o backend não reconhece). Tela desativada sai de vez: só a VPCT0100.
  const rotinas = fs.readFileSync(path.join(process.cwd(), 'src/components/screens/operationalRoutines.ts'), 'utf8');
  const host = fs.readFileSync(path.join(process.cwd(), 'src/components/screens/ScreenHostPage.tsx'), 'utf8');
  const catalogo = fs.readFileSync(path.join(process.cwd(), 'src/types/erpScreen.ts'), 'utf8');
  check('VSUP0630 removida (só a VPCT0100 existe)', !/VSUP0630/.test(rotinas) && !/VSUP0630/.test(host) && !/"VSUP0630"/.test(catalogo));
}
check('VTER0100 usa freight_type FIXED/PERCENT (não CIF)', !/freight_type":"CIF"/.test(routineCatalog));
check('rotina oferece opções PT-BR para freight_type/scope/domain', /freight_type: \["FIXED", "PERCENT"\]/.test(routinePage) && /scope: \["GLOBAL"/.test(routinePage) && /domain: \["PURCHASE_TABLE"/.test(routinePage));
check('enumLabel traduz enums de compras (GLOBAL, PO_CONFIRMATION, etc.)', /GLOBAL: 'Global'/.test(enumLabels) && /PO_CONFIRMATION: 'Confirmação de pedido'/.test(enumLabels) && /RECEIVING_NOTICE/.test(enumLabels));

// ── Situação do fornecedor sobrevive à edição ──────────────────────────────
//
// O `PUT /api/suppliers` grava `is_active` direto do corpo. Como a tela não lia
// nem enviava o campo, toda edição devolvia o fornecedor como inativo e ele
// sumia da listagem, que mostra só os ativos. A correção é dos dois lados: o
// backend passou a tratar o campo como opcional (nil = manter) e a tela passou
// a carregar, exibir e enviar a situação.
const vsup0500 = read('src/components/screens/suprimento/Vsup0500Page.tsx');
const abaDados = read('src/components/screens/suprimento/fornecedor/AbaDados.tsx');
const abaContatos = read('src/components/screens/suprimento/fornecedor/AbaContatos.tsx');
check('VSUP0500 lê a situação ao abrir o fornecedor',
  /is_active: o\.is_active !== false && o\.IsActive !== false/.test(vsup0500));
check('VSUP0500 envia a situação ao atualizar',
  /const dto: SupplierDTO = \{ \.\.\.form, is_active: form\.is_active !== false/.test(vsup0500) && /updateSupplier\(dto\)/.test(vsup0500));
check('VSUP0500 mostra a situação como caixa "Ativo"',
  /checked=\{form\.is_active !== false\}[\s\S]{0,160}Ativo/.test(abaDados));
check('cadastro novo de fornecedor nasce ativo', /is_active: true,/.test(vsup0500));

// O cargo do contato vai em `position`; enviado como `role`, era descartado.
check('VSUP0500 envia o cargo do contato como position',
  /position: c\.position \|\| undefined/.test(abaContatos));
check('VSUP0500 classifica o contato por tipo',
  /contact_type_id: c\.contact_type_id/.test(abaContatos));

// O servidor devolve o ID do tipo; o formulário e a gravação usam o CÓDIGO
// (o catálogo é por empresa, código ≠ id). Ler o id como código trocava o tipo
// a cada "Salvar". Transportadora e região iam de volta vazias e eram apagadas.
check('VSUP0500 traduz o id do tipo de fornecedor para o código',
  /types\.find\(\(t\) => t\.id === tipoId\)\?\.code/.test(vsup0500) && !/supplier_type_code: parseNum\(o, "supplier_type_id"/.test(vsup0500));
check('VSUP0500 lê e devolve transportadora e região',
  /carrier_id: parseNum\(o, "carrier_id"/.test(vsup0500) && /region_id: parseNum\(o, "region_id"/.test(vsup0500));
// "Novas compras" (PEDIDO): o pedido, a cotação, a geração e a OS de terceiro
// conferem o bloqueio no servidor desde a Entrega 2 do fornecedor.
check('VSUP0500 oferece o bloqueio de novas compras',
  /valor: "PEDIDO"/.test(read('src/components/screens/suprimento/fornecedor/formato.ts')));

// contas_pagar.fornecedor_id e contas_receber.cliente_id guardam o CÓDIGO: o
// mapa de nomes do aging (VFIN0500 R09/R10) é por código, não por id — por id,
// mostrava o nome de outro cadastro quando um código coincidia com outro id.
check('nomes do aging são buscados pelo código do fornecedor/cliente',
  /const codigo = parseNum\(o, 'code', 'codigo'\)/.test(read('src/services/lookupNames.ts')) && !/parseNum\(o, 'id', 'code'/.test(read('src/services/lookupNames.ts')));

// Fornecedor escolhido pela busca (nome, CNPJ, inativo marcado), não digitado às cegas.
check('CAPA de fornecedor (VINS0500) escolhe o fornecedor pela busca',
  /loader=\{loadSuppliers\} entityLabel="fornecedor"/.test(read('src/components/screens/inspecao/Vins0500Page.tsx')));
check('processo de importação (VIMP0200) escolhe o fornecedor pela busca',
  /loader=\{loadSuppliers\} entityLabel="fornecedor"/.test(read('src/components/screens/importacao/Vimp0200Page.tsx')));

// CNPJ consultado no "Novo": a situação na Receita é gravada junto com o cadastro,
// senão o fornecedor nascia com a pendência "CNPJ não conferido na Receita".
check('VSUP0500 grava a consulta à Receita feita no cadastro novo',
  /await atualizarDaReceita\(created\.code\)\.catch\(/.test(vsup0500));

// supplier_contacts.contact_type_id aponta para o ID do tipo de contato.
check('VSUP0500 grava e mostra o tipo de contato pelo id',
  /<option key=\{t\.id\} value=\{String\(t\.id\)\}>/.test(abaContatos) && /contactTypes\.find\(\(t\) => t\.id === tipo\)/.test(abaContatos));

// O bairro vai em `neighborhood`; enviado como `district`, era descartado.
check('VSUP0500 envia o bairro como neighborhood',
  /neighborhood: ""/.test(read('src/components/screens/suprimento/fornecedor/AbaEnderecos.tsx')));

// IQF por recebimento (Entrega 3 do fornecedor): a VAVF0300 avalia cada nota
// e corrige com motivo; VSUP0130 e VSUP0500 mostram a classe; a calibração
// liga o laboratório ao fornecedor.
const vavf = read('src/components/screens/inspecao/Vavf0300Page.tsx');
check('VAVF0300 avalia cada recebimento e corrige com motivo',
  /iqfDoFornecedor\(/.test(vavf) && /corrigirIqf\(/.test(vavf) && /Informe o motivo/.test(vavf) && /salvarIqfCriterios\(/.test(vavf));
check('VAVF0300 não manda 100 quando comercial/atendimento ficam em branco',
  /commercial_score: com, service_score: ate/.test(vavf));
check('VSUP0130 mostra o IQF dos fornecedores do item',
  /iqfResumos\(/.test(read('src/components/screens/suprimento/Vsup0130Page.tsx')));
check('VSUP0500 mostra a classe do IQF no cabeçalho',
  /iqfResumos\(\[form\.code\]\)/.test(vsup0500));
check('calibração externa escolhe o laboratório pelo cadastro de fornecedor',
  /supplier_code: cal\.executor === "EXTERNO"/.test(read('src/components/screens/inspecao/Vins0600Page.tsx')));
// A correção vai pela chave do evento (nota, recebimento pelo pedido ou
// divergência da doca) — pelo id da nota, o recebimento físico não tinha como
// ser corrigido. "Outra" na doca não pontua, então não oferece "Afeta IQF".
check('VAVF0300 corrige pela chave do recebimento',
  /corrigirIqf\(correcao\.rec\.recebimento,/.test(vavf) && /removerCorrecaoIqf\(correcao\.rec\.recebimento,/.test(vavf) && /key=\{r\.recebimento\}/.test(vavf));
check('VAVR0200 não oferece "Afeta IQF" para divergência "Outra"',
  /disabled=\{divForm\.divergence_type === "OTHER"\}/.test(read('src/components/screens/suprimento/AvisosDoRecebimento.tsx')));

// IQF enterprise: preço e atendimento (checklist), classes A–D com efeito nas
// compras, painel com ranking, relatório em PDF e VSUP0130 por fornecedor.
const vsup0130 = read('src/components/screens/suprimento/Vsup0130Page.tsx');
const vpdc = read('src/components/screens/suprimento/Vpdc0200Page.tsx');
check('VAVF0300 tem o painel com ranking, filtro por classe e tendência',
  /iqfRanking\(/.test(vavf) && /setFiltroClasse\(/.test(vavf) && /<Tendencia /.test(vavf));
check('VAVF0300 avalia preço e responde o checklist de atendimento',
  /chave: "PRECO"/.test(vavf) && /responderChecklistIqf\(/.test(vavf));
check('VAVF0300 baixa o relatório do fornecedor em PDF',
  /baixarRelatorioIqf\(/.test(vavf));
check('VAVF0300 configura mínimo, ponderação, faixas A–C e efeitos da classe',
  /"minimo_recebimentos"/.test(vavf) && /"ponderar_por_valor"/.test(vavf) && /"faixa_b"/.test(vavf) && /"efeito_bloqueio_d"/.test(vavf));
check('homologação à mão exige justificativa',
  /exige a justificativa/.test(vavf));
check('VSUP0130 consulta os itens por fornecedor',
  /listItemSuppliersBySupplier\(/.test(vsup0130) && /modo === "fornecedor"/.test(vsup0130));
check('selo da classe trata D e "em avaliação"',
  /D: \{ className/.test(read('src/components/screens/inspecao/iqfClasse.tsx')) && /em avaliação/.test(read('src/components/screens/inspecao/iqfClasse.tsx')));
check('pedido de compra mostra a classe do IQF do fornecedor',
  /iqfResumos\(\[code\]\)/.test(vpdc) && /<ClasseIqf /.test(vpdc));

// Critério sem avaliação no período fica vazio no IQF gravado: a tela mostra
// "—", não 0% (parseNum) nem 100%.
check('IQF gravado mostra "—" para critério não avaliado',
  /const notaDe = /.test(vavf) && /pct\(notaDe\(s, "quality_score"\)\)/.test(vavf) && !/pct\(parseNum\(s, "quality_score"\)\)/.test(vavf));
check('pedido aguardando autorização aparece traduzido',
  /REQUESTED: "Aguardando aprovação"/.test(vpdc));

// O documento de cada recebimento da VAVF0300 abre o detalhe (o que chegou,
// inspeção, divergência e a trilha de quem corrigiu ou respondeu o checklist).
const detalheRec = read('src/components/screens/inspecao/DetalheRecebimento.tsx');
check('VAVF0300 abre o recebimento avaliado',
  /detalheRecebimentoIqf\(rec\.recebimento\)/.test(vavf) && /<DetalheRecebimento /.test(vavf)
  && /Quem avaliou/.test(detalheRec) && /O que chegou/.test(detalheRec) && /CORRECAO_DESFEITA/.test(detalheRec));

// VCON0200: o item vai como número (o servidor recusava o texto), a situação só
// muda para onde pode ir, e o saldo mostra o que está em pedidos. VPDC0200 só
// oferece contrato ativo do fornecedor do pedido.
const vcon = read('src/components/screens/suprimento/Vcon0200Page.tsx');
const contratoSvc = read('src/services/supplierContractService.ts');
check('VCON0200 confere o contrato como o servidor',
  /item_code: Number\(i\.item_code\)/.test(contratoSvc) && /item_code: Number\(itemCode\)/.test(contratoSvc)
  && /PROXIMAS_SITUACOES\[aberto\.status\]/.test(vcon) && /STATUS_INICIAIS\.(?:filter\(.*?\)\.)?map/.test(vcon) && /committed_qty/.test(vcon)
  && /loadContractsDoFornecedor\(capa\.supplier_code\)/.test(vpdc));

// VAVR0200: o fornecedor vem do pedido (não se digita), a conferência leva fotos
// e laudo por linha, mostra o que a nota lançou sem conferência e uma chave que
// impede gravar duas vezes; das divergências nasce a reclamação ao fornecedor.
const doca = read('src/components/screens/suprimento/ConferenciaDaDoca.tsx');
const vavr = read('src/components/screens/suprimento/AvisosDoRecebimento.tsx');
check('VAVR0200 conferência: fornecedor vem do pedido, fotos, nota sem conferência e chave',
  !/loadSuppliers/.test(doca) && /listPedidosParaConferir\(/.test(doca) && /linhasParaConferir\(/.test(doca)
  && /readOnly/.test(doca) && /enviarArquivo\(/.test(doca) && /Pela nota/.test(doca) && /novaChave\(\)/.test(doca)
  && /abrirReclamacaoDaDoca\(/.test(doca) && /setExigeConferenciaAntesDaNota\(/.test(doca) && /isAdmin &&/.test(doca));
check('VAVR0200 aviso: com pedido, o fornecedor é o do pedido',
  /disabled=\{Boolean\(capa\.purchase_order_code\)\}/.test(vavr) && /loadPedidosAReceber\(\)/.test(vavr));
// A agenda de avisos: lista com filtro por situação, atrasado em destaque,
// divergências pendentes por aviso e a decisão em botões com o próximo passo.
check('VAVR0200 avisos: agenda com filtros, atrasados e divergências pendentes por aviso',
  /erp-list-panel/.test(vavr) && /const atrasado = /.test(vavr) && /"COM_DIVERGENCIA"/.test(vavr) && /pendentes\.get\(n\.id\)/.test(vavr)
  && /DECISOES\.map/.test(vavr) && /PROXIMAS_DO_AVISO/.test(vavr) && /irParaConferencia/.test(vavr));
// Divergência levada à reclamação ao fornecedor já está tratada: não conta como
// "a decidir" e mostra o número; recusada a reclamação, volta para decisão.
check('VAVR0200 avisos: divergência em reclamação não pede decisão de novo',
  /complaint_status === 'RECUSADA'/.test(read('src/services/procurementService.ts')) && /aDecidir\(d\)/.test(vavr) && /Em reclamação nº/.test(vavr) && /recusada pelo fornecedor/.test(vavr));
check('VAVR0200 avisos: reprovação da inspeção tem rótulo próprio',
  /QUALITY: 'Reprovado na inspeção'/.test(read('src/services/procurementService.ts')));
// O pedido mostra o que aconteceu depois do envio: chegada, divergências,
// inspeção e reclamações, cada uma com atalho para a sua tela.
{
  const acomp = read('src/components/screens/suprimento/pedido/AcompanhamentoDoPedidoPanel.tsx');
  check('VPDC0200 acompanhamento: chegada, divergências, inspeção e reclamações no pedido',
    /getOrderHistory\(code\)/.test(acomp) && /h\.avisos/.test(acomp) && /h\.divergencias/.test(acomp) && /h\.lotes/.test(acomp) && /h\.reclamacoes/.test(acomp)
    && /"VAVR0200"/.test(acomp) && /"VINS0300"/.test(acomp) && /"VATC0320"/.test(acomp) && !/doca|portaria/i.test(acomp)
    && /<AcompanhamentoDoPedidoPanel code=\{aberto\}/.test(read('src/components/screens/suprimento/Vpdc0200Page.tsx')));
}
// A prévia da conferência faz a conta do servidor: o bom confirma primeiro o que
// a nota lançou, depois entra no saldo; o que passa volta como excesso.
check('prévia da conferência segue a ordem do servidor (nota, saldo, excesso, retirada)',
  /const confirma = Math\.min\(bom, s\.pelaNota\), entra = Math\.min\(bom - confirma, s\.saldo\), sobra = bom - confirma - entra, retira = daNota - confirma/.test(doca));
// VSUP0130 só consulta os laudos: eles nascem na doca e na inspeção.
const laudosPanel = read('src/components/screens/suprimento/LaudosVinculoPanel.tsx');
check('VSUP0130 laudos do fornecedor só para consulta, com a origem',
  !/createItemSupplierQualityReport/.test(laudosPanel) && !/type="file"/.test(laudosPanel) && /ORIGEM\[/.test(laudosPanel));
check('VINS0300 junta o laudo que veio com o material',
  /novoLaudoDoLote\(/.test(read('src/components/screens/inspecao/Vins0300Page.tsx')));
// VATC0320 é uma tela só de reclamações ao fornecedor (doca e garantia).
const vatc = read('src/components/screens/assistencia/Vatc0320Page.tsx');
check('VATC0320 reclamações: divergências livres, provas, PDF, enviada e troca sem valor',
  /divergenciasLivres\(/.test(vatc) && /juntarProva\(/.test(vatc) && /pdfDaReclamacao\(/.test(vatc) && /marcarEnviada\(/.test(vatc)
  && /!acao\.valor && !reposicao/.test(vatc) && /Reclamações ao Fornecedor/.test(read('src/types/erpScreen.ts')));

console.log(`\n${checks.length}/${checks.length} validações de suprimentos aprovadas.`);
