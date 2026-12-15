// Desligamento assistido e alçada pelo gestor pela TELA, contra a API de
// verdade: a subordinada aparece como pendência de quem sai, passa para outro
// gestor, o desligamento conclui (sai dos ativos) e, na VAPR0100, um nível de
// alçada vira "gestor de quem pediu" com perfil substituto.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... node scripts/ui-sim/desligamento.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

mkdirSync(SHOTS, { recursive: true });
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /favicon\.ico$/.test(m.location().url)) tolerados++; });
const s = String(Date.now() % 100000);
const SAI = `SAINDO SIM ${s}`, SUB = `SUBORDINADA SIM ${s}`, RECEBE = `RECEBE SIM ${s}`;

const campo = (rotulo) => page.locator('.erp-field', { has: page.locator('label', { hasText: rotulo }) }).locator('input, select, textarea').first();
const aba = (nome) => page.locator('.erp-tab', { hasText: nome }).first().click();
const linhaDe = (nome) => page.locator('tr').filter({ has: page.locator('td:nth-child(2)', { hasText: new RegExp(`^${nome}$`) }) });
const sucesso = (texto) => page.locator('.erp-feedback.success', { hasText: texto }).first().waitFor();

async function admitir(nome, gestor) {
  await page.click('button:has-text("+ Novo")');
  await campo('Nome').fill(nome);
  await campo('Admissão').fill('2026-01-05');
  if (gestor) {
    const sel = campo('Gestor imediato');
    const opt = (await sel.locator('option').allTextContents()).find((t) => t.includes(gestor));
    assert.ok(opt, `gestor ${gestor} não aparece`);
    await sel.selectOption({ label: opt });
  }
  await page.click('button:has-text("Incluir funcionário")');
  await sucesso('incluído');
  await page.click('button:has-text("← Lista")');
}

try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFUN0100`, { waitUntil: 'domcontentloaded' });
  await page.locator('.func-lista').waitFor();
  await admitir(SAI);
  await admitir(RECEBE);
  await admitir(SUB, SAI);
  console.log('  ✓ quem sai, quem recebe e a subordinada admitidos');

  // Pendências de quem sai e a passagem.
  await linhaDe(SAI).getByRole('button', { name: 'Abrir' }).click();
  await aba('Desligamento');
  const linha = page.locator('tr', { hasText: 'Subordinados' });
  await linha.waitFor();
  assert.match(await linha.textContent(), new RegExp(SUB));
  await page.locator('.erp-field', { has: page.locator('label', { hasText: 'Passar para' }) }).locator('.erp-lookup-control').click();
  await page.locator('.erp-lookup-panel input').fill(RECEBE);
  await page.locator('.erp-lookup-panel .erp-lookup-item', { hasText: RECEBE }).first().click();
  await page.click('button:has-text("Passar selecionadas")');
  await sucesso('Pendências passadas: 1');
  await page.getByText('Nada em aberto com este funcionário.').waitFor();
  console.log('  ✓ subordinada listada como pendência e passada para o novo gestor');

  // Conclusão: sai dos ativos.
  await page.locator('#dl-motivo').selectOption('PEDIDO_DEMISSAO');
  await page.click('button:has-text("Concluir desligamento")');
  await sucesso('concluído: saiu dos ativos');
  await page.waitForTimeout(800);
  assert.equal(await linhaDe(SAI).count(), 0, 'quem saiu continua na lista de ativos');
  // A subordinada agora responde a quem recebeu.
  await linhaDe(SUB).getByRole('button', { name: 'Abrir' }).click();
  const gestor = await campo('Gestor imediato').locator('option:checked').textContent();
  assert.match(gestor, new RegExp(RECEBE));
  console.log('  ✓ desligamento concluído; a subordinada responde ao novo gestor');

  // Sair sem passar: o desligamento não espera, e o RH vê o que ficou para trás.
  const SAI2 = `SAINDO DEPOIS SIM ${s}`, SUB2 = `FICOU SIM ${s}`;
  await page.click('button:has-text("← Lista")').catch(() => {});
  await admitir(SAI2);
  await admitir(SUB2, SAI2);
  await linhaDe(SAI2).getByRole('button', { name: 'Abrir' }).click();
  await aba('Desligamento');
  await page.getByText('Sair é direito da pessoa').waitFor();
  await page.locator('#dl-motivo').selectOption('PEDIDO_DEMISSAO');
  await page.click('button:has-text("Concluir desligamento")');
  await page.locator('.erp-feedback.error', { hasText: 'Concluir mesmo assim' }).waitFor();
  await page.locator('label.erp-check', { hasText: 'Concluir mesmo assim' }).locator('input').check();
  await page.click('button:has-text("Concluir desligamento")');
  await sucesso('concluído: saiu dos ativos');
  const saidos = page.locator('.func-saidos');
  const pend = saidos.locator('tr', { hasText: SAI2 });
  await pend.waitFor();
  assert.match(await pend.textContent(), /Subordinados: 1/);
  console.log('  ✓ concluiu sem passar; a pendência aparece em "Pendências de quem saiu"');
  await pend.getByRole('button', { name: 'Resolver' }).click();
  await page.locator('tr', { hasText: 'Subordinados' }).waitFor();
  await page.locator('.erp-field', { has: page.locator('label', { hasText: 'Passar para' }) }).locator('.erp-lookup-control').click();
  await page.locator('.erp-lookup-panel input').fill(RECEBE);
  await page.locator('.erp-lookup-panel .erp-lookup-item', { hasText: RECEBE }).first().click();
  await page.click('button:has-text("Passar selecionadas")');
  await sucesso('Pendências passadas: 1');
  await page.click('button:has-text("← Lista")');
  await page.locator('.func-lista').waitFor();
  await page.waitForTimeout(800);
  assert.equal(await page.locator('.func-saidos tr', { hasText: SAI2 }).count(), 0, 'resolvido, sai da lista do RH');
  console.log('  ✓ "Resolver" abre a ficha de quem saiu; passada a pendência, sai da lista do RH');

  // Alçada: nível do gestor com perfil substituto.
  await page.goto(`${APP}/#/screen/VAPR0100`, { waitUntil: 'networkidle' });
  await aba('Políticas de alçada');
  const card = page.locator('.erp-fieldset', { has: page.locator('.erp-fieldset-head', { hasText: 'Ajuste de inventário' }) });
  await card.locator('tbody tr').first().locator('select').first().selectOption('gestor');
  const subst = card.getByLabel('Substituto do nível 1');
  const perfis = await subst.locator('option').count();
  if (perfis > 1) await subst.selectOption({ index: 1 });
  await card.getByRole('button', { name: 'Gravar política' }).click();
  await sucesso('Política de aprovação gravada');
  await page.reload({ waitUntil: 'networkidle' });
  await aba('Políticas de alçada');
  assert.equal(await card.locator('tbody tr').first().locator('select').first().inputValue(), 'gestor');
  console.log('  ✓ nível "gestor de quem pediu" gravado na alçada');

  const reais = erros.filter((e) => !(/status of 404/.test(e) && tolerados-- > 0) && !/status of 4(09|22|03)/.test(e));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK desligamento e alçada do gestor');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/desligamento-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
