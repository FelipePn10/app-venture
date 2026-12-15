import { useState } from "react";

export interface Barra { chave: string; rotulo: string; valor: number; destaque?: boolean; dica?: string }

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/**
 * Barras de uma série só, em SVG puro (sem biblioteca: não pesa a tela).
 * Valores em centavos. `destaque` pinta a barra com a cor de alerta e o rótulo
 * diz o porquê (nunca só a cor). Passar o mouse ou focar mostra o valor exato.
 * Horizontal serve para rótulos longos (tipo de documento, centro de custo).
 */
export function GraficoBarras({ titulo, barras, horizontal = false, vazio = "Sem valores." }: {
  titulo: string; barras: Barra[]; horizontal?: boolean; vazio?: string;
}): JSX.Element {
  const [foco, setFoco] = useState<string | null>(null);
  const max = Math.max(1, ...barras.map((b) => b.valor));
  const ativo = barras.find((b) => b.chave === foco);
  const cor = (b: Barra) => (b.destaque ? "var(--v-err, #b4302c)" : "var(--v-green, #2f7d47)");

  if (barras.every((b) => b.valor <= 0)) return <div className="erp-grafico"><div className="erp-grafico-titulo">{titulo}</div><span className="erp-hint">{vazio}</span></div>;

  if (horizontal) {
    const H = 22, W = 260, rot = 130;
    return (
      <div className="erp-grafico">
        <div className="erp-grafico-titulo">{titulo}</div>
        <svg role="img" aria-label={titulo} viewBox={`0 0 ${rot + W + 90} ${barras.length * H}`} style={{ width: "100%", maxHeight: barras.length * H + 4 }}>
          {barras.map((b, i) => {
            const w = Math.max(2, (b.valor / max) * W);
            return (
              <g key={b.chave} tabIndex={0} onMouseEnter={() => setFoco(b.chave)} onMouseLeave={() => setFoco(null)} onFocus={() => setFoco(b.chave)} onBlur={() => setFoco(null)}>
                <title>{`${b.rotulo}: ${brl(b.valor)}${b.dica ? ` — ${b.dica}` : ""}`}</title>
                <rect x={0} y={i * H} width={rot + W + 90} height={H} fill="transparent" />
                <text x={rot - 6} y={i * H + 15} textAnchor="end" fontSize="11" fill="var(--v-text-2, #444)">{b.rotulo.length > 20 ? `${b.rotulo.slice(0, 19)}…` : b.rotulo}</text>
                <rect x={rot} y={i * H + 4} width={w} height={H - 8} rx={3} fill={cor(b)} opacity={foco && foco !== b.chave ? 0.45 : 1} />
                <text x={rot + w + 5} y={i * H + 15} fontSize="11" fill="var(--v-text, #222)">{brl(b.valor)}</text>
              </g>
            );
          })}
        </svg>
      </div>
    );
  }

  const W = 34, G = 8, H = 110, base = H + 4;
  const largura = barras.length * (W + G);
  return (
    <div className="erp-grafico">
      <div className="erp-grafico-titulo">{titulo}<span className="erp-grafico-valor">{ativo ? `${ativo.rotulo}: ${brl(ativo.valor)}` : ""}</span></div>
      <svg role="img" aria-label={titulo} viewBox={`0 0 ${largura} ${base + 18}`} style={{ width: "100%", maxWidth: Math.max(largura, 240) * 1.6, maxHeight: 170 }}>
        <line x1={0} x2={largura} y1={base} y2={base} stroke="var(--v-border, #ddd)" />
        {barras.map((b, i) => {
          const h = b.valor > 0 ? Math.max(3, (b.valor / max) * H) : 0;
          const x = i * (W + G) + G / 2;
          return (
            <g key={b.chave} tabIndex={0} onMouseEnter={() => setFoco(b.chave)} onMouseLeave={() => setFoco(null)} onFocus={() => setFoco(b.chave)} onBlur={() => setFoco(null)}>
              <title>{`${b.rotulo}: ${brl(b.valor)}${b.dica ? ` — ${b.dica}` : ""}`}</title>
              <rect x={x - G / 2} y={0} width={W + G} height={base + 18} fill="transparent" />
              {h > 0 && <path d={`M${x},${base} V${base - h + 4} q0,-4 4,-4 H${x + W - 4} q4,0 4,4 V${base} Z`} fill={cor(b)} opacity={foco && foco !== b.chave ? 0.45 : 1} />}
              <text x={x + W / 2} y={base + 13} textAnchor="middle" fontSize="10" fill={b.destaque ? "var(--v-err, #b4302c)" : "var(--v-text-3, #666)"}>{b.rotulo}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Uma barra dividida em partes (composição de um total), com legenda que traz nome, valor e %. */
export function BarraEmPartes({ titulo, partes }: { titulo: string; partes: { rotulo: string; valor: number; cor: string }[] }): JSX.Element {
  const total = partes.reduce((s, p) => s + p.valor, 0);
  return (
    <div className="erp-grafico">
      <div className="erp-grafico-titulo">{titulo}</div>
      <div className="erp-barra-partes" role="img" aria-label={`${titulo}: ${partes.map((p) => `${p.rotulo} ${brl(p.valor)}`).join(", ")}`}>
        {total > 0 && partes.filter((p) => p.valor > 0).map((p) => (
          <span key={p.rotulo} title={`${p.rotulo}: ${brl(p.valor)}`} style={{ flexGrow: p.valor, background: p.cor }} />
        ))}
      </div>
      <div className="erp-grafico-legenda">
        {partes.map((p) => (
          <span key={p.rotulo}><i style={{ background: p.cor }} />{p.rotulo} <b>{brl(p.valor)}</b> {total > 0 ? `(${Math.round((p.valor / total) * 100)}%)` : ""}</span>
        ))}
      </div>
    </div>
  );
}
