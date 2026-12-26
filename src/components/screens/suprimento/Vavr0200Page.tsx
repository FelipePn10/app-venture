import { useCallback, useState } from "react";
import { ExportButton } from "@/components/ui/ExportButton";
import { ConferenciaDaDoca } from "./ConferenciaDaDoca";
import { AvisosDoRecebimento } from "./AvisosDoRecebimento";

type Aba = "conferir" | "avisos";

export function Vavr0200Page(): JSX.Element {
  const [aba, setAba] = useState<Aba>("conferir");
  const [total, setTotal] = useState<number | null>(null);
  const [recarga, setRecarga] = useState(0);
  const recarregar = useCallback(() => setRecarga((n) => n + 1), []);

  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs"><span className="erp-crumb-mut">Suprimento</span><span className="erp-crumb-sep">›</span><span className="erp-crumb-cur">Conferência e Aviso de Recebimento</span><span className="erp-crumb-code">VAVR0200</span></nav>
        <div className="erp-titlebar-spacer" />
      </header>

      <div className="erp-toolbar">
        <div className="erp-tgroup"><span className="erp-tgroup-label">Avisos</span>
          <button className="erp-btn erp-btn-primary" onClick={() => { setAba("avisos"); recarregar(); }}>Listar</button></div>
        <div className="erp-tgroup"><span className="erp-tgroup-label">Relatório</span>
          <ExportButton title="VAVR0200 — Avisos de Recebimento" filename="vavr0200" /></div>
      </div>

      <div className="erp-content">
        <section className="erp-detail-panel">
          <div className="erp-tabs">
            <button className={`erp-tab${aba === "conferir" ? " active" : ""}`} title="O material chegou: confira contra o pedido e lance no estoque" onClick={() => setAba("conferir")}>Conferir chegada</button>
            <button className={`erp-tab${aba === "avisos" ? " active" : ""}`} title="Agenda de chegada e decisão das divergências" onClick={() => setAba("avisos")}>Avisos e divergências{total != null ? ` (${total})` : ""}</button>
          </div>
          <div className="erp-detail-body">
            {aba === "conferir" && <ConferenciaDaDoca aoConcluir={recarregar} />}
            {aba === "avisos" && <AvisosDoRecebimento recarga={recarga} aoContar={setTotal} irParaConferencia={() => setAba("conferir")} />}
          </div>
        </section>
      </div>

      <footer className="erp-statusbar">
        <div style={{ display: "contents" }}><div className="erp-status-item">Avisos: <strong>{total ?? "—"}</strong></div></div>
        <div className="erp-status-spacer" /><span className="erp-status-brand">GRUPO VENTURE LTDA — VentureERP</span>
      </footer>
    </div>
  );
}
