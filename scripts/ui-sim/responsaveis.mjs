// Funções no sistema ligadas às telas, pela TELA contra a API de verdade:
// a pessoa com Comprador aparece no comprador do pedido de compra; quem não tem
// a função não aparece; o solicitante da requisição de material é funcionário.
// (Gravação e isolamento por empresa: testes de integração do backend.)
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... node scripts/ui-sim/responsaveis.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

mkdirSync(SHOTS, { recursive: true });
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
let tolerados = 0;
// 404 tolerados: favicon do Vite e /employee/me (o admin não tem funcionário vinculado: é a resposta esperada).
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /favicon\.ico$|\/api\/employee\/me$/.test(m.location().url)) tolerados++; });
let perguntasMe = 0;
page.on('request', (r) => { if (r.url().endsWith('/api/employee/me')) perguntasMe++; });
const s = String(Date.now() % 100000);
const COMPRA = `COMPRADORA SIM ${s}`, OUTRO = `SEM FUNCAO SIM ${s}`;
const campo = (rotulo) => page.locator('.erp-field', { has: page.locator('label', { hasText: rotulo }) }).locator('input, select, textarea').first();

async function admitir(nome, funcoes) {
  await page.click('button:has-text("+ Novo")');
  await campo('Nome').fill(nome);
  await campo('Admissão').fill('2026-01-05');
  await page.locator('.erp-tab', { hasText: 'Acesso e funções' }).click();
  for (const f of funcoes) await page.getByLabel(f, { exact: true }).check();
  await page.click('button:has-text("Incluir funcionário")');
  await page.locator('.erp-feedback.success', { hasText: 'incluído' }).first().waitFor();
  await page.click('button:has-text("← Lista")');
}
async function opcoesDoLookup(rotulo, busca) {
  await page.locator('.erp-field', { has: page.locator('label', { hasText: new RegExp(`^${rotulo}`) }) }).locator('.erp-lookup-control').first().click();
  await page.locator('.erp-lookup-panel input').fill(busca);
  await page.waitForTimeout(500);
  const itens = await page.locator('.erp-lookup-panel .erp-lookup-item').allTextContents();
  await page.keyboard.press('Escape');
  return itens.join(' | ');
}

try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFUN0100`, { waitUntil: 'domcontentloaded' });
  await page.locator('.func-lista').waitFor();
  await admitir(COMPRA, ['Comprador']);
  await admitir(OUTRO, []);
  const linha = page.locator('.func-lista tr', { hasText: COMPRA });
  assert.match(await linha.textContent(), /Comprador/);
  console.log('  ✓ funções aparecem na lista de funcionários');

  // Pedido de compra: só quem tem a função Comprador.
  await page.goto(`${APP}/#/screen/VPDC0200`, { waitUntil: 'networkidle' });
  const compradores = await opcoesDoLookup('Comprador', 'SIM ' + s);
  assert.match(compradores, new RegExp(COMPRA));
  assert.doesNotMatch(compradores, new RegExp(OUTRO));
  assert.equal(perguntasMe, 1, 'a tela do pedido pergunta pelo funcionário do login uma vez só');
  console.log('  ✓ comprador do pedido lista só quem tem a função Comprador');

  // Requisição de material: solicitante é qualquer funcionário ativo.
  await page.goto(`${APP}/#/screen/VEST0100`, { waitUntil: 'networkidle' });
  await page.locator('.erp-tab', { hasText: 'Requisições' }).click();
  const solicitantes = await opcoesDoLookup('Solicitante', 'SIM ' + s);
  assert.match(solicitantes, new RegExp(COMPRA));
  assert.match(solicitantes, new RegExp(OUTRO));
  console.log('  ✓ solicitante da requisição escolhido entre os funcionários');

  const reais = erros.filter((e) => !(/status of 404/.test(e) && tolerados-- > 0));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK funções ligadas às telas');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/responsaveis-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
