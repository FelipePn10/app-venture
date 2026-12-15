// Fase 2: provisão de férias e 13º. Liga as quatro contas em Contabilidade ›
// Parâmetros (VCTB0200), calcula e provisiona um mês na VFUN0200, confere o
// saldo e estorna no fim (as contas ficam configuradas).
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... [COMP=2026-11] node scripts/ui-sim/provisao-ferias-13.mjs
import assert from 'node:assert/strict';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

const COMP = process.env.COMP ?? '2026-11';
const MES = `${COMP.slice(5)}/${COMP.slice(0, 4)}`;
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
const sucesso = (txt) => page.locator('.erp-feedback.success', { hasText: txt }).first().waitFor();
const bloco = (titulo) => page.locator('.erp-fieldset', { has: page.locator('.erp-fieldset-head', { hasText: titulo }) }).last();
const confirmarDialogo = (titulo, botao) => page.getByRole('alertdialog', { name: titulo }).getByRole('button', { name: botao, exact: true }).click();
const reais = (t) => Number(t.replace(/[^\d,]/g, '').replace(',', '.'));

let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /favicon\.ico$/.test(m.location().url)) tolerados++; });
try {
  await entrar(page);

  // Contas da provisão nos parâmetros contábeis.
  await page.goto(`${APP}/#/screen/VCTB0200`, { waitUntil: 'domcontentloaded' });
  await page.locator('.erp-tab', { hasText: 'Contabilização automática' }).click();
  await page.getByText('Folha: férias e 13º', { exact: true }).waitFor();
  for (const [rotulo, conta] of [['Fornecedores (passivo)', '2.1.01.001'], ['Despesa com férias e encargos', '3.3.02.001'], ['Provisão de férias (passivo)', '2.1.03.001'],
    ['Despesa com 13º salário e encargos', '3.3.02.002'], ['Provisão de 13º salário (passivo)', '2.1.03.002']]) {
    const campo = page.locator('div', { has: page.locator('label', { hasText: new RegExp(`^${rotulo.replace(/[()]/g, '\\$&')}$`) }) }).last();
    await campo.locator('.erp-lookup-control').click();
    await page.locator('.erp-lookup-panel input').fill(conta);
    await page.locator('.erp-lookup-panel .erp-lookup-item', { hasText: conta }).first().click();
  }
  await page.getByRole('button', { name: 'Gravar parâmetros' }).click();
  const conf = page.getByRole('alertdialog');
  if (await conf.isVisible({ timeout: 1500 }).catch(() => false)) await conf.getByRole('button').last().click();
  await page.locator('.erp-feedback.success').first().waitFor();
  console.log('  ✓ contas de férias e 13º gravadas nos parâmetros');

  // Prévia e provisão na folha.
  await page.goto(`${APP}/#/screen/VFUN0200`, { waitUntil: 'domcontentloaded' });
  const prov = bloco('Provisão de férias e 13º');
  await prov.waitFor();
  const antes = reais(await prov.getByLabel('Saldo de férias').textContent());
  await page.fill('#prv-comp', COMP);
  await prov.getByRole('button', { name: 'Calcular' }).click();
  await sucesso(`Prévia de ${MES}`);
  const total = prov.locator('table[aria-label="Provisão por pessoa"] tr', { hasText: /^Total/ });
  const pessoas = Number((await total.textContent()).match(/Total \((\d+)\)/)[1]);
  assert.ok(pessoas > 0, 'ninguém na prévia');
  const ferias = reais(await total.locator('td.num').first().textContent());
  await page.screenshot({ path: `${SHOTS}/provisao-previa.png`, fullPage: true });
  await prov.getByRole('button', { name: 'Provisionar' }).click();
  await confirmarDialogo('Provisionar férias e 13º', 'Provisionar');
  await sucesso(`Provisão de ${MES} lançada`);
  const linha = prov.locator('table[aria-label="Provisões lançadas"] tbody tr', { hasText: MES }).filter({ has: page.locator('.erp-badge', { hasText: 'Lançada' }) });
  await linha.waitFor();
  const depois = reais(await prov.getByLabel('Saldo de férias').textContent());
  assert.ok(Math.abs(depois - antes - ferias) < 0.01, `saldo de férias ${antes} → ${depois}, provisão ${ferias}`);
  console.log(`  ✓ ${MES}: ${pessoas} pessoa(s), férias R$ ${ferias.toFixed(2)}; saldo subiu o mesmo valor`);

  // O mesmo mês de novo é recusado; estornar libera.
  await page.fill('#prv-comp', COMP);
  await prov.getByRole('button', { name: 'Calcular' }).click();
  await sucesso(`Prévia de ${MES}`);
  await prov.getByRole('button', { name: 'Provisionar' }).click();
  await confirmarDialogo('Provisionar férias e 13º', 'Provisionar');
  await page.locator('.erp-feedback.error', { hasText: 'já foi feita' }).waitFor();
  await linha.getByRole('button', { name: 'Estornar' }).click();
  await confirmarDialogo('Estornar provisão', 'Estornar');
  await sucesso(`Provisão de ${MES} estornada`);
  await linha.waitFor({ state: 'detached' });
  assert.ok(Math.abs(reais(await prov.getByLabel('Saldo de férias').textContent()) - antes) < 0.01, 'o estorno não voltou o saldo');
  await page.screenshot({ path: `${SHOTS}/provisao-estornada.png`, fullPage: true });
  console.log('  ✓ mês repetido recusado; estorno volta o saldo');

  const reais404 = erros.filter((e) => !(/status of 409/.test(e) || (/status of 404/.test(e) && tolerados-- > 0)));
  assert.deepEqual(reais404, [], `erros no console: ${reais404.join(' | ')}`);
  console.log('PASS provisao-ferias-13');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/provisao-falha.png`, fullPage: true }).catch(() => {});
  console.error('FAIL', e); process.exitCode = 1;
} finally { await browser.close(); }
