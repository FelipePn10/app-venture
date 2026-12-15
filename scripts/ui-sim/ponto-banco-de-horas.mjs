// Fase 3: Ponto e Banco de Horas (VFUN0300). Gera o AFD de um mês livre
// (jun–dez/2025 ou 2024 sem feriado em dia útil), importa pela tela, trata as
// pendências (saída esquecida, batida dupla e dia sem marcação), fecha o mês,
// baixa o arquivo do contador e cria/exclui uma jornada 12x36.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... [API_URL=http://localhost:5131] node scripts/ui-sim/ponto-banco-de-horas.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFile, readFile } from 'node:fs/promises';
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

// Mês livre: nenhum AFD importado cobre o mês (a marcação do relógio não se apaga).
const usados = new Set((await api('GET', '/api/employee-rh/ponto/imports')).flatMap((i) => (i.first_at ? [i.first_at.slice(0, 7), i.last_at.slice(0, 7)] : [])));
// jun–dez/2025 têm calendário no demo; os meses de 2024 listados não têm feriado nacional em dia útil.
const LIVRES = [...['06', '07', '08', '09', '10', '11', '12'].map((m) => `2025-${m}`), ...['02', '03', '04', '06', '07', '08', '09', '10'].map((m) => `2024-${m}`),
  ...['01', '03', '07', '08'].map((m) => `2023-${m}`), // 2023: meses sem feriado nacional em dia útil
  ...['01', '05', '07', '08', '12'].map((m) => `2022-${m}`), ...['03', '05', '07', '08', '12'].map((m) => `2021-${m}`)]; // idem 2022 e 2021
const MES = LIVRES.find((m) => !usados.has(m));
assert.ok(MES, 'todos os meses da simulação já têm ponto: limpe o banco de teste');
const MESBR = `${MES.slice(5)}/${MES.slice(0, 4)}`;
const arquivo = join(SHOTS, `afd-${MES}.txt`);
const saida = execFileSync('node', [new URL('../gerar-afd-exemplo.mjs', import.meta.url).pathname, arquivo, MES]).toString();
await appendFile(arquivo, `simulacao ${Date.now()}\r\n`); // linha fora do padrão: o relógio ignora, e o arquivo fica único
const dia = (quem) => { const m = new RegExp(`${quem}[^\\n]* em (\\d{2})/(\\d{2})`).exec(saida); return `${MES.slice(0, 4)}-${m[2]}-${m[1]}`; };
const [diaMarcos, diaFernanda, diaRoberto] = [dia('Marcos'), dia('Fernanda'), dia('Roberto')];
const total = Number(/(\d+) marcações/.exec(saida)[1]);

const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
const sucesso = (txt) => page.locator('.erp-feedback.success', { hasText: txt }).first().waitFor();
const COD = { Carlos: 1001, Marcos: 1002, Roberto: 1003, Fernanda: 1005, 'Ana Paula': 1006, Juliana: 1010 };
const linha = (nome) => page.getByRole('table', { name: 'Banco de horas do mês' }).locator('tbody tr', { hasText: `${COD[nome]} · ` });
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /favicon\.ico$/.test(m.location().url)) tolerados++; });
try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFUN0300`, { waitUntil: 'domcontentloaded' });

  // ── Importar ─────────────────────────────────────────────────────────
  await page.locator('.erp-tab', { hasText: 'Importar AFD' }).click();
  await page.locator('#pt-afd').setInputFiles(arquivo);
  await sucesso('marcação(ões) nova(s)');
  const res = await page.getByLabel('Resultado da importação').innerText();
  assert.match(res, new RegExp(`${total} marcação\\(ões\\) — ${total - 4} nova\\(s\\), 0 já importada`), res);
  assert.match(res, /4 de CPF\/PIS sem cadastro: 24681357928/, res);
  console.log(`  ✓ AFD de ${MESBR} importado: ${total - 4} marcações novas; o CPF fora do cadastro é apontado`);

  // ── Apuração ─────────────────────────────────────────────────────────
  await page.locator('.erp-tab', { hasText: 'Apuração do mês' }).click();
  await page.locator('#pt-mes').fill(MES);
  await linha('Carlos').filter({ hasText: '+6:00' }).waitFor(); // espera o mês novo (a tabela do mês anterior fica até carregar)
  for (const [nome, re] of [['Marcos', /1 a tratar/], ['Fernanda', /1 a tratar/], ['Roberto', /1 a tratar/], ['Carlos', /\+6:00/], ['Ana Paula', /-2:30/], ['Juliana', /OK/]]) {
    assert.match(await linha(nome).innerText(), re, `${nome}: ${await linha(nome).innerText()}`);
  }
  await page.getByRole('button', { name: 'Fechar mês' }).click();
  await page.getByRole('alertdialog', { name: 'Fechar o mês do ponto' }).getByRole('button', { name: 'Fechar', exact: true }).click();
  await page.locator('.erp-feedback.error', { hasText: 'trate os dias pendentes' }).waitFor();
  console.log('  ✓ apuração: +6h do Carlos, −2h30 de atraso da Ana Paula; 3 pendências impedem o fechamento');

  // Marcos: inclui a saída esquecida.
  await linha('Marcos').click();
  await page.getByRole('table', { name: 'Espelho de ponto' }).waitFor();
  await page.locator('#pt-inc-dia').fill(diaMarcos);
  await page.locator('#pt-inc-hora').fill('17:18');
  await page.locator('#pt-inc-motivo').fill('Esqueceu de marcar a saída; confirmado pelo encarregado');
  await page.getByRole('button', { name: 'Incluir marcação' }).click();
  await sucesso('incluída');
  await page.getByRole('table', { name: 'Espelho de ponto' }).locator('tr', { hasText: '17:18*' }).waitFor();
  assert.match(await linha('Marcos').innerText(), /OK/);

  // Fernanda: desconsidera a batida dupla.
  await linha('Fernanda').click();
  await page.getByRole('heading').or(page.locator('.erp-fieldset-head', { hasText: 'Fernanda' })).first().waitFor();
  await page.getByRole('button', { name: `Desconsiderar 07:31 de ${diaFernanda.slice(8)}/${diaFernanda.slice(5, 7)}/${diaFernanda.slice(0, 4)}` }).click();
  const dlg = page.getByRole('alertdialog', { name: 'Desconsiderar marcação' }).or(page.getByRole('dialog', { name: 'Desconsiderar marcação' }));
  await dlg.locator('input, textarea').first().fill('Batida dupla no relógio');
  await dlg.getByRole('button', { name: 'Desconsiderar', exact: true }).click();
  await sucesso('desconsiderada');
  await page.getByRole('table', { name: 'Marcações desconsideradas' }).locator('tr', { hasText: 'Batida dupla no relógio' }).waitFor();
  assert.match(await linha('Fernanda').innerText(), /OK/);

  // Roberto: falta sem justificativa lançada na ficha (RH › Ausências), aqui pela API —
  // trata o dia e vira a verba de falta no arquivo da folha do contador.
  await api('POST', '/api/employee-rh/1003/absences', { kind: 'FALTA', starts_on: diaRoberto, ends_on: diaRoberto, notes: 'simulação do ponto' });
  await page.locator('#pt-mes').fill('2025-01');
  await page.locator('#pt-mes').fill(MES);
  await linha('Roberto').filter({ hasText: 'OK' }).waitFor();
  console.log('  ✓ tratamento: saída incluída com motivo, batida dupla desconsiderada (fica no espelho), falta lançada na ficha trata o dia');

  // Espelho impresso: a pessoa confere e assina (Portaria 671).
  await linha('Roberto').click();
  const [dlEsp] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Imprimir espelho (PDF)' }).click()]);
  await guardar(dlEsp);
  assert.equal(dlEsp.suggestedFilename(), `espelho-de-ponto-1003-${MES}.pdf`);
  assert.equal((await readFile(await dlEsp.path())).subarray(0, 4).toString(), '%PDF');
  console.log('  ✓ espelho de ponto impresso em PDF para a assinatura');

  await page.getByRole('button', { name: 'Fechar mês' }).click();
  await page.getByRole('alertdialog', { name: 'Fechar o mês do ponto' }).getByRole('button', { name: 'Fechar', exact: true }).click();
  await sucesso('fechado');
  await page.locator('.erp-badge', { hasText: 'Mês fechado' }).waitFor();
  await page.screenshot({ path: join(SHOTS, 'ponto-mes-fechado.png'), fullPage: true });

  // ── Fechamentos: arquivo do contador ─────────────────────────────────
  await page.locator('.erp-tab', { hasText: 'Fechamentos' }).click();
  await page.locator('#pt-ano').fill(MES.slice(0, 4));
  const fech = page.getByRole('table', { name: 'Fechamentos' }).locator('tbody tr', { hasText: MESBR });
  await fech.getByRole('button', { name: 'Ver' }).click();
  await page.getByRole('table', { name: 'Banco de horas fechado' }).locator('tr', { hasText: '1001 · ' }).waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), fech.getByRole('button', { name: 'Planilha (CSV)' }).click()]);
  await guardar(download);
  const csv = await readFile(await download.path(), 'utf8');
  assert.equal(download.suggestedFilename(), `banco-de-horas-${MES}.csv`);
  assert.match(csv, /Horas extras a pagar \(vencidas\)/);
  assert.match(csv.split('\n').find((l) => l.startsWith('1001;')), /;\+6:00;/);
  console.log(`  ✓ mês fechado e ${download.suggestedFilename()} baixado (${csv.trim().split('\n').length - 1} funcionários)`);

  // ── Layout do contador e o arquivo da folha ─────────────────────────
  await page.locator('.erp-tab', { hasText: 'Jornadas e regras' }).click();
  await page.locator('#ct-empresa').fill('45');
  await page.locator('#ct-he').fill('150');
  await page.locator('#ct-desc').fill('8069');
  await page.locator('#ct-falta').fill('8792');
  await page.locator('#ct-sep').selectOption('|');
  await page.locator('#ct-horas').selectOption('HHMM');
  await page.getByLabel('Primeira linha com os nomes das colunas').check();
  await page.getByRole('button', { name: 'Gravar layout' }).click();
  await sucesso('Layout do contador gravado');
  await page.locator('.erp-tab', { hasText: 'Fechamentos' }).click();
  await page.locator('#pt-ano').fill(MES.slice(0, 4));
  const [dl2] = await Promise.all([page.waitForEvent('download'), fech.getByRole('button', { name: 'Arquivo da folha' }).click()]);
  await guardar(dl2);
  const txt = (await readFile(await dl2.path(), 'utf8')).split('\r\n').filter(Boolean);
  assert.equal(dl2.suggestedFilename(), `variaveis-folha-${MES}.txt`);
  assert.equal(txt[0], '45|MATRICULA|VERBA|COMPETENCIA|QUANTIDADE');
  assert.ok(txt.includes(`45|1003|8792|${MESBR}|1`), `a falta do Roberto não saiu no arquivo:\n${txt.join('\n')}`);
  for (const l of txt.slice(1)) assert.match(l, new RegExp(`^45\\|\\w+\\|(150|8069|8792)\\|${MESBR.replace('/', '\\/')}\\|(\\d{2}:\\d{2}|\\d+)$`), l);
  console.log(`  ✓ layout do contador gravado e ${dl2.suggestedFilename()} baixado (${txt.length - 1} linha(s) de verba)`);

  // ── Jornada 12x36 ────────────────────────────────────────────────────
  await page.locator('.erp-tab', { hasText: 'Jornadas e regras' }).click();
  const nome = `SIM 12x36 ${Date.now() % 100000}`;
  // Semana fixa: um campo por dia, total da semana na hora.
  await page.getByRole('button', { name: 'Seg a sáb 44h (sáb 4:00)' }).click();
  assert.equal(await page.getByLabel('Horas — Sáb').inputValue(), '4:00');
  assert.match(await page.getByLabel('Horas por semana').innerText(), /44:00/);
  await page.getByLabel('Horas — Sáb').fill('25:00');
  await page.locator('#pt-j-nome').fill(nome);
  await page.getByRole('button', { name: 'Incluir jornada' }).click();
  await page.getByRole('alert').filter({ hasText: 'Sáb: escreva as horas' }).waitFor();
  // Escala 12x36: tipo escala, 1º dia 12:00, 2º folga, a partir do dia 1.
  await page.locator('#pt-j-tipo').selectOption('escala');
  await page.getByLabel('Horas — 1º dia').fill('12:00');
  await page.getByLabel('Horas — 2º dia').fill('');
  assert.match(await page.getByLabel('Horas por semana').innerText(), /42:00/);
  await page.locator('#pt-j-ancora').fill(`${MES}-01`);
  await page.getByRole('button', { name: 'Incluir jornada' }).click();
  await sucesso('gravada');
  const lj = page.getByRole('table', { name: 'Jornadas' }).locator('tr', { hasText: nome });
  assert.match(await lj.innerText(), /escala de 2 dias: 1º 12:00 · 2º folga/);
  assert.match(await lj.innerText(), /42:00/);
  await page.screenshot({ path: join(SHOTS, 'ponto-jornadas.png'), fullPage: true });
  // Atribuir a jornada a uma pessoa ativa fora do AFD e voltar à padrão.
  const todos = await api('GET', '/api/employee/list');
  const alvo = (Array.isArray(todos) ? todos : todos.items ?? []).find((e) => e.situation === 'ACTIVE' && e.code > 1010 && !e.work_schedule_id);
  assert.ok(alvo, 'nenhum funcionário ativo livre para atribuir a jornada');
  const atribuir = async (jornada) => {
    await page.locator('.erp-field', { has: page.locator('label', { hasText: /^Funcionário$/ }) }).locator('.erp-lookup-control').first().click();
    await page.locator('.erp-lookup-panel input').fill(alvo.name);
    await page.locator('.erp-lookup-panel .erp-lookup-item', { hasText: alvo.name }).first().click();
    await page.locator('#pt-j-pessoa').selectOption(jornada === '' ? '' : { label: jornada });
    await page.getByRole('button', { name: 'Atribuir' }).click();
    await page.locator('.erp-feedback.success').first().waitFor();
  };
  await atribuir(nome);
  await lj.locator('td').nth(3).filter({ hasText: /^1$/ }).waitFor();
  await atribuir('');
  await lj.locator('td').nth(3).filter({ hasText: /^0$/ }).waitFor();
  console.log(`  ✓ jornada atribuída a ${alvo.code} (1 pessoa) e devolvida à padrão (0)`);

  // Regras do banco: tolerância acima de 10 min recusada (CLT 58 §1º); validade e início gravam e voltam.
  const cfg0 = await api('GET', '/api/employee-rh/ponto/settings');
  try {
    await page.locator('#pt-tol').fill('11');
    await page.locator('#pt-inicio').fill('2023-01');
    await page.getByRole('button', { name: 'Gravar regras' }).click();
    await page.locator('.erp-feedback.error', { hasText: 'tolerância de 0 a 10' }).waitFor();
    await page.locator('#pt-tol').fill('7');
    await page.locator('#pt-validade').selectOption('12');
    await page.getByRole('button', { name: 'Gravar regras' }).click();
    await page.locator('.erp-feedback.success').first().waitFor();
    const cfg = await api('GET', '/api/employee-rh/ponto/settings');
    assert.equal(cfg.tolerance_minutes, 7); assert.equal(cfg.validity_months, 12); assert.equal(cfg.start_date.slice(0, 7), '2023-01');
    console.log('  ✓ regras do banco: tolerância 11 recusada; 7 min, validade 12 meses e início 01/2023 gravados');
  } finally {
    if (cfg0.start_date) await api('PUT', '/api/employee-rh/ponto/settings', { validity_months: cfg0.validity_months, tolerance_minutes: cfg0.tolerance_minutes, start_date: cfg0.start_date.slice(0, 10) });
    else if (process.env.DB_URL) execFileSync('psql', [process.env.DB_URL, '-qc', 'DELETE FROM enterprise_time_bank_settings WHERE enterprise_id = 1']); // sem regra gravada antes
    else throw new Error('defina DB_URL para desfazer as regras do ponto (não havia regra gravada)');
  }
  await lj.getByRole('button', { name: 'Excluir' }).click();
  await page.getByRole('alertdialog', { name: 'Excluir jornada' }).getByRole('button', { name: 'Excluir', exact: true }).click();
  await sucesso('excluída');
  await lj.waitFor({ state: 'detached' });
  console.log('  ✓ jornada 12x36 incluída e excluída');

  // os 422 são propositais: fechar com pendência e tolerância de 11 minutos
  const outros = erros.filter((e) => !/status of 422/.test(e));
  assert.equal(erros.length - outros.length, 2, 'esperava dois 422 (fechar com pendência e tolerância 11)');
  assert.equal(outros.length - tolerados, 0, `erros no console: ${outros.join(' | ')}`);
  console.log('OK ponto e banco de horas');
} catch (e) {
  await page.screenshot({ path: join(SHOTS, 'ponto-erro.png'), fullPage: true }).catch(() => {});
  throw e;
} finally {
  await browser.close();
}
