// Fumaça de todas as telas: abre cada rotina do registro e anota erro de
// página (exceção do React), erro de console e resposta 5xx/403 da API. Não
// preenche nem grava nada: serve para pegar tela que quebrou ao abrir.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... [TELAS=VFUN0100,VADM0200] node scripts/ui-sim/abrir-telas.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

mkdirSync(SHOTS, { recursive: true });
const todas = process.env.TELAS ? process.env.TELAS.split(',') : [...new Set(
  readFileSync('src/components/screens/ScreenHostPage.tsx', 'utf8').match(/^ {2}V[A-Z]{3}\d{4}[A-Z]*/gm)?.map((s) => s.trim()) ?? [],
)].sort();
const { browser, page } = await abrir();
page.setDefaultTimeout(15000);
let atual = '';
const achados = {};
const anotar = (o) => { (achados[atual] ??= []).push(o); };
page.on('pageerror', (e) => anotar(`exceção: ${String(e).slice(0, 200)}`));
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  const t = m.text();
  if (/status of (404|401|409|422)/.test(t) || /favicon/.test(m.location().url)) return; // respostas de negócio
  anotar(`console: ${t.slice(0, 200)}`);
});
page.on('response', (r) => {
  if (!r.url().includes('/api/')) return;
  if (r.status() >= 500 || r.status() === 403) anotar(`${r.status()} ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, '')}`);
});
await entrar(page);
for (const code of todas) {
  atual = code;
  try {
    await page.goto(`${APP}/#/screen/${code}`, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(300);
    const corpo = await page.locator('body').innerText();
    if (/Esta tela não existe|Algo deu errado|Something went wrong/.test(corpo)) anotar('tela não abriu');
  } catch (e) { anotar(`falha ao abrir: ${String(e).slice(0, 120)}`); }
}
await browser.close();
const arq = join(SHOTS, 'abrir-telas.json');
writeFileSync(arq, JSON.stringify(achados, null, 2));
const ruins = Object.keys(achados);
console.log(`${todas.length} telas abertas; ${ruins.length} com problema${ruins.length ? ':' : '.'}`);
for (const c of ruins) console.log(`  ${c}: ${[...new Set(achados[c])].slice(0, 4).join(' | ')}`);
process.exitCode = ruins.length ? 1 : 0;
