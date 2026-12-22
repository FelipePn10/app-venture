/**
 * Valor em reais digitado na tela: "10.000,00", "10.000", "2500,5" ou "10000.50".
 * Vazio é null; texto que não é valor (ou negativo) é NaN — quem chama recusa,
 * em vez de gravar null (que numa alçada quer dizer "sem teto").
 */
export function valorDigitado(texto: string): number | null {
  const t = texto.trim().replace(/\s/g, "");
  if (!t) return null;
  const norm = t.includes(",") ? t.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t;
  const v = Number(norm);
  return Number.isFinite(v) && v >= 0 ? v : NaN;
}
