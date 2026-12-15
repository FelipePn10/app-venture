// Fase D do cadastro de funcionário pela TELA, contra a API de verdade:
// cadastro do EPI com CA e do treinamento (Cadastros de apoio), entrega de EPI que
// baixa o estoque, troca vencida, ficha NR-6, ferramenta em posse, pendências
// só de devolução no desligamento, devoluções, treinamento que concede a
// habilitação e a matriz de competências do setor.
//
// Pré-requisitos na base (o script não cria estoque nem ferramenta):
//   EPI_ITEM_NAME (padrão "LUVA NITRILICA SIM") com saldo no almoxarifado 1,
//   número de série "TQ-SIM-01" ativo e livre, habilitação "NRSIM" e o setor
//   "Montagem Sim".
//
// Uso: APP_URL=... EMAIL=... PASSWORD=... node scripts/ui-sim/epi-treinamentos.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

mkdirSync(SHOTS, { recursive: true });
const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
// O headless não imprime: conta as chamadas e solta o "afterprint".
await page.addInitScript(() => { window.__impressoes = 0; window.print = () => { window.__impressoes++; }; });
let tolerados = 0;
page.on('console', (m) => { if (m.type() === 'error' && /404/.test(m.text()) && /favicon\.ico$/.test(m.location().url)) tolerados++; });
const s = String(Date.now() % 100000);
const NOME = `EPI SIM ${s}`;
const ITEM = process.env.EPI_ITEM_NAME ?? 'LUVA NITRILICA SIM';
const CURSO = `NR12S${s}`;

const campo = (rotulo) => page.locator('.erp-field', { has: page.locator('label', { hasText: rotulo }) }).locator('input, select, textarea').first();
const aba = (nome) => page.locator('.erp-tab', { hasText: new RegExp(`^${nome}$`) }).first().click();
const sucesso = (texto) => page.locator('.erp-feedback.success', { hasText: texto }).first().waitFor();
const bloco = (titulo) => page.locator('.erp-fieldset', { has: page.locator('.erp-fieldset-head', { hasText: titulo }) }).first();
async function lookup(rotulo, texto) {
  await page.locator('.erp-field', { has: page.locator('label', { hasText: rotulo }) }).locator('.erp-lookup-control').first().click();
  await page.locator('.erp-lookup-panel input').fill(texto);
  await page.locator('.erp-lookup-panel .erp-lookup-item', { hasText: texto }).first().click();
}
const opcao = async (sel, contem) => {
  await sel.locator('option', { hasText: contem }).first().waitFor({ state: 'attached' }).catch(() => {});
  const t = (await sel.locator('option').allTextContents()).find((x) => x.includes(contem));
  assert.ok(t, `opção "${contem}" não aparece`);
  await sel.selectOption({ label: t });
};

try {
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFUN0100`, { waitUntil: 'domcontentloaded' });
  await page.locator('.func-lista').waitFor();

  // Cadastros de apoio: EPI com CA e o treinamento que concede a habilitação.
  await page.click('button:has-text("Cadastros de apoio")');
  const episCarregados = page.waitForResponse((r) => r.url().endsWith('/api/employee/epi-items') && r.request().method() === 'GET');
  await aba('EPIs');
  const jaExiste = (await (await episCarregados).json()).some((e) => e.item_name === ITEM);
  const epiExistente = bloco('EPIs (item do estoque com CA)').locator('tbody tr', { hasText: ITEM });
  if (jaExiste) await epiExistente.getByRole('button', { name: 'Editar' }).click(); // rodada repetida
  else await lookup('Item', ITEM);
  await page.fill('#epi-ca', '41503');
  await page.fill('#epi-validade', '2027-06-30');
  await page.fill('#epi-troca', '30');
  await bloco('EPIs (item do estoque com CA)').getByRole('button', { name: /Incluir|Atualizar/ }).click();
  await sucesso('EPI gravado');
  await aba('Treinamentos');
  await page.fill('#cur-codigo', CURSO);
  await page.fill('#cur-nome', 'Operação segura de máquinas');
  await page.fill('#cur-validade', '12');
  await page.fill('#cur-horas', '8');
  await opcao(page.locator('#cur-hab'), 'NRSIM');
  await bloco('Treinamentos (cursos)').getByRole('button', { name: 'Incluir' }).click();
  await sucesso('Treinamento gravado');
  assert.match(await bloco('Treinamentos (cursos)').locator('tr', { hasText: CURSO }).textContent(), /Operação segura de máquinas\s*8/);
  console.log('  ✓ EPI com CA e treinamento que concede a habilitação cadastrados');

  // Admissão no setor.
  await page.click('button:has-text("← Funcionários")');
  await page.click('button:has-text("+ Novo")');
  await campo('Nome').fill(NOME);
  await campo('Admissão').fill('2026-01-05');
  await opcao(campo('Setor'), 'Montagem Sim');
  await page.click('button:has-text("Incluir funcionário")');
  await sucesso('incluído');

  // Foto: a tela reduz e envia; aparece no lugar das iniciais.
  // Uma foto grande (800×600) desenhada no próprio navegador: a tela tem de reduzir.
  const png = Buffer.from(await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 800; c.height = 600;
    const g = c.getContext('2d'); g.fillStyle = '#2b7a4b'; g.fillRect(0, 0, 800, 600); g.fillStyle = '#fff'; g.fillRect(300, 150, 200, 300);
    return c.toDataURL('image/png').split(',')[1];
  }), 'base64');
  const fotoSalva = page.waitForResponse((r) => /\/photo$/.test(r.url()) && r.request().method() === 'PUT');
  await page.getByLabel('Escolher foto').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png });
  const resp = await fotoSalva;
  assert.equal(resp.status(), 200);
  assert.equal(resp.request().headers()['content-type'], 'image/jpeg');
  await page.locator('.func-foto img').waitFor();
  console.log('  ✓ foto reduzida, gravada e exibida');
  await page.getByLabel('Apagar foto').click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /Apagar|Confirmar|Excluir/ }).click().catch(() => {});
  await page.locator('.func-foto img').waitFor({ state: 'detached' });
  await page.getByLabel('Escolher foto').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png });
  await page.locator('.func-foto img').waitFor();
  console.log('  ✓ foto apagada e incluída de novo');

  // Entrega com data antiga: a troca (30 dias) já venceu.
  await aba('EPI e ferramentas');
  await opcao(page.locator('#epi-item'), ITEM);
  await page.fill('#epi-qtd', '2');
  // Sem campo de almoxarifado: o sistema acha onde o EPI tem saldo e diz de onde saiu.
  assert.equal(await page.locator('label', { hasText: 'Sai do almoxarifado' }).count(), 0);
  await page.fill('#epi-data', '2026-11-01');
  await page.fill('#epi-lote', 'LOTE-SIM-77');
  await page.getByRole('button', { name: 'Entregar', exact: true }).click();
  await page.locator('.erp-feedback.success', { hasText: /EPI entregue e baixado do estoque \(saiu de .+\)/ }).waitFor();
  const entrega = bloco(`EPIs de ${NOME}`).locator('tbody tr').first();
  assert.match(await entrega.textContent(), /lote LOTE-SIM-77.*41503.*Almoxarifado.*Troca vencida/);
  // CA vencido: a tela trava antes do servidor.
  await page.fill('#epi-data', '2027-07-01');
  await opcao(page.locator('#epi-item'), ITEM);
  await page.getByText(/venceu em 30\/06\/2027/).waitFor();
  assert.ok(await page.getByRole('button', { name: 'Entregar', exact: true }).isDisabled());
  console.log('  ✓ EPI entregue, troca vencida sinalizada e CA vencido barrado');

  // Assinatura do recebimento: o funcionário digita o PIN do crachá.
  await page.getByRole('group', { name: 'Assinar recebimento do EPI' }).waitFor(); // abre sozinho depois da entrega
  await aba('Acesso e funções');
  await page.getByLabel('PIN', { exact: true }).fill('5973');
  await page.getByRole('button', { name: 'Gravar PIN' }).click();
  await sucesso('PIN gravado');
  await aba('EPI e ferramentas');
  await entrega.getByRole('button', { name: 'Assinar' }).click();
  await page.locator('#epi-pin').fill('5973');
  await page.getByRole('button', { name: 'Assinar recebimento' }).click();
  await sucesso('assinado pelo funcionário');
  await entrega.locator('.erp-badge', { hasText: 'Assinado' }).waitFor();
  assert.match(await entrega.locator('.erp-badge', { hasText: 'Assinado' }).getAttribute('title'), /código [0-9a-f]{64}/);
  console.log('  ✓ recebimento do EPI assinado com o PIN do crachá (código de verificação na ficha)');

  // Ficha NR-6.
  await page.getByRole('button', { name: 'Imprimir ficha NR-6' }).click();
  await page.waitForFunction(() => window.__impressoes > 0);
  const ficha = await page.locator('.ficha-epi-impressao').textContent();
  assert.match(ficha, new RegExp(NOME));
  assert.match(ficha, /41503/);
  assert.match(ficha, /NR-6, item 6\.6\.1/);
  assert.match(ficha, /Empresa:/);
  assert.match(ficha, /lote LOTE-SIM-77/);
  if (process.env.REVISAO_DIR) { await page.emulateMedia({ media: 'print' }); await page.pdf({ path: `${process.env.REVISAO_DIR}/ficha-nr6-epi.pdf`, format: 'A4', printBackground: true }); await page.emulateMedia({ media: 'screen' }); }
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.locator('.ficha-epi-impressao').waitFor({ state: 'detached' });
  console.log('  ✓ ficha NR-6 montada com o CA e o termo');

  // Ferramenta em posse.
  await opcao(page.locator('#ferr-serie'), 'TQ-SIM-01');
  await page.fill('#ferr-devolver', '2027-01-15');
  await page.click('button:has-text("Entregar ferramenta")');
  await sucesso('Ferramenta entregue');
  assert.match(await bloco('Ferramentas em posse').locator('tbody').textContent(), /TQ-SIM-01.*15\/01\/2027/);
  console.log('  ✓ ferramenta entregue ao funcionário');

  // Desligamento: as duas aparecem como devolução, sem caixa para passar.
  await aba('Desligamento');
  for (const rot of ['EPIs em uso', 'Ferramentas em posse']) {
    const l = page.locator('tr', { hasText: rot });
    await l.waitFor();
    assert.match(await l.textContent(), /devolução \(não passa para outra pessoa\)/);
    assert.equal(await l.locator('input[type=checkbox]').count(), 0);
  }
  console.log('  ✓ EPI e ferramenta listados no desligamento como devolução');

  // Devoluções.
  await aba('EPI e ferramentas');
  await bloco(`EPIs de ${NOME}`).getByRole('button', { name: 'Devolver' }).click();
  await page.selectOption('#dev-motivo', 'DANIFICADO');
  await page.fill('#dev-data', '2026-11-20');
  await page.getByRole('button', { name: 'Confirmar devolução' }).click();
  await sucesso('Devolução registrada');
  assert.match(await entrega.textContent(), /Devolvido/);
  assert.match(await entrega.textContent(), /20\/11\/2026/);
  await bloco('Ferramentas em posse').getByRole('button', { name: 'Devolver' }).click();
  await sucesso('Ferramenta devolvida');
  await aba('Desligamento');
  await page.getByText('Nada em aberto com este funcionário.').waitFor();
  console.log('  ✓ devoluções registradas e nada mais em aberto');

  // Treinamento concede a habilitação.
  await aba('Habilitações e treinamentos');
  await opcao(page.locator('#tr-curso'), CURSO);
  // Certificado em PDF junto com o registro.
  const pdfMin = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
  await page.setInputFiles('#tr-certificado', { name: 'certificado-nr12.pdf', mimeType: 'application/pdf', buffer: pdfMin });
  await page.getByRole('button', { name: 'Registrar' }).click();
  await sucesso('habilitação NR-12 simulação concedida/renovada');
  await page.locator('tr', { hasText: 'NRSIM' }).getByText('Válida').first().waitFor();
  const linhaTr = bloco('Treinamentos').locator('tbody tr', { hasText: CURSO });
  const certificado = page.waitForResponse((r) => /\/trainings\/\d+\/certificate$/.test(r.url()) && r.request().method() === 'GET');
  await linhaTr.getByRole('button', { name: 'Ver' }).click();
  assert.equal((await certificado).status(), 200);
  await page.keyboard.press('Escape');
  // Tirar e anexar de novo pela linha.
  await linhaTr.getByRole('button', { name: `Tirar certificado de ${CURSO}` }).click();
  await page.getByRole('alertdialog', { name: 'Tirar certificado' }).getByRole('button', { name: 'Tirar' }).click();
  await sucesso('Certificado retirado');
  const seletor = page.waitForEvent('filechooser');
  await linhaTr.getByRole('button', { name: 'Anexar' }).click();
  await (await seletor).setFiles({ name: 'certificado-2.pdf', mimeType: 'application/pdf', buffer: pdfMin });
  await sucesso('Certificado anexado');
  await linhaTr.getByRole('button', { name: 'Ver' }).waitFor();
  console.log('  ✓ treinamento registrado concedeu a habilitação; certificado anexado, visto, tirado e reanexado');

  // Matriz do setor.
  await page.click('button:has-text("Cadastros de apoio")');
  await aba('Exigências do setor');
  await page.getByText('Para que serve:').waitFor();
  await page.selectOption('#mat-setor', { label: 'Montagem Sim' });
  await page.locator('label.erp-check', { hasText: 'NRSIM' }).locator('input').check();
  await page.getByRole('button', { name: 'Gravar exigências' }).click();
  await sucesso('Exigências do setor gravadas');
  await page.getByText('3. Grade completa').click();
  const matriz = page.getByRole('table', { name: 'Matriz de competências' });
  await matriz.locator('th', { hasText: 'NRSIM *' }).waitFor();
  assert.match(await matriz.locator('tr', { hasText: NOME }).textContent(), /Válida/);
  assert.doesNotMatch(await bloco('2. O que está irregular').textContent(), new RegExp(NOME));
  console.log('  ✓ exigências do setor: explicação, resumo do irregular e grade com a pessoa em dia');

  // Desativar pede confirmação (bloqueia o login); cancelar não muda nada.
  await page.click('button:has-text("← Funcionários")');
  const linhaFunc = page.locator('tr').filter({ has: page.locator('td:nth-child(2)', { hasText: new RegExp(`^${NOME}$`) }) });
  await linhaFunc.getByRole('button', { name: 'Desativar' }).click();
  await page.getByText('o login ligado a ele deixa de entrar nesta empresa').waitFor();
  await page.getByRole('alertdialog', { name: 'Desativar funcionário' }).getByRole('button', { name: 'Voltar' }).click();
  assert.match(await linhaFunc.textContent(), /Ativo/);
  console.log('  ✓ desativar pede confirmação');

  const reais = erros.filter((e) => !(/status of 404/.test(e) && tolerados-- > 0));
  assert.deepEqual(reais, [], `erros no console: ${reais.join(' | ')}`);
  console.log('OK EPI, ferramentas, treinamentos e matriz');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/epi-treinamentos-erro.png`, fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
