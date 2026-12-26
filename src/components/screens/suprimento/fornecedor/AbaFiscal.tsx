import { useState } from "react";
import {
  type IcmsContributor, type ViticolaObligation, type TrackingPlatform,
  ICMS_CONTRIBUTORS, VITICOLA, TRACKING_PLATFORMS,
} from "@/services/supplierService";
import { REGIMES } from "./formato";
import { dataHoraBr, rotulo, type AbaProps } from "./contexto";

interface Props extends AbaProps {
  ieRequired: boolean;
  onConsultarReceita: () => void;
}

/** Inscrições, regime tributário, situação na Receita e os campos específicos de alguns ramos. */
export function AbaFiscal({ form, setF, busy, editing, ieRequired, onConsultarReceita }: Props): JSX.Element {
  // Vitícola, M.A., GLN e rastreio só valem para alguns ramos: ficam recolhidos,
  // e abrem sozinhos quando o fornecedor já tem algum preenchido.
  const temEspecifico = (form.viticola_obligation ?? "NUNCA") !== "NUNCA" || (form.tracking_platform ?? "NENHUM") !== "NENHUM"
    || !!form.gln_code?.trim() || !!form.agriculture_ministry_registration?.trim();
  const [especificos, setEspecificos] = useState(temEspecifico);
  const situacao = form.registration_status;
  const irregular = !!situacao && situacao.toUpperCase() !== "ATIVA";

  return (<>
    <div className="erp-fieldset">
      <div className="erp-fieldset-head">Inscrições e regime</div>
      <div className="erp-fieldset-body">
        <div className="erp-field erp-c3"><label className="erp-label">Contribuinte de ICMS</label>
          <select className="erp-input" value={form.icms_contributor} onChange={(e) => setF("icms_contributor", e.target.value as IcmsContributor)}>{ICMS_CONTRIBUTORS.map((x) => <option key={x} value={x}>{rotulo(x)}</option>)}</select>
        </div>
        <div className="erp-field erp-c3">
          <label className={`erp-label${ieRequired ? " erp-req" : ""}`}>Inscrição estadual</label>
          <input className="erp-input" value={form.state_registration ?? ""} onChange={(e) => setF("state_registration", e.target.value)} />
          <span className="erp-field-hint">{ieRequired ? "Obrigatória: contribuinte de ICMS tem inscrição." : "Dispensada para não contribuinte, isento, transportadora e redespacho."}</span>
        </div>
        <div className="erp-field erp-c3"><label className="erp-label">Inscrição municipal</label><input className="erp-input" value={form.municipal_registration ?? ""} onChange={(e) => setF("municipal_registration", e.target.value)} /></div>
        <div className="erp-field erp-c3"><label className="erp-label">Regime tributário</label>
          <select className="erp-input" value={form.tax_regime ?? ""} onChange={(e) => { setF("tax_regime", e.target.value || undefined); setF("is_mei", e.target.value === "MEI"); }}>
            <option value="">Não informado</option>
            {REGIMES.map((r) => <option key={r.valor} value={r.valor}>{r.rotulo}</option>)}
          </select>
          <span className="erp-field-hint">Simples e MEI mudam a retenção de impostos e o crédito na entrada.</span>
        </div>
      </div>
    </div>

    <div className="erp-fieldset">
      <div className="erp-fieldset-head">Situação na Receita Federal</div>
      <div className="erp-fieldset-body">
        <div className="erp-field erp-c4"><label className="erp-label">Situação cadastral</label>
          <div>{situacao ? <span className={`erp-badge ${irregular ? "err" : "ok"}`}>{situacao}</span> : <span className="erp-badge draft">Não consultada</span>}</div>
        </div>
        <div className="erp-field erp-c4"><label className="erp-label">Consultada em</label><div>{dataHoraBr(form.registration_checked_at)}</div></div>
        <div className="erp-field erp-c4" style={{ justifyContent: "flex-end" }}>
          <button className="erp-btn erp-btn-dark" onClick={onConsultarReceita} disabled={busy || !editing || form.document_type !== "CNPJ"}>Consultar Receita</button>
        </div>
        <div className="erp-field erp-c12"><span className="erp-field-hint">
          {form.document_type !== "CNPJ" ? "A consulta é só para CNPJ."
            : !editing ? "Grave o fornecedor para consultar."
              : "Atualiza a situação e o regime e, se o fornecedor não tiver endereço, grava o da Receita. Comprar de CNPJ baixado ou inapto pode tornar o crédito do imposto inidôneo."}
        </span></div>
      </div>
    </div>

    <div className="erp-fieldset">
      <div className="erp-fieldset-head" style={{ cursor: "pointer" }} onClick={() => setEspecificos((v) => !v)}>
        {especificos ? "▾" : "▸"} Específicos do ramo (vitícola, Ministério da Agricultura, GLN, rastreio)
      </div>
      {especificos && (
        <div className="erp-fieldset-body">
          <div className="erp-field erp-c3"><label className="erp-label">Obrigação vitícola</label><select className="erp-input" value={form.viticola_obligation} onChange={(e) => setF("viticola_obligation", e.target.value as ViticolaObligation)}>{VITICOLA.map((x) => <option key={x} value={x}>{rotulo(x)}</option>)}</select></div>
          <div className="erp-field erp-c3"><label className="erp-label">Registro no M.A. (AA-99999-9)</label><input className="erp-input" value={form.agriculture_ministry_registration ?? ""} onChange={(e) => setF("agriculture_ministry_registration", e.target.value.toUpperCase())} /></div>
          <div className="erp-field erp-c3"><label className="erp-label">Código GLN</label><input className="erp-input" value={form.gln_code ?? ""} onChange={(e) => setF("gln_code", e.target.value)} /></div>
          <div className="erp-field erp-c3"><label className="erp-label">Plataforma de rastreio</label><select className="erp-input" value={form.tracking_platform} onChange={(e) => setF("tracking_platform", e.target.value as TrackingPlatform)}>{TRACKING_PLATFORMS.map((x) => <option key={x} value={x}>{rotulo(x)}</option>)}</select></div>
        </div>
      )}
    </div>
  </>);
}
