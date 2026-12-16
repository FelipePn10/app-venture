import { useEffect, useMemo, useState } from "react";
import { type SaneamentoDTO, listSaneamento } from "@/services/supplierService";
import { errMessage } from "@/services/fiscalShared";
import { abaDaPendencia, mascararDocumento, type AbaFornecedor } from "./formato";

interface Props {
  onFechar: () => void;
  /** Abre o fornecedor já na aba em que a pendência se resolve. */
  onAbrir: (code: number, aba: AbaFornecedor) => void;
}

interface Grupo { codigo: string; nivel: string; titulo: string; como: string; itens: { s: SaneamentoDTO; mensagem: string }[] }

/** Títulos dos grupos; a mensagem de cada linha vem do servidor. */
const TITULOS: Record<string, string> = {
  SEM_CONTA_PAGAMENTO: "PIX ou transferência sem conta cadastrada",
  IE_OBRIGATORIA: "Contribuinte de ICMS sem inscrição estadual",
  RECEITA_IRREGULAR: "CNPJ irregular na Receita",
  RECEITA_NAO_CONSULTADA: "CNPJ não conferido na Receita há mais de 6 meses",
  DOCUMENTO_VENCIDO: "Documento vencido",
  DOCUMENTO_A_VENCER: "Documento vencendo",
  SEM_ENDERECO: "Sem endereço",
  SEM_EMAIL: "Sem e-mail para o pedido de compra",
};

/** Todas as pendências de cadastro da empresa, agrupadas: o que trava fluxo primeiro. */
export function PendenciasDoCadastro({ onFechar, onAbrir }: Props): JSX.Element {
  const [dados, setDados] = useState<SaneamentoDTO[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => { listSaneamento().then(setDados).catch((e) => setErro(errMessage(e))); }, []);

  const grupos = useMemo(() => {
    const m = new Map<string, Grupo>();
    for (const s of dados ?? []) for (const p of s.pendencias) {
      const g = m.get(p.codigo) ?? { codigo: p.codigo, nivel: p.nivel, titulo: TITULOS[p.codigo] ?? p.mensagem, como: p.como_resolver, itens: [] };
      g.itens.push({ s, mensagem: p.mensagem });
      m.set(p.codigo, g);
    }
    return [...m.values()].sort((a, b) => (a.nivel === b.nivel ? b.itens.length - a.itens.length : a.nivel === "IMPEDE" ? -1 : 1));
  }, [dados]);

  return (
    <div className="erp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sup-pend" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="erp-modal" style={{ width: "min(920px, 96vw)", maxHeight: "88vh", display: "flex", flexDirection: "column" }}>
        <div className="erp-modal-head">
          <div><strong id="sup-pend">Pendências do cadastro de fornecedores</strong>
            <div className="erp-field-hint">Só o que trava um fluxo, atrapalha a compra ou a lei cobra. Clique no fornecedor para resolver.</div></div>
          <button className="erp-btn erp-btn-sm" onClick={onFechar}>Fechar</button>
        </div>
        <div className="erp-modal-body" style={{ overflow: "auto" }}>
          {erro && <div className="erp-feedback error">{erro}</div>}
          {!erro && dados === null && <div className="erp-feedback info"><span className="erp-spin" />Conferindo os cadastros…</div>}
          {dados !== null && grupos.length === 0 && <div className="erp-feedback success">Nenhuma pendência: os cadastros estão em ordem.</div>}
          {grupos.map((g) => (
            <div key={g.codigo} className="erp-fieldset">
              <div className="erp-fieldset-head">
                <span className={`erp-badge ${g.nivel === "IMPEDE" ? "err" : "warn"}`} style={{ marginRight: 8 }}>{g.nivel === "IMPEDE" ? "Trava" : "Atenção"}</span>
                {g.titulo} <span className="erp-count" style={{ marginLeft: 6 }}>{g.itens.length}</span>
              </div>
              <div style={{ padding: "4px 12px 8px" }}>
                <div className="erp-field-hint" style={{ marginBottom: 6 }}>{g.como}</div>
                {g.itens.map(({ s, mensagem }, i) => (
                  <div key={`${s.code}-${i}`} className="erp-list-row" style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 10 }} onClick={() => onAbrir(s.code, abaDaPendencia(g.codigo))}>
                    <span className="erp-list-code" style={{ minWidth: 44 }}>#{s.code}</span>
                    <span className="erp-list-sub">{s.name}</span>
                    {s.blocked && <span className="erp-badge err">Bloqueado</span>}
                    {g.codigo.startsWith("DOCUMENTO") && <span style={{ fontSize: 11 }}>{mensagem}</span>}
                    <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--v-text-3)" }}>{mascararDocumento(s.document_number, s.document_number.replace(/\D/g, "").length === 11 ? "CPF" : "CNPJ")}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
