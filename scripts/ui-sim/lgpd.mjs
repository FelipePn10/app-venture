// Fase 4: LGPD. Cria (pela API) um ex-funcionário desligado há mais de 5 anos,
// abre os dados pessoais dele na ficha (a leitura fica registrada), confere os
// acessos e a guarda na aba LGPD, baixa o relatório do titular e anonimiza.
// Confere também a trava do servidor por tela: o usuário restrito só ao ponto
// não lê a folha nem os dados pessoais (o acesso dele é restaurado no fim).
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... USER_EMAIL=... USER_PASSWORD=... [API_URL=http://localhost:5131] node scripts/ui-sim/lgpd.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { abrir, entrar, APP, SHOTS, EMAIL, PASSWORD, guardar } from './nav.mjs';

const API = process.env.API_URL ?? 'http://localhost:5131';
const USER_EMAIL = process.env.USER_EMAIL ?? 'usuario.sim@panossoerp.demo';
const USER_PASSWORD = process.env.USER_PASSWORD ?? 'Func#2026';
const entrarNaApi = async (email, senha) => (await (await fetch(`${API}/users/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: senha }) })).json()).token;
const chamar = (token) => async (metodo, caminho, corpo) => {
  const r = await fetch(`${API}${caminho}`, { method: metodo, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: corpo ? JSON.stringify(corpo) : undefined });
  const t = await r.text();
  let j = null;
  try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  return { status: r.status, body: j && typeof j === 'object' && 'data' in j ? j.data : j };
};
const admin = chamar(await entrarNaApi(EMAIL, PASSWORD));
const ok = async (p) => { const r = await p; if (r.status >= 300) throw new Error(`${r.status} ${JSON.stringify(r.body)}`); return r.body; };

// CPF válido e novo
const dv = (b) => { let s = 0; for (let i = 0; i < b.length; i++) s += Number(b[i]) * (b.length + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
const base = String(100000000 + (Date.now() % 800000000)).slice(0, 9);
const CPF = base + dv(base) + dv(base + dv(base));
const ex = await ok(admin('POST', '/api/employee/create', { name: `EX LGPD ${Date.now() % 100000}`, contract_type: 'CLT', admission_date: '2014-03-03', termination_date: '2020-02-28', termination_reason: 'PEDIDO_DEMISSAO', situation: 'INACTIVE' }));
await ok(admin('PUT', `/api/employee-rh/${ex.code}/personal`, { cpf: CPF, mother_name: 'MAE DO TITULAR', personal_phone: '11988887777', salary: '3200.00', salary_type: 'MENSAL' }));
console.log(`  ✓ ex-funcionário ${ex.code} (desligado em 28/02/2020) com CPF e dados pessoais, pela API`);

const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /favicon\.ico$/.test(m.location().url)) tolerados++; });
try {
  await entrar(page);
  const abrirFicha = async (codigo, ativo) => {
    await page.goto(`${APP}/#/screen/VFUN0100`, { waitUntil: 'domcontentloaded' });
    await page.locator('.func-lista').waitFor();
    if (!ativo) await page.getByLabel('Só ativos').uncheck();
    await page.getByLabel('Pesquisar funcionário').fill(String(codigo));
    await page.locator('.func-lista tr', { hasText: new RegExp(`^\\s*${codigo}(?!\\d)`) }).getByRole('button', { name: 'Abrir' }).click();
  };
  await abrirFicha(ex.code, false);
  await page.locator('.erp-tab', { hasText: 'Dados pessoais (RH)' }).click();
  await page.locator(`input[value="${CPF}"], input[value="${CPF.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')}"]`).first().waitFor();

  await page.locator('.erp-tab', { hasText: 'LGPD' }).click();
  const guarda = page.getByLabel('Guarda dos dados');
  await guarda.getByText(/Prazo de guarda encerrado em 28\/02\/2025: pode anonimizar/).waitFor();
  const acessos = page.getByRole('table', { name: 'Acessos aos dados' });
  await acessos.locator('tr', { hasText: 'Consultou dados pessoais' }).first().waitFor();
  await acessos.locator('tr', { hasText: 'Alterou dados pessoais' }).first().waitFor();
  console.log('  ✓ aba LGPD: guarda de 5 anos encerrada; a consulta e a alteração dos dados pessoais estão nos acessos');

  const [dlPdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Relatório do titular (PDF)' }).click()]);
  await guardar(dlPdf);
  assert.equal(dlPdf.suggestedFilename(), `dados-pessoais-${ex.code}.pdf`);
  const pdf = await readFile(await dlPdf.path());
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
  console.log(`  ✓ relatório do titular em PDF (${pdf.length} bytes) para entregar à pessoa`);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Dados em JSON' }).click()]);
  await guardar(download);
  const rel = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(download.suggestedFilename(), `dados-pessoais-${ex.code}.json`);
  const pessoais = rel.data.find((s) => s.table === 'employee_personal_data');
  assert.equal(pessoais?.rows?.[0]?.cpf, CPF);
  assert.ok(!JSON.stringify(rel).includes('pin_hash'), 'segredo no relatório');
  // o registro de auditoria é gravado em segundo plano: reabre a aba até aparecer
  for (let i = 0; ; i++) {
    await page.locator('.erp-tab', { hasText: 'Histórico' }).click();
    await page.locator('.erp-tab', { hasText: 'LGPD' }).click();
    try { await acessos.locator('tr', { hasText: 'o relatório do titular' }).first().waitFor({ timeout: 3000 }); break; } catch (e) { if (i >= 5) throw e; }
  }
  console.log(`  ✓ relatório do titular baixado (${rel.data.length} seções, com o CPF) e registrado nos acessos`);

  await page.getByRole('button', { name: 'Anonimizar' }).click();
  const dlg = page.getByRole('alertdialog', { name: 'Anonimizar ex-funcionário' }).or(page.getByRole('dialog', { name: 'Anonimizar ex-funcionário' }));
  await dlg.locator('input, textarea').first().fill('Pedido do titular por e-mail em 14/12/2026');
  await dlg.getByRole('button', { name: 'Anonimizar', exact: true }).click();
  await page.locator('.erp-feedback.success', { hasText: 'anonimizado' }).waitFor();
  const depois = await ok(admin('GET', `/api/employee/${ex.code}`));
  assert.match(depois.name ?? '', /^EX-FUNCIONÁRIO /);
  const pd = await admin('GET', `/api/employee-rh/${ex.code}/personal`);
  assert.ok(pd.status === 404 || !pd.body?.cpf, `dados pessoais ficaram: ${JSON.stringify(pd.body)}`);
  console.log('  ✓ anonimizado pela tela: nome trocado e dados pessoais apagados');

  // Ativo: não anonimiza.
  await abrirFicha(1002, true);
  await page.locator('.erp-tab', { hasText: 'LGPD' }).click();
  await page.getByLabel('Guarda dos dados').getByText('Funcionário ativo', { exact: true }).waitFor();
  assert.ok(await page.getByRole('button', { name: 'Anonimizar' }).isDisabled());
  await page.screenshot({ path: join(SHOTS, 'lgpd-ativo.png'), fullPage: true });
  console.log('  ✓ funcionário ativo: anonimizar desabilitado');
} catch (e) {
  await page.screenshot({ path: join(SHOTS, 'lgpd-erro.png'), fullPage: true }).catch(() => {});
  throw e;
} finally {
  await browser.close();
}

// ── Trava do servidor por tela ───────────────────────────────────────────
const usuarios = await ok(admin('GET', '/api/acesso/usuarios'));
const u = usuarios.find((x) => x.email === USER_EMAIL);
assert.ok(u, `usuário ${USER_EMAIL} não existe no demo`);
const original = await ok(admin('GET', `/api/acesso/usuarios/${u.user_id}/acesso`));
try {
  await ok(admin('PUT', `/api/acesso/usuarios/${u.user_id}/acesso`, {
    perfis: [], telas: ['VFUN0300'],
    permissoes: [{ modulo: 'rh', acao: 'LER' }, { modulo: 'rh', acao: 'INCLUIR_ALTERAR' }, { modulo: 'cadastros', acao: 'LER' }],
  }));
  await new Promise((r) => setTimeout(r, 16000)); // o acesso fica 15 s em cache no servidor
  const usuario = chamar(await entrarNaApi(USER_EMAIL, USER_PASSWORD));
  const ponto = await usuario('GET', '/api/employee-rh/ponto/month?month=2026-10');
  const folha = await usuario('GET', '/api/employee-rh/payroll/?year=2026');
  const pessoal = await usuario('GET', '/api/employee-rh/1002/personal');
  assert.equal(ponto.status, 200, JSON.stringify(ponto.body));
  assert.equal(folha.status, 403);
  assert.match(JSON.stringify(folha.body), /VFUN0200/);
  assert.equal(pessoal.status, 403);
  assert.match(JSON.stringify(pessoal.body), /VFUN0100/);
  console.log('  ✓ servidor: quem tem só a tela do ponto abre o ponto e recebe 403 na folha (VFUN0200) e nos dados pessoais (VFUN0100)');
} finally {
  await ok(admin('PUT', `/api/acesso/usuarios/${u.user_id}/acesso`, original));
}

assert.equal(erros.length - tolerados, 0, `erros no console: ${erros.join(' | ')}`);
console.log('OK LGPD');
