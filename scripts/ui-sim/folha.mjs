// Folha do mês (VFUN0200) pela TELA, contra a API de verdade: carrega os
// funcionários da competência, recusa valor ambíguo, soma em centavos, lança os
// títulos no contas a pagar e cancela a folha (os títulos são cancelados).
// Rodadas repetidas: se a competência já estiver lançada, cancela antes.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... [COMPETENCIA=2026-11] node scripts/ui-sim/folha.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

mkdirSync(SHOTS, { recursive: true });
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /favicon\.ico$/.test(m.location().url)) tolerados++; });
const COMP = process.env.COMPETENCIA ?? '2026-11';
const [ANO, MES] = COMP.split('-');
const sucesso = (texto) => page.locator('.erp-feedback.success', { hasText: texto }).first().waitFor();
const confirmarDialogo = (titulo, botao) => page.getByRole('alertdialog', { name: titulo }).getByRole('button', { name: botao, exact: true }).click();

try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFUN0200`, { waitUntil: 'networkidle' });
  await page.getByLabel('Ano').fill(ANO);
  const folhas = page.getByRole('table', { name: 'Folhas lançadas' });
  const jaLancada = folhas.locator('tr', { hasText: `${MES}/${ANO}` }).filter({ hasText: 'Lançada' });
  await page.waitForTimeout(800);
  if (await jaLancada.count()) { // rodada repetida
    await jaLancada.first().getByRole('button', { name: 'Abrir' }).click();
    await page.click('button:has-text("Cancelar folha")');
    await confirmarDialogo('Cancelar folha', 'Cancelar folha');
    await sucesso('Folha cancelada');
  }

  await page.click('button:has-text("+ Lançar folha")');
  await page.fill('#fl-comp', COMP);
  await page.click('button:has-text("Carregar funcionários")');
  const liquidos = page.getByRole('table', { name: 'Líquidos da folha' });
  await liquidos.locator('tbody tr').first().waitFor();
  const valores = liquidos.locator('tbody input[inputmode=decimal]');
  const n = await valores.count();
  assert.ok(n >= 3, `poucos funcionários na competência: ${n}`);
  for (let i = 0; i < n; i++) await valores.nth(i).fill('');
  await valores.nth(0).fill('2.500,00');
  await valores.nth(1).fill('1800,5');
  await valores.nth(2).fill('1.234'); // ambíguo: recusado
  await page.getByLabel('Valor FGTS').fill('400,00');
  await page.click('button:has-text("Lançar no contas a pagar")');
  await page.locator('.erp-feedback.error', { hasText: 'valor(es) inválido(s)' }).waitFor();
  assert.equal(await valores.nth(2).evaluate((e) => e.classList.contains('erp-input-error')), true);
  console.log('  ✓ valor ambíguo (1.234) recusado antes de enviar');
  await valores.nth(2).fill('');
  const total = await page.locator('.erp-field', { hasText: 'Total a pagar' }).textContent();
  assert.match(total, /4\.700,50/);
  console.log('  ✓ totais somados em centavos (R$ 4.700,50)');

  await page.click('button:has-text("Lançar no contas a pagar")');
  await page.getByRole('alertdialog', { name: 'Lançar a folha no contas a pagar' }).getByText(/3 título\(s\)/).waitFor();
  await confirmarDialogo('Lançar a folha no contas a pagar', 'Lançar');
  await sucesso('lançada: 3 título(s)');
  const titulos = page.getByRole('table', { name: 'Títulos da folha' });
  assert.equal(await titulos.locator('tbody tr').count(), 3);
  assert.equal(await titulos.locator('tbody tr', { hasText: 'A pagar' }).count(), 3);
  assert.match(await titulos.textContent(), /FGTS.*R\$\s*400,00/s);
  await page.screenshot({ path: `${SHOTS}/folha-lancada.png`, fullPage: true });
  console.log('  ✓ folha lançada: 2 líquidos e o FGTS viraram títulos a pagar');

  await page.click('button:has-text("Cancelar folha")');
  await confirmarDialogo('Cancelar folha', 'Cancelar folha');
  await sucesso('Folha cancelada');
  assert.equal(await titulos.locator('tbody tr', { hasText: 'Cancelado' }).count(), 3);
  console.log('  ✓ folha cancelada e os títulos cancelados no contas a pagar');

  const reais = erros.filter((e) => !(/status of 404/.test(e) && tolerados-- > 0));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK folha do mês');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/folha-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
