// Chão de fábrica pela TELA, contra a API de verdade (fase B do cadastro de
// funcionário): regras (PIN exigido, habilitação só avisa), habilitação exigida
// numa operação, crachá e PIN do operador, apontamento da OF com ajudante
// (PIN errado recusado, aviso de habilitação, equipe na lista) e o posto
// (VPRO0950) apontando pelo crachá.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... OF=603 OPERACAO=Usinagem node scripts/ui-sim/chao-de-fabrica.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

mkdirSync(SHOTS, { recursive: true });
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
// 404 tolerado: OF sem custo apurado (/cost, a tela trata) e o favicon do Vite.
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /\/cost$|favicon\.ico$/.test(m.location().url)) tolerados++; });
const OF = process.env.OF ?? '603';
const OPERACAO = process.env.OPERACAO ?? 'Usinagem';
const s = String(Date.now() % 100000);
const OPERADOR = `OPERADOR SIM ${s}`, AJUDANTE = `AJUDANTE SIM ${s}`, CRACHA = `CR${s}`, HAB = `HAB${s}`;

const campo = (rotulo, raiz = page) => raiz.locator('.erp-field', { has: page.locator('label', { hasText: rotulo }) }).locator('input, select, textarea').first();
const aba = (nome) => page.locator('.erp-tab', { hasText: nome }).first().click();
const lookup = async (raiz, busca) => {
  await raiz.locator('.erp-lookup-control').first().click();
  await page.locator('.erp-lookup-panel input').fill(busca);
  await page.locator('.erp-lookup-panel .erp-lookup-item', { hasText: busca }).first().click();
};
const sucesso = (texto) => page.locator('.erp-feedback.success', { hasText: texto }).first().waitFor();

async function admitir(nome, pin) {
  await page.click('button:has-text("+ Novo")');
  await campo('Nome').fill(nome);
  await campo('Admissão').fill('2026-01-05');
  await campo('Jornada semanal (h)').fill('44'); // custo-hora sai da jornada com o salário
  await page.click('button:has-text("Incluir funcionário")');
  await sucesso('incluído');
  const codigo = Number(/Funcionário (\d+) incluído/.exec(await page.locator('.erp-feedback').first().textContent())?.[1]);
  assert.ok(codigo > 0);
  await aba('Acesso e funções');
  if (nome === OPERADOR) {
    await page.getByLabel('Crachá', { exact: true }).fill(CRACHA);
    await page.click('button:has-text("Gravar crachá")');
    await sucesso('Crachá gravado');
  }
  await page.getByLabel('PIN', { exact: true }).fill('1234');
  await page.click('button:has-text("Gravar PIN")');
  await page.locator('.erp-feedback.error').first().waitFor(); // sequência recusada
  await page.getByLabel('PIN', { exact: true }).fill(pin);
  await page.click('button:has-text("Gravar PIN")');
  await sucesso('PIN gravado');
  await page.getByText('Novo PIN (há PIN cadastrado)').waitFor();
  await page.click('button:has-text("← Lista")');
  return codigo;
}

try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFUN0100`, { waitUntil: 'domcontentloaded' });
  await page.locator('.func-lista').waitFor();

  // 1. Regras e habilitação exigida na operação (Cadastros de apoio).
  await page.click('button:has-text("Cadastros de apoio")');
  await aba('Habilitações');
  await page.getByLabel('Exigir PIN no apontamento').selectOption('S');
  await page.getByLabel('Política de habilitação').selectOption('WARN');
  await page.click('button:has-text("Gravar regras")');
  await sucesso('Regras gravadas');
  const hab = page.locator('.erp-fieldset', { has: page.locator('.erp-fieldset-head', { hasText: /^Habilitações$/ }) });
  await campo('Código', hab).fill(HAB);
  await campo('Nome', hab).fill(`${OPERACAO} habilitado ${s}`);
  await campo('Validade', hab).fill('12');
  await lookup(hab.locator('.erp-field', { has: page.locator('label', { hasText: 'Exigida nas operações' }) }), OPERACAO);
  await page.click('button:has-text("+ Incluir habilitação")');
  const linhaHab = page.locator('tr', { hasText: HAB });
  await linhaHab.waitFor();
  assert.match(await linhaHab.textContent(), new RegExp(OPERACAO));
  console.log(`  ✓ regras gravadas (PIN exigido, avisar) e habilitação ${HAB} exigida em ${OPERACAO}`);

  // 2. Operador com crachá e PIN; ajudante com PIN.
  await page.click('button:has-text("← Funcionários")');
  const codOperador = await admitir(OPERADOR, '2580');
  await admitir(AJUDANTE, '1470');
  console.log(`  ✓ operador ${codOperador} com crachá ${CRACHA} e PIN; PIN em sequência recusado`);

  // 3. Apontamento na OF: PIN errado recusado; certo, sem habilitação, avisa.
  await page.goto(`${APP}/#/screen/VPRO0900`, { waitUntil: 'networkidle' });
  await page.locator('.erp-list-row').filter({ has: page.locator('.erp-list-code', { hasText: new RegExp(`^(↳ )?OF ${OF}$`) }) }).first().click();
  await page.waitForSelector('.vpl-record-title');
  await aba('Execução');
  await page.locator('#ap-prod').fill('1');
  await page.locator('#ap-cracha').fill(CRACHA);
  await page.locator('#ap-pin').fill('9999');
  await page.click('button:has-text("Registrar apontamento")');
  await page.locator('.erp-feedback.error', { hasText: 'não confere' }).first().waitFor();
  console.log('  ✓ PIN errado recusado');
  await page.locator('#ap-pin').fill('2580');
  await page.locator('#ap-horas').fill('2');
  await page.click('button:has-text("+ Ajudante")');
  await lookup(page.locator('.erp-field', { has: page.locator('label', { hasText: 'Ajudante 1' }) }), AJUDANTE);
  await page.locator('#aj-horas-0').fill('1');
  await page.locator('#aj-pin-0').fill('1470');
  await page.click('button:has-text("Registrar apontamento")');
  await page.locator('.erp-feedback', { hasText: 'Atenção' }).first().waitFor();
  const aviso = await page.locator('.erp-feedback').first().textContent();
  assert.match(aviso, new RegExp(OPERADOR));
  assert.match(aviso, new RegExp(AJUDANTE));
  const linhaAp = page.locator('tr', { hasText: OPERADOR }).first();
  await linhaAp.waitFor();
  assert.match(await linhaAp.textContent(), new RegExp(`${OPERADOR} · 2 h.*${AJUDANTE} · 1 h`));
  console.log('  ✓ apontamento com operador (crachá+PIN) e ajudante, horas por pessoa, aviso de habilitação');

  // 4. Posto: crachá + PIN; o código de barras da etapa vem da própria OF.
  await page.locator('tr', { hasText: OPERACAO }).first().click();
  await page.getByRole('button', { name: 'Código de barras da etapa' }).first().click();
  await sucesso('Código de barras da etapa');
  const token = await page.locator('#lt-token').inputValue();
  assert.ok(token.length > 10, 'token não gerado');
  await page.goto(`${APP}/#/screen/VPRO0950`, { waitUntil: 'networkidle' });
  if (await page.getByRole('button', { name: 'Pronto' }).count()) await page.getByRole('button', { name: 'Pronto' }).click();
  await page.getByLabel('Código lido').fill(token);
  await page.getByRole('button', { name: 'Abrir' }).click();
  await page.getByLabel('Crachá').fill(CRACHA);
  await page.getByLabel('PIN').fill('2580');
  await page.getByRole('button', { name: /Apontar 1 boa/ }).click();
  await page.getByText(`Apontado na OF`).waitFor();
  assert.equal(await page.getByLabel('PIN').count(), 0);
  await page.screenshot({ path: `${SHOTS}/chao-de-fabrica-posto.png` });
  console.log('  ✓ posto apontou pelo crachá com PIN');

  const reais = erros.filter((e) => !(/status of 404/.test(e) && tolerados-- > 0) && !/status of 4(09|22|03)/.test(e));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK chão de fábrica');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/chao-de-fabrica-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
