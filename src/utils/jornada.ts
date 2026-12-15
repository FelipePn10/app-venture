/** Jornada do ponto: ciclo de minutos por dia a partir da âncora. */
/** Semana sempre de segunda a domingo; a âncora da semana fixa é uma segunda. */
export const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const DIAS_EXTENSO = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
export const SEGUNDA_FIXA = "2024-01-01";

/** Minutos → "8:48"; 0 → "" (folga). */
export const hm = (m: number) => (m ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : "");
/** "8:48", "8" ou "" → minutos (vazio é folga); null se inválido. */
export function lerHoras(s: string): number | null {
  const t = s.trim();
  if (!t) return 0;
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(t);
  if (!m) return null;
  const min = Number(m[1]) * 60 + Number(m[2] ?? 0);
  return Number(m[2] ?? 0) < 60 && min <= 1440 ? min : null;
}
const isoDow = (iso: string) => (new Date(`${iso.slice(0, 10)}T12:00:00`).getDay() + 6) % 7; // seg = 0
export const diaSemana = (iso: string) => DIAS_EXTENSO[isoDow(iso)];

/** Ciclo de 7 → horas de seg a dom, girado pela âncora. */
export function porDiaDaSemana(ciclo: number[], ancora: string): number[] {
  const a = isoDow(ancora);
  return DIAS.map((_, d) => ciclo[(d - a + 7) % 7]);
}

/** Texto curto da jornada para a lista: "seg a sex 8:48 · sáb e dom folga" ou a escala dia a dia. */
export function descreverJornada(ciclo: number[], ancora: string): string {
  if (ciclo.length === 7) {
    const h = porDiaDaSemana(ciclo, ancora);
    const grupos: { de: number; ate: number; m: number }[] = [];
    h.forEach((m, i) => { const g = grupos[grupos.length - 1]; if (g && g.m === m) g.ate = i; else grupos.push({ de: i, ate: i, m }); });
    return grupos.map((g) => `${g.de === g.ate ? DIAS_EXTENSO[g.de] : `${DIAS_EXTENSO[g.de]} ${g.ate - g.de === 1 ? "e" : "a"} ${DIAS_EXTENSO[g.ate]}`} ${g.m ? hm(g.m) : "folga"}`).join(" · ");
  }
  return `escala de ${ciclo.length} dias: ${ciclo.map((m, i) => `${i + 1}º ${m ? hm(m) : "folga"}`).join(" · ")}`;
}
/** Horas por semana (média, na escala). */
export const horasSemana = (ciclo: number[]) => hm(Math.round((ciclo.reduce((s, m) => s + m, 0) * 7) / ciclo.length)) || "0:00";

