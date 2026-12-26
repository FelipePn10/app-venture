// Cores das classes do IQF (A a D) — gráfico mensal, painel e selos.
export const CLASSE_COR: Record<string, string> = { A: "#38a169", B: "#d69e2e", C: "#e53e3e", D: "#742a2a" };

export const fmtIqf = (n?: number | null): string =>
  n == null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
