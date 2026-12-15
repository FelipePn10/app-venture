// Acesso de usuários (VADM0200) dirigido pela TELA, contra a API de verdade:
// o administrador cria o perfil "Vendas" (comercial: consultar e incluir) e o
// liga ao usuário; o usuário entra e o menu só mostra o comercial; a tentativa
// de abrir uma rotina fiscal é recusada com a mensagem do perfil. Ao final o
// vínculo e o perfil são desfeitos pela própria tela.
//
// Uso: APP_URL=... EMAIL=<admin> PASSWORD=... USER_EMAIL=<usuário USER> USER_PASSWORD=... node scripts/ui-sim/perfis-de-acesso.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { abrir, APP, EMAIL, PASSWORD, SHOTS } from './nav.mjs';

const USER_EMAIL = process.env.USER_EMAIL;
const USER_PASSWORD = process.env.USER_PASSWORD;
const PERFIL = `Vendas UI ${Date.now() % 100000}`;
mkdirSync(SHOTS, { recursive: true });

async function entrar(page, email, senha) {
  await page.goto(`${APP}/#/login`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch { /* sem armazenamento */ } });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('input[type="password"]').waitFor();
  await page.fill('input[placeholder="voce@empresa.com"]', email);
  await page.fill('input[type="password"]', senha);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => window.location.hash.includes('dashboard'), undefined, { timeout: 30000 });
}

async function abrirTela(page, codigo) {
  await page.goto(`${APP}/#/screen/${codigo}`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
}

const { browser, page } = await abrir();
page.setDefaultTimeout(25000);
const erros = [];
page.on('pageerror', (e) => erros.push('pageerror: ' + String(e).slice(0, 200)));

try {
  // 1. Administrador: perfil-modelo "Vendas" + acesso da pessoa (comercial inteiro
  //    pelo perfil, e do financeiro só a tela Contas a Pagar).
  await entrar(page, EMAIL, PASSWORD);
  await abrirTela(page, 'VADM0200');
  await page.getByRole('table', { name: 'Usuários da empresa' }).waitFor();
  const admin = page.locator('tbody tr', { hasText: EMAIL }).first();
  assert.match(await admin.textContent(), /Administrador.*Acesso total/);
  await admin.click();
  await page.getByText('acesso total a todos os módulos, telas e ações').waitFor();
  console.log('  ✓ administrador aparece com acesso total e não tem o que restringir');

  await page.click('button.erp-tab:has-text("Perfis (modelos)")');
  await page.fill('input[placeholder="Ex.: Vendas, Faturamento, PCP"]', PERFIL);
  await page.locator('input[aria-label^="Comercial"][aria-label$="Incluir/alterar"]').check();
  assert.ok(await page.locator('input[aria-label^="Comercial"][aria-label$="Consultar"]').isChecked(), 'incluir deveria marcar consultar junto');
  await page.click('button:has-text("Gravar perfil")');
  await page.locator('.erp-feedback.success').waitFor();
  console.log(`  ✓ perfil-modelo "${PERFIL}" criado`);

  await page.click('button.erp-tab:has-text("Pessoas")');
  await page.locator('tbody tr', { hasText: USER_EMAIL }).first().click();
  const painel = page.locator('.erp-fieldset', { has: page.locator('.erp-fieldset-head', { hasText: USER_EMAIL }) });
  await painel.locator('label.erp-check', { hasText: PERFIL }).locator('input').check();
  const acesso = painel.getByRole('table', { name: 'Acesso por módulo e tela' });
  const comercial = acesso.locator('tr', { has: page.locator('td:first-child', { hasText: /^\s*Comercial/ }) }).first();
  assert.ok(await comercial.locator('td:first-child input').isChecked(), 'o perfil libera o comercial');
  assert.ok(await comercial.locator('td:first-child input').isDisabled(), 'o que vem do perfil fica travado');
  const financeiro = acesso.locator('tr', { has: page.locator('td:first-child', { hasText: /^\s*Financeiro/ }) }).first();
  await financeiro.getByRole('button', { name: /Escolher|Só |Todas/ }).click();
  await acesso.locator('label.erp-check', { hasText: 'VFIN0200' }).locator('input').check();
  assert.ok(await financeiro.locator('td:first-child input').isChecked(), 'marcar a tela libera a consulta do módulo');
  assert.match(await financeiro.textContent(), /Só 1 de \d+/);
  await painel.getByRole('button', { name: 'Gravar acesso' }).click();
  await page.locator('.erp-feedback.success', { hasText: 'Acesso de' }).waitFor();
  await page.locator('tbody tr', { hasText: USER_EMAIL }).filter({ hasText: /1 perfil\(is\).*1 permissão\(ões\) própria\(s\).*1 tela\(s\) escolhida\(s\)/ }).first().waitFor();
  await page.screenshot({ path: join(SHOTS, 'vadm0200-pessoa.png'), fullPage: true });
  console.log('  ✓ pessoa com perfil (comercial) + só a tela Contas a Pagar do financeiro');

  // 2. O usuário entra: abre Contas a Pagar, não abre a Folha (mesmo módulo), não vê o fiscal.
  await entrar(page, USER_EMAIL, USER_PASSWORD);
  await page.waitForTimeout(1500);
  const corpo = (await page.locator('body').innerText()).toLowerCase();
  assert.ok(!/nf-e de saída/.test(corpo), 'o menu não deveria oferecer a NF-e de saída');
  await abrirTela(page, 'VFIN0200');
  await page.locator('.erp-crumb-code', { hasText: 'VFIN0200' }).waitFor();
  await abrirTela(page, 'VFUN0200');
  await page.getByText('O seu perfil de acesso não inclui esta rotina').waitFor();
  console.log('  ✓ abre Contas a Pagar; a Folha do Mês (mesmo módulo, não escolhida) fica fechada');

  // 3. Rotina fiscal pelo endereço direto: nem abre (o servidor também recusaria, 403).
  await abrirTela(page, 'VFIS0200');
  await page.getByText('O seu perfil de acesso não inclui esta rotina').waitFor();
  console.log('  ✓ rotina fiscal fechada para a pessoa');

  // 4. Administrador tira as restrições e exclui o perfil.
  await entrar(page, EMAIL, PASSWORD);
  await abrirTela(page, 'VADM0200');
  await page.locator('tbody tr', { hasText: USER_EMAIL }).first().click();
  await page.getByRole('button', { name: 'Tirar restrições (voltar ao papel)' }).click();
  await page.getByRole('alertdialog', { name: 'Voltar ao papel' }).getByRole('button', { name: 'Tirar restrições' }).click();
  await page.locator('.erp-feedback.success', { hasText: 'voltou a valer só pelo papel' }).waitFor();
  await page.click('button.erp-tab:has-text("Perfis (modelos)")');
  await page.locator('.erp-grid tbody tr', { hasText: PERFIL }).locator('button', { hasText: 'Excluir' }).click();
  await page.locator('.erp-feedback.success', { hasText: 'excluído' }).waitFor();
  console.log('  ✓ restrições tiradas e perfil excluído');

  assert.deepEqual(erros, [], `erros na tela:\n${erros.join('\n')}`);
  console.log(`\nOK — capturas em ${SHOTS}`);
} finally {
  await browser.close();
}
