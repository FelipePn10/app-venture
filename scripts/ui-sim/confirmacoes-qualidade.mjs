// QA-094 e QA-090: baixar instrumento (VINS0600) pede confirmação; "Voltar"
// não baixa; confirmado, o instrumento sai da lista padrão e o banco grava a
// baixa. Cria e apaga o instrumento pelo banco (DB_URL).
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... DB_URL=... node scripts/ui-sim/confirmacoes-qualidade.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

const DB = process.env.DB_URL;
assert.ok(DB, 'DB_URL é obrigatório');
const sql = (q) => execFileSync('psql', [DB, '-v', 'ON_ERROR_STOP=1', '-Atqc', q], { encoding: 'utf8' }).trim();
const COD = `PQ-CONF-${Date.now() % 100000}`;
const id = sql(`INSERT INTO quality_instruments (enterprise_id, codigo, descricao, grupo, frequencia_dias) VALUES (1, '${COD}', 'Paquímetro da simulação', 'PAQUIMETRO', 365) RETURNING id`);

const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
const dialogo = page.locator('[role="alertdialog"]');
try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VINS0600`, { waitUntil: 'domcontentloaded' });
  await page.locator('.erp-grid tbody tr', { hasText: COD }).getByRole('button', { name: 'Abrir' }).click();
  await page.fill('input[placeholder^="motivo da baixa"]', 'quebrado na simulação');
  await page.getByRole('button', { name: 'Baixar', exact: true }).click();
  await dialogo.waitFor();
  assert.match(await dialogo.textContent(), new RegExp(COD));
  await dialogo.getByRole('button', { name: 'Voltar' }).click();
  await dialogo.waitFor({ state: 'detached' });
  assert.equal(sql(`SELECT status FROM quality_instruments WHERE id = ${id}`), 'ATIVO', '"Voltar" baixou o instrumento');
  console.log('  ✓ baixar pede confirmação; "Voltar" não baixa');

  await page.getByRole('button', { name: 'Baixar', exact: true }).click();
  await dialogo.getByRole('button', { name: 'Baixar' }).click();
  await page.locator('.erp-feedback.success').first().waitFor();
  assert.equal(sql(`SELECT status || '|' || motivo_status FROM quality_instruments WHERE id = ${id}`), 'BAIXADO|quebrado na simulação');
  await page.getByRole('button', { name: 'Consultar' }).click();
  await page.locator('.erp-grid tbody tr', { hasText: COD }).waitFor({ state: 'detached' });
  await page.screenshot({ path: `${SHOTS}/instrumento-baixado.png`, fullPage: true });
  console.log('  ✓ confirmado, o instrumento é baixado (com o motivo) e sai da lista padrão');
  assert.deepEqual(erros.filter((e) => !/favicon|404/.test(e)), [], 'erros no console');
  console.log('OK confirmação e baixa do instrumento');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/confirmacoes-qualidade-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  sql(`DELETE FROM quality_instruments WHERE id = ${id}`);
}
