// Reforma 2027 — a virada de 01/03/2027 (STF, ADIs 8.053/8.071). Janeiro e
// fevereiro de 2027 seguem o regime de 2026; a cobrança do IBS/CBS começa em
// 01/03/2027. Confere, com o backend de verdade, os dois lados da data:
//
//   1. Prévia de rascunhos criados pela API com emissão em fevereiro e em março:
//      fevereiro mostra PIS/COFINS, CBS de teste (0,9%) e o total não muda;
//      março esconde PIS/COFINS, CBS cheia e o total passa a somar o IBS/CBS.
//   2. VFIS0200: venda de fevereiro sem "Crédito/Débito" (e a API recusa o
//      ajuste); venda de março com o botão.
//   3. Telas que dependem de HOJE, com o relógio do navegador em 15/02/2027 e
//      em 02/03/2027: válvula "Só o modelo atual" (VFIS0670) e colunas de
//      PIS/COFINS do cadastro de NCM (VFIS0110).
//
// SÓ EM BANCO DE TESTE: cria rascunhos de NF-e e, se a empresa não tiver
// configuração fiscal, grava uma fictícia (regime normal, PR).
// Precisa de duas vendas autorizadas e transmitidas: uma de fevereiro e outra de
// março de 2027 (no banco de teste, 77001 e 77004).
// Uso: APP_URL=... EMAIL=... PASSWORD=... VENDA_FEV=77001 VENDA_MAR=77004 node scripts/ui-sim/reforma-2027-virada.mjs
import assert from 'node:assert/strict';
import { abrir, entrar, APP } from './nav.mjs';

const VENDA_FEV = process.env.VENDA_FEV ?? '77001';
const VENDA_MAR = process.env.VENDA_MAR ?? '77004';
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(15000);
const ok = (m) => console.log('ok  ' + m);

// Cabeçalhos que o próprio app manda à API (token, empresa), para chamar a API pelo proxy.
let cabecalhos = null;
page.on('request', (r) => {
  const h = r.headers();
  if (!cabecalhos && r.url().includes('/api/') && h.authorization) {
    cabecalhos = Object.fromEntries(Object.entries(h).filter(([k]) => k === 'authorization' || k.startsWith('x-')));
  }
});
const api = async (metodo, caminho, corpo) => {
  const r = await page.request.fetch(`${APP}/api${caminho}`, { method: metodo, headers: { ...cabecalhos, 'content-type': 'application/json' }, data: corpo });
  let json = null; try { json = await r.json(); } catch { /* sem corpo */ }
  return { status: r.status(), json };
};

const numero = 80000 + (Date.now() % 9000);
const rascunho = (n, data) => ({
  numero_nf: n, serie: '1', data_emissao: data,
  cnpj_destinatario: '11444777000161', razao_social_destinatario: 'CLIENTE TESTE TELA', uf_destinatario: 'PR', tipo_pessoa: 'J',
  cfop: '5101', natureza_operacao: 'Venda', valor_produtos: 1000, valor_frete: 0, valor_seguro: 0, valor_desconto: 0,
  itens: [{ sequence: 1, ncm: '72085100', cfop: '5101', quantity: 10, unit_price: 100, total_price: 1000, origem_mercadoria: '0', description: 'CHAPA DE TESTE' }],
});
const moeda = (t) => Number(t.replace(/[^\d,-]/g, '').replace(',', '.'));

// Rascunho ainda não tem número na lista: a linha é achada pela emissão (DD/MM/AAAA).
async function abrirPrevia(emissao) {
  await page.goto(`${APP}/#/screen/VFIS0200`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' }); // fecha a prévia anterior
  const linha = page.locator('tr', { hasText: emissao, has: page.getByRole('button', { name: 'Prévia' }) }).first();
  await linha.waitFor();
  await linha.getByRole('button', { name: 'Prévia' }).click();
  await page.getByText('IBS / CBS (cClassTrib)').waitFor();
  // Quadro ausente vira null: em fevereiro a prévia não tem "Total com IBS/CBS".
  const metrica = async (rotulo) => {
    const v = page.locator('.erp-metric', { has: page.locator('.erp-metric-label', { hasText: new RegExp(`^${rotulo}$`) }) }).locator('.erp-metric-value');
    return (await v.count()) ? moeda(await v.first().innerText()) : null;
  };
  return {
    pisCofins: await page.locator('th', { hasText: 'PIS / COFINS' }).count() > 0,
    linhaIbsCbs: await page.locator('td', { hasText: /CBS [\d.,]+/ }).first().innerText(),
    ibs: await metrica('IBS'),
    cbs: await metrica('CBS'),
    totalNF: await metrica('Total da NF-e'),
    totalComTributos: await metrica('Total com IBS/CBS'),
  };
}

async function noDia(iso) {
  await page.clock.setFixedTime(new Date(iso));
  await page.reload({ waitUntil: 'domcontentloaded' });
}

// O relógio do navegador vai a 2027 no passo 3, mas o token vem do backend com o
// relógio real: sem esticar a validade que o app lê no login, ele se acha vencido
// e volta para a tela de entrada. O backend continua conferindo o token de verdade.
await page.route('**/users/login', async (rota) => {
  const resp = await rota.fetch();
  const corpo = await resp.json();
  if (corpo?.expires_at) corpo.expires_at = '2030-01-01T00:00:00-03:00';
  await rota.fulfill({ response: resp, json: corpo });
});

try {
  const autenticada = page.waitForRequest((r) => r.url().includes('/api/') && !!r.headers().authorization, { timeout: 30000 });
  await entrar(page);
  await autenticada;
  await page.goto(`${APP}/#/screen/VFIS0200`, { waitUntil: 'networkidle' });
  assert.ok(cabecalhos, 'o app chamou a API autenticado');

  // 1. Rascunhos pela API: o cálculo é do backend, pela data de emissão.
  if ((await api('GET', '/fiscal/config')).status === 404) {
    const cfg = await api('PUT', '/fiscal/config', {
      cnpj_empresa: '11222333000181', razao_social: 'EMPRESA DE TESTE DA VIRADA', ie_empresa: '9012345678', regime_tributario: '3', uf_empresa: 'PR',
      logradouro: 'Rua de Teste', numero: '1', complemento: '', bairro: 'Centro', municipio: 'Curitiba', codigo_municipio: '4106902', cep: '80000000', telefone: '',
      icms_interno_aliquota: 0.19, icms_diferimento_percentual: 0, focus_nfe_ambiente: 'homologacao', juros_mes: 0.01, multa_atraso: 0.02,
      vencimento_icms_dia: 10, vencimento_ipi_dia: 15, vencimento_pis_cofins_dia: 25,
    });
    assert.ok(cfg.status < 300, `configuração fiscal de teste: ${cfg.status} ${JSON.stringify(cfg.json)}`);
    console.log('    (configuração fiscal de teste gravada)');
  }
  const fev = await api('POST', '/fiscal/exits/create', rascunho(numero, '2027-02-25'));
  assert.ok(fev.status < 300, `rascunho de fevereiro: ${fev.status} ${JSON.stringify(fev.json)}`);
  const mar = await api('POST', '/fiscal/exits/create', rascunho(numero + 1, '2027-03-03'));
  assert.ok(mar.status < 300, `rascunho de março: ${mar.status} ${JSON.stringify(mar.json)}`);
  const f = fev.json?.data ?? fev.json, m = mar.json?.data ?? mar.json;
  console.log(`    fevereiro: PIS ${f.valor_pis} COFINS ${f.valor_cofins} IPI ${f.valor_ipi} total ${f.valor_total}`);
  console.log(`    março:     PIS ${m.valor_pis} COFINS ${m.valor_cofins} IPI ${m.valor_ipi} total ${m.valor_total}`);
  assert.ok(Number(f.valor_pis) > 0 && Number(f.valor_cofins) > 0, 'nota de fevereiro com PIS e COFINS');
  assert.ok(Number(f.valor_ipi) > 0, 'nota de fevereiro com IPI');
  ok('API: rascunho de fevereiro com PIS, COFINS e IPI (regime de 2026)');
  assert.equal(Number(m.valor_pis) + Number(m.valor_cofins), 0, 'nota de março sem PIS/COFINS');
  assert.equal(Number(m.valor_ipi), 0, 'nota de março com IPI zero (fora da Zona Franca)');
  ok('API: rascunho de março sem PIS/COFINS e com IPI zero');

  const pf = await abrirPrevia('25/02/2027');
  console.log(`    prévia fev: ${pf.linhaIbsCbs.replace(/\s+/g, ' ')} | total NF ${pf.totalNF} | total c/ IBS/CBS ${pf.totalComTributos}`);
  assert.ok(pf.pisCofins, 'prévia de fevereiro mostra a coluna PIS / COFINS');
  assert.match(pf.linhaIbsCbs, /\(0\.9%\)/, 'fevereiro usa a CBS de teste de 0,9%');
  assert.equal(pf.totalNF, Number(f.valor_total), 'total da NF-e de fevereiro igual ao da nota');
  assert.equal(pf.totalComTributos, null, 'em fevereiro não há "Total com IBS/CBS": o IBS/CBS não soma');
  ok('VFIS0200: prévia de fevereiro no regime de 2026 (PIS/COFINS, CBS 0,9%, total igual)');

  const pm = await abrirPrevia('03/03/2027');
  console.log(`    prévia mar: ${pm.linhaIbsCbs.replace(/\s+/g, ' ')} | total NF ${pm.totalNF} | IBS ${pm.ibs} CBS ${pm.cbs} | total c/ IBS/CBS ${pm.totalComTributos}`);
  assert.ok(!pm.pisCofins, 'prévia de março sem a coluna PIS / COFINS');
  assert.match(pm.linhaIbsCbs, /\(10\.4%\)/, 'março usa a CBS de 10,4%');
  assert.equal(pm.totalNF, Number(m.valor_total), 'total da NF-e de março igual ao da nota');
  assert.ok(pm.cbs > 0, 'CBS calculada em março');
  assert.ok(Math.abs(pm.totalComTributos - (Number(m.valor_total) + pm.ibs + pm.cbs)) < 0.02, 'em março o total soma o IBS e a CBS');
  ok('VFIS0200: prévia de março no regime novo (sem PIS/COFINS, CBS 10,4%, total com IBS/CBS)');

  // 2. Nota de crédito/débito só para venda com a cobrança iniciada.
  await page.goto(`${APP}/#/screen/VFIS0200`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const linhaFev = page.locator('tr', { hasText: VENDA_FEV }).first();
  const linhaMar = page.locator('tr', { hasText: VENDA_MAR }).first();
  await linhaMar.waitFor();
  assert.equal(await linhaFev.getByRole('button', { name: 'Crédito/Débito' }).count(), 0, 'venda de fevereiro sem Crédito/Débito');
  assert.equal(await linhaMar.getByRole('button', { name: 'Crédito/Débito' }).count(), 1, 'venda de março com Crédito/Débito');
  ok('VFIS0200: Crédito/Débito só na venda de março');

  const corpo = (await api('GET', '/fiscal/exits/list')).json;
  const lista = Array.isArray(corpo) ? corpo : (corpo?.data ?? corpo?.items ?? []);
  const vendaFev = lista.find((x) => String(x.numero_nf) === VENDA_FEV);
  assert.ok(vendaFev, 'venda de fevereiro na lista da API');
  const recusa = await api('POST', `/fiscal/exits/${vendaFev.id}/nota-ajuste`, { tipo: 'CREDITO', codigo: '03', motivo: 'teste da virada' });
  assert.ok(recusa.status >= 400 && recusa.status < 500, `ajuste de venda de fevereiro recusado (veio ${recusa.status})`);
  assert.match(JSON.stringify(recusa.json), /01\/03\/2027/, 'a recusa explica a data de início');
  ok(`API: nota de ajuste sobre venda de fevereiro recusada (${recusa.status}) citando 01/03/2027`);

  // 3. Telas que dependem de hoje.
  for (const [dia, antes] of [['2027-02-15T10:00:00-03:00', true], ['2027-03-02T10:00:00-03:00', false]]) {
    const rotulo = antes ? '15/02/2027' : '02/03/2027';
    await page.goto(`${APP}/#/screen/VFIS0670`, { waitUntil: 'domcontentloaded' });
    await noDia(dia);
    await page.getByText('Automático (modelo atual + IBS/CBS)').first().waitFor({ state: 'attached' });
    const valvula = await page.locator('option[value="SOMENTE_ATUAL"]').count();
    assert.equal(valvula > 0, antes, `VFIS0670 em ${rotulo}: válvula "Só o modelo atual" ${antes ? 'disponível' : 'fora'}`);
    ok(`VFIS0670 em ${rotulo}: válvula "Só o modelo atual" ${antes ? 'disponível' : 'retirada'}`);

    await page.goto(`${APP}/#/screen/VFIS0110`, { waitUntil: 'domcontentloaded' });
    await page.locator('th', { hasText: 'CST IPI' }).first().waitFor();
    const colunaPis = await page.locator('th', { hasText: 'PIS (até 02/2027)' }).count();
    assert.equal(colunaPis > 0, antes, `VFIS0110 em ${rotulo}: coluna PIS ${antes ? 'visível' : 'escondida'}`);
    ok(`VFIS0110 em ${rotulo}: colunas de PIS/COFINS ${antes ? 'visíveis' : 'escondidas'}`);
  }

  const graves = erros.filter((e) => !/404|401|409|422|400/.test(e));
  assert.deepEqual(graves, [], 'sem erro no console');
  console.log('reforma-2027-virada: tudo ok');
} finally {
  await browser.close();
}
