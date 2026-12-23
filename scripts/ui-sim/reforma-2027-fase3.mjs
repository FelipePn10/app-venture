// Reforma 2027, fase 3: a VFIS0670 grava o redutor da compra governamental e
// consulta o crédito presumido de resíduos; a VFIS0200 cria a nota de crédito
// 03 (recusa total, sem digitar valores) e exige a data do pagamento na 01.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... VENDA=<número da NF> node scripts/ui-sim/reforma-2027-fase3.mjs
import assert from 'node:assert/strict';
import { abrir, entrar, APP } from './nav.mjs';

const VENDA = process.env.VENDA ?? '77001';
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(15000);
try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFIS0670`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Venda ao governo' }).click();
  await page.locator('input[placeholder="0,0000"]').fill('12,3456');
  await page.locator('input[placeholder="Ato que fixou o redutor"]').fill('teste de tela');
  await page.getByRole('button', { name: 'Gravar redutor' }).click();
  await page.locator('tr', { hasText: 'teste de tela' }).first().waitFor();
  console.log('VFIS0670: redutor gravado e listado');

  await page.getByRole('button', { name: 'Crédito presumido' }).click();
  await page.locator('input[placeholder="MM/AAAA"]').fill('03/2027');
  await page.getByRole('button', { name: 'Consultar' }).click();
  await page.getByText('Nenhuma compra com o cClassTrib 410016 na competência.').waitFor();
  console.log('VFIS0670: crédito presumido consultado');

  await page.goto(`${APP}/#/screen/VFIS0200`, { waitUntil: 'domcontentloaded' });
  const linha = page.locator('tr', { hasText: VENDA }).first();
  await linha.waitFor();
  await linha.getByRole('button', { name: 'Crédito/Débito' }).click();
  const modal = page.getByRole('dialog', { name: 'Nota de crédito ou débito' });
  await modal.getByText('CHAPA DE TESTE').waitFor();

  await modal.getByLabel('Tipo da nota').selectOption('C01');
  const data = modal.getByLabel('Data do pagamento');
  assert.ok(await data.getAttribute('max'), 'data do pagamento com limite');
  await modal.getByLabel('Valor do ajuste da linha 1').fill('10,00');
  await modal.getByRole('button', { name: 'Gravar rascunho' }).click();
  await modal.getByText('Informe a data em que a multa').waitFor();
  console.log('VFIS0200: crédito 01 exige a data do pagamento');

  await modal.getByLabel('Tipo da nota').selectOption('C03');
  await modal.getByText('o que resta').first().waitFor();
  const resp = page.waitForResponse((r) => r.url().includes('/nota-ajuste'));
  await modal.getByRole('button', { name: 'Gravar rascunho' }).click();
  const r = await resp;
  assert.equal(r.status(), 201, `nota-ajuste respondeu ${r.status()}: ${await r.text()}`);
  await page.getByText('Rascunho da nota de crédito gravado').waitFor();
  console.log('VFIS0200: crédito 03 (recusa total) criado');

  const graves = erros.filter((e) => !/404|401|409|422|400/.test(e));
  assert.deepEqual(graves, [], 'sem erro no console');
} finally {
  await browser.close();
}
