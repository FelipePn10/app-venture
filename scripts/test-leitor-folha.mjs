// Leitura dos arquivos do contador: relação de líquidos, guias e CNAB 240.
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = require("typescript");
const js = ts.transpileModule(readFileSync("src/utils/leitorFolha.ts", "utf8"), { compilerOptions: { module: "ESNext", target: "ES2020" } }).outputText;
const dir = mkdtempSync(join(tmpdir(), "folha-")); const arq = join(dir, "f.mjs"); writeFileSync(arq, js);
const F = await import(arq);

const pessoas = [
  { employee_id: 1, name: "Ana Souza", cpf: "123.456.789-09" },
  { employee_id: 2, name: "José da Silva" },
  { employee_id: 3, name: "Beto" }, // nome curto: só casa por CPF
];

// Relação de líquidos: CPF, nome sem acento, total ignorado, desconhecido listado.
const l = F.lerLiquidos([
  "0001 ANA SOUZA 123.456.789-09 Banco 341 Ag 1234 3.100,00",
  "0002 JOSE DA SILVA            1.250,55",
  "0009 FULANO DE TAL            900,00",
  "TOTAL GERAL                   5.250,55",
  "0002 JOSE DA SILVA            1.300,00",
], pessoas, "liquidos.pdf");
assert.deepEqual(l.liquidos.map((x) => [x.employee_id, x.centavos]), [[1, 310000], [2, 125055]]);
assert.equal(l.naoCasadas.length, 1);
assert.match(l.naoCasadas[0], /FULANO/);
assert.equal(l.duvidas.length, 1);

// Linha digitável de arrecadação (referência 8 = valor em reais, módulo 11).
const corpo = "858" + "0" + "00000024800" + "0385" + "20261220" + "00000000000000000".slice(0, 17);
assert.equal(corpo.length, 44);
const blocos = [0, 11, 22, 33].map((i) => corpo.slice(i, i + 11));
const linha = blocos.map((b) => b + F.dvModulo11(b)).join(" ");
const lida = F.lerLinhaDigitavel(linha);
assert.equal(lida.barcode, corpo);
assert.equal(lida.centavos, 24800);
assert.equal(F.lerLinhaDigitavel(linha.slice(0, -1) + ((Number(linha.at(-1)) + 1) % 10)), null, "dígito errado é recusado");
assert.equal(F.lerLinhaDigitavel("123"), null);
// Módulo 10 (referência 6).
const c6 = "8" + "56" + corpo.slice(3);
const l6 = [0, 11, 22, 33].map((i) => c6.slice(i, i + 11)).map((b) => b + F.dvModulo10(b)).join("");
assert.equal(F.lerLinhaDigitavel(l6).centavos, 24800);

// Página de guia: tipo pela palavra-chave, vencimento ao lado de "Vencimento".
const guia = ["Documento de Arrecadação de Receitas Federais", "DCTFWeb - contribuições previdenciárias", "Pagar até: 20/12/2026", linha];
assert.equal(F.pareceGuia(guia.join("\n")), true);
assert.equal(F.pareceGuia("0001 ANA SOUZA 3.100,00"), false);
const g = F.lerGuias(guia, "darf.pdf");
assert.deepEqual(g.map((x) => [x.kind, x.centavos, x.vencimento, x.barcode.length]), [["INSS", 24800, "2026-12-20", 48]]);
// FGTS Digital (PIX, sem código de barras): pelo total a recolher.
const gfd = F.lerGuias(["Guia do FGTS Digital - GFD", "Data de vencimento 20/12/2026", "Total a recolher", "R$ 1.234,56"], "gfd.pdf");
assert.deepEqual(gfd.map((x) => [x.kind, x.centavos, x.vencimento, x.barcode]), [["FGTS", 123456, "2026-12-20", undefined]]);
assert.equal(F.tipoDaGuia("DARF código 0561").kind, "IRRF");

// PDF com as duas coisas: página de guia e página de líquidos.
const pdf = F.lerPaginas([["0001 ANA SOUZA 3.100,00"], guia], pessoas, "contador.pdf");
assert.equal(pdf.temGuia && pdf.temLiquidos, true);
assert.equal(pdf.guias.length, 1);

// CNAB 240: segmento A (nome, data, valor) + segmento B (CPF).
const pos = (n, s) => { const a = Array(240).fill(" "); for (const [i, v] of Object.entries(s)) for (let k = 0; k < v.length; k++) a[Number(i) + k] = v[k]; return a.join(""); };
const segA = (nome, data, cent) => pos(240, { 7: "3", 13: "A", 43: nome.padEnd(30), 93: data, 119: String(cent).padStart(15, "0") });
const segB = (cpf) => pos(240, { 7: "3", 13: "B", 17: "1", 18: cpf.padStart(14, "0") });
const cnab = [pos(240, { 7: "0" }), segA("BETO QUALQUER", "05012027", 180000), segB("98765432100"), segA("JOSE DA SILVA", "05012027", 125055), segB("11111111111"),
  segA("NINGUEM", "05012027", 100), pos(240, { 7: "9" })].join("\r\n");
pessoas[2].cpf = "987.654.321-00";
assert.equal(F.pareceCnab240(cnab), true);
const c = F.lerCnab240(cnab, pessoas, "remessa.rem");
assert.deepEqual(c.liquidos.map((x) => [x.employee_id, x.centavos, x.vencimento]), [[3, 180000, "2027-01-05"], [2, 125055, "2027-01-05"]]);
assert.equal(c.naoCasadas.length, 1);
console.log("leitor da folha: ok");

// Holerites: nome no cabeçalho, líquido em linha própria; dois recibos na mesma página.
const hol = F.lerHolerites([
  "RECIBO DE PAGAMENTO DE SALÁRIO", "Empregado: ANA SOUZA   CPF 123.456.789-09   Cargo: Soldador",
  "001 Salário base 30,00 3.500,00", "903 INSS 9,00 315,00", "Líquido a receber R$ 2.980,50",
  "RECIBO DE PAGAMENTO DE SALÁRIO", "Empregado: JOSÉ DA SILVA", "001 Salário base 2.000,00", "VALOR LÍQUIDO", "1.850,00",
], pessoas, "holerites.pdf");
assert.deepEqual(hol.liquidos.map((x) => [x.employee_id, x.centavos]), [[1, 298050], [2, 185000]]);
// Relação de líquidos com título "Relação de líquidos" não vira holerite (o título não tem valor nem pessoa acima).
const rel = F.lerPaginas([["RELAÇÃO DE LÍQUIDOS", "0001 ANA SOUZA 3.100,00", "0002 JOSE DA SILVA 1.250,55"]], pessoas, "r.pdf");
assert.deepEqual(rel.liquidos.map((x) => [x.employee_id, x.centavos]), [[1, 310000], [2, 125055]]);
const hp = F.lerPaginas([["Empregado: ANA SOUZA", "Salário 3.500,00", "Líquido a receber 2.980,50"]], pessoas, "h.pdf");
assert.deepEqual(hp.liquidos.map((x) => [x.employee_id, x.centavos]), [[1, 298050]], "o salário da linha do nome não pode virar líquido");
// Holerite por pessoa: as páginas de cada um; página com dois recibos não é separada.
const sep = F.lerPaginas([
  ["Empregado: ANA SOUZA", "Líquido a receber 2.980,50"],
  ["Empregado: JOSÉ DA SILVA", "Líquido a receber 1.850,00"],
  ["Empregado: ANA SOUZA", "Líquido a receber 2.980,50"],
  ["Empregado: ANA SOUZA", "Líquido a receber 2.980,50", "Empregado: JOSÉ DA SILVA", "Líquido a receber 1.850,00"],
  ["RESUMO DA FOLHA", "Total líquido 4.830,50"],
], pessoas, "h.pdf");
assert.deepEqual(sep.holerites, [{ employee_id: 1, pages: [1, 3] }, { employee_id: 2, pages: [2] }]);
assert.ok(sep.duvidas.some((d) => d.includes("página 4")), "a página com dois recibos precisa avisar");
console.log("holerites: ok");

// Layout real do DARF: "Pagar este documento até" e cabeçalho com apuração e vencimento.
const darf = F.lerGuias(["Documento de Arrecadação de Receitas Federais", "DCTFWeb", "Período de Apuração   Data de Vencimento", "30/11/2026   18/12/2026", linha], "darf.pdf");
assert.equal(darf[0].vencimento, "2026-12-18");
const darf2 = F.lerGuias(["DARF", "Pagar este documento até 18/12/2026", linha], "darf.pdf");
assert.equal(darf2[0].vencimento, "2026-12-18");
console.log("layout do DARF: ok");

// Holerite de quem não está no cadastro: vai para "não achei", com o nome do recibo.
const est = F.lerHolerites(["Empregado: LUCAS PRADO NOVO   CPF 111.444.777-35", "Líquido a receber 1.500,00", "Empregado: ANA SOUZA", "Líquido a receber 2.980,50"], pessoas, "h.pdf");
assert.deepEqual(est.liquidos.map((x) => x.employee_id), [1]);
assert.deepEqual(est.naoCasadas, ["LUCAS PRADO NOVO (1.500,00)"]);
console.log("holerite fora do cadastro: ok");

// Remessa: nome com mais de 30 letras chega cortado e mesmo assim casa.
const longo = [{ employee_id: 9, name: "Maria Aparecida dos Santos Figueiredo" }];
const reg = (c) => { const a = Array(240).fill(" "); for (const [i, v] of Object.entries(c)) for (let k = 0; k < v.length; k++) a[+i + k] = v[k]; return a.join(""); };
const rem = [reg({ 7: "0" }), reg({ 7: "3", 13: "A", 43: "MARIA APARECIDA DOS SANTOS FIG", 93: "05122026", 119: "000000000210000" }), reg({ 7: "9" })].join("\r\n");
assert.deepEqual(F.lerCnab240(rem, longo, "r.rem").liquidos.map((x) => [x.employee_id, x.centavos]), [[9, 210000]]);
console.log("remessa com nome cortado: ok");

// Página de resumo da folha (rubricas e totais, sem pessoa): nada vira "não achei".
const resumoPag = F.lerPaginas([["RESUMO DA FOLHA - 11/2026", "Salário base 41.120,00", "Horas extras 50% 612,40", "INSS segurados 4.100,00", "Total líquido 33.900,00"]], pessoas, "r.pdf");
assert.deepEqual(resumoPag.naoCasadas, []);
assert.deepEqual(resumoPag.liquidos, []);
console.log("página de resumo: ok");

// QA-109: valor sem ponto de milhar não perde dígitos; na guia vale o valor do
// rótulo (não a multa antes dele); data zerada da remessa não vira vencimento.
assert.deepEqual(F.lerLiquidos(["0002 JOSE DA SILVA 2450,00", "0003 ANA SOUZA 123.456.789-09 12345,67"], pessoas, "l.pdf").liquidos.map((x) => [x.employee_id, x.centavos]),
  [[2, 245000], [1, 1234567]]);
assert.equal(F.lerGuias(["DARF", "Multa 10,00 | Total a Recolher 1.500,00"], "g.pdf")[0].centavos, 150000);
const zerada = [reg({ 7: "0" }), reg({ 7: "3", 13: "A", 43: "MARIA APARECIDA DOS SANTOS FIG", 93: "00000000", 119: "000000000210000" }), reg({ 7: "9" })].join("\r\n");
assert.equal(F.lerCnab240(zerada, longo, "r.rem").liquidos[0].vencimento, undefined);
console.log("valor sem milhar, guia pelo rótulo e data zerada: ok");
