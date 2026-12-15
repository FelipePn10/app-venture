// Regime tributário travado (migração 548): a empresa do demo já tem notas,
// entradas e folha, então a VEMP0100 mostra o regime bloqueado; a API recusa
// a troca com 422 e a mensagem da regra; com o mesmo regime a identificação
// continua gravando. Não altera nada.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... [API_URL=http://localhost:5131] node scripts/ui-sim/regime-travado.mjs
import assert from 'node:assert/strict';
import { abrir, entrar, APP, SHOTS, EMAIL, PASSWORD } from './nav.mjs';

const API = process.env.API_URL ?? 'http://localhost:5131';
const token = (await (await fetch(`${API}/users/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) })).json()).token;
const api = async (metodo, caminho, corpo) => {
  const r = await fetch(`${API}${caminho}`, { method: metodo, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: corpo ? JSON.stringify(corpo) : undefined });
  const t = await r.text();
  let j = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  return { status: r.status, body: j && typeof j === 'object' && 'data' in j ? j.data : j };
};

const atual = (await api('GET', '/api/enterprise/identificacao')).body;
assert.equal(atual.regime_travado, true, 'a empresa do demo tem movimento: o regime deveria vir travado');
const { regime_travado: _t, ...dados } = atual;
assert.match(atual.regime_tributario, /^[123]$/, `regime lido como código (texto antigo normalizado): ${atual.regime_tributario}`);
const recusa = await api('PUT', '/api/enterprise/identificacao', { ...dados, regime_tributario: atual.regime_tributario === '1' ? '3' : '1' });
assert.equal(recusa.status, 422, JSON.stringify(recusa.body));
assert.match(JSON.stringify(recusa.body), /não pode ser alterado/);
const depois = (await api('GET', '/api/enterprise/identificacao')).body;
assert.equal(depois.regime_tributario, atual.regime_tributario, 'o regime não pode ter mudado');
console.log(`  ✓ API: troca do regime recusada com 422 ("${String(recusa.body?.error ?? recusa.body?.message ?? '').slice(0, 60)}…"), regime intacto`);

const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
const naoAchados = [];
page.on('response', (r) => { if (r.status() === 404) naoAchados.push(r.url()); });
page.on('console', (m) => { if (m.type() === 'error') naoAchados.push('console@' + (m.location()?.url ?? '?')); });
try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VEMP0100`, { waitUntil: 'domcontentloaded' });
  const sel = page.locator('#emp-regime');
  await sel.waitFor();
  assert.ok(await sel.isDisabled(), 'o seletor do regime deveria estar bloqueado');
  await page.getByRole('note').filter({ hasText: 'Travado' }).waitFor();
  assert.equal(await sel.inputValue(), atual.regime_tributario, 'o seletor mostra o regime gravado');
  // O resto da identificação continua editável e grava com o mesmo regime.
  const tel = page.locator('.erp-field', { has: page.locator('label', { hasText: /^Telefone$/ }) }).locator('input');
  assert.ok(await tel.isEnabled(), 'o telefone continua editável');
  await page.screenshot({ path: `${SHOTS}/regime-travado.png`, fullPage: true });
  console.log('  ✓ VEMP0100: regime bloqueado com o aviso; os outros campos seguem editáveis');
  const mesmo = await api('PUT', '/api/enterprise/identificacao', dados);
  assert.ok(mesmo.status < 300, `com o mesmo regime grava: ${mesmo.status} ${JSON.stringify(mesmo.body)}`);
  console.log('  ✓ identificação regravada com o mesmo regime');
  // Só o favicon pode faltar (servidor de desenvolvimento).
  const so404DoFavicon = naoAchados.length > 0 && naoAchados.every((u) => /favicon/.test(u));
  assert.deepEqual(erros.filter((e) => !(so404DoFavicon && /status of 404/.test(e))), [], `erros no console (404: ${naoAchados.join(', ')})`);
  console.log('OK regime travado');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/regime-travado-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
