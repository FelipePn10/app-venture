// VFIN0610 › Remessa (cobrança CNAB 240): ao escolher a conta vêm o convênio,
// a carteira, a espécie e o número da próxima remessa gravados; gerar grava o
// número usado e, reabrindo a tela, a próxima já vem com o seguinte. Na aba
// Pagamentos, o convênio lembrado também aparece. Devolve a configuração.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... [API_URL=http://localhost:5131] node scripts/ui-sim/cobranca-remessa.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { abrir, entrar, APP, SHOTS, EMAIL, PASSWORD, guardar } from './nav.mjs';

const API = process.env.API_URL ?? 'http://localhost:5131';
const CONTA = { id: 3, nome: 'Bradesco' };
const login = await (await fetch(`${API}/users/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) })).json();
const api = async (metodo, caminho, corpo) => {
  const r = await fetch(`${API}${caminho}`, { method: metodo, headers: { 'content-type': 'application/json', authorization: `Bearer ${login.token}` }, body: corpo ? JSON.stringify(corpo) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${t}`);
  const j = t ? JSON.parse(t) : null;
  return j && typeof j === 'object' && 'data' in j ? j.data : j;
};
const original = await api('GET', `/api/financial/pagamentos-banco/contas/${CONTA.id}/cnab`);

const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
const escolherConta = async () => {
  await page.locator('.erp-lookup-control').first().click();
  await page.locator('.erp-lookup-panel .erp-lookup-item', { hasText: CONTA.nome }).first().click();
};
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /favicon|404|422/.test(m.text())) tolerados++; });
try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFIN0610`, { waitUntil: 'domcontentloaded' });
  await escolherConta();
  await page.waitForFunction((n) => document.querySelector('#rem-nsa')?.value === String(n), original.proximo_nsa_cobranca);
  const nsa = original.proximo_nsa_cobranca;
  await page.fill('#rem-convenio', '7654321');
  await page.fill('#rem-carteira', '9');
  await page.selectOption('#rem-especie', '04');
  await page.fill('#rem-agdv', '7');
  // Busca por documento e "marcar todos" só marcam o que está visível.
  const linhas0 = page.locator('table.erp-grid tbody tr');
  await linhas0.first().locator('td').nth(1).waitFor();
  const doc = (await linhas0.first().locator('td').nth(1).innerText()).trim();
  await page.fill('#rem-busca', doc);
  const vis = await linhas0.count();
  for (let i = 0; i < vis; i++) assert.match(await linhas0.nth(i).innerText(), new RegExp(doc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  const todos = page.getByLabel('Marcar todos os títulos visíveis');
  await todos.check();
  assert.equal(await page.locator('table.erp-grid tbody input[type=checkbox]:checked').count(), vis);
  await todos.uncheck();
  await page.fill('#rem-busca', '');
  console.log(`  ✓ busca "${doc}" deixa ${vis} título(s); "marcar todos" marca só os visíveis`);
  console.log(`  ✓ conta ${CONTA.nome}: a tela propõe a remessa nº ${nsa}`);
  // Outra pessoa gera uma remessa nesta conta enquanto a tela está aberta: o nº proposto já foi usado.
  const outro = await api('POST', `/api/financial/pagamentos-banco/contas/${CONTA.id}/cnab/nsa`, { minimo: 0 });
  assert.equal(outro.nsa, nsa);
  const usado = nsa + 1;

  // Gera com o primeiro título cujo cliente tem cadastro completo.
  const linhas = page.locator('table.erp-grid tbody tr');
  await linhas.first().waitFor();
  let gerou = null;
  for (let i = 0; i < Math.min(await linhas.count(), 8) && !gerou; i++) {
    await linhas.nth(i).locator('input[type=checkbox]').check();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.getByRole('button', { name: 'Gerar remessa' }).click()]);
    if (dl) gerou = dl;
    else { await page.locator('.erp-feedback.error').first().waitFor(); await linhas.nth(i).locator('input[type=checkbox]').uncheck(); }
  }
  assert.ok(gerou, 'nenhum título com cliente completo para a remessa');
  await guardar(gerou, 'remessa-cobranca-' + gerou.suggestedFilename());
  assert.equal(gerou.suggestedFilename(), `remessa-237-${String(usado).padStart(6, '0')}.rem`);
  const arq = (await readFile(await gerou.path(), 'latin1')).split(/\r?\n/).filter(Boolean);
  assert.ok(arq.every((l) => l.length === 240), 'linha fora das 240 posições');
  assert.equal(arq[0].slice(157, 163), String(usado).padStart(6, '0'), 'NSA no header do arquivo');
  assert.match(arq[0].slice(32, 52), /7654321/, 'convênio no header');
  assert.equal(arq[0][57], '7', 'DV da agência no header (posição 58)');
  await page.locator('.erp-feedback.success', { hasText: `Remessa ${usado} (a ${nsa} já tinha sido usada)` }).filter({ hasText: `A próxima será a nº ${usado + 1}` }).waitFor();
  assert.equal(await page.locator('#rem-nsa').inputValue(), String(usado + 1));
  console.log(`  ✓ a ${nsa} foi usada por outra pessoa no meio: a tela gerou a nº ${usado} (${arq.length} linhas de 240) e avisou; a próxima já é a ${usado + 1}`);

  // Reabrir a tela: tudo volta da conta.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await escolherConta();
  await page.waitForFunction((n) => document.querySelector('#rem-nsa')?.value === String(n), usado + 1);
  assert.equal(await page.locator('#rem-convenio').inputValue(), '7654321');
  assert.equal(await page.locator('#rem-carteira').inputValue(), '9');
  assert.equal(await page.locator('#rem-especie').inputValue(), '04');
  assert.equal(await page.locator('#rem-agdv').inputValue(), '7');
  await page.screenshot({ path: `${SHOTS}/cobranca-remessa.png`, fullPage: true });
  console.log('  ✓ reabrindo a tela: convênio, carteira, espécie e o próximo número vêm da conta');

  await page.locator('.erp-tab', { hasText: 'Pagamentos' }).click();
  await escolherConta();
  await page.waitForFunction(() => document.querySelector('#pg-convenio')?.value === '7654321');
  console.log('  ✓ aba Pagamentos traz o mesmo convênio da conta');
  const reais = erros.filter((e) => !(/status of (404|422)/.test(e) && tolerados-- > 0));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK remessa de cobrança');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/cobranca-remessa-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  // Devolve a configuração (o número usado fica: o arquivo foi gerado).
  const { conta_bancaria_id: _c, proximo_nsa_cobranca: _p, ...cfg } = original;
  await api('PUT', `/api/financial/pagamentos-banco/contas/${CONTA.id}/cnab`, { ...cfg, ultimo_nsa_cobranca: original.ultimo_nsa_cobranca + 1 }).catch(() => {});
}
