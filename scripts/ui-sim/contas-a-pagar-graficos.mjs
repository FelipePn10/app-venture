// Contas a pagar (VFIN0200): os gráficos da carteira aparecem com a lista, sem
// chamada nova ao servidor, e o valor da barra aparece ao passar o mouse.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... node scripts/ui-sim/contas-a-pagar-graficos.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

mkdirSync(SHOTS, { recursive: true });
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /favicon\.ico$/.test(m.location().url)) tolerados++; });
try {
  await entrar(page);
  const chamadas = [];
  page.on('request', (r) => { if (r.url().includes('/api/')) chamadas.push(r.url()); });
  await page.goto(`${APP}/#/screen/VFIN0200`, { waitUntil: 'networkidle' });
  const semanas = page.locator('.erp-grafico', { hasText: 'Saldo em aberto por semana de vencimento' });
  await semanas.waitFor();
  const tipos = page.locator('.erp-grafico', { hasText: 'Saldo em aberto por tipo de documento' });
  await tipos.waitFor();
  assert.ok(!chamadas.some((u) => /grafic|chart/i.test(u)), 'gráfico não deveria pedir nada ao servidor');
  const barras = semanas.locator('svg g');
  assert.equal(await barras.count(), 10, 'vencido + 8 semanas + depois');
  assert.match(await semanas.textContent(), /Vencido/);
  await barras.first().hover();
  await page.waitForTimeout(200);
  assert.match(await semanas.locator('.erp-grafico-valor').textContent(), /Vencido: R\$/);
  await page.screenshot({ path: `${SHOTS}/vfin0200-graficos.png`, fullPage: false });
  console.log('  ✓ vencimentos por semana e saldo por tipo de documento, valor ao passar o mouse');
  const reais = erros.filter((e) => !(/status of 404/.test(e) && tolerados-- > 0));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK gráficos do contas a pagar');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/vfin0200-graficos-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
