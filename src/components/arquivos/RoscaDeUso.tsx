import { useState } from "react";
import { tamanhoLegivel } from "@/services/arquivosService";

export interface ParteDaRosca { chave: string; rotulo: string; bytes: number; arquivos: number; cor: string }

// Rosca (pizza com miolo) do espaço usado. A legenda ao lado traz nome, tamanho,
// % e quantidade de cada parte: a leitura nunca depende só da cor. Cada parte
// tem dica ao passar o mouse; entre as fatias fica um vão da cor do fundo.
export function RoscaDeUso({ titulo, partes, centro, subCentro }: {
  titulo: string; partes: ParteDaRosca[]; centro: string; subCentro?: string;
}): JSX.Element {
  const [foco, setFoco] = useState<string | null>(null);
  const total = partes.reduce((s, p) => s + p.bytes, 0);
  const R = 70, r = 46, C = 90;
  const arco = (ini: number, fim: number) => {
    // Fatia inteira (uma parte só) vira dois semicírculos: o arco SVG não fecha 360°.
    if (fim - ini >= 0.9999) {
      return `M ${C} ${C - R} A ${R} ${R} 0 1 1 ${C} ${C + R} A ${R} ${R} 0 1 1 ${C} ${C - R} Z M ${C} ${C - r} A ${r} ${r} 0 1 0 ${C} ${C + r} A ${r} ${r} 0 1 0 ${C} ${C - r} Z`;
    }
    const p = (f: number, raio: number) => {
      const a = f * 2 * Math.PI - Math.PI / 2;
      return `${(C + raio * Math.cos(a)).toFixed(3)} ${(C + raio * Math.sin(a)).toFixed(3)}`;
    };
    const grande = fim - ini > 0.5 ? 1 : 0;
    return `M ${p(ini, R)} A ${R} ${R} 0 ${grande} 1 ${p(fim, R)} L ${p(fim, r)} A ${r} ${r} 0 ${grande} 0 ${p(ini, r)} Z`;
  };
  let acumulado = 0;
  const fatias = total > 0 ? partes.filter((p) => p.bytes > 0).map((p) => {
    const ini = acumulado / total;
    acumulado += p.bytes;
    return { ...p, d: arco(ini, acumulado / total) };
  }) : [];
  const pct = (b: number) => (total > 0 ? `${((b / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "0%");
  const focada = fatias.find((f) => f.chave === foco);

  return (
    <figure className="erp-rosca" aria-label={titulo}>
      <figcaption className="erp-rosca-titulo">{titulo}</figcaption>
      <div className="erp-rosca-corpo">
        <svg viewBox="0 0 180 180" width={180} height={180} role="img" aria-label={`${titulo}: ${partes.map((p) => `${p.rotulo} ${tamanhoLegivel(p.bytes)}`).join(", ")}`}>
          {fatias.length === 0 && <circle cx={C} cy={C} r={(R + r) / 2} fill="none" stroke="var(--v-surface-3)" strokeWidth={R - r} />}
          {fatias.map((f) => (
            <path key={f.chave} d={f.d} fill={f.cor} fillRule="evenodd" stroke="var(--v-surface)" strokeWidth={2}
              opacity={foco && foco !== f.chave ? 0.35 : 1} style={{ cursor: "default", transition: "opacity .15s" }}
              onMouseEnter={() => setFoco(f.chave)} onMouseLeave={() => setFoco(null)}>
              <title>{`${f.rotulo}: ${tamanhoLegivel(f.bytes)} (${pct(f.bytes)}) · ${f.arquivos} arquivo${f.arquivos === 1 ? "" : "s"}`}</title>
            </path>
          ))}
          <text x={C} y={C - 2} textAnchor="middle" className="erp-rosca-centro">{focada ? tamanhoLegivel(focada.bytes) : centro}</text>
          <text x={C} y={C + 16} textAnchor="middle" className="erp-rosca-subcentro">{focada ? pct(focada.bytes) : subCentro ?? ""}</text>
        </svg>
        <ul className="erp-rosca-legenda">
          {partes.length === 0 && <li className="erp-rosca-vazia">Nenhum arquivo ainda.</li>}
          {partes.map((p) => (
            <li key={p.chave} onMouseEnter={() => setFoco(p.chave)} onMouseLeave={() => setFoco(null)}
              className={foco === p.chave ? "foco" : undefined}>
              <span className="erp-rosca-marca" style={{ background: p.cor }} aria-hidden />
              <span className="erp-rosca-nome">{p.rotulo}</span>
              <span className="erp-rosca-valor">{tamanhoLegivel(p.bytes)}</span>
              <span className="erp-rosca-pct">{pct(p.bytes)}</span>
              <span className="erp-rosca-qtd">{p.arquivos.toLocaleString("pt-BR")} arq.</span>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}
