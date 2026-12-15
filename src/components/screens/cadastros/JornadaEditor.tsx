import { useEffect, useState } from "react";
import { DIAS, SEGUNDA_FIXA, diaSemana, hm, horasSemana, lerHoras, porDiaDaSemana } from "@/utils/jornada";

const MODELOS: { nome: string; tipo: "semana" | "escala"; horas: number[] }[] = [
  { nome: "Seg a sex 44h (8:48)", tipo: "semana", horas: [528, 528, 528, 528, 528, 0, 0] },
  { nome: "Seg a sex 40h (8:00)", tipo: "semana", horas: [480, 480, 480, 480, 480, 0, 0] },
  { nome: "Seg a sáb 44h (sáb 4:00)", tipo: "semana", horas: [480, 480, 480, 480, 480, 240, 0] },
  { nome: "Escala 12x36", tipo: "escala", horas: [720, 0] },
];

export interface JornadaForm { id: number; nome: string; ciclo: number[]; ancora: string }

/**
 * Edita a jornada sem digitar o ciclo cru: na semana fixa, um campo por dia
 * (vazio = folga); na escala, os dias do ciclo e o 1º dia dele. Mostra o total
 * da semana enquanto digita.
 */
export function JornadaEditor({ inicial, busy, onGravar, onNova }: {
  inicial: JornadaForm; busy: boolean; onGravar: (j: JornadaForm) => void; onNova: () => void;
}): JSX.Element {
  const semana = inicial.ciclo.length === 7;
  const [nome, setNome] = useState(inicial.nome);
  const [tipo, setTipo] = useState<"semana" | "escala">(semana ? "semana" : "escala");
  const [dias, setDias] = useState<string[]>(() => (semana ? porDiaDaSemana(inicial.ciclo, inicial.ancora || SEGUNDA_FIXA) : inicial.ciclo).map(hm));
  const [ancora, setAncora] = useState(semana ? "" : inicial.ancora);
  const [erro, setErro] = useState("");
  useEffect(() => { setErro(""); }, [dias, tipo]);

  const minutos = dias.map(lerHoras);
  const invalido = minutos.findIndex((m) => m === null);
  const ciclo = minutos.map((m) => m ?? 0);
  const total = invalido < 0 && ciclo.some((m) => m > 0) ? horasSemana(ciclo) : "—";
  const rotulo = (i: number) => (tipo === "semana" ? DIAS[i] : `${i + 1}º dia`);

  const aplicarModelo = (m: (typeof MODELOS)[number]) => { setTipo(m.tipo); setDias(m.horas.map(hm)); if (!nome.trim()) setNome(m.nome); };
  const mudarTipo = (t: "semana" | "escala") => { setTipo(t); setDias(t === "semana" ? (dias.length === 7 ? dias : MODELOS[0].horas.map(hm)) : MODELOS[3].horas.map(hm)); };
  const tamanho = (n: number) => setDias((d) => Array.from({ length: n }, (_, i) => d[i] ?? ""));
  const gravar = () => {
    if (invalido >= 0) { setErro(`${rotulo(invalido)}: escreva as horas como 8:48 ou 8 (vazio = folga, até 24:00).`); return; }
    if (!ciclo.some((m) => m > 0)) { setErro("Informe as horas de ao menos um dia de trabalho."); return; }
    if (tipo === "escala" && !ancora) { setErro("Informe a data do 1º dia da escala."); return; }
    onGravar({ id: inicial.id, nome: nome.trim(), ciclo, ancora: tipo === "semana" ? SEGUNDA_FIXA : ancora });
  };

  return (<>
    <div className="erp-field erp-c4"><label className="erp-label erp-req" htmlFor="pt-j-nome">Nome</label>
      <input id="pt-j-nome" className="erp-input" maxLength={60} value={nome} placeholder="Ex.: Comercial 44h" onChange={(e) => setNome(e.target.value)} /></div>
    <div className="erp-field erp-c4"><label className="erp-label" htmlFor="pt-j-tipo">Tipo</label>
      <select id="pt-j-tipo" className="erp-input" value={tipo} onChange={(e) => mudarTipo(e.target.value as "semana" | "escala")}>
        <option value="semana">Semana fixa (as mesmas horas toda semana)</option>
        <option value="escala">Escala (ciclo de dias, ex.: 12x36)</option></select></div>
    <div className="erp-field erp-c4"><label className="erp-label">Começar de um modelo</label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{MODELOS.map((m) => <button key={m.nome} type="button" className="erp-btn erp-btn-sm" onClick={() => aplicarModelo(m)}>{m.nome}</button>)}</div></div>

    <div className="erp-field erp-c12" role="group" aria-label="Horas de cada dia">
      <label className="erp-label">{tipo === "semana" ? "Horas de trabalho em cada dia da semana" : "Horas de trabalho em cada dia da escala"} <span className="erp-hint">(vazio = folga)</span></label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "flex-end" }}>
        {dias.map((v, i) => (
          <div key={i} style={{ width: 74, textAlign: "center" }}>
            <div className="erp-hint" style={{ fontWeight: 600 }}>{rotulo(i)}</div>
            <input className="erp-input num" aria-label={`Horas — ${rotulo(i)}`} inputMode="numeric" placeholder="folga" value={v}
              style={minutos[i] === null ? { borderColor: "#b3261e" } : undefined}
              onChange={(e) => setDias((d) => d.map((x, k) => (k === i ? e.target.value : x)))} />
          </div>
        ))}
        {tipo === "escala" && (
          <div style={{ display: "flex", gap: 4, marginLeft: 8 }}>
            <button type="button" className="erp-btn erp-btn-sm" disabled={dias.length <= 1} onClick={() => tamanho(dias.length - 1)} aria-label="Tirar um dia da escala">− dia</button>
            <button type="button" className="erp-btn erp-btn-sm" disabled={dias.length >= 62} onClick={() => tamanho(dias.length + 1)} aria-label="Pôr mais um dia na escala">+ dia</button>
          </div>
        )}
        <div style={{ marginLeft: "auto" }} aria-label="Horas por semana"><span className="erp-hint">{tipo === "semana" ? "Total na semana" : "Média por semana"}</span><br /><strong>{total}</strong></div>
      </div>
    </div>
    {tipo === "escala" && (
      <div className="erp-field erp-c4"><label className="erp-label erp-req" htmlFor="pt-j-ancora">Data do 1º dia da escala</label>
        <input id="pt-j-ancora" className="erp-input" type="date" value={ancora} onChange={(e) => setAncora(e.target.value)} />
        {ancora && <span className="erp-hint">{diaSemana(ancora)}: daí em diante o ciclo se repete a cada {dias.length} dias.</span>}</div>
    )}
    {erro && <div className="erp-field erp-c12 erp-feedback error" role="alert">{erro}</div>}
    <div className="erp-field erp-c12" style={{ flexDirection: "row", gap: 6 }}>
      <button className="erp-btn erp-btn-primary" disabled={busy || !nome.trim()} onClick={gravar}>{inicial.id ? "Alterar jornada" : "Incluir jornada"}</button>
      {inicial.id > 0 && <button className="erp-btn" onClick={onNova}>Nova</button>}
    </div>
  </>);
}
