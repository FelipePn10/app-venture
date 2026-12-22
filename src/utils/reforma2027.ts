/**
 * Reforma tributária: a partir de 01/03/2027 o PIS e a COFINS deixam de existir
 * (LC 214/2025, art. 542) e o IPI fica zero fora da Zona Franca. A LC previa
 * o início de janeiro de 2027; o STF (ADIs 8.053 e 8.071, acordo homologado em 21/12/2026) manteve
 * o regime de 2026 em janeiro e fevereiro de 2027. As telas escondem esses campos
 * nos documentos a partir da virada, mas os mostram nos anteriores (histórico) e
 * sempre que houver valor — a devolução de uma venda antiga repete os da original.
 */
export const INICIO_COBRANCA = "2027-03-01";

const doisDig = (n: number) => String(n).padStart(2, "0");
const diaLocal = (d: Date) => `${d.getFullYear()}-${doisDig(d.getMonth() + 1)}-${doisDig(d.getDate())}`;

/** Dia (AAAA-MM-DD) do documento, no fuso em que foi escrito; sem data, hoje. */
function diaDe(data?: string | Date | null): string {
  if (data == null || data === "") return diaLocal(new Date());
  if (data instanceof Date) return diaLocal(data);
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(data);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(data);
  if (iso) return iso[1];
  const d = new Date(data);
  return Number.isNaN(d.getTime()) ? diaLocal(new Date()) : diaLocal(d);
}

/** Documento (ou hoje, sem data) já com a cobrança do IBS/CBS iniciada. */
export function cobrancaIniciada(data?: string | Date | null): boolean {
  return diaDe(data) >= INICIO_COBRANCA;
}

/** Documento (ou hoje, sem data) já no regime sem PIS/COFINS. */
export function semPisCofins(data?: string | Date | null): boolean {
  return cobrancaIniciada(data);
}

/** Mostrar PIS/COFINS/IPI: documento anterior à virada ou algum valor diferente de zero. */
export function mostraTributoAntigo(data: string | Date | null | undefined, ...valores: (number | null | undefined)[]): boolean {
  return !semPisCofins(data) || valores.some((v) => v != null && Number(v) !== 0);
}

/** Data em que a nota do pedido/orçamento deve sair: a maior entrega das linhas, senão a entrega do pedido. */
export function dataPrevista(linhas: { delivery_date?: string | null }[], entrega?: string): string | undefined {
  const datas = linhas.map((l) => l.delivery_date?.slice(0, 10)).filter((d): d is string => !!d).sort();
  return datas[datas.length - 1] ?? entrega?.slice(0, 10);
}

/** Valor digitado: "1.234,56" e "150,75" (vírgula decimal) ou "150.75" (ponto decimal, sem vírgula). */
export function valorDigitado(v: string | undefined): number {
  const t = (v ?? "").trim();
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t) || 0;
}

/**
 * O que a linha da nota de entrada deve ao fornecedor: o valor contábil e, para emissão
 * de 01/03/2027 em diante, o IBS/CBS/IS que vem por fora (como `ValorAPagarDoItem` no backend).
 */
export function valorAPagarDoItem(
  it: { valor_contabil: number; valor_ibs?: number; valor_cbs?: number; valor_is?: number },
  emissao?: string | null,
): number {
  return totalComIBSCBS(it.valor_contabil, it, emissao);
}

/** O valor somado ao IBS/CBS/IS que vai por fora (vNFTot), para emissão de 01/03/2027 em diante. */
export function totalComIBSCBS(
  valor: number,
  t: { valor_ibs?: number; valor_cbs?: number; valor_is?: number },
  emissao?: string | null,
): number {
  const porFora = cobrancaIniciada(emissao) ? (t.valor_ibs ?? 0) + (t.valor_cbs ?? 0) + (t.valor_is ?? 0) : 0;
  return Math.round((valor + porFora) * 100) / 100;
}
