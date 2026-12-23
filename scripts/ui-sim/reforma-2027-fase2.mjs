// Reforma 2027, fase 2: a VFIS0670 mostra o bloco do Simples Nacional (cAtivSN
// da NT 2026.005) e a VFIS0200 cria a nota de crédito sobre uma venda de 2027
// autorizada (grava um rascunho; precisa de uma venda assim no banco de teste).
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... VENDA=<número da NF> node scripts/ui-sim/reforma-2027-fase2.mjs
import assert from 'node:assert/strict';
import { abrir, entrar, APP } from './nav.mjs';

const VENDA = process.env.VENDA ?? '77001';
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(15000);
try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFIS0670`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Simples Nacional — alíquotas efetivas do DAS').first().waitFor();
  const opcoes = await page.locator('select option').allTextContents();
  assert.ok(opcoes.some((o) => o.startsWith('01 — Revenda ou industrializados')), 'cAtivSN 01 com o texto da NT');
  assert.ok(opcoes.some((o) => o.includes('Zona Franca')), 'cAtivSN 03/04 da Zona Franca');
  console.log('VFIS0670: bloco do Simples ok');

  await page.goto(`${APP}/#/screen/VFIS0200`, { waitUntil: 'domcontentloaded' });
  const linha = page.locator('tr', { hasText: VENDA }).first();
  await linha.waitFor();
  await linha.getByRole('button', { name: 'Crédito/Débito' }).click();
  const modal = page.getByRole('dialog', { name: 'Nota de crédito ou débito' });
  await modal.getByText('CHAPA DE TESTE').waitFor();
  await modal.getByLabel('Valor do ajuste da linha 1').fill('100,00');
  await modal.locator('input[placeholder^="Ex.: desconto"]').fill('desconto comercial (teste de tela)');
  const resp = page.waitForResponse((r) => r.url().includes('/nota-ajuste'));
  await modal.getByRole('button', { name: 'Gravar rascunho' }).click();
  const r = await resp;
  assert.equal(r.status(), 201, `nota-ajuste respondeu ${r.status()}: ${await r.text()}`);
  await page.getByText('Rascunho da nota de crédito gravado').waitFor();
  await page.locator('.erp-badge', { hasText: 'Crédito' }).first().waitFor();
  console.log('VFIS0200: rascunho da nota de crédito criado e listado');

  // Segunda tentativa passando do que resta da linha é recusada com a mensagem do sistema.
  await linha.getByRole('button', { name: 'Crédito/Débito' }).click();
  await modal.getByText('CHAPA DE TESTE').waitFor();
  await modal.getByLabel('Valor do ajuste da linha 1').fill('950,00');
  await modal.getByRole('button', { name: 'Gravar rascunho' }).click();
  await modal.getByText('passa do que resta da linha').waitFor();
  console.log('VFIS0200: crédito acima do saldo da linha recusado');

  const graves = erros.filter((e) => !/404|401|409|422|400/.test(e));
  assert.deepEqual(graves, [], 'sem erro no console');
} finally {
  await browser.close();
}
