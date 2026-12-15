// Folha do mês (VFUN0200) com o pacote "real" do contador gerado por
// scripts/gerar-folha-exemplo.mjs: holerites (um por página + resumo), DARF da
// DCTFWeb, guia do FGTS Digital e a remessa CNAB 240. Confere pessoa a pessoa o
// líquido e a data da remessa, as duas guias e o total; lança e cancela no fim.
//
// Pré-requisito: os funcionários 1001..1010 com os dados de pessoas.json
// (CPF em 6 deles; os outros 4 casam pelo nome).
// Uso: APP_URL=... EMAIL=... PASSWORD=... node scripts/ui-sim/folha-pacote-contador.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrir, entrar, APP, SHOTS, guardar } from './nav.mjs';

const PASTA = mkdtempSync(join(tmpdir(), 'folha-'));
const COMP = process.env.COMP ?? '2026-11'; // AAAA-MM
const [CANO, CMES] = COMP.split('-');
const MES_BR = `${CMES}/${CANO}`;
const iso = (br) => br.split('/').reverse().join('-');
execFileSync('node', ['scripts/gerar-folha-exemplo.mjs', PASTA, COMP]);
const pessoas = JSON.parse(readFileSync(join(PASTA, 'pessoas.json'), 'utf8'));
const conf = readFileSync(join(PASTA, 'CONFERENCIA.txt'), 'utf8');
const virgula = (v) => v.toFixed(2).replace('.', ',');
const total = conf.match(/Total a pagar:\s+R\$ ([\d.,]+)/)[1];

const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /favicon\.ico$/.test(m.location().url)) tolerados++; });
const sucesso = (t) => page.locator('.erp-feedback.success', { hasText: t }).first().waitFor();
const confirmarDialogo = (titulo, botao) => page.getByRole('alertdialog', { name: titulo }).getByRole('button', { name: botao, exact: true }).click();
try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFUN0200`, { waitUntil: 'networkidle' });
  await page.getByLabel('Ano').fill(CANO);
  await page.waitForTimeout(800);
  const ja = page.getByRole('table', { name: 'Folhas lançadas' }).locator('tr', { hasText: MES_BR }).filter({ hasText: 'Lançada' });
  if (await ja.count()) throw new Error(`já existe folha ${MES_BR} lançada: cancele antes de rodar`);

  await page.click('button:has-text("+ Lançar folha")');
  await page.fill('#fl-comp', COMP);
  await page.click('button:has-text("Carregar funcionários")');
  const liquidos = page.getByRole('table', { name: 'Líquidos da folha' });
  await liquidos.locator('tbody tr').first().waitFor();
  const seletor = page.waitForEvent('filechooser');
  await page.click('button:has-text("Importar arquivos do contador")');
  await (await seletor).setFiles(readdirSync(PASTA).filter((f) => /\.(pdf|rem)$/.test(f)).map((f) => join(PASTA, f)));
  const resumo = page.locator('.erp-feedback', { hasText: 'Lido:' });
  await resumo.waitFor();
  const txt = await resumo.textContent();
  console.log('    ' + txt.replace(/\s+/g, ' ').slice(0, 600));
  assert.match(txt, /Lido: 10 de \d+ funcionário\(s\) com valor do arquivo e 2 guia\(s\)/, txt);
  assert.match(txt, /não estão nos arquivos: ficam sem valor e fora da folha/, txt);
  assert.match(txt, /Holerites separados: 10 /, txt);
  assert.equal(txt.match(/LUCAS PRADO RIBEIRO/g)?.length, 1, `Lucas uma vez só: ${txt}`);
  assert.match(txt, /Não achei no cadastro: LUCAS PRADO RIBEIRO \(1\.809,31\)/, txt);
  assert.doesNotMatch(txt, /Dúvida|diferentes|traz/i, `não deveria haver divergência entre holerite e remessa: ${txt}`);
  for (const p of pessoas) {
    const linha = liquidos.locator('tbody tr').filter({ has: page.locator('td:first-child', { hasText: new RegExp(`^\\s*${p.code} ·`) }) }).first();
    assert.equal(await linha.locator('input[inputmode=decimal]').inputValue(), virgula(p.liquido), `${p.nome}`);
    assert.equal(await linha.locator('input[type=date]').inputValue(), iso(conf.match(new RegExp(`^${p.code} .* (\\d\\d/\\d\\d/\\d{4})$`, 'm'))[1]), `${p.nome}: data da remessa`);
  }
  const primeiros = await liquidos.locator('tbody tr td:first-child').evaluateAll((tds) => tds.slice(0, 10).map((t) => t.textContent.trim().split(' ')[0]));
  assert.deepEqual(primeiros.map(Number).sort(), pessoas.map((p) => p.code).sort(), 'os importados vêm primeiro');
  console.log('  ✓ 10 holerites casados (6 pelo CPF, 4 pelo nome), mesmo valor da remessa, pagos na data da remessa; Lucas fora do cadastro listado');
  const inss = conf.match(/INSS .*R\$ ([\d.,]+)/)[1].replace(/\./g, ''), fgts = conf.match(/FGTS \(FGTS Digital\):\s+R\$ ([\d.,]+)/)[1].replace(/\./g, '');
  assert.equal(await page.getByLabel('Valor INSS').inputValue(), inss);
  assert.equal(await page.getByLabel('Vencimento INSS').inputValue(), iso(conf.match(/INSS .* vence (\d\d\/\d\d\/\d{4})/)[1]));
  assert.equal(await page.getByLabel('Valor FGTS').inputValue(), fgts);
  assert.equal(await page.getByLabel('Vencimento FGTS').inputValue(), iso(conf.match(/FGTS .* vence (\d\d\/\d\d\/\d{4})/)[1]));
  assert.match(await page.locator('.erp-field', { hasText: 'Total a pagar' }).textContent(), new RegExp(total.replace(/\./g, '\\.')));
  await page.screenshot({ path: `${SHOTS}/folha-pacote-conferencia.png`, fullPage: true });
  console.log(`  ✓ DARF DCTFWeb (R$ ${inss}) pela linha digitável e FGTS Digital (R$ ${fgts}) pelo total; total ${total}`);

  // Férias pagas nesta folha baixam a provisão (exige as contas de férias e 13º; a sim provisao-ferias-13 as liga).
  await page.fill('#fl-ferias', '1.234,56');
  await page.fill('#fl-13', '987,65');
  await page.fill('#fl-obs', `pacote do contador ${MES_BR}`);
  await page.click('button:has-text("Lançar no contas a pagar")');
  await page.getByRole('alertdialog', { name: 'Lançar a folha no contas a pagar' }).getByText(/4 arquivo\(s\) do contador/).waitFor();
  await confirmarDialogo('Lançar a folha no contas a pagar', 'Lançar');
  await sucesso('lançada: 12 título(s)');
  console.log('  ✓ lançada: 12 títulos (10 líquidos + 2 guias) e os 4 arquivos guardados');
  await page.getByText(/Desta folha, férias R\$\s1\.234,56 e 13º R\$\s987,65 baixaram a provisão/).waitFor();
  await page.getByLabel('Observação da folha').filter({ hasText: `pacote do contador ${MES_BR}` }).waitFor();
  console.log('  ✓ férias (R$ 1.234,56) e 13º (R$ 987,65) pagos baixados da provisão; observação gravada e mostrada');
  // Encargos: a folha lançada passa a ser a base do custo da mão de obra.
  await page.locator('button.erp-btn', { hasText: /^Fechar$/ }).click();
  const enc = page.locator('.erp-fieldset', { has: page.locator('.erp-fieldset-head', { hasText: 'Encargos sobre a folha' }) });
  await enc.getByText(/apurado de 1 folha\(s\) lançada\(s\) \+ provisão de férias e 13º/).waitFor();
  const pctFolha = await enc.getByLabel('Encargos em uso').textContent();
  assert.notEqual(pctFolha, '63,39%', 'os encargos continuaram no padrão do regime');
  console.log(`  ✓ encargos passaram a vir da folha lançada: ${pctFolha}`);
  await page.getByRole('table', { name: 'Folhas lançadas' }).locator('tr', { hasText: MES_BR }).filter({ hasText: 'Lançada' }).getByRole('button', { name: 'Abrir' }).click();
  await page.click('button:has-text("Cancelar folha")');
  await confirmarDialogo('Cancelar folha', 'Cancelar folha');
  await sucesso('Folha cancelada');
  console.log(`  ✓ cancelada (a competência ${MES_BR} fica livre para o teste manual)`);

  // Holerite por pessoa: na ficha, aba Dados pessoais, só as páginas da pessoa.
  const alguem = pessoas[0];
  await page.goto(`${APP}/#/screen/VFUN0100`, { waitUntil: 'domcontentloaded' });
  await page.locator('.func-lista').waitFor();
  await page.getByLabel('Pesquisar funcionário').fill(String(alguem.code));
  await page.locator('.func-lista tr', { hasText: new RegExp(`^\\s*${alguem.code}(?!\\d)`) }).getByRole('button', { name: 'Abrir' }).click();
  await page.locator('.erp-tab', { hasText: 'Dados pessoais (RH)' }).click();
  const hol = page.getByRole('table', { name: 'Holerites' }).locator('tr', { hasText: MES_BR }).first();
  await hol.getByText('cancelada').waitFor();
  const [dl] = await Promise.all([page.waitForEvent('download'), hol.getByRole('button', { name: 'Baixar PDF' }).click()]);
  await guardar(dl);
  const pdf = readFileSync(await dl.path());
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.equal(dl.suggestedFilename(), `holerite-${alguem.code}-${COMP}.pdf`);
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(pdf) }).promise;
  const paginas = doc.numPages;
  const texto = (await (await doc.getPage(1)).getTextContent()).items.map((i) => i.str).join(' ');
  assert.ok(texto.toUpperCase().includes(alguem.nome.split(' ')[0].toUpperCase()), `o holerite não é de ${alguem.nome}: ${texto.slice(0, 200)}`);
  assert.equal(paginas, 1, `o holerite de ${alguem.nome} deveria ter 1 página, tem ${paginas}`);
  console.log(`  ✓ holerite de ${alguem.nome} na ficha: 1 página separada do PDF do contador`);
  const reais = erros.filter((e) => !(/status of 404/.test(e) && tolerados-- > 0));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK pacote do contador');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/folha-pacote-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
