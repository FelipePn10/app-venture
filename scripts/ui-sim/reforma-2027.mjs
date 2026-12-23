// Reforma 2027: a VFIS0670 mostra o painel "Prontidão para 2027" (lido da API)
// e a válvula "Só o modelo atual" diz que vale só até 28/02/2027; a VFIS0110
// recolhe o PIS/COFINS a partir de 01/03/2027 (STF). Não grava nada.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... node scripts/ui-sim/reforma-2027.mjs
import assert from 'node:assert/strict';
import { abrir, entrar, APP } from './nav.mjs';

const { browser, page, erros } = await abrir();
page.setDefaultTimeout(15000);
try {
  let r = null;
  page.on('response', (x) => { if (x.url().includes('/reforma/prontidao')) r = x; });
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFIS0670`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Prontidão para 2027').first().waitFor();
  assert.ok(r, 'a tela leu a prontidão');
  assert.equal(r.status(), 200, 'prontidão respondeu');
  const pend = await r.json();
  const corpo = (await page.locator('body').textContent()) ?? '';
  for (const p of pend) assert.ok(corpo.includes(p.mensagem.slice(0, 40)), `pendência na tela: ${p.assunto}`);
  const opcoes = await page.locator('select option').allTextContents();
  const d = new Date();
  const virou = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` >= '2027-03-01';
  if (!virou) assert.ok(opcoes.some((o) => o.includes('notas até 28/02/2027')), 'válvula com o limite de data');
  else assert.ok(!opcoes.some((o) => o.includes('Só o modelo atual')), 'válvula some a partir de 01/03/2027');
  console.log(`VFIS0670: ${pend.length} pendência(s) — ${pend.map((p) => p.assunto).join(', ') || 'nenhuma'}`);

  await page.goto(`${APP}/#/screen/VFIS0110`, { waitUntil: 'domcontentloaded' });
  await page.getByText('IPI a partir de 01/03/2027').first().waitFor();
  const t110 = (await page.locator('body').textContent()) ?? '';
  if (virou) assert.ok(t110.includes('Mostrar PIS e COFINS (até 28/02/2027)'), 'PIS/COFINS recolhido a partir de 01/03/2027');
  else assert.ok(t110.includes('Alíquota PIS (até 02/2027)'), 'PIS/COFINS marcado até 02/2027');
  console.log('VFIS0110: ok');
  assert.deepEqual(erros.filter((e) => !/status of (404|401|409|422)/.test(e)), [], 'sem erro no console');
  console.log('reforma-2027 (tela): ok');
} finally { await browser.close(); }
