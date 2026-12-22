// Regras de exibição da reforma: PIS/COFINS (e IPI fora da Zona Franca) somem dos
// documentos a partir de 01/03/2027, mas aparecem nos anteriores ou quando há valor.
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = require("typescript");
const js = ts.transpileModule(readFileSync("src/utils/reforma2027.ts", "utf8"), { compilerOptions: { module: "ESNext", target: "ES2020" } }).outputText;
const dir = mkdtempSync(join(tmpdir(), "reforma-")); const arq = join(dir, "r.mjs"); writeFileSync(arq, js);
const R = await import(arq);

// STF (ADIs 8.053/8.071): jan/fev de 2027 seguem o regime de 2026; a virada é 01/03/2027.
assert.equal(R.semPisCofins("2026-12-31"), false);
assert.equal(R.semPisCofins("2027-01-04"), false, "janeiro de 2027 ainda tem PIS/COFINS");
assert.equal(R.semPisCofins("2027-02-28T23:30:00-03:00"), false);
assert.equal(R.semPisCofins("2027-03-01"), true);
assert.equal(R.semPisCofins("2027-03-01T08:00:00-03:00"), true);
assert.equal(R.semPisCofins(new Date(2027, 1, 28, 23, 59)), false);
assert.equal(R.semPisCofins(new Date(2027, 2, 1, 0, 1)), true);
assert.equal(R.semPisCofins("28/02/2027"), false, "data no formato da tela");
assert.equal(R.semPisCofins("01/03/2027"), true, "data no formato da tela");
assert.equal(R.cobrancaIniciada("2027-02-10"), false);
assert.equal(R.mostraTributoAntigo("2027-02-01", 0, 0), true, "fevereiro de 2027 mostra sempre");
assert.equal(R.mostraTributoAntigo("2027-03-10", 0, 0), false, "de março sem valor esconde");
assert.equal(R.mostraTributoAntigo("2027-03-10", 0, 12.5), true, "com valor (devolução antiga) mostra");
assert.equal(R.mostraTributoAntigo("2027-03-10", null, undefined), false);
assert.equal(R.valorDigitado("150.75"), 150.75, "ponto decimal");
assert.equal(R.valorDigitado("150,75"), 150.75);
assert.equal(R.valorDigitado("1.234,56"), 1234.56);
assert.equal(R.valorDigitado("abc"), 0);

// Data que vem do backend: coluna DATE serializada como meia-noite UTC; vale o dia escrito.
assert.equal(R.cobrancaIniciada("2027-02-28T00:00:00Z"), false, "DATE de 28/02 em UTC");
assert.equal(R.cobrancaIniciada("2027-03-01T00:00:00Z"), true, "DATE de 01/03 em UTC");
assert.equal(R.cobrancaIniciada("2027-02-28T23:59:59-03:00"), false, "último minuto de fevereiro");
assert.equal(R.cobrancaIniciada("2027-12-31"), true);
assert.equal(R.cobrancaIniciada("2028-01-15"), true, "depois da virada não volta atrás");
assert.equal(R.cobrancaIniciada("2026-06-30"), false);
assert.equal(R.cobrancaIniciada(""), R.cobrancaIniciada(new Date()), "sem data é hoje");
assert.equal(R.cobrancaIniciada(null), R.cobrancaIniciada(new Date()), "sem data é hoje");
assert.equal(R.cobrancaIniciada("lixo"), R.cobrancaIniciada(new Date()), "data inválida é hoje");
assert.equal(R.INICIO_COBRANCA, "2027-03-01");

// Quadro de IBS/CBS do pedido/orçamento: a data que decide é a maior entrega das linhas, senão a do pedido.
assert.equal(R.dataPrevista([{ delivery_date: "2027-02-20" }, { delivery_date: "2027-03-05T00:00:00Z" }], "2027-01-10"), "2027-03-05");
assert.equal(R.dataPrevista([{ delivery_date: null }, {}], "2027-02-27T00:00:00Z"), "2027-02-27", "sem entrega na linha vale a do pedido");
assert.equal(R.dataPrevista([], undefined), undefined, "sem nenhuma data, o quadro usa hoje");
assert.equal(R.cobrancaIniciada(R.dataPrevista([{ delivery_date: "2027-02-26" }], "2027-03-10")), false, "pedido que entrega em fevereiro não mostra IBS/CBS");
assert.equal(R.cobrancaIniciada(R.dataPrevista([{ delivery_date: "2027-03-01" }])), true, "pedido que entrega em 01/03 mostra IBS/CBS");

// Entrada (conferência): o que cada linha deve ao fornecedor. De 01/03/2027 em diante o
// IBS/CBS/IS vai por fora do valor contábil — sem isso a distribuição das parcelas por
// plano de contas ficava menor que a parcela e a aprovação travava.
const linha = { valor_contabil: 1000, valor_ibs: 1, valor_cbs: 104, valor_is: 0 };
assert.equal(R.valorAPagarDoItem(linha, "2027-03-05"), 1105);
assert.equal(R.valorAPagarDoItem(linha, "2027-02-26"), 1000);
assert.equal(R.valorAPagarDoItem({ valor_contabil: 10.1, valor_ibs: 0.01, valor_cbs: 1.05, valor_is: 0.2 }, "2027-03-01T00:00:00Z"), 11.36);
assert.equal(R.valorAPagarDoItem({ valor_contabil: 50 }, "2027-04-01"), 50);
// Total da nota de entrada (vNFTot): de 01/03/2027 o IBS/CBS/IS soma por fora.
assert.equal(R.totalComIBSCBS(1000, { valor_ibs: 0.88, valor_cbs: 91.52 }, "2027-03-05"), 1092.4);
assert.equal(R.totalComIBSCBS(1000, { valor_ibs: 0.88, valor_cbs: 91.52 }, "2027-02-26"), 1000);

// Trava: nenhuma regra ou texto do src com a data antiga da transição (01/01/2027 ou "até 2026").
import { readdirSync, statSync } from "node:fs";
const proibidos = [/2027-01-01/, /01\/01\/2027/, /31\/12\/2026/, /getFullYear\(\)\s*>=?\s*2027/, /ano\s*>=\s*2027/i, /\(dia, até 2026\)/, /em 2026 o IBS\/CBS é só informativo/];
const achados = [];
(function varre(d) {
  for (const n of readdirSync(d)) {
    const c = join(d, n);
    if (statSync(c).isDirectory()) { varre(c); continue; }
    if (!/\.(ts|tsx)$/.test(n)) continue;
    readFileSync(c, "utf8").split("\n").forEach((l, i) => { if (proibidos.some((r) => r.test(l))) achados.push(`${c}:${i + 1}`); });
  }
})("src");
assert.deepEqual(achados, [], "data antiga da transição no src");
console.log("reforma-2027: ok");
