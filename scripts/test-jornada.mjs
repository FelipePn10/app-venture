// Jornada do ponto: leitura das horas, descrição e total da semana.
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = require("typescript");
const js = ts.transpileModule(readFileSync("src/utils/jornada.ts", "utf8"), { compilerOptions: { module: "ESNext", target: "ES2020" } }).outputText;
const dir = mkdtempSync(join(tmpdir(), "jornada-")); const arq = join(dir, "j.mjs"); writeFileSync(arq, js);
const J = await import(arq);

assert.equal(J.lerHoras(""), 0);
assert.equal(J.lerHoras("8:48"), 528);
assert.equal(J.lerHoras("8"), 480);
assert.equal(J.lerHoras("24:00"), 1440);
for (const ruim of ["24:01", "8:60", "8h", "8,5", "-1"]) assert.equal(J.lerHoras(ruim), null, ruim);
assert.equal(J.hm(0), "");
assert.equal(J.hm(528), "8:48");

const comercial = [528, 528, 528, 528, 528, 0, 0];
assert.equal(J.descreverJornada(comercial, "2024-01-01"), "seg a sex 8:48 · sáb e dom folga");
assert.equal(J.horasSemana(comercial), "44:00");
// Ciclo de 7 começando numa quarta: a descrição gira para seg..dom.
assert.equal(J.descreverJornada([480, 480, 480, 0, 0, 480, 480], "2024-01-03"), "seg a sex 8:00 · sáb e dom folga");
assert.equal(J.descreverJornada([480, 480, 480, 480, 480, 240, 0], "2024-01-01"), "seg a sex 8:00 · sáb 4:00 · dom folga");
assert.equal(J.descreverJornada([720, 0], "2024-01-01"), "escala de 2 dias: 1º 12:00 · 2º folga");
assert.equal(J.horasSemana([720, 0]), "42:00");
assert.deepEqual(J.porDiaDaSemana([1, 2, 3, 4, 5, 6, 7], "2024-01-03"), [6, 7, 1, 2, 3, 4, 5]);
console.log("OK jornada");
