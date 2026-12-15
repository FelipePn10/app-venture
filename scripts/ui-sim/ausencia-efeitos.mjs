// Efeitos de uma ausência na fábrica (VFUN0100 › Ausências e ASO): Carlos
// (1001) opera a Dobradeira CNC; as férias dele mostram a máquina parada nos
// dias úteis, a operação já programada pelo APS nesses dias e o que está em nome
// dele; o apontamento de produção com ele nesses dias é recusado. Desfaz tudo.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... [API_URL=http://localhost:5131] [DB_URL=postgres://…/demo] node scripts/ui-sim/ausencia-efeitos.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { abrir, entrar, APP, SHOTS, EMAIL, PASSWORD } from './nav.mjs';

const API = process.env.API_URL ?? 'http://localhost:5131';
const DB = process.env.DB_URL ?? 'postgres://t:t@localhost:5481/demo?sslmode=disable';
const sql = (q) => execFileSync('psql', [DB, '-Atc', q]).toString().trim();
const login = await (await fetch(`${API}/users/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) })).json();
const api = async (metodo, caminho, corpo) => fetch(`${API}${caminho}`, {
  method: metodo, body: corpo ? JSON.stringify(corpo) : undefined,
  headers: { 'content-type': 'application/json', authorization: `Bearer ${login.token}`, 'Idempotency-Key': randomUUID() },
});

const CODIGO = 1001;
const [DE, ATE, DIA] = ['2028-02-07', '2028-02-11', '2028-02-08']; // segunda a sexta
const carlos = sql(`SELECT id FROM employees WHERE enterprise_id=1 AND code=${CODIGO}`);
// Férias saem do período aquisitivo (migração 551): admissão provisória se não houver, devolvida no fim.
const semAdmissao = sql(`SELECT admission_date IS NULL FROM employees WHERE id=${carlos}`) === 't';
if (semAdmissao) sql(`UPDATE employees SET admission_date = DATE '2025-01-01' WHERE id=${carlos}`);
const [tipoCode, tipoId] = sql(`SELECT code, id FROM machine_types WHERE enterprise_id=1 AND name='Dobradeira CNC'`).split('|');
const maquina = sql(`SELECT id FROM machines WHERE enterprise_id=1 AND machine_type_code=${tipoCode} AND is_active ORDER BY id LIMIT 1`);
const [of, ofNum] = sql(`SELECT id, order_number FROM production_orders WHERE enterprise_id=1 AND status='IN_PROGRESS' ORDER BY id DESC LIMIT 1`).split('|');
sql(`DELETE FROM employee_absences WHERE employee_id=${carlos} AND starts_on <= '${ATE}' AND ends_on >= '${DE}'`); // sobra de execução anterior
const r = await api('PUT', `/api/machine/types/${tipoCode}/crew`, { operators_per_machine: '1', employee_ids: [Number(carlos)] });
assert.ok(r.ok, `equipe do posto: ${r.status} ${await r.text()}`);
const seq = sql(`INSERT INTO production_sequences(production_order_id,work_center_id,machine_id,sequence_position,scheduled_start,scheduled_end,status,enterprise_id)
  VALUES(${of},${tipoId},${maquina},990,'${DIA} 08:00-03','${DIA} 11:00-03','SCHEDULED',1) RETURNING id`).split('\n')[0];

// Quem cobre: funcionário novo, criado antes de a tela carregar a lista.
const cr = await api('POST', '/api/employee/create', { name: `COBRE SIM ${Date.now() % 100000}`, admission_date: '2025-01-02' });
assert.ok(cr.ok, `criar quem cobre: ${cr.status}`);
const cobre = await cr.json(); const cobreCod = (cobre.data ?? cobre).code; const cobreNome = (cobre.data ?? cobre).name;

const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
const bloco = (t) => page.locator('.erp-fieldset', { has: page.locator('.erp-fieldset-head', { hasText: t }) });
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /favicon|404/.test(m.text())) tolerados++; });
try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFUN0100`, { waitUntil: 'domcontentloaded' });
  await page.locator('.func-lista').waitFor();
  await page.locator('.func-lista tr', { hasText: new RegExp(`^\\s*${CODIGO}(?!\\d)`) }).getByRole('button', { name: 'Abrir' }).click();
  await page.locator('.erp-tab', { hasText: /^Ausências e ASO$/ }).first().click();
  await bloco('Ausências').waitFor();

  await page.selectOption('#aus-tipo', 'FERIAS');
  await page.fill('#aus-ini', DE);
  await page.fill('#aus-fim', ATE);
  await bloco('Ausências').getByRole('button', { name: 'Lançar' }).click();
  await page.locator('.erp-feedback.success', { hasText: 'não pode apontar produção' }).waitFor();
  const efeito = page.getByRole('region', { name: 'Efeitos da ausência' });
  await efeito.getByText('Dobradeira CNC', { exact: true }).waitFor();
  assert.match(await efeito.innerText(), /Dobradeira CNC: 5 dia\(s\)/);
  const op = efeito.getByRole('table', { name: 'Operações afetadas pela ausência' }).locator('tbody tr', { hasText: ofNum });
  await op.waitFor();
  assert.match(await op.innerText(), /08:00/);
  await page.screenshot({ path: `${SHOTS}/ausencia-efeitos.png`, fullPage: true });
  console.log(`  ✓ férias de ${DE} a ${ATE}: Dobradeira CNC parada 5 dias úteis; OF ${ofNum} programada em ${DIA} aparece para reprogramar`);

  // O efeito também abre pela linha da ausência.
  await efeito.getByRole('button', { name: 'Fechar' }).click();
  await efeito.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: `Efeitos da ausência de ${DE.split('-').reverse().join('/')}` }).click();
  await efeito.getByText('Dobradeira CNC', { exact: true }).waitFor();
  console.log('  ✓ "Ver" na linha da ausência reabre os efeitos');

  // Passar uma pendência para quem cobre (funcionário novo, para poder devolver tudo depois).
  const pend = efeito.getByRole('table', { name: 'Pendências durante a ausência' });
  const caixas = pend.locator('tbody input[type=checkbox]');
  await caixas.first().waitFor();
  const kindRot = (await caixas.first().getAttribute('aria-label'));
  const qtd = Number((await pend.locator('tbody tr').first().locator('td').nth(2).innerText()).trim());
  for (let i = 1; i < await caixas.count(); i++) await caixas.nth(i).uncheck();
  await efeito.locator('.erp-lookup-control').click();
  await page.locator('.erp-lookup-panel input').fill(cobreNome);
  await page.locator('.erp-lookup-panel .erp-lookup-item', { hasText: cobreNome }).first().click();
  await efeito.getByRole('button', { name: 'Passar selecionadas' }).click();
  await page.locator('.erp-feedback.success', { hasText: `Passado para quem cobre: ${qtd} registro(s)` }).waitFor();
  const doCobre = await (await api('GET', `/api/employee/${cobreCod}/pendencies`)).json();
  const item = (doCobre.data ?? doCobre).find((x) => x.label === kindRot);
  assert.equal(item?.count, qtd, `quem cobre não recebeu "${kindRot}"`);
  // devolve
  const volta = await api('POST', `/api/employee/${cobreCod}/handover`, { to_code: CODIGO, kinds: [item.kind] });
  assert.ok(volta.ok, `devolver: ${volta.status}`);
  console.log(`  ✓ "Passar selecionadas": ${qtd} de "${kindRot}" foi(ram) para ${cobreCod} e voltou(aram) ao Carlos`);

  // Apontamento com o Carlos num dia das férias: recusado; depois delas, passa da regra.
  const ap = await api('POST', '/api/production-order/appointment', { production_order_id: Number(of), employee_id: CODIGO, appointment_date: DIA, produced_qty: '1', scrapped_qty: '0' });
  const txt = await ap.text();
  assert.equal(ap.status, 422, txt);
  assert.match(txt, /de férias neste dia/);
  console.log('  ✓ apontamento com o Carlos em dia de férias recusado (422)');

  // Limpeza pela tela: exclui a ausência.
  await bloco('Ausências').locator('tbody tr', { hasText: DE.split('-').reverse().join('/') }).getByRole('button', { name: /^Excluir/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Excluir', exact: true }).click();
  await page.locator('.erp-feedback.success', { hasText: 'excluíd' }).first().waitFor();
  const reais = erros.filter((e) => !(/status of 404/.test(e) && tolerados-- > 0));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK efeitos da ausência');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/ausencia-efeitos-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  sql(`DELETE FROM production_sequences WHERE id=${seq}`);
  sql(`DELETE FROM employee_absences WHERE employee_id=${carlos} AND starts_on='${DE}'`);
  await api('PUT', `/api/machine/types/${tipoCode}/crew`, { operators_per_machine: null, employee_ids: [] });
  if (semAdmissao) sql(`UPDATE employees SET admission_date = NULL WHERE id=${carlos}`);
}
