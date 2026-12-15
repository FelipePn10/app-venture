// Gera um "pacote do contador" de exemplo para testar a importação da folha
// (VFUN0200): holerites em PDF, DARF da DCTFWeb (INSS + IRRF) com linha
// digitável válida, guia do FGTS Digital (PIX) e a remessa CNAB 240 do banco.
// Valores ilustrativos (tabelas de INSS/IRRF aproximadas), mas coerentes entre
// os arquivos: o líquido do holerite é o mesmo da remessa.
//
// Uso: node scripts/gerar-folha-exemplo.mjs <pasta> [AAAA-MM]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PASTA = process.argv[2] ?? 'folha-exemplo';
const [ANO, MES] = (process.argv[3] ?? '2026-11').split('-').map(Number);
const comp = `${String(MES).padStart(2, '0')}/${ANO}`;
// Vencimentos: líquido no 5º dia útil (pago na véspera pela remessa); DARF e FGTS dia 20, antecipado no fim de semana.
const prox = new Date(Date.UTC(ANO, MES, 1));
const dia20 = new Date(Date.UTC(prox.getUTCFullYear(), prox.getUTCMonth(), 20));
while ([0, 6].includes(dia20.getUTCDay())) dia20.setUTCDate(dia20.getUTCDate() - 1);
const pagto = new Date(Date.UTC(prox.getUTCFullYear(), prox.getUTCMonth(), 4));
const br = (d) => d.toISOString().slice(0, 10).split('-').reverse().join('/');

export const PESSOAS = [
  { code: 1001, nome: 'Carlos Henrique Souza', cpf: '78778932807', cargo: 'Encarregado de produção', salario: 6200, he: 8, vt: false, dep: 2, banco: ['001', '1234', '56789-0'] },
  { code: 1002, nome: 'Marcos Antônio Lima', cpf: '11144477735', cargo: 'Soldador', salario: 3450, he: 12, vt: true, dep: 1, banco: ['341', '0450', '12345-6'] },
  { code: 1003, nome: 'Roberto Carlos Dias', cpf: '39053344705', cargo: 'Operador de dobradeira', salario: 2980, he: 0, vt: true, dep: 0, banco: ['237', '2201', '7788-9'] },
  { code: 1004, nome: 'João Pedro Alves', cpf: '', cargo: 'Ajudante geral', salario: 1890, he: 4, vt: true, dep: 0, banco: ['104', '0987', '000123-4'] },
  { code: 1005, nome: 'Fernanda Oliveira', cpf: '86288366757', cargo: 'Assistente administrativa', salario: 3100, he: 0, vt: true, dep: 1, banco: ['001', '1234', '99887-1'] },
  { code: 1006, nome: 'Ana Paula Martins', cpf: '71428793860', cargo: 'Analista financeira', salario: 5400, he: 0, vt: false, dep: 0, banco: ['260', '0001', '4455667-8'] },
  { code: 1007, nome: 'Ricardo Gomes', cpf: '', cargo: 'Operador de corte a laser', salario: 3800, he: 10, vt: true, dep: 2, banco: ['341', '0450', '54321-0'] },
  { code: 1008, nome: 'Patrícia Ferreira', cpf: '', cargo: 'Compradora', salario: 4250, he: 0, vt: false, dep: 0, banco: ['033', '3344', '01002003-4'] },
  { code: 1009, nome: 'Eduardo Nunes', cpf: '', cargo: 'Almoxarife', salario: 2650, he: 6, vt: true, dep: 0, banco: ['104', '0987', '000456-7'] },
  { code: 1010, nome: 'Juliana Castro', cpf: '79217421812', cargo: 'Auxiliar de RH', salario: 2400, he: 0, vt: true, dep: 1, banco: ['001', '1234', '11223-3'] },
  // Contratado pelo contador e ainda não cadastrado no ERP: tem de aparecer em "Não achei no cadastro".
  { code: null, nome: 'Lucas Prado Ribeiro', cpf: '15350946056', cargo: 'Auxiliar de expedição', salario: 2100, he: 0, vt: true, dep: 0, banco: ['077', '0001', '889900-1'] },
];

const r2 = (v) => Math.round(v * 100) / 100;
function inss(base) { // progressiva (faixas ilustrativas de 2026)
  const faixas = [[1621.0, 0.075], [2902.84, 0.09], [4354.27, 0.12], [8475.55, 0.14]];
  let ant = 0, t = 0;
  for (const [teto, a] of faixas) { if (base <= ant) break; t += (Math.min(base, teto) - ant) * a; ant = teto; }
  return r2(t);
}
function irrf(bruto, inssV, dep) {
  const base = bruto - Math.max(inssV + dep * 189.59, 607.2); // desconto simplificado, se melhor
  const tab = [[2428.8, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [Infinity, 0.275, 908.73]];
  const [, a, d] = tab.find(([t]) => base <= t);
  let ir = Math.max(0, base * a - d);
  if (bruto <= 5000) ir = 0; // redução da Lei 15.270/2025
  else if (bruto <= 7350) ir = Math.max(0, ir - (978.62 - 0.133145 * bruto));
  return r2(ir);
}
const calc = PESSOAS.map((p) => {
  const he = r2(p.salario / 220 * 1.5 * p.he); // p.he: horas; no resultado, he vira o valor
  const bruto = r2(p.salario + he);
  const i = inss(bruto), ir = irrf(bruto, i, p.dep), vt = p.vt ? r2(p.salario * 0.06) : 0;
  return { ...p, horas: p.he, he, bruto, inss: i, irrf: ir, vt, liquido: r2(bruto - i - ir - vt), fgts: r2(bruto * 0.08) };
});
const soma = (k, l = calc) => r2(l.reduce((s, x) => s + x[k], 0));
const reais = (v) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cpfFmt = (c) => c ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : '';

// ---------- PDF de texto (Helvetica), com colunas posicionadas e linhas ----------
function pdf(paginas) {
  const objs = [], add = (s) => { objs.push(s); return objs.length; };
  const f1 = add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
  const f2 = add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
  const pagesId = objs.length + 1 + paginas.length * 2;
  const kids = [];
  const esc = (t) => t.replace(/[—–]/g, '-').replace(/…/g, '...').replace(/[\\()]/g, (c) => `\\${c}`);
  for (const ops of paginas) {
    const corpo = ops.map((o) => o.t !== undefined
      ? `BT /${o.b ? 'F2' : 'F1'} ${o.s ?? 9} Tf 1 0 0 1 ${o.x} ${o.y} Tm (${esc(String(o.t))}) Tj ET`
      : `${o.w ?? 0.6} w ${o.x} ${o.y} ${o.W} ${o.H} re S`).join('\n');
    const c = add(`<</Length ${Buffer.byteLength(corpo, 'latin1')}>>stream\n${corpo}\nendstream`);
    kids.push(add(`<</Type/Page/Parent ${pagesId} 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 ${f1} 0 R/F2 ${f2} 0 R>>>>/Contents ${c} 0 R>>`));
  }
  add(`<</Type/Pages/Kids[${kids.map((k) => `${k} 0 R`).join(' ')}]/Count ${kids.length}>>`);
  const raiz = add(`<</Type/Catalog/Pages ${pagesId} 0 R>>`);
  let out = '%PDF-1.4\n';
  const pos = [];
  objs.forEach((o, i) => { pos.push(Buffer.byteLength(out, 'latin1')); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<</Size ${objs.length + 1}/Root ${raiz} 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
const T = (x, y, t, o = {}) => ({ x, y, t, ...o });
const R = (x, y, W, H) => ({ x, y, W, H });
const dir = (xd, y, t, o = {}) => T(xd - t.length * (o.s ?? 9) * 0.5, y, t, o); // alinhado à direita (aprox.)

const EMPRESA = 'METALURGICA EXEMPLO LTDA', CNPJ = '12.345.678/0001-95';
function holerite(p) {
  const ops = [R(30, 520, 535, 290), T(40, 795, EMPRESA, { b: true, s: 11 }), T(40, 781, `CNPJ ${CNPJ}`),
    T(360, 795, 'Recibo de Pagamento de Salário', { b: true, s: 11 }), T(360, 781, `Referência: Mensal ${comp}`),
    T(40, 760, `Empregado: ${p.nome.toUpperCase()}`, { b: true }), T(330, 760, `CPF: ${cpfFmt(p.cpf) || 'não informado'}`),
    T(40, 746, `Cargo: ${p.cargo}`), T(330, 746, `Admissão: 03/02/2025   Dependentes IR: ${p.dep}`),
    R(30, 600, 535, 132), T(40, 720, 'Cód.', { b: true }), T(80, 720, 'Descrição', { b: true }), T(290, 720, 'Referência', { b: true }),
    dir(470, 720, 'Vencimentos', { b: true }), dir(555, 720, 'Descontos', { b: true })];
  const rubricas = [['001', 'Salário base', '30,00', p.salario, 0]];
  if (p.horas) rubricas.push(['050', 'Horas extras 50%', `${p.horas},00`, p.he, 0]);
  rubricas.push(['903', 'INSS', '', 0, calcDe(p).inss]);
  if (calcDe(p).irrf) rubricas.push(['904', 'IRRF', '', 0, calcDe(p).irrf]);
  if (p.vt) rubricas.push(['920', 'Vale-transporte 6%', '6,00', 0, calcDe(p).vt]);
  rubricas.forEach(([c, d, ref, v, ds], i) => {
    const y = 704 - i * 14;
    ops.push(T(40, y, c), T(80, y, d), T(300, y, ref));
    if (v) ops.push(dir(470, y, reais(v)));
    if (ds) ops.push(dir(555, y, reais(ds)));
  });
  const c = calcDe(p);
  ops.push(T(290, 585, 'Total de vencimentos', { b: true }), dir(470, 585, reais(c.bruto)), dir(555, 585, reais(r2(c.inss + c.irrf + c.vt))),
    T(290, 565, 'Líquido a receber', { b: true, s: 11 }), dir(555, 565, `R$ ${reais(c.liquido)}`, { b: true, s: 11 }),
    T(40, 540, `Salário base ${reais(p.salario)}   Base INSS ${reais(c.bruto)}   Base FGTS ${reais(c.bruto)}   FGTS do mês ${reais(c.fgts)}`, { s: 8 }),
    T(40, 527, `Crédito em conta: banco ${p.banco[0]} ag. ${p.banco[1]} c/c ${p.banco[2]}`, { s: 8 }),
    T(40, 480, 'Declaro ter recebido a importância líquida discriminada neste recibo.', { s: 8 }),
    T(40, 450, '____/____/______', { s: 8 }), T(330, 450, '_______________________________', { s: 8 }), T(360, 438, 'Assinatura do empregado', { s: 8 }));
  return ops;
}
const calcDe = (p) => calc.find((x) => x.nome === p.nome);

function resumo() {
  const ops = [T(40, 795, EMPRESA, { b: true, s: 11 }), T(40, 781, `Resumo da folha de pagamento — ${comp}`, { b: true }), R(30, 560, 535, 205)];
  const linhas = [['Salários', soma('salario')], ['Horas extras 50%', soma('he')], ['Total de vencimentos', soma('bruto')],
    ['INSS segurados', soma('inss')], ['IRRF', soma('irrf')], ['Vale-transporte', soma('vt')], ['Total líquido', soma('liquido')],
    ['FGTS (8%)', soma('fgts')], ['INSS patronal (20% + RAT 3% + terceiros 5,8%)', r2(soma('bruto') * 0.288)]];
  linhas.forEach(([d, v], i) => ops.push(T(40, 745 - i * 20, d), dir(555, 745 - i * 20, reais(v))));
  ops.push(T(40, 540, `Funcionários: ${calc.length}`, { s: 8 }));
  return ops;
}

// ---------- Linha digitável de arrecadação (produto 8, segmento 5, referência 8 = módulo 11) ----------
const mod11 = (n) => { let s = 0; for (let i = n.length - 1, p = 2; i >= 0; i--, p = p === 9 ? 2 : p + 1) s += Number(n[i]) * p; const r = s % 11; return r < 2 ? 0 : 11 - r; };
function linhaDigitavel(valor, livre25) {
  const sem = '858' + String(Math.round(valor * 100)).padStart(11, '0') + '0385' + livre25; // 43 dígitos, sem o DV geral
  const barras = sem.slice(0, 3) + mod11(sem) + sem.slice(3);
  return [0, 11, 22, 33].map((i) => barras.slice(i, i + 11)).map((b) => `${b}-${mod11(b)}`).join(' ');
}
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');

const inssPatronal = r2(soma('bruto') * 0.288);
const darfTotal = r2(soma('inss') + inssPatronal + soma('irrf'));
const linha = linhaDigitavel(darfTotal, ymd(dia20) + '07' + '120254879011337');
function darf() {
  const comp1 = [['1082-01', 'CP descontada do segurado', soma('inss')], ['1138-01', 'CP patronal', r2(soma('bruto') * 0.2)],
    ['1646-01', 'CP RAT/GILRAT', r2(soma('bruto') * 0.03)], ['1170-01', 'Terceiros (salário-educação, Senai, Sesi…)', r2(soma('bruto') * 0.058)],
    ['0561-07', 'IRRF — rendimento do trabalho assalariado', soma('irrf')]];
  const ops = [R(30, 430, 535, 380), T(40, 795, 'MINISTÉRIO DA FAZENDA — RECEITA FEDERAL DO BRASIL', { b: true }),
    T(40, 780, 'Documento de Arrecadação de Receitas Federais — DARF', { b: true, s: 11 }), T(40, 764, 'Emitido pela DCTFWeb'),
    T(40, 744, `Contribuinte: ${CNPJ}  ${EMPRESA}`), T(40, 726, 'Período de Apuração', { b: true }), T(200, 726, 'Data de Vencimento', { b: true }),
    T(380, 726, 'Número do Documento', { b: true }), T(40, 712, comp), T(200, 712, br(dia20)), T(380, 712, '07.12.02548.7901133-7'),
    T(40, 690, 'Composição do Documento de Arrecadação', { b: true }), T(40, 676, 'Código', { b: true }), T(110, 676, 'Denominação', { b: true }), dir(555, 676, 'Total', { b: true })];
  comp1.forEach(([c, d, v], i) => ops.push(T(40, 660 - i * 14, c), T(110, 660 - i * 14, d), dir(555, 660 - i * 14, reais(v))));
  ops.push(T(300, 575, 'Valor Total do Documento', { b: true }), dir(555, 575, reais(darfTotal), { b: true }),
    T(40, 548, `Pagar este documento até ${br(dia20)}`, { b: true }), T(40, 520, linha, { s: 12, b: true }),
    T(40, 500, 'Autenticação mecânica', { s: 7 }));
  return ops;
}

const fgtsTotal = soma('fgts');
function gfd() {
  return [R(30, 470, 535, 340), T(40, 795, 'FGTS DIGITAL', { b: true, s: 12 }), T(40, 780, 'Guia do FGTS Digital — GFD', { b: true, s: 11 }),
    T(40, 760, `Empregador: ${CNPJ}  ${EMPRESA}`), T(40, 742, 'Competência', { b: true }), T(200, 742, 'Pagar até', { b: true }),
    T(380, 742, 'Identificador da guia', { b: true }), T(40, 728, comp), T(200, 728, br(dia20)), T(380, 728, '0112202600004587'),
    T(40, 700, `Remuneração dos trabalhadores ${reais(soma('bruto'))}`), T(40, 686, `Trabalhadores: ${calc.length}`),
    T(40, 660, 'Total a recolher', { b: true, s: 11 }), dir(555, 660, `R$ ${reais(fgtsTotal)}`, { b: true, s: 11 }),
    T(40, 630, 'Pague pelo PIX (QR Code ou copia e cola):', { s: 8 }),
    T(40, 616, '00020101021226870014br.gov.bcb.pix2565qrpix.caixa.gov.br/fgtsdigital/0112202600004587520400005303986', { s: 7 })];
}

// ---------- CNAB 240 — pagamento de salários (Febraban, crédito em conta) ----------
const reg = (campos) => { const a = Array(240).fill(' '); for (const [i, v] of Object.entries(campos)) for (let k = 0; k < v.length; k++) a[+i + k] = v[k]; return a.join(''); };
const num = (v, n) => String(v).padStart(n, '0');
const sem = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
function cnab() {
  const banco = '001', ddmmaaaa = br(pagto).replace(/\//g, '');
  const L = [reg({ 0: banco, 3: '0000', 7: '0', 17: '2', 18: '12345678000195', 72: sem(EMPRESA).padEnd(30), 102: 'BANCO DO BRASIL S.A.'.padEnd(30), 142: '1', 143: ddmmaaaa, 163: '000001', 166: '089' })];
  L.push(reg({ 0: banco, 3: '0001', 7: '1', 8: 'C', 9: '30', 11: '01', 13: '045', 17: '2', 18: '12345678000195', 72: sem(EMPRESA).padEnd(30) }));
  let n = 0;
  for (const p of calc) {
    n++;
    L.push(reg({ 0: banco, 3: '0001', 7: '3', 8: num(n * 2 - 1, 5), 13: 'A', 14: '000', 17: '000', 20: p.banco[0], 23: num(p.banco[1], 5), 29: num(p.banco[2].replace(/\D/g, ''), 13),
      43: sem(p.nome).slice(0, 30).padEnd(30), 73: `FOLHA${MES}${ANO}${num(n, 4)}`.padEnd(20), 93: ddmmaaaa, 101: 'BRL', 119: num(Math.round(p.liquido * 100), 15) }));
    L.push(reg({ 0: banco, 3: '0001', 7: '3', 8: num(n * 2, 5), 13: 'B', 17: p.cpf ? '1' : '0', 18: num(p.cpf || '0', 14) }));
  }
  L.push(reg({ 0: banco, 3: '0001', 7: '5', 17: num(n * 2 + 2, 6), 23: num(Math.round(soma('liquido') * 100), 18) }));
  L.push(reg({ 0: banco, 3: '9999', 7: '9', 17: '000001', 23: num(L.length + 1, 6) }));
  return L.join('\r\n') + '\r\n';
}

mkdirSync(PASTA, { recursive: true });
const ref = `${String(MES).padStart(2, '0')}-${ANO}`;
writeFileSync(join(PASTA, `holerites-${ref}.pdf`), pdf([...calc.map(holerite), resumo()]));
writeFileSync(join(PASTA, `darf-dctfweb-${ref}.pdf`), pdf([darf()]));
writeFileSync(join(PASTA, `guia-fgts-digital-${ref}.pdf`), pdf([gfd()]));
writeFileSync(join(PASTA, `remessa-salarios-${ref}.rem`), Buffer.from(cnab(), 'latin1'));
const conf = [`Folha ${comp} — o que a tela deve mostrar depois de importar os 4 arquivos`, '',
  'Funcionário                     Líquido      Pago em (remessa)',
  ...calc.map((p) => `${(p.code ? `${p.code} ` : '---- ') + p.nome}`.padEnd(32) + reais(p.liquido).padStart(10) + `   ${p.code ? br(pagto) : 'NÃO CADASTRADO: deve aparecer em "Não achei no cadastro"'}`),
  '', `Total dos líquidos (só cadastrados): R$ ${reais(soma('liquido', calc.filter((p) => p.code)))}`,
  `INSS (DARF DCTFWeb, inclui IRRF):   R$ ${reais(darfTotal)}  vence ${br(dia20)}  linha digitável ${linha}`,
  `FGTS (FGTS Digital):                R$ ${reais(fgtsTotal)}  vence ${br(dia20)}`,
  `Total a pagar:                      R$ ${reais(r2(soma('liquido', calc.filter((p) => p.code)) + darfTotal + fgtsTotal))}`];
writeFileSync(join(PASTA, 'CONFERENCIA.txt'), conf.join('\n') + '\n');
writeFileSync(join(PASTA, 'pessoas.json'), JSON.stringify(calc.filter((p) => p.code), null, 1));
console.log(conf.join('\n'));
