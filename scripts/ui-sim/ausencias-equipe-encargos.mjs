// Fase 1 (custo + capacidade): férias e ASO na ficha (VFUN0100), a equipe do
// centro de trabalho mostrando quem está fora e quantas máquinas contam
// (VMAQ0200) e o painel de encargos na folha (VFUN0200). Desfaz tudo no fim.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... [CODIGO=1001 PESSOA="Carlos Henrique Souza"] [POSTO="Dobradeira CNC"] node scripts/ui-sim/ausencias-equipe-encargos.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

const PESSOA = process.env.PESSOA ?? 'Carlos Henrique Souza';
const CODIGO = process.env.CODIGO ?? '1001'; // o demo tem homônimos
const POSTO = process.env.POSTO ?? 'Dobradeira CNC';
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /409|422|favicon|404/.test(m.text())) tolerados++; }); // 409 da sobreposição e 422 do ASO sem restrição: esperados
const aba = (nome) => page.locator('.erp-tab', { hasText: new RegExp(`^${nome}$`) }).first().click();
const sucesso = (txt) => page.locator('.erp-feedback.success', { hasText: txt }).first().waitFor();
const bloco = (titulo) => page.locator('.erp-fieldset', { has: page.locator('.erp-fieldset-head', { hasText: titulo }) });
const pdf = { name: 'atestado.pdf', mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF') };

const abrirFicha = async () => {
  await page.goto(`${APP}/#/screen/VFUN0100`, { waitUntil: 'domcontentloaded' });
  await page.locator('.func-lista').waitFor();
  await page.locator('.func-lista tr', { hasText: new RegExp(`^\\s*${CODIGO}(?!\\d)`) }).getByRole('button', { name: 'Abrir' }).click();
  await aba('Ausências e ASO');
  await bloco('Ausências').waitFor();
};

// Férias saem do período aquisitivo (migração 551): sem admissão a pessoa não tem período.
// Com DB_URL, a simulação dá uma admissão provisória e devolve a original no fim.
const psql = (q) => execFileSync('psql', [process.env.DB_URL, '-v', 'ON_ERROR_STOP=1', '-Atqc', q], { encoding: 'utf8' }).trim();
const admissaoOriginal = process.env.DB_URL ? psql(`SELECT COALESCE(admission_date::text, '') FROM employees WHERE enterprise_id = 1 AND code = ${CODIGO}`) : null;
if (process.env.DB_URL && !admissaoOriginal) psql(`UPDATE employees SET admission_date = DATE '2025-01-01' WHERE enterprise_id = 1 AND code = ${CODIGO}`);

try {
  await entrar(page);
  await abrirFicha();

  // Férias com o aviso anexado; atestado por cima é recusado.
  await page.selectOption('#aus-tipo', 'FERIAS');
  await page.fill('#aus-ini', '2027-03-01');
  await page.fill('#aus-fim', '2027-03-30');
  await page.setInputFiles('#aus-arq', pdf);
  await bloco('Ausências').getByRole('button', { name: 'Lançar' }).click();
  await sucesso('Ausência lançada');
  const linha = bloco('Ausências').locator('tbody tr', { hasText: '01/03/2027' });
  assert.match(await linha.textContent(), /Férias.*30/);
  assert.equal(await linha.getByRole('button', { name: 'Ver' }).count(), 1, 'o aviso anexado não aparece');
  await page.selectOption('#aus-tipo', 'ATESTADO');
  await page.fill('#aus-ini', '2027-03-30');
  await page.fill('#aus-fim', '2027-04-02');
  await bloco('Ausências').getByRole('button', { name: 'Lançar' }).click();
  await page.locator('.erp-feedback.error', { hasText: 'cruza' }).waitFor();
  console.log('  ✓ férias lançadas com arquivo; atestado sobreposto recusado');

  // ASO vencendo em 30 dias.
  await page.selectOption('#aso-tipo', 'PERIODICO');
  await page.fill('#aso-data', '2025-12-30');
  await page.fill('#aso-validade', '2026-12-30');
  await page.selectOption('#aso-resultado', 'APTO_RESTRICAO');
  await bloco('ASO').getByRole('button', { name: 'Registrar' }).click();
  await page.locator('.erp-feedback.error', { hasText: 'restrições' }).waitFor();
  await page.fill('#aso-restricoes', 'Sem trabalho em altura');
  await page.fill('#aso-medico', 'Dra. Ana Lima');
  await bloco('ASO').getByRole('button', { name: 'Registrar' }).click();
  await sucesso('ASO registrado');
  await bloco('ASO').locator('tbody tr', { hasText: 'Vence em até 30 dias' }).waitFor();
  console.log('  ✓ ASO apto com restrição registrado; situação "vence em até 30 dias"');

  // Equipe do posto: a pessoa de férias tira a máquina da capacidade.
  await page.goto(`${APP}/#/screen/VMAQ0200`, { waitUntil: 'domcontentloaded' });
  await page.locator('.erp-tab', { hasText: 'Centros de trabalho' }).first().click();
  await page.locator('tr', { hasText: POSTO }).getByRole('button', { name: 'Abrir' }).click();
  const eq = bloco('Equipe do posto');
  await eq.waitFor();
  await eq.locator('.erp-lookup-control').first().click();
  await page.locator('.erp-lookup-panel input').fill(CODIGO);
  await page.locator('.erp-lookup-panel .erp-lookup-item', { hasText: PESSOA }).first().click();
  await page.fill('#eq-por', '1');
  await eq.getByRole('button', { name: 'Gravar equipe' }).click();
  await sucesso('Equipe gravada');
  await page.fill('#eq-dia', '2027-03-10');
  await eq.locator('tbody tr', { hasText: `${CODIGO} · ${PESSOA}` }).locator('.erp-badge', { hasText: 'Férias' }).waitFor();
  await eq.locator('.erp-hint', { hasText: /0 operador\(es\) presente\(s\) → 0 de \d+ máquina/ }).waitFor();
  await page.fill('#eq-dia', '2027-04-05');
  await eq.locator('tbody tr', { hasText: `${CODIGO} · ${PESSOA}` }).locator('.erp-badge', { hasText: 'Presente' }).waitFor();
  await page.screenshot({ path: `${SHOTS}/equipe-posto.png`, fullPage: true });
  await eq.getByRole('button', { name: 'Retirar equipe' }).click();
  await sucesso('Equipe retirada');
  console.log('  ✓ equipe do posto: de férias em 10/03 a máquina não conta; presente em 05/04; equipe retirada');

  // Encargos na folha do mês.
  await page.goto(`${APP}/#/screen/VFUN0200`, { waitUntil: 'domcontentloaded' });
  const enc = bloco('Encargos sobre a folha');
  const valor = await enc.getByLabel('Encargos em uso').textContent();
  assert.match(valor, /^\d+,\d{2}%$/);
  await page.fill('#enc-manual', '55');
  await enc.getByRole('button', { name: 'Gravar' }).click();
  await sucesso('55,00%, ajustado pelo RH');
  await page.fill('#enc-manual', '');
  await enc.getByRole('button', { name: 'Gravar' }).click();
  await sucesso(valor);
  console.log(`  ✓ encargos em uso ${valor}; ajuste do RH grava e volta ao apurado`);

  // O regime vem do Cadastro de Empresa (o mesmo da nota fiscal), não se escolhe aqui.
  assert.equal(await enc.locator('select').count(), 0, 'o regime não pode ser escolhido no painel');
  await enc.getByRole('button', { name: 'Ver no cadastro' }).waitFor();
  if (process.env.DB_URL) {
    const sql = (q) => execFileSync('psql', [process.env.DB_URL, '-Atc', q], { encoding: 'utf8' }).trim();
    // A empresa do demo tem movimento: o regime está travado (migração 548). A simulação troca como o suporte faz,
    // autorizando na transação — e confere que, sem autorização, o banco recusa.
    const trocar = (cod) => execFileSync('psql', [process.env.DB_URL, '-Atq', '-c', 'BEGIN', '-c', "SET LOCAL erp.troca_de_regime = 'autorizada'",
      '-c', `UPDATE fiscal_configs SET regime_tributario = '${cod}' WHERE enterprise_id = 1`, '-c', 'COMMIT'], { encoding: 'utf8' });
    assert.throws(() => execFileSync('psql', [process.env.DB_URL, '-v', 'ON_ERROR_STOP=1', '-Atc', "UPDATE fiscal_configs SET regime_tributario = '1' WHERE enterprise_id = 1"], { stdio: 'pipe' }),
      /não pode ser alterado/, 'o banco deveria recusar a troca do regime com movimento');
    const original = sql('SELECT regime_tributario FROM fiscal_configs WHERE enterprise_id = 1');
    try {
      for (const [cod, rotulo] of [['1', 'Simples Nacional'], ['lucro_presumido', 'Lucro Presumido'], ['3', 'Lucro Real']]) {
        trocar(cod);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await enc.getByLabel('Regime tributário').filter({ hasText: rotulo }).waitFor();
      }
    } finally {
      trocar(original);
    }
    console.log('  ✓ regime travado com movimento (banco recusa); trocado como o suporte, a folha segue o cadastro (Simples, Presumido e Real)');
  }

  // Limpeza: apaga as férias e o ASO de teste.
  await abrirFicha();
  for (const [b, txt] of [['ASO', '30/12/2025'], ['Ausências', '01/03/2027']]) {
    await bloco(b).locator('tbody tr', { hasText: txt }).getByRole('button', { name: /^Excluir/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Excluir', exact: true }).click();
    await page.locator('.erp-feedback.success', { hasText: 'excluído' }).first().waitFor();
    await bloco(b).locator('tbody tr', { hasText: txt }).waitFor({ state: 'detached' });
  }
  console.log('  ✓ dados de teste apagados');
  const reais = erros.filter((e) => !(/status of (409|422|404)/.test(e) && tolerados-- > 0));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK ausências, ASO, equipe do posto e encargos');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/ausencias-equipe-encargos-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  if (process.env.DB_URL && !admissaoOriginal) psql(`UPDATE employees SET admission_date = NULL WHERE enterprise_id = 1 AND code = ${CODIGO}`);
}
