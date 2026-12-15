// QA-020: a ação da tela ignora o clique repetido e aceita a chamada aninhada.
import { criarExecutor } from "../src/components/screens/planejamento/executor.ts";
const ok = (c, m) => { if (!c) { console.error("FALHOU:", m); process.exit(1); } };
let evento = undefined; const estados = []; let chamadas = 0;
const run = criarExecutor((b) => estados.push(b), () => {}, () => evento);
const espera = () => new Promise((r) => setTimeout(r, 10));
// 1º clique e clique repetido durante a execução
evento = {}; const p1 = run(async () => { chamadas++; await espera(); }); 
evento = {}; const p2 = run(async () => { chamadas++; }); evento = undefined;
await Promise.all([p1, p2]); ok(chamadas === 1, "clique duplo executou duas vezes");
// aninhado: síncrono (no evento) e depois de await
chamadas = 0; evento = {};
const p3 = run(async () => { await run(async () => { chamadas++; }); evento = undefined; await espera(); await run(async () => { chamadas++; }); chamadas++; });
await p3; ok(chamadas === 3, `aninhado: ${chamadas}`);
ok(estados[estados.length - 1] === false, "busy ficou preso");
// erro libera a trava
await run(async () => { throw new Error("x"); }); evento = {};
let depois = false; await run(async () => { depois = true; }); ok(depois, "erro prendeu a trava");
console.log("ok");
