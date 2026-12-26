// CNPJ alfanumérico (IN RFB 2.229/2024, emitido desde 07/2026): 12 posições com
// letras ou números + 2 dígitos; cada caractere vale ASCII-48 no módulo 11.
// Exemplo oficial da Receita: 12.ABC.345/01DE-35. Sem rede.
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = require("typescript");
const dir = mkdtempSync(join(tmpdir(), "cnpj-"));
const carregar = async (arquivo, nome) => {
  const js = ts.transpileModule(readFileSync(arquivo, "utf8"), { compilerOptions: { module: "ESNext", target: "ES2020" } }).outputText;
  const arq = join(dir, nome + ".mjs"); writeFileSync(arq, js); return import(arq);
};
const v = await carregar("src/utils/validation.ts", "validation");
const df = await carregar("src/utils/documentoFiscal.ts", "documentoFiscal");
const ch = await carregar("src/utils/chaveNFe.ts", "chave");
const f = await import("../src/components/screens/suprimento/fornecedor/formato.ts");

// Validação
for (const ok of ["12.ABC.345/01DE-35", "12ABC34501DE35", "12abc34501de35", "11.222.333/0001-81"]) {
  assert.equal(v.validateCNPJ(ok), true, ok); assert.equal(v.validateCNPJOrCPF(ok), true, ok); assert.equal(f.cnpjValido(ok), true, "formato " + ok);
}
for (const ruim of ["12ABC34501DE36", "12ABC34501DE3A", "AAAAAAAAAAAAAA", "12ABC34501D!35"]) {
  assert.equal(v.validateCNPJ(ruim), false, ruim); assert.equal(f.cnpjValido(ruim), false, "formato " + ruim);
}
assert.equal(v.validateCPF("529.982.247-2A"), false, "CPF não tem letra");
assert.equal(v.limparDocumento("12.abc.345/01de-35"), "12ABC34501DE35");
assert.equal(v.cnpjAlfanumerico("12ABC34501DE35"), true);
assert.equal(v.cnpjAlfanumerico("11222333000181"), false);

// Máscara (exibição e enquanto digita)
assert.equal(df.documentoComMascara("12abc34501de35"), "12.ABC.345/01DE-35");
assert.equal(df.documentoComMascara("11222333000181"), "11.222.333/0001-81");
assert.equal(df.documentoComMascara("52998224725"), "529.982.247-25");
assert.equal(v.mascararCNPJ("12abc345"), "12.ABC.345");
assert.equal(v.mascararCNPJ("12ABC34501DE35"), "12.ABC.345/01DE-35");
assert.equal(v.mascararCNPJ("12ABC34501DEXX"), "12.ABC.345/01DE", "DV é número: letra no DV não entra");
assert.equal(f.mascararDocumento("12abc34501de35", "CNPJ"), "12.ABC.345/01DE-35");
assert.equal(f.mascararDocumento("11144477735", "CPF"), "111.444.777-35");
assert.equal(f.mascararDocumento("1114447773A", "CPF"), "111.444.777-3", "CPF continua só número");

// Chave de acesso de emitente com CNPJ alfanumérico (NT 2025.001)
const chave = "41261012ABC34501DE35550010000123451000123459";
assert.equal(ch.chaveValida(chave), true);
assert.equal(ch.chaveValida(chave.toLowerCase()), true, "minúscula é a mesma chave");
assert.equal(ch.lerChaveNFe(chave).cnpj, "12ABC34501DE35");
assert.equal(ch.divergenciaDaChave(chave, { cnpj: "12.abc.345/01de-35", numero: 12345, serie: "1", modelo: "55", uf: "PR" }), "");
assert.match(ch.divergenciaDaChave(chave, { cnpj: "12XYZ34501DE35" }), /outro CNPJ/);
assert.equal(ch.chaveValida("41261012ABC34501DE35550010000123451000123450"), false, "DV errado");
assert.equal(df.chaveEmGrupos(chave).replace(/ /g, ""), chave);

// Titular da conta e PIX do fornecedor
assert.equal(f.validarTitular("ACO NOVO LTDA", "12.ABC.345/01DE-35"), null);
assert.equal(f.validarPix("CNPJ", "12ABC34501DE35"), null);
console.log("CNPJ alfanumérico: ok");
