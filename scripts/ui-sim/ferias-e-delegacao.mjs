// Período aquisitivo e delegação de aprovação (migração 551), dirigidos pela TELA.
//
// 1. Admin (ligado a um funcionário) lança férias na ficha (VFUN0100 › Ausências e ASO):
//    sai do período aquisitivo mais antigo com saldo, avisa dos dias em dobro e
//    indica o substituto nas aprovações; a parte que deixaria sobra < 5 é recusada.
// 2. VAPR0100 › Delegações: a delegação da ausência aparece vigente; outra no
//    mesmo período é recusada.
// 3. O substituto (USER) vê a solicitação do admin como "sua vez — substituindo",
//    reprova como substituto e o histórico mostra "em nome de".
// Prepara e desfaz tudo pelo banco (DB_URL).
//
// Uso: APP_URL=... EMAIL=admin PASSWORD=... USER_EMAIL=... USER_PASSWORD=... DB_URL=... node scripts/ui-sim/ferias-e-delegacao.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { abrir, entrar, APP, SHOTS } from './nav.mjs';

const DB = process.env.DB_URL;
assert.ok(DB, 'DB_URL é obrigatório (prepara e desfaz o cenário)');
const sql = (q) => execFileSync('psql', [DB, '-v', 'ON_ERROR_STOP=1', '-Atqc', q], { encoding: 'utf8' }).trim();
const TITULAR = process.env.TITULAR_CODE ?? '1006'; // funcionário ligado ao login do admin
const SUBST = process.env.SUBST_CODE ?? '1005'; // funcionário ligado ao USER
const hoje = sql('SELECT CURRENT_DATE');
const dia = (n) => sql(`SELECT (CURRENT_DATE + ${n})::text`);
const br = (d) => d.split('-').reverse().join('/');

const admin = sql(`SELECT id FROM users WHERE email = '${process.env.EMAIL}'`);
const usuario = sql(`SELECT id FROM users WHERE email = '${process.env.USER_EMAIL}'`);
const operador = sql(`SELECT u.id FROM users u JOIN user_enterprises ue ON ue.user_id = u.id AND ue.enterprise_id = 1
  WHERE u.id NOT IN ('${admin}', '${usuario}') AND u.is_active LIMIT 1`);
const antes = sql(`SELECT string_agg(code || '|' || COALESCE(user_id::text, '') || '|' || COALESCE(admission_date::text, ''), ';')
  FROM employees WHERE enterprise_id = 1 AND code IN (${TITULAR}, ${SUBST})`);
const ligados = sql(`SELECT string_agg(code::text || '|' || user_id::text, ';') FROM employees WHERE enterprise_id = 1 AND user_id IN ('${admin}', '${usuario}') AND code NOT IN (${TITULAR}, ${SUBST})`);
let politica = '';
let solicitacao = '';

const { browser, page, erros } = await abrir();
page.setDefaultTimeout(25000);
const aba = (nome) => page.locator('.erp-tab', { hasText: new RegExp(`^${nome}`) }).first().click();
const bloco = (titulo) => page.locator('.erp-fieldset', { has: page.locator('.erp-fieldset-head', { hasText: titulo }) });
const sucesso = (txt) => page.locator('.erp-feedback.success', { hasText: txt }).first().waitFor();
const erro = (txt) => page.locator('.erp-feedback.error', { hasText: txt }).first().waitFor();

try {
  // Cenário: os dois logins ganham um funcionário; o titular foi admitido há quase 3 anos.
  if (ligados) sql(`UPDATE employees SET user_id = NULL WHERE enterprise_id = 1 AND user_id IN ('${admin}', '${usuario}') AND code NOT IN (${TITULAR}, ${SUBST})`);
  sql(`UPDATE employees SET user_id = '${admin}', admission_date = DATE '2024-03-01' WHERE enterprise_id = 1 AND code = ${TITULAR}`);
  sql(`UPDATE employees SET user_id = '${usuario}', admission_date = COALESCE(admission_date, DATE '2023-01-01') WHERE enterprise_id = 1 AND code = ${SUBST}`);
  sql(`DELETE FROM employee_absences WHERE enterprise_id = 1 AND employee_id = (SELECT id FROM employees WHERE enterprise_id = 1 AND code = ${TITULAR}) AND ends_on >= CURRENT_DATE - 900`);

  // ── 1. Férias na ficha ──
  await entrar(page);
  await page.goto(`${APP}/#/screen/VFUN0100`, { waitUntil: 'domcontentloaded' });
  await page.locator('.func-lista').waitFor();
  await page.locator('.func-lista tr', { hasText: new RegExp(`^\\s*${TITULAR}(?!\\d)`) }).getByRole('button', { name: 'Abrir' }).click();
  await aba('Ausências e ASO');
  const periodos = bloco('Períodos aquisitivos');
  await periodos.locator('tbody tr', { hasText: '01/03/2024 a 28/02/2025' }).locator('.erp-badge', { hasText: 'Prazo vencido' }).waitFor();
  await periodos.locator('tbody tr', { hasText: '01/03/2025 a 28/02/2026' }).waitFor();
  console.log('  ✓ períodos aquisitivos desde a admissão, com o 1º vencido');

  const ini = hoje;
  const fim = dia(19);
  await page.selectOption('#aus-tipo', 'FERIAS');
  await page.fill('#aus-ini', ini);
  await page.fill('#aus-fim', fim);
  await page.locator('#aus-periodo').waitFor();
  await page.selectOption('#aus-subst', SUBST);
  await bloco('Ausências').getByRole('button', { name: 'Lançar' }).click();
  await sucesso('01/03/2024');
  const msg = await page.locator('.erp-feedback.success').first().textContent();
  assert.match(msg, /aprova em nome dela/, 'a mensagem não cita o substituto');
  assert.match(msg, /dobro/, 'as férias do período vencido não avisaram da dobra');
  await bloco('Ausências').locator('tbody tr', { hasText: br(ini) }).filter({ hasText: 'Aprova por ela' }).waitFor();
  await periodos.locator('tbody tr', { hasText: '01/03/2024 a 28/02/2025' }).filter({ hasText: '20 dias' }).waitFor();
  console.log('  ✓ 20 dias do período mais antigo, com aviso da dobra e substituto nas aprovações');

  // 8 dias deixariam 2 de sobra no período: recusado.
  await page.selectOption('#aus-tipo', 'FERIAS');
  await page.fill('#aus-ini', dia(40));
  await page.fill('#aus-fim', dia(47));
  await page.selectOption('#aus-periodo', '2024-03-01');
  await bloco('Ausências').getByRole('button', { name: 'Lançar' }).click();
  await erro('sobrariam 2');
  console.log('  ✓ parte que deixaria sobra menor que 5 dias recusada');
  await page.screenshot({ path: `${SHOTS}/ferias-periodo-aquisitivo.png`, fullPage: true });

  // ── 2. Delegações ──
  await page.goto(`${APP}/#/screen/VAPR0100`, { waitUntil: 'domcontentloaded' });
  await aba('Delegações');
  const lista = bloco('Delegações da empresa');
  await lista.locator('tbody tr', { hasText: 'lançada com a ausência' }).locator('.erp-badge', { hasText: 'Vigente' }).waitFor();
  await page.selectOption('#del-sub', usuario);
  await page.fill('#del-ini', dia(1));
  await page.fill('#del-fim', dia(3));
  await bloco('Delegar aprovações').getByRole('button', { name: 'Delegar' }).click();
  await erro('já há delegação');
  console.log('  ✓ delegação da ausência vigente; outra no mesmo período recusada');
  await page.screenshot({ path: `${SHOTS}/delegacoes.png`, fullPage: true });

  // ── 3. O substituto decide ──
  politica = sql(`INSERT INTO aprovacao_politicas (enterprise_id, tipo, ativa, segregacao, updated_by)
    VALUES (1, 'LIBERACAO_CREDITO', FALSE, TRUE, '${admin}')
    ON CONFLICT (enterprise_id, tipo) DO NOTHING RETURNING id`);
  assert.ok(politica, 'a empresa já tem política de liberação de crédito: a simulação não mexe nela');
  sql(`INSERT INTO aprovacao_niveis (politica_id, enterprise_id, ordem, user_id) VALUES (${politica}, 1, 1, '${admin}')`);
  solicitacao = sql(`INSERT INTO aprovacao_solicitacoes (enterprise_id, politica_id, tipo, documento_codigo, valor, descricao, solicitante, niveis_exigidos)
    VALUES (1, ${politica}, 'LIBERACAO_CREDITO', 990001, 1500, 'Simulação: crédito do pedido 990001', '${operador}', 1) RETURNING id`);
  sql(`INSERT INTO aprovacao_eventos (enterprise_id, solicitacao_id, evento, ator, justificativa) VALUES (1, ${solicitacao}, 'SOLICITADA', '${operador}', 'simulação')`);

  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.context().clearCookies();
  await page.goto(`${APP}/#/login`, { waitUntil: 'domcontentloaded' });
  await page.fill('input[placeholder="voce@empresa.com"]', process.env.USER_EMAIL);
  await page.fill('input[type="password"]', process.env.USER_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => location.hash.includes('dashboard'), undefined, { timeout: 30000 });
  await page.goto(`${APP}/#/screen/VAPR0100`, { waitUntil: 'domcontentloaded' });
  const linha = page.locator('.erp-grid tbody tr', { hasText: 'pedido 990001' });
  await linha.locator('small', { hasText: 'sua vez — substituindo' }).waitFor();
  await linha.getByRole('button', { name: 'Decidir' }).click();
  await page.locator('.erp-modal .erp-feedback.info', { hasText: 'como substituto de' }).waitFor();
  await page.fill('.erp-modal textarea', 'Simulação: reprovado pelo substituto');
  await page.locator('.erp-modal').getByRole('button', { name: 'Reprovar' }).click();
  await sucesso('reprovada');
  await aba('Histórico');
  await page.locator('.erp-grid tbody tr', { hasText: 'pedido 990001' }).getByRole('button', { name: 'Ver' }).click();
  await page.locator('.erp-modal tbody tr', { hasText: 'Reprovou' }).locator('small', { hasText: 'em nome de' }).waitFor();
  await page.screenshot({ path: `${SHOTS}/aprovacao-substituto.png`, fullPage: true });
  console.log('  ✓ o substituto vê "sua vez — substituindo", reprova e o histórico mostra "em nome de"');

  const graves = erros.filter((e) => !/40[49]|422|favicon/.test(e));
  assert.deepEqual(graves, [], 'erros no console');
  console.log('ok: férias por período aquisitivo e delegação de aprovação');
} finally {
  await browser.close();
  if (solicitacao) {
    execFileSync('psql', [DB, '-Atq', '-c', 'BEGIN', '-c', 'ALTER TABLE aprovacao_eventos DISABLE TRIGGER trg_aprovacao_eventos_imutaveis',
      '-c', `DELETE FROM aprovacao_eventos WHERE solicitacao_id = ${solicitacao}`, '-c', 'ALTER TABLE aprovacao_eventos ENABLE TRIGGER trg_aprovacao_eventos_imutaveis',
      '-c', `DELETE FROM aprovacao_solicitacoes WHERE id = ${solicitacao}`, '-c', 'COMMIT']);
  }
  if (politica) sql(`DELETE FROM aprovacao_politicas WHERE id = ${politica}`);
  sql(`DELETE FROM employee_absences WHERE enterprise_id = 1 AND employee_id = (SELECT id FROM employees WHERE enterprise_id = 1 AND code = ${TITULAR}) AND starts_on >= CURRENT_DATE`);
  sql(`DELETE FROM aprovacao_delegacoes WHERE enterprise_id = 1 AND titular = '${admin}' AND absence_id IS NULL AND created_at > NOW() - INTERVAL '1 hour'`);
  for (const r of antes.split(';')) {
    const [code, user, adm] = r.split('|');
    sql(`UPDATE employees SET user_id = ${user ? `'${user}'` : 'NULL'}, admission_date = ${adm ? `DATE '${adm}'` : 'NULL'} WHERE enterprise_id = 1 AND code = ${code}`);
  }
  for (const r of (ligados || '').split(';').filter(Boolean)) {
    const [code, user] = r.split('|');
    sql(`UPDATE employees SET user_id = '${user}' WHERE enterprise_id = 1 AND code = ${code}`);
  }
}
