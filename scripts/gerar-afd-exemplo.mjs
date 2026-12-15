#!/usr/bin/env node
// Gera um AFD (Portaria 671/2021) de exemplo para o Ponto e Banco de Horas
// (VFUN0300): um mês de marcações dos funcionários do demo, com as situações
// que o RH trata no dia a dia — hora extra, atraso, saída esquecida, batida
// dupla, dia sem marcação, feriado e um CPF que não está no cadastro.
//
// Uso: node scripts/gerar-afd-exemplo.mjs <arquivo-saida> [AAAA-MM] [CNPJ]
import { writeFileSync } from 'node:fs';

const [saida, MES = '2026-10', CNPJ = '12345678000195'] = process.argv.slice(2);
if (!saida || !/^\d{4}-\d{2}$/.test(MES) || !/^\d{14}$/.test(CNPJ)) {
  console.error('uso: node gerar-afd-exemplo.mjs <arquivo-saida> [AAAA-MM] [CNPJ 14 dígitos]');
  process.exit(1);
}
const FERIADOS = new Set(['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']);
// CPFs do demo (Carlos, Marcos, Roberto, Fernanda, Ana Paula, Juliana) e um de fora do cadastro.
const P = { carlos: '78778932807', marcos: '11144477735', roberto: '39053344705', fernanda: '86288366757', ana: '71428793860', juliana: '79217421812', fora: '24681357928' };
const NORMAL = ['07:30', '12:00', '13:00', '17:18']; // 8h48 = 44 h ÷ 5 dias

const [ano, mes] = MES.split('-').map(Number);
const uteis = [];
for (let d = 1; d <= new Date(ano, mes, 0).getDate(); d++) {
  const dt = new Date(ano, mes - 1, d);
  const md = `${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  if (dt.getDay() !== 0 && dt.getDay() !== 6 && !FERIADOS.has(md)) uteis.push(`${MES}-${String(d).padStart(2, '0')}`);
}
const n = (i) => uteis[Math.min(i, uteis.length - 1)];
const marcas = []; // [cpf, 'AAAA-MM-DD', 'HH:MM']
const situacoes = [];
for (const dia of uteis) {
  for (const [nome, cpf] of Object.entries(P)) {
    if (nome === 'fora') continue;
    let hs = NORMAL;
    if (nome === 'carlos' && [n(2), n(3), n(9)].includes(dia)) hs = ['07:30', '12:00', '13:00', '19:18']; // +2h
    if (nome === 'ana' && [n(1), n(4), n(6), n(11), n(15)].includes(dia)) hs = ['08:00', '12:00', '13:00', '17:18']; // 30 min atrasada
    if (nome === 'marcos' && dia === n(7)) hs = ['07:30', '12:00', '13:00']; // esqueceu a saída
    if (nome === 'fernanda' && dia === n(3)) hs = ['07:30', '07:31', '12:00', '13:00', '17:18']; // batida dupla
    if (nome === 'roberto' && dia === n(12)) hs = []; // atestado (lançar como ausência)
    if (nome === 'juliana' && dia === n(16)) hs = ['07:30', '12:00', '12:20', '17:18']; // intervalo de 20 min
    for (const h of hs) marcas.push([cpf, dia, h]);
  }
  if (dia === n(5)) for (const h of NORMAL) marcas.push([P.fora, dia, h]);
}
situacoes.push(
  `Carlos (1001): +2h em ${[n(2), n(3), n(9)].map(br).join(', ')}`,
  `Ana Paula (1006): 30 min de atraso em ${[n(1), n(4), n(6), n(11), n(15)].map(br).join(', ')}`,
  `Marcos (1002): esqueceu a saída em ${br(n(7))} (incluir 17:18 com motivo)`,
  `Fernanda (1005): batida dupla 07:31 em ${br(n(3))} (desconsiderar com motivo)`,
  `Roberto (1003): sem marcação em ${br(n(12))} (lançar atestado na ficha › RH › Ausências)`,
  `Juliana (1010): intervalo de 20 min em ${br(n(16))} (ocorrência do art. 71)`,
  `CPF 246.813.579-28: não está no cadastro (aparece como "sem cadastro")`,
);
function br(d) { return d.slice(8, 10) + '/' + d.slice(5, 7); }

marcas.sort((a, b) => (a[1] + a[2]).localeCompare(b[1] + b[2]));
const L = [];
L.push('000000000' + '1' + '1' + CNPJ + ' '.repeat(14) + 'EMPRESA DEMONSTRACAO'.padEnd(150) + '00004004330000001' + `${MES}-01${MES}-${String(new Date(ano, mes, 0).getDate()).padStart(2, '0')}` + new Date().toISOString().slice(0, 19) + '-0300' + '003' + '1' + CNPJ + ' '.repeat(30));
marcas.forEach(([cpf, dia, h], i) => {
  L.push(String(i + 1).padStart(9, '0') + '3' + `${dia}T${h}:00-0300` + '0' + cpf + 'ABCD');
});
L.push('999999999' + '0'.repeat(9) + String(marcas.length).padStart(9, '0') + '0'.repeat(27) + '9');
writeFileSync(saida, L.join('\r\n') + '\r\n');
console.log(`${saida}: ${marcas.length} marcações de ${uteis.length} dias úteis em ${MES.slice(5)}/${MES.slice(0, 4)}`);
for (const s of situacoes) console.log('  - ' + s);
