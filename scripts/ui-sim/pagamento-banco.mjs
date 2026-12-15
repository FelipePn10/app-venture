// Fase 2b: pagamento pelo banco (VFIN0610 › Pagamentos). Lança e aprova uma
// folha de um mês livre de 2025 (pela API), gera a remessa CNAB 240 na tela,
// confere o arquivo baixado, devolve um retorno do "banco" com um pagamento
// rejeitado e confere a baixa no contas a pagar e o título rejeitado de volta.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... [API_URL=http://localhost:5131] node scripts/ui-sim/pagamento-banco.mjs
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { abrir, entrar, APP, SHOTS, EMAIL, PASSWORD, guardar } from './nav.mjs';

const API = process.env.API_URL ?? 'http://localhost:5131';
const login = await (await fetch(`${API}/users/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) })).json();
const api = async (metodo, caminho, corpo) => {
  const r = await fetch(`${API}${caminho}`, { method: metodo, headers: { 'content-type': 'application/json', authorization: `Bearer ${login.token}` }, body: corpo ? JSON.stringify(corpo) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${t}`);
  const j = t ? JSON.parse(t) : null;
  return j && typeof j === 'object' && 'data' in j ? j.data : j;
};

// Guia de arrecadação válida (DV geral mod 11) com o valor no código.
const mod11 = (n) => { let s = 0; for (let i = n.length - 1, p = 2; i >= 0; i--, p = p === 9 ? 2 : p + 1) s += Number(n[i]) * p; const r = s % 11; return r < 2 ? 0 : r === 10 ? 1 : 11 - r; };
const guia = (centavos) => {
  const sem = '858' + String(centavos).padStart(11, '0') + '0179' + '2025'.padEnd(25, '0');
  const cb = sem.slice(0, 3) + mod11(sem) + sem.slice(3);
  return [0, 11, 22, 33].map((i) => cb.slice(i, i + 11) + '0').join('');
};

// Mês livre de 2025, 2024 ou 2023 (cada execução usa um, porque a folha paga não se cancela).
const ANOS = [2025, 2024, 2023];
const lancadas = new Set();
for (const ano of ANOS) for (const f of await api('GET', `/api/employee-rh/payroll/?year=${ano}`)) if (f.status === 'LANCADA') lancadas.add(f.competence.slice(0, 7));
const COMP = ANOS.flatMap((ano) => Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`)).find((c) => !lancadas.has(c));
assert.ok(COMP, 'os meses de 2023 a 2025 já têm folha: limpe o banco de teste');
const MES = `${COMP.slice(5)}/${COMP.slice(0, 4)}`;
const sug = await api('GET', `/api/employee-rh/payroll/suggestion?competence=${COMP}`);
const pessoas = sug.people.filter((p) => p.has_bank_data && p.cpf).slice(0, 3);
assert.equal(pessoas.length, 3, 'o demo precisa de 3 funcionários com CPF e conta');
const folha = await api('POST', '/api/employee-rh/payroll/', {
  competence: COMP, lines: [
    ...pessoas.map((p, i) => ({ kind: 'LIQUIDO', employee_id: p.employee_id, amount: `${1000 + i}.10` })),
    { kind: 'FGTS', amount: '250.00', barcode: guia(25000) },
  ],
});
for (const l of folha.lines) await api('POST', `/api/financial/contas-pagar/${l.conta_pagar_id}/approve`, {});
console.log(`  ✓ folha ${MES} lançada e aprovada pela API: ${pessoas.map((p) => p.employee_code).join(', ')} + FGTS com código de barras`);

const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /favicon\.ico$/.test(m.location().url)) tolerados++; });
const sucesso = (txt) => page.locator('.erp-feedback.success', { hasText: txt }).first().waitFor();
const confirmarDialogo = (titulo, botao) => page.getByRole('alertdialog', { name: titulo }).getByRole('button', { name: botao, exact: true }).click();

try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFIN0610`, { waitUntil: 'domcontentloaded' });
  await page.locator('.erp-tab', { hasText: /^Pagamentos$/ }).click();
  await page.locator('.erp-lookup-control').first().click();
  await page.locator('.erp-lookup-panel .erp-lookup-item', { hasText: 'Itaú' }).first().click();
  const tabela = page.getByRole('table', { name: 'Títulos a pagar pelo banco' });
  const daFolha = tabela.locator('tbody tr', { hasText: new RegExp(`(FOLHA|FGTS) ${MES.replace('/', '\\/')}`) });
  await daFolha.first().waitFor();
  assert.equal(await daFolha.count(), 4, 'os 4 títulos da folha não aparecem');
  // "Até": um vencimento antes de tudo esvazia a lista; longe, os 4 voltam.
  await page.fill('#pg-ate', '2000-01-01'); await page.locator('#pg-ate').blur();
  await daFolha.first().waitFor({ state: 'detached' });
  await page.fill('#pg-ate', '2099-12-31'); await page.locator('#pg-ate').blur();
  await daFolha.first().waitFor();
  assert.equal(await daFolha.count(), 4);
  // "Marcar todos os pagáveis" marca só os que têm meio de pagamento.
  const todosPg = page.getByLabel('Marcar todos os pagáveis');
  await todosPg.check();
  const habilitados = await tabela.locator('tbody input[type=checkbox]:not([disabled])').count();
  assert.equal(await tabela.locator('tbody input[type=checkbox]:checked').count(), habilitados);
  await todosPg.uncheck();
  assert.equal(await tabela.locator('tbody input[type=checkbox]:checked').count(), 0);
  // DV da agência e data do pagamento vão para o arquivo.
  const amanha = new Date(Date.now() + 86400000);
  const isoAmanha = `${amanha.getFullYear()}-${String(amanha.getMonth() + 1).padStart(2, '0')}-${String(amanha.getDate()).padStart(2, '0')}`;
  await page.fill('#pg-agdv', '3');
  await page.fill('#pg-data', isoAmanha);
  console.log('  ✓ "até" filtra pelo vencimento; "marcar todos" marca só os pagáveis');
  for (const linha of await daFolha.all()) {
    assert.match(await linha.textContent(), /Pronto/, `título sem meio de pagamento: ${await linha.textContent()}`);
    await linha.locator('input[type="checkbox"]').check();
  }
  assert.match(await daFolha.filter({ hasText: 'FGTS' }).textContent(), /Guia \/ tributo/);
  await page.screenshot({ path: `${SHOTS}/pagamento-titulos.png`, fullPage: true });
  const baixa = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Gerar remessa de pagamento' }).click();
  await confirmarDialogo('Gerar remessa de pagamento', 'Gerar');
  const arquivo = await baixa;
  await guardar(arquivo, 'remessa-pagamento-' + arquivo.suggestedFilename());
  await sucesso('Envie o arquivo ao banco');
  const rem = (await readFile(await arquivo.path(), 'utf8')).split('\r\n').filter(Boolean);
  assert.ok(rem.every((l) => l.length === 240), 'linha fora das 240 posições');
  const segA = rem.filter((l) => l[7] === '3' && l[13] === 'A'), segO = rem.filter((l) => l[7] === '3' && l[13] === 'O');
  assert.equal(segA.length, 3); assert.equal(segO.length, 1);
  const ddmm = isoAmanha.slice(8, 10) + isoAmanha.slice(5, 7) + isoAmanha.slice(0, 4);
  assert.ok([...segA, ...segO].every((l) => l.includes(ddmm)), `data do pagamento ${ddmm} fora do arquivo`);
  assert.equal(rem[0][57], '3', 'DV da agência no header');
  assert.equal(await daFolha.count(), 0, 'títulos da remessa continuam na lista');
  console.log(`  ✓ remessa gerada e baixada (${arquivo.suggestedFilename()}): ${rem.length} linhas, 3 créditos (A) e a guia (O)`);

  // O "banco" devolve: 2 créditos pagos, 1 rejeitado (conta inválida), a guia paga.
  const hoje = new Date(); const ddmmaaaa = `${String(hoje.getDate()).padStart(2, '0')}${String(hoje.getMonth() + 1).padStart(2, '0')}${hoje.getFullYear()}`;
  let nA = 0;
  const ret = rem.map((l) => {
    if (l[7] !== '3') return l;
    if (l[13] === 'A') { nA++; return nA === 2 ? l.slice(0, 230) + 'AN'.padEnd(10) : l.slice(0, 154) + ddmmaaaa + l.slice(119, 134) + l.slice(177, 230) + '00'.padEnd(10); }
    if (l[13] === 'O') return l.slice(0, 230) + '00'.padEnd(10);
    return l;
  });
  const rejeitado = segA[1].slice(43, 73).trim();
  const caminho = join(SHOTS, `retorno-${COMP}.ret`);
  await writeFile(caminho, ret.join('\r\n') + '\r\n');
  await page.setInputFiles('#pg-retorno', caminho);
  await sucesso('Retorno processado: 3 pago(s) baixado(s), 0 agendado(s), 1 rejeitado(s)');
  await page.getByLabel('Resultado do retorno').getByText(/conta\/DV do favorecido inválido/).waitFor();
  const linhaRem = page.getByRole('table', { name: 'Remessas de pagamento' }).locator('tbody tr').first();
  assert.match(await linhaRem.textContent(), /4\s*3\s*1/, `remessa: ${await linhaRem.textContent()}`);
  await linhaRem.getByRole('button', { name: 'Ver' }).click();
  const itens = page.locator('table[aria-label^="Itens da remessa"]');
  await itens.locator('tr', { hasText: 'Rejeitado' }).filter({ hasText: 'AN conta/DV do favorecido inválido' }).waitFor();
  assert.equal(await itens.locator('.erp-badge', { hasText: 'Pago' }).count(), 3);
  await page.screenshot({ path: `${SHOTS}/pagamento-retorno.png`, fullPage: true });

  // No contas a pagar: pagos baixados; o rejeitado volta para a lista para pagar de novo.
  const ultima = (await api('GET', `/api/financial/pagamentos-banco/remessas?year=${hoje.getFullYear()}`))[0];
  const situacao = new Map((await api('GET', `/api/financial/pagamentos-banco/remessas/${ultima.id}`)).lines.map((i) => [i.conta_pagar_id, i.status]));
  for (const l of folha.lines) {
    const cp = await api('GET', `/api/financial/contas-pagar/${l.conta_pagar_id}`);
    assert.equal(String(cp.status).toUpperCase() === 'PAGO', situacao.get(l.conta_pagar_id) === 'PAGO', `${l.kind} ${l.conta_pagar_id}: título ${cp.status}, item ${situacao.get(l.conta_pagar_id)}`);
  }
  await daFolha.first().waitFor();
  assert.equal(await daFolha.count(), 1, 'o rejeitado não voltou para pagar');
  console.log(`  ✓ retorno: 3 baixados no contas a pagar com a data do banco; ${rejeitado} rejeitado (conta inválida) volta para a lista`);

  // Reprocessar o mesmo retorno não paga de novo.
  await page.setInputFiles('#pg-retorno', caminho);
  await sucesso('Retorno processado: 0 pago(s) baixado(s)');
  await page.getByLabel('Resultado do retorno').getByText(/Já baixados antes/).waitFor();
  console.log('  ✓ o mesmo retorno de novo: nada pago duas vezes');

  const reais = erros.filter((e) => !(/status of 404/.test(e) && tolerados-- > 0));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK pagamento pelo banco');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/pagamento-falha.png`, fullPage: true }).catch(() => {});
  console.error('FAIL', e); process.exitCode = 1;
} finally { await browser.close(); }
