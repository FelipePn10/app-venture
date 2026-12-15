// Faz de conta que é o banco: lê a remessa de pagamento que o VentureERP gerou
// (VFIN0610 › Pagamentos) e escreve o retorno com tudo pago na data marcada —
// menos o pagamento de número N, se você pedir, que volta rejeitado por
// "conta do favorecido inválida".
//
// Uso:  node simular-retorno-do-banco.mjs pagamento-000001.rem [N]
// Gera: pagamento-000001.ret na mesma pasta (é esse que você sobe na tela).
import { readFileSync, writeFileSync } from 'node:fs';

const [arquivo, rejeitar] = process.argv.slice(2);
if (!arquivo) { console.error('Uso: node simular-retorno-do-banco.mjs <remessa.rem> [nº do pagamento a rejeitar]'); process.exit(1); }
let n = 0;
const linhas = readFileSync(arquivo, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => {
  if (l[7] !== '3' || !'AJO'.includes(l[13]) || (l[13] === 'J' && l.slice(17, 19) === '52')) return l;
  n++;
  if (String(n) === rejeitar) return l.slice(0, 230) + 'AN'.padEnd(10);
  if (l[13] === 'A') return l.slice(0, 154) + l.slice(93, 101) + l.slice(119, 134) + l.slice(177, 230) + '00'.padEnd(10);
  return l.slice(0, 230) + '00'.padEnd(10);
});
const saida = arquivo.replace(/\.rem$/i, '') + '.ret';
writeFileSync(saida, linhas.join('\r\n') + '\r\n');
console.log(`${n} pagamento(s) no arquivo${rejeitar ? `; o nº ${rejeitar} volta rejeitado` : ''}. Suba ${saida} em VFIN0610 › Pagamentos › Retorno do banco.`);
