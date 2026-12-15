// OF (VPRO0900): o responsável (PCP) escolhido na criação aparece no cabeçalho da
// ordem — é ele que o desligamento lista para passar adiante. A OF de teste é
// cancelada no fim.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... [ITEM=10020] node scripts/ui-sim/of-responsavel.mjs
import assert from 'node:assert/strict';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

const ITEM = process.env.ITEM ?? '10020';
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text())) tolerados++; }); // OF nova sem custo apurado (/cost)
const lookup = async (rotulo, busca) => {
  await page.locator('.erp-modal .erp-field', { has: page.locator('label', { hasText: rotulo }) }).locator('.erp-lookup-control').first().click();
  await page.locator('.erp-lookup-panel input').fill(busca);
  await page.locator('.erp-lookup-panel .erp-lookup-item', { hasText: busca }).first().click();
};
try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VPRO0900`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '+ Nova OF' }).first().click();
  await lookup('Item', ITEM);
  await page.fill('#nova-qtd', '3');
  await lookup('Responsável (PCP)', 'Patrícia Ferreira');
  await page.getByRole('button', { name: 'Criar OF' }).click();
  const ok = page.locator('.erp-feedback.success', { hasText: /OF \d+ criada/ });
  await ok.waitFor();
  const id = (await ok.textContent()).match(/OF (\d+)/)[1];
  await page.locator('span', { hasText: /^Responsável Patrícia Ferreira/ }).first().waitFor();
  console.log(`  ✓ OF ${id} criada com responsável Patrícia Ferreira, mostrado no cabeçalho`);
  await page.getByRole('button', { name: 'Cancelar OF' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar OF', exact: true }).click();
  await page.locator('.erp-feedback.success', { hasText: `OF ${id}: cancelada` }).waitFor();
  console.log('  ✓ OF de teste cancelada');
  const reais = erros.filter((e) => !(/status of 404/.test(e) && tolerados-- > 0));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK responsável da OF');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/of-responsavel-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
