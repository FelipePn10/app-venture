// Romaneio (VEXP0100): quem separa e quem confere (função "Conferente /
// separador"). Cria um romaneio avulso pela API, separa e confere pela TELA
// escolhendo a pessoa, e confere que os nomes ficam no romaneio. Cancela no fim.
//
// Pré-requisito: Eduardo Nunes (1009) e João Pedro Alves (1004) com a função
// CONFERENTE; item ITEM com saldo no almoxarifado 1.
// Uso: APP_URL=... EMAIL=... PASSWORD=... [API_URL=http://localhost:5131] [ITEM=20001] node scripts/ui-sim/romaneio-conferente.mjs
import assert from 'node:assert/strict';
import { abrir, entrar, APP, SHOTS, EMAIL, PASSWORD } from './nav.mjs';

const API = process.env.API_URL ?? 'http://localhost:5131';
const ITEM = Number(process.env.ITEM ?? 20001);
const login = await (await fetch(`${API}/users/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) })).json();
const api = async (metodo, caminho, corpo) => {
  const r = await fetch(`${API}${caminho}`, { method: metodo, headers: { 'content-type': 'application/json', authorization: `Bearer ${login.token}` }, body: corpo ? JSON.stringify(corpo) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${t}`);
  return t ? JSON.parse(t) : null;
};
const rom = await api('POST', '/api/shipments/', { total_volumes: 1, total_net_weight: '0', total_gross_weight: '0', total_cubage_m3: '0', notes: 'simulação conferente' });
await api('POST', `/api/shipments/${rom.code}/items`, { sequence: 1, item_code: ITEM, warehouse_id: 1, quantity: '2', unit_net_weight: '0', unit_gross_weight: '0' });

const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /favicon\.ico$/.test(m.location().url)) tolerados++; });
const escolher = async (rotulo, busca) => {
  await page.locator('.erp-field', { has: page.locator('label', { hasText: rotulo }) }).locator('.erp-lookup-control').first().click();
  await page.locator('.erp-lookup-panel input').fill(busca);
  await page.locator('.erp-lookup-panel .erp-lookup-item', { hasText: busca }).first().click();
};
try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VEXP0100`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Listar', exact: true }).click();
  await page.locator('tr', { has: page.locator('td', { hasText: new RegExp(`^${rom.code}$`) }) }).getByRole('button', { name: 'Abrir' }).click();
  await escolher('Quem separa', 'Eduardo Nunes');
  await page.getByRole('button', { name: 'Separar (reserva)' }).click();
  await page.locator('.erp-feedback.success', { hasText: 'separado' }).waitFor();
  await page.getByText('Separado por').waitFor();
  assert.match(await page.locator('div', { hasText: /^Separado por/ }).last().textContent(), /Eduardo Nunes/);
  console.log(`  ✓ romaneio ${rom.code} separado por Eduardo Nunes (escolhido na tela)`);
  const it = (await api('GET', `/api/shipments/${rom.code}`)).items[0];
  await api('POST', `/api/shipments/${rom.code}/items/confer`, { item_id: it.id, conferred_qty: '2' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Listar', exact: true }).click();
  await page.locator('tr', { has: page.locator('td', { hasText: new RegExp(`^${rom.code}$`) }) }).getByRole('button', { name: 'Abrir' }).click();
  await escolher('Quem confere', 'João Pedro Alves');
  await page.locator('button.erp-btn-primary', { hasText: /^Conferir$/ }).click();
  await page.locator('.erp-feedback.success', { hasText: 'Romaneio conferido' }).waitFor();
  const linha = await page.locator('div', { hasText: /^Separado por/ }).last().textContent();
  assert.match(linha, /Separado por Eduardo Nunes · Conferido por João Pedro Alves/);
  const salvo = await api('GET', `/api/shipments/${rom.code}`);
  assert.ok(salvo.separator_employee_id && salvo.checker_employee_id && salvo.separator_employee_id !== salvo.checker_employee_id);
  await page.screenshot({ path: `${SHOTS}/romaneio-conferente.png` });
  console.log('  ✓ conferido por João Pedro Alves; os dois nomes ficam no romaneio');
  const reais = erros.filter((e) => !(/status of 404/.test(e) && tolerados-- > 0));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK conferente do romaneio');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/romaneio-conferente-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  await api('POST', `/api/shipments/${rom.code}/cancel`, { reason: 'limpeza da simulação' }).catch((e) => console.error('limpeza:', e.message));
}
