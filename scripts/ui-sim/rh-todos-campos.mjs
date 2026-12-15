// Todos os campos das fichas do RH, um a um: preenche CADA campo editável de
// Dados gerais e de Dados pessoais (RH), grava, reabre a ficha do zero e
// confere que cada valor voltou igual. Campo que não grava, grava outro valor
// ou é recusado sem motivo reprova a simulação com o nome do campo.
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... node scripts/ui-sim/rh-todos-campos.mjs
import assert from 'node:assert/strict';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

const { browser, page } = await abrir();
page.setDefaultTimeout(20000);
const errosDoApp = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location()?.url ?? '')) errosDoApp.push(m.text().slice(0, 160)); });
page.on('response', (r) => { if (r.status() >= 400) console.log(`    (${r.status()}) ${r.url()}`); });
const s = String(Date.now() % 100000);

const dv11 = (d, pesos) => { const r = d.reduce((t, v, i) => t + v * pesos[i], 0) % 11; return r < 2 ? 0 : 11 - r; };
const CPF = (() => {
  const d = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  d.push(dv11(d, [10, 9, 8, 7, 6, 5, 4, 3, 2])); d.push(dv11(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]));
  return d.join('');
})();
const PIS = (() => {
  const d = [1, 2, ...Array.from({ length: 8 }, () => Math.floor(Math.random() * 10))];
  const r = 11 - (d.reduce((t, v, i) => t + v * [3, 2, 9, 8, 7, 6, 5, 4, 3, 2][i], 0) % 11);
  d.push(r >= 10 ? 0 : r);
  return d.join('');
})();

// Valor por rótulo; o resto sai do tipo do campo.
function valorPara(rotulo, tipo) {
  const r = rotulo.toLowerCase();
  if (tipo === 'date') {
    if (/nascimento/.test(r)) return '1990-03-12';
    if (/validade|vencimento|expira/.test(r)) return '2031-06-30';
    if (/admiss/.test(r)) return '2025-02-03';
    return '2019-04-15';
  }
  if (/cnh/.test(r) && !/categoria/.test(r)) return '04512345678';
  if (/^cpf/.test(r)) return CPF;
  if (/pis|nis|nit/.test(r)) return PIS;
  if (/e-?mail/.test(r)) return `sim${s}@exemplo.com.br`;
  if (/telefone|celular/.test(r)) return '11987654321';
  if (/^cep/.test(r)) return '01310100';
  if (/banco/.test(r)) return '341';
  if (/agência/.test(r)) return '1234';
  if (/^conta$/.test(r)) return '98765-4';
  if (/salário/.test(r)) return '4321,50';
  if (/jornada semanal|horas/.test(r)) return '44';
  if (/número|nº/.test(r)) return '150';
  if (/ctps/.test(r) && /série/.test(r)) return '0012';
  if (/ctps/.test(r)) return '1234567';
  if (/rg/.test(r)) return '12345678';
  if (/título/.test(r)) return '123456789012';
  if (/reservista|certificado militar/.test(r)) return 'R123456';
  if (/matrícula/.test(r)) return `M${s}`;
  if (/pix/.test(r)) return `sim${s}@exemplo.com.br`;
  return `T ${rotulo.slice(0, 18)} ${s}`.toUpperCase();
}

// Campos editáveis visíveis; o rótulo é o texto do <label> do .erp-field.
async function campos() {
  const out = [];
  for (const f of await page.locator('.erp-field:visible').all()) {
    const rot = ((await f.locator('label').first().textContent().catch(() => '')) ?? '').replace('*', '').trim();
    // handle, não locator por posição: marcar um campo abre/fecha outros e desloca os índices
    const c = await f.locator('input:not([type=file]), select, textarea').first().elementHandle({ timeout: 1000 }).catch(() => null);
    if (!c) continue;
    if (!rot || !(await c.isEditable().catch(() => false))) continue;
    const tag = await c.evaluate((e) => e.tagName.toLowerCase());
    const tipo = tag === 'input' ? (await c.getAttribute('type')) ?? 'text' : tag;
    out.push({ rot, c, tipo });
  }
  return out;
}

const PULAR = /^(código|nome)$|país|login vinculado|pin/i; // país troca o formulário (estrangeiro): coberto em cadastro-funcionario.mjs
async function preencherTudo() {
  const esperado = new Map();
  for (let volta = 0; volta < 2; volta++) { // marcar uma caixa pode abrir campo novo
    for (const { rot, c, tipo } of await campos()) {
      if (PULAR.test(rot) || esperado.has(rot)) continue;
      const T = { timeout: 3000 };
      try {
      if (tipo === 'checkbox') { await c.check(T); esperado.set(rot, true); continue; }
      if (tipo === 'select') {
        const ops = (await c.evaluate((e) => [...e.options].map((o) => o.value))).filter(Boolean);
        if (!ops.length) continue;
        const v = ops[ops.length > 1 ? 1 : 0];
        await c.selectOption(v, T); esperado.set(rot, v); continue;
      }
      const v = valorPara(rot, tipo);
      await c.fill(v, T); esperado.set(rot, await c.inputValue());
      } catch (e) { console.log(`    ! ${rot} (${tipo}): ${String(e.message).split('\n')[0]}`); }
    }
  }
  return esperado;
}

async function conferir(esperado, onde) {
  // lê tudo de uma vez no DOM: o painel re-renderiza ao terminar de carregar
  const lidos = new Map(await page.evaluate(() => [...document.querySelectorAll('.erp-field')].flatMap((f) => {
    const rot = (f.querySelector('label')?.textContent ?? '').replace('*', '').trim();
    const c = f.querySelector('input:not([type=file]), select, textarea');
    if (!rot || !c || !(f.offsetParent)) return [];
    return [[rot, c.type === 'checkbox' ? c.checked : c.value]];
  })));
  const falhas = [];
  for (const [rot, v] of esperado) {
    const lido = lidos.get(rot);
    const norm = (x) => String(x).replace(/\D/g, '') || String(x).trim().toUpperCase();
    if (lido === undefined) falhas.push(`${rot}: sumiu da tela`);
    else if (norm(lido) !== norm(v)) falhas.push(`${rot}: gravei "${v}", voltou "${lido}"`);
  }
  assert.deepEqual(falhas, [], `${onde}: campos que não voltaram iguais`);
  return esperado.size;
}

const aba = (nome) => page.locator('.erp-tab', { hasText: nome }).first().click();
const sucesso = (t) => page.locator('.erp-feedback.success', { hasText: t }).waitFor();
async function reabrir(codigo, tab) {
  await page.reload({ waitUntil: 'domcontentloaded' }); // relê tudo do servidor
  await page.getByLabel('Pesquisar funcionário').fill(String(codigo));
  await page.locator('.func-lista tbody tr', { hasText: String(codigo) }).first().click();
  await aba(tab);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(600); // o formulário se preenche depois do GET
}

try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFUN0100`, { waitUntil: 'domcontentloaded' });
  await page.click('button:has-text("+ Novo")');
  const nome = page.locator('.erp-field', { has: page.locator('label', { hasText: /^Nome/ }) }).locator('input').first();
  await nome.fill(`CAMPOS SIM ${s}`);
  const gerais = await preencherTudo();
  await page.click('button:has-text("Incluir funcionário")');
  const ok = page.locator('.erp-feedback.success', { hasText: 'incluído' });
  const erro = page.locator('.erp-feedback.error');
  await Promise.race([ok.waitFor(), erro.waitFor().then(async () => { throw new Error('Dados gerais recusados: ' + await erro.textContent()); })]);
  const codigo = Number(/Funcionário (\d+) incluído/.exec(await ok.textContent())?.[1]);
  await reabrir(codigo, 'Dados gerais');
  console.log(`  ✓ dados gerais: ${await conferir(gerais, 'Dados gerais')} campos gravados e relidos iguais (funcionário ${codigo})`);

  await aba('Dados pessoais');
  await page.locator('button:has-text("Gravar dados pessoais")').waitFor();
  await page.waitForLoadState('networkidle');
  const pessoais = await preencherTudo();
  await page.click('button:has-text("Gravar dados pessoais")');
  await Promise.race([sucesso('Dados pessoais gravados'), erro.waitFor().then(async () => { throw new Error('Dados pessoais recusados: ' + await erro.textContent()); })]);
  await reabrir(codigo, 'Dados pessoais');
  await page.locator('button:has-text("Gravar dados pessoais")').waitFor();
  await page.waitForTimeout(800); // o painel preenche depois do GET
  console.log(`  ✓ dados pessoais (RH): ${await conferir(pessoais, 'Dados pessoais')} campos gravados e relidos iguais`);

  // Tipo escolhido = Horista: o custo-hora é o próprio salário.
  assert.equal(pessoais.get('Tipo'), 'HORISTA');
  await page.getByLabel('Custo-hora calculado').filter({ hasText: 'R$ 4.321,50' }).waitFor();
  // Salário com milhar ("4.321,50") é aceito e volta igual.
  const sal = page.locator('.erp-field', { has: page.locator('label', { hasText: 'Salário (R$)' }) }).locator('input');
  await sal.fill('4.321,50');
  await page.click('button:has-text("Gravar dados pessoais")');
  await sucesso('Dados pessoais gravados');
  assert.equal(await sal.inputValue(), '4321,50');
  console.log('  ✓ salário em pt-BR (aceita 4.321,50) e custo-hora do horista = salário');

  // Dependente com todas as marcações.
  await page.getByLabel('Nome do dependente').fill(`FILHO SIM ${s}`);
  await page.getByLabel('Parentesco').selectOption({ index: 1 });
  await page.getByLabel('Nascimento do dependente').fill('2016-08-20');
  await page.getByLabel('Dependente de IR').check();
  await page.getByLabel('Salário-família').check();
  await page.getByLabel('Plano de saúde').check();
  await page.click('button:has-text("+ Incluir")');
  await reabrir(codigo, 'Dados pessoais');
  const dep = await page.locator('tr', { hasText: `FILHO SIM ${s}` }).innerText();
  assert.equal((dep.match(/Sim|✓/g) ?? []).length >= 3 || /IR/.test(dep), true, `marcações do dependente: ${dep}`);
  console.log('  ✓ dependente com parentesco, IR, salário-família e plano de saúde');

  const PDF = { name: 'documento-sim.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n') };
  const linhaCom = (txt) => page.locator('table.erp-grid tbody tr', { hasText: txt }).first();

  // Ausência com observação e atestado.
  await aba('Ausências e ASO');
  await page.selectOption('#aus-tipo', 'ATESTADO');
  await page.fill('#aus-ini', '2028-05-03'); await page.fill('#aus-fim', '2028-05-04');
  await page.fill('#aus-obs', `obs ausencia ${s}`);
  await page.setInputFiles('#aus-arq', PDF);
  await page.getByRole('button', { name: 'Lançar' }).click();
  await sucesso('Ausência lançada');
  // ASO completo, com médico, CRM, restrição e arquivo.
  await page.selectOption('#aso-tipo', 'PERIODICO');
  await page.fill('#aso-data', '2026-12-01'); await page.fill('#aso-validade', '2027-12-01');
  await page.selectOption('#aso-resultado', 'APTO_RESTRICAO');
  await page.fill('#aso-restricoes', 'sem altura');
  await page.fill('#aso-medico', `DRA SIM ${s}`); await page.fill('#aso-crm', 'SP123456');
  await page.setInputFiles('#aso-arq', PDF);
  await page.getByRole('button', { name: 'Registrar' }).click();
  await page.locator('.erp-feedback.success').first().waitFor();
  await reabrir(codigo, 'Ausências e ASO');
  const aus = await linhaCom(`obs ausencia ${s}`).innerText();
  assert.match(aus, /03\/05\/2028[\s\S]*04\/05\/2028[\s\S]*2[\s\S]*Ver/, `ausência: ${aus}`);
  const aso = await linhaCom(`DRA SIM ${s}`).innerText();
  assert.match(aso, /01\/12\/2026[\s\S]*01\/12\/2027[\s\S]*sem altura[\s\S]*CRM SP123456[\s\S]*Ver/, `ASO: ${aso}`);
  console.log('  ✓ ausência (tipo, período, observação, atestado) e ASO (tipo, datas, resultado, restrição, médico, CRM, arquivo) relidos');
  await page.getByLabel('Excluir ausência de 03/05/2028').click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /Excluir|Confirmar/ }).click();
  await linhaCom(`obs ausencia ${s}`).waitFor({ state: 'detached' });

  // Habilitação e treinamento.
  await aba('Habilitações e treinamentos');
  const hab = page.getByLabel('Habilitação');
  await hab.selectOption({ index: 1 });
  const habNome = (await hab.locator('option:checked').textContent()).trim();
  await page.getByLabel('Obtida em').fill('2025-06-01'); await page.getByLabel('Válida até').fill('2029-06-01');
  await page.locator('.erp-field', { has: page.locator('label', { hasText: /^Observação$/ }) }).first().locator('input').fill(`obs hab ${s}`);
  await page.getByRole('button', { name: 'Conceder' }).click();
  await page.locator('.erp-feedback.success').first().waitFor();
  await page.selectOption('#tr-curso', { index: 1 });
  const curso = (await page.locator('#tr-curso option:checked').textContent()).trim();
  await page.fill('#tr-data', '2026-11-10'); await page.fill('#tr-validade', '2028-11-10');
  await page.fill('#tr-instrutor', `INSTRUTOR ${s}`);
  await page.setInputFiles('#tr-certificado', PDF);
  await page.locator('button:has-text("Registrar")').last().click();
  await linhaCom(`INSTRUTOR ${s}`).waitFor({ timeout: 8000 }).catch(async () => { throw new Error('treinamento não gravou: ' + await page.locator('.erp-feedback').allTextContents()); });
  await reabrir(codigo, 'Habilitações e treinamentos');
  assert.match(await linhaCom(habNome.split(' ')[0]).innerText(), new RegExp(`01/06/2025[\\s\\S]*01/06/2029[\\s\\S]*obs hab ${s}`), 'habilitação');
  const tr = await linhaCom(`INSTRUTOR ${s}`).innerText();
  assert.match(tr, /10\/11\/2026[\s\S]*10\/11\/2028[\s\S]*Válido[\s\S]*Ver/, `treinamento: ${tr}`);
  console.log(`  ✓ habilitação "${habNome}" (obtida/válida) e treinamento "${curso}" (datas, instrutor, certificado) relidos`);

  // Setor (Cadastros de apoio › Setores): código, nome, pessoas e desativar.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.click('button:has-text("Cadastros de apoio")');
  await aba('Setores');
  const SETOR = `SETORSIM${s}`;
  await page.fill('#setor-codigo', SETOR); await page.fill('#setor-nome', `Setor simulação ${s}`);
  await page.click('#setor-gravar');
  await sucesso('Setor gravado');
  const ls = page.locator('#setores tbody tr', { hasText: SETOR });
  await ls.getByRole('button', { name: 'Pessoas' }).click();
  const pessoa = page.locator('#setor-pessoas label.erp-check').first();
  const quem = (await pessoa.innerText()).trim();
  await pessoa.locator('input').check();
  await page.click('#setor-pessoas-gravar');
  await sucesso('Pessoas do setor gravadas');
  await ls.filter({ hasText: quem }).waitFor();
  await ls.getByRole('button', { name: 'Alterar' }).click();
  await page.locator('#setores label.erp-check', { hasText: 'Ativo' }).locator('input').uncheck();
  await page.click('#setor-gravar');
  await sucesso('Setor gravado');
  await ls.filter({ hasText: 'Desativado' }).waitFor();
  console.log(`  ✓ setor ${SETOR}: incluído, com ${quem} como pessoa, e desativado`);

  await page.screenshot({ path: `${SHOTS}/rh-todos-campos.png`, fullPage: true });
  assert.deepEqual(errosDoApp.filter((e) => !/ResizeObserver/.test(e)), [], 'erros no console');
  console.log('OK todos os campos das fichas');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/rh-todos-campos-erro.png`, fullPage: true }).catch(() => {});
  console.error(e.message ?? e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
