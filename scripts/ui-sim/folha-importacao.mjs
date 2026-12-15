// Folha do mês (VFUN0200): importação dos arquivos do contador pela TELA, contra
// a API de verdade. Gera um PDF com a relação de líquidos (2 pessoas + 1 que não
// existe no cadastro) e uma guia DCTFWeb com linha digitável, e uma remessa
// CNAB 240 com a 3ª pessoa. Confere o casamento, o valor e o vencimento lidos do
// código de barras, lança (arquivos guardados com a folha), abre o PDF guardado
// e cancela a folha no fim.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... [COMPETENCIA=2026-10] node scripts/ui-sim/folha-importacao.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

mkdirSync(SHOTS, { recursive: true });
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /favicon\.ico$/.test(m.location().url)) tolerados++; });
const COMP = process.env.COMPETENCIA ?? '2026-10';
const [ANO, MES] = COMP.split('-');
const sucesso = (texto) => page.locator('.erp-feedback.success', { hasText: texto }).first().waitFor();
const confirmarDialogo = (titulo, botao) => page.getByRole('alertdialog', { name: titulo }).getByRole('button', { name: botao, exact: true }).click();

// PDF de texto mínimo (Helvetica), uma página por lista de linhas, com xref certo.
function pdf(paginas) {
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  const fonte = add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
  const pagesId = objs.length + 1 + paginas.length * 2;
  const kids = [];
  for (const linhas of paginas) {
    const esc = (t) => t.replace(/[\\()]/g, (c) => `\\${c}`);
    const corpo = `BT /F1 10 Tf ${linhas.map((l, i) => `1 0 0 1 40 ${780 - i * 16} Tm (${esc(l)}) Tj`).join(' ')} ET`;
    const c = add(`<</Length ${Buffer.byteLength(corpo, 'latin1')}>>stream\n${corpo}\nendstream`);
    kids.push(add(`<</Type/Page/Parent ${pagesId} 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 ${fonte} 0 R>>>>/Contents ${c} 0 R>>`));
  }
  add(`<</Type/Pages/Kids[${kids.map((k) => `${k} 0 R`).join(' ')}]/Count ${kids.length}>>`);
  const raiz = add(`<</Type/Catalog/Pages ${pagesId} 0 R>>`);
  let out = '%PDF-1.4\n';
  const pos = [];
  objs.forEach((o, i) => { pos.push(Buffer.byteLength(out, 'latin1')); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<</Size ${objs.length + 1}/Root ${raiz} 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
const mod11 = (n) => { let s = 0; for (let i = n.length - 1, p = 2; i >= 0; i--, p = p === 9 ? 2 : p + 1) s += Number(n[i]) * p; const r = s % 11; return r < 2 ? 0 : 11 - r; };
// DV geral (4ª posição, mod 11) certo: o sistema confere o código da guia.
const BARRAS = '8586' + '00000081234' + '0385' + '2026112000000000000000000'.slice(0, 25);
const LINHA = [0, 11, 22, 33].map((i) => BARRAS.slice(i, i + 11)).map((b) => `${b}-${mod11(b)}`).join(' ');
const pos = (campos) => { const a = Array(240).fill(' '); for (const [i, v] of Object.entries(campos)) for (let k = 0; k < v.length; k++) a[Number(i) + k] = v[k]; return a.join(''); };

try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFUN0200`, { waitUntil: 'networkidle' });
  await page.getByLabel('Ano').fill(ANO);
  const folhas = page.getByRole('table', { name: 'Folhas lançadas' });
  await page.waitForTimeout(800);
  const jaLancada = folhas.locator('tr', { hasText: `${MES}/${ANO}` }).filter({ hasText: 'Lançada' });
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
  const nomes = (await liquidos.locator('tbody tr td:first-child').allTextContents()).map((t) => t.split(' · ').slice(1).join(' · ').trim());
  const curtos = nomes.filter((n) => n.length <= 30);
  assert.ok(curtos.length >= 3, `poucos funcionários: ${nomes.length}`);
  const [A, B, C] = curtos;
  const valores = liquidos.locator('tbody input[inputmode=decimal]');
  for (let i = 0; i < await valores.count(); i++) await valores.nth(i).fill('');

  const arquivoPdf = pdf([
    ['RELACAO DE LIQUIDOS - COMPETENCIA ' + `${MES}/${ANO}`, `0001 ${A.toUpperCase()} Banco 341 2.345,67`, `0002 ${B} 1.111,11`, '0099 FULANO INEXISTENTE DA SILVA 999,99', 'TOTAL GERAL 4.456,77'],
    ['Documento de Arrecadacao de Receitas Federais', 'DCTFWeb - contribuicoes previdenciarias', 'Pagar ate: 20/11/2026', LINHA],
  ]);
  const cnab = [pos({ 7: '0' }), pos({ 7: '3', 13: 'A', 43: C.toUpperCase().padEnd(30), 93: '05112026', 119: '000000000150000' }), pos({ 7: '9' })].join('\r\n');
  const seletor = page.waitForEvent('filechooser');
  await page.click('button:has-text("Importar arquivos do contador")');
  await (await seletor).setFiles([
    { name: 'liquidos-e-guias.pdf', mimeType: 'application/pdf', buffer: arquivoPdf },
    { name: 'remessa-salarios.rem', mimeType: 'text/plain', buffer: Buffer.from(cnab, 'latin1') },
  ]);
  const resumo = page.locator('.erp-feedback', { hasText: 'Lido:' });
  await resumo.waitFor();
  assert.match(await resumo.textContent(), /Lido: 3 de \d+ funcionário\(s\) com valor do arquivo e 1 guia\(s\)/);
  assert.match(await resumo.textContent(), /Não achei no cadastro: .*FULANO INEXISTENTE/);
  const linha = (nome) => liquidos.locator('tbody tr').filter({ has: page.locator('td:first-child', { hasText: nome }) }).first();
  assert.equal(await linha(A).locator('input[inputmode=decimal]').inputValue(), '2345,67');
  assert.equal(await linha(B).locator('input[inputmode=decimal]').inputValue(), '1111,11');
  assert.equal(await linha(C).locator('input[inputmode=decimal]').inputValue(), '1500,00');
  assert.equal(await linha(C).locator('input[type=date]').inputValue(), '2026-11-05');
  assert.match(await linha(A).textContent(), /do arquivo/);
  console.log('  ✓ PDF e CNAB lidos: 3 pessoas casadas pelo nome, a desconhecida listada, data da remessa usada');
  assert.equal(await page.getByLabel('Valor INSS').inputValue(), '812,34');
  assert.equal(await page.getByLabel('Vencimento INSS').inputValue(), '2026-11-20');
  await page.getByText('lida pelo código de barras').waitFor();
  assert.match(await page.locator('.erp-field', { hasText: 'Total a pagar' }).textContent(), /5\.769,12/);
  await page.locator('.erp-grafico', { hasText: 'Composição do que vai ao contas a pagar' }).waitFor();
  console.log('  ✓ guia DCTFWeb lida pela linha digitável (R$ 812,34, vence 20/11/2026); total e composição corretos');

  await page.click('button:has-text("Lançar no contas a pagar")');
  await page.getByRole('alertdialog', { name: 'Lançar a folha no contas a pagar' }).getByText(/2 arquivo\(s\) do contador/).waitFor();
  await confirmarDialogo('Lançar a folha no contas a pagar', 'Lançar');
  await sucesso('lançada: 4 título(s)');
  const titulos = page.getByRole('table', { name: 'Títulos da folha' });
  assert.match(await titulos.textContent(), /INSS \(DCTFWeb\)85860000008/);
  const visto = page.waitForResponse((r) => /\/payroll\/\d+\/files\/[0-9a-f-]+$/.test(r.url()));
  await page.getByRole('button', { name: /Líquidos · liquidos-e-guias\.pdf/ }).click();
  assert.equal((await visto).status(), 200);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Remessa CNAB · remessa-salarios\.rem/ }).waitFor();
  await page.locator('.erp-grafico', { hasText: 'Líquidos × guias' }).waitFor();
  await page.screenshot({ path: `${SHOTS}/folha-importada.png`, fullPage: true });
  console.log('  ✓ lançada com código de barras na guia e os 2 arquivos guardados (PDF abre)');

  await page.click('button:has-text("Cancelar folha")');
  await confirmarDialogo('Cancelar folha', 'Cancelar folha');
  await sucesso('Folha cancelada');
  await page.locator('.erp-grafico', { hasText: 'Custo da folha por mês' }).waitFor({ state: 'attached' }).catch(() => {});
  console.log('  ✓ folha cancelada (limpeza)');

  const reais = erros.filter((e) => !(/status of 404/.test(e) && tolerados-- > 0));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK importação da folha');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/folha-importacao-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
