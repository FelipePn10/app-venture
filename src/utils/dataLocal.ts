/**
 * Dia de hoje (AAAA-MM-DD) no fuso de quem usa o sistema.
 *
 * `new Date().toISOString().slice(0, 10)` dá o dia em UTC: depois das 21h em
 * Brasília já é amanhã, e as telas sugeriam emissão, entrega e vencimento com
 * um dia a mais.
 */
export function hojeLocal(): string {
  return diaLocal(new Date());
}

/** Dia (AAAA-MM-DD) de uma data no fuso local. */
export function diaLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Data pura (vencimento, prazo, calibração) em dd/mm/aaaa. O servidor manda
 * DATE como `AAAA-MM-DDT00:00:00Z`: lido como instante UTC, no Brasil vira o
 * dia anterior (D-1). Aqui só o dia conta.
 */
export function dataPuraBR(s?: string | null): string {
  if (!s) return "—";
  // Data pura (só o dia, ou meia-noite UTC): o dia vale como está.
  const m = /^(\d{4})-(\d{2})-(\d{2})(T00:00:00(\.0+)?(Z|[+-]00:?00))?$/.exec(s);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  // Instante (created_at etc.): o dia no fuso de quem usa.
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
}

/** Dias de hoje (local) até a data pura; negativo = já passou. */
export function diasAte(s: string): number {
  const [a, m, d] = s.slice(0, 10).split("-").map(Number);
  const hoje = new Date();
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 86400000);
}
