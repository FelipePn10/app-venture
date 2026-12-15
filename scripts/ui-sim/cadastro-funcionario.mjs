// Cadastro de funcionário (VFUN0100) dirigido pela TELA, contra a API de verdade:
// cargo novo, admissão com cargo/gestor/custo-hora, papel de motorista, login
// vinculado, dados pessoais (CPF inválido recusado), dependente, histórico e
// desligamento que tira o funcionário da lista de ativos e o desfazer.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... [LOGIN_VINCULO=email] node scripts/ui-sim/cadastro-funcionario.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

mkdirSync(SHOTS, { recursive: true });
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
const sufixo = String(Date.now() % 100000);
const NOME = `MARIA SIMULACAO ${sufixo}`;
const CARGO = `SIM${sufixo}`;
const LOGIN = process.env.LOGIN_VINCULO ?? '';
// CPF válido novo a cada rodada: o CPF é único por empresa.
const CPF = (() => {
  const d = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  for (const n of [9, 10]) {
    const r = (d.reduce((s, v, i) => s + v * (n + 1 - i), 0) * 10) % 11;
    d.push(r === 10 ? 0 : r);
  }
  return d.join('');
})();

const campo = (rotulo) => page.locator('.erp-field', { has: page.locator('label', { hasText: rotulo }) }).locator('input, select, textarea').first();
const aba = (nome) => page.locator('.erp-tab', { hasText: nome }).click();
const aviso = () => page.locator('.erp-feedback').first();

try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFUN0100`, { waitUntil: 'domcontentloaded' });
  await page.locator('.func-lista').waitFor();

  // 1. Cargo com CBO (Cadastros de apoio).
  await page.click('button:has-text("Cadastros de apoio")');
  await aba('Cargos');
  await campo('Código').fill(CARGO);
  await campo('Nome').fill(`Motorista ${sufixo}`);
  await campo('CBO').fill('782305');
  await page.click('button:has-text("+ Incluir cargo")');
  await page.locator('tr', { hasText: `Motorista ${sufixo}` }).waitFor();
  console.log('  ✓ cargo incluído com CBO');

  // 2. Admissão: código automático, cargo, gestor, jornada (o custo-hora sai dela e do salário).
  await page.click('button:has-text("+ Novo")');
  await campo('Nome').fill(NOME);
  await campo('Admissão').fill('2026-03-02');
  await campo('Cargo').selectOption({ label: `Motorista ${sufixo} (CBO 782305)` });
  const gestor = campo('Gestor imediato');
  const opcoesGestor = await gestor.locator('option').allTextContents();
  await gestor.selectOption({ label: opcoesGestor[1] });
  assert.equal(await page.locator('label', { hasText: 'Custo-hora' }).count(), 0, 'custo-hora não se digita mais');
  assert.equal(await page.locator('label', { hasText: 'Participa do orçamento' }).count(), 0);
  await campo('Jornada semanal (h)').fill('44');

  // 3. Função de motorista e login vinculado.
  await aba('Acesso e funções');
  await page.getByLabel('Motorista', { exact: true }).check();
  if (LOGIN) {
    const login = campo('Login vinculado');
    const opt = (await login.locator('option').allTextContents()).find((t) => t.includes(LOGIN));
    assert.ok(opt, `login ${LOGIN} não aparece entre os livres`);
    await login.selectOption({ label: opt });
  }
  await page.click('button:has-text("Incluir funcionário")');
  await page.locator('.erp-feedback.success', { hasText: 'incluído' }).waitFor();
  const msg = await aviso().textContent();
  const codigo = Number(/Funcionário (\d+) incluído/.exec(msg ?? '')?.[1]);
  assert.ok(codigo > 0, `código não informado: ${msg}`);
  // A ficha continua aberta, com o cabeçalho da pessoa.
  const cab = await page.locator('.func-ficha-head').textContent();
  assert.match(cab, new RegExp(`${codigo} · ${NOME}`));
  assert.match(cab, /Motorista/);
  console.log(`  ✓ funcionário ${codigo} admitido com código automático, cargo e papel de motorista`);

  // 4. Dados pessoais: CPF inválido é recusado; o válido grava.
  await aba('Dados pessoais');
  await campo('CPF').fill('111.111.111-12');
  await page.click('button:has-text("Gravar dados pessoais")');
  await page.locator('.erp-feedback.error', { hasText: /CPF/i }).waitFor();
  console.log('  ✓ CPF inválido recusado');
  await campo('CPF').fill(`${CPF.slice(0, 3)}.${CPF.slice(3, 6)}.${CPF.slice(6, 9)}-${CPF.slice(9)}`);
  await campo('Salário').fill('3500,00');
  await campo('Banco (código)').fill('001');
  await page.click('button:has-text("Gravar dados pessoais")');
  await page.locator('.erp-feedback.success', { hasText: 'Dados pessoais gravados' }).waitFor();
  assert.equal(await campo('CPF').inputValue(), CPF);
  // 3500 ÷ (44 h × 5) = 15,91 por hora.
  await page.getByLabel('Custo-hora calculado').filter({ hasText: 'R$ 15,91' }).waitFor();
  console.log('  ✓ dados pessoais gravados (CPF sem máscara, salário, banco) e custo-hora calculado: R$ 15,91');

  // 4b. Estrangeiro: nasceu fora, UF natal some, passaporte e RNM aparecem.
  await campo('País de nascimento').selectOption('VEN');
  assert.equal(await page.locator('label', { hasText: 'UF natal' }).count(), 0);
  await campo('País de nacionalidade').selectOption('VEN');
  await campo('Passaporte').fill('VE1234567');
  await campo('RNM (Registro Nacional Migratório)').fill('F123456X');
  await campo('Chegada ao Brasil').fill('2024-02-10');
  await page.click('button:has-text("Gravar dados pessoais")');
  await page.locator('.erp-feedback.success', { hasText: 'Dados pessoais gravados' }).waitFor();
  assert.equal(await campo('Passaporte').inputValue(), 'VE1234567');
  assert.equal(await campo('Cidade de nascimento').count(), 1);
  console.log('  ✓ dados de estrangeiro (país, passaporte, RNM, chegada) gravados');

  // 5. Dependente.
  await page.getByLabel('Nome do dependente').fill('JOAO SIMULACAO');
  await page.getByLabel('Nascimento do dependente').fill('2018-05-10');
  await page.getByLabel('Dependente de IR').check();
  await page.click('button:has-text("+ Incluir")');
  await page.locator('tr', { hasText: 'JOAO SIMULACAO' }).waitFor();
  console.log('  ✓ dependente incluído');

  // 6. Histórico de lotação.
  await aba('Histórico');
  await page.locator('.erp-grid tbody tr', { hasText: `Motorista ${sufixo}` }).first().waitFor();
  console.log('  ✓ histórico mostra a admissão com o cargo');
  await page.screenshot({ path: join(SHOTS, 'vfun0100-historico.png'), fullPage: true });

  // 7. Desligamento (só pela aba própria): sai da lista de ativos.
  await aba('Desligamento');
  await page.fill('#dl-data', '2026-12-01');
  await page.selectOption('#dl-motivo', 'PEDIDO_DEMISSAO');
  await page.fill('#dl-obs', 'simulação');
  await page.click('button:has-text("Concluir desligamento")');
  await page.locator('.erp-feedback.success', { hasText: 'concluído' }).waitFor();
  await page.locator('.func-lista').waitFor();
  assert.equal(await page.locator('.func-lista tr', { hasText: NOME }).count(), 0);
  console.log('  ✓ desligamento inativa e tira da lista de ativos');
  await page.screenshot({ path: join(SHOTS, 'vfun0100-desligado.png'), fullPage: true });

  // 8. Desfazer: com confirmação, volta para os ativos.
  await page.getByLabel('Só ativos').uncheck().catch(async () => page.locator('label', { hasText: 'Só ativos' }).locator('input').uncheck());
  await page.locator('.func-lista tr', { hasText: NOME }).getByRole('button', { name: 'Abrir' }).click();
  await aba('Desligamento');
  assert.match(await page.locator('.erp-fieldset', { hasText: 'Concluir o desligamento' }).textContent(), /Desligado.*01\/12\/2026.*simulação/s);
  await page.click('button:has-text("Desfazer desligamento")');
  await page.getByRole('alertdialog', { name: 'Desfazer desligamento' }).getByRole('button', { name: 'Desfazer' }).click();
  await page.locator('.erp-feedback.success', { hasText: 'desfeito' }).waitFor();
  assert.match(await page.locator('.func-lista tr', { hasText: NOME }).textContent(), /Ativo/);
  console.log('  ✓ desligamento desfeito volta para os ativos');

  const graves = erros.filter((e) => !/favicon|DevTools|401|404|422/.test(e)); // 422 = o CPF inválido de propósito
  assert.deepEqual(graves, [], 'erros no console');
  console.log(`\nSimulação do cadastro de funcionário aprovada (funcionário ${codigo}).`);
} catch (e) {
  await page.screenshot({ path: join(SHOTS, 'vfun0100-falha.png'), fullPage: true }).catch(() => {});
  console.error('FALHOU:', e.message, '\nerros:', erros.slice(0, 5));
  process.exitCode = 1;
} finally {
  await browser.close();
}
