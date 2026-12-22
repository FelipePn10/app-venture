import { useEffect, useState } from "react";
import { ERP_SCREENS, screensForRole } from "@/types/erpScreen";
import { useAcessoStore } from "@/store/acessoStore";
import { useAuthStore } from "@/store/authStore";
import {
  type PersonalData, type Dependent,
  type Encargos, getEncargos, origemEncargos,
  getPersonalData, savePersonalData, listDependents, saveDependent, deleteDependent,
} from "@/services/employeeService";
import { errMessage } from "@/services/fiscalShared";
import { listCountries, type CountryDTO } from "@/services/locationService";
import { confirmar } from "@/components/ui/dialogos";
import { HoleritesPanel } from "./HoleritesPanel";

const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const ESTADO_CIVIL = [["SOLTEIRO", "Solteiro(a)"], ["CASADO", "Casado(a)"], ["UNIAO_ESTAVEL", "União estável"], ["DIVORCIADO", "Divorciado(a)"], ["SEPARADO", "Separado(a)"], ["VIUVO", "Viúvo(a)"]];
const ESCOLARIDADE = [["FUNDAMENTAL_INCOMPLETO", "Fundamental incompleto"], ["FUNDAMENTAL", "Fundamental"], ["MEDIO_INCOMPLETO", "Médio incompleto"], ["MEDIO", "Médio"], ["TECNICO", "Técnico"], ["SUPERIOR_INCOMPLETO", "Superior incompleto"], ["SUPERIOR", "Superior"], ["POS_GRADUACAO", "Pós-graduação"], ["MESTRADO", "Mestrado"], ["DOUTORADO", "Doutorado"]];
const RACA = [["BRANCA", "Branca"], ["PRETA", "Preta"], ["PARDA", "Parda"], ["AMARELA", "Amarela"], ["INDIGENA", "Indígena"], ["NAO_INFORMADO", "Não informado"]];
const CNH = ["ACC", "A", "B", "C", "D", "E", "AB", "AC", "AD", "AE"];
const PARENTESCO = [["CONJUGE", "Cônjuge"], ["COMPANHEIRO", "Companheiro(a)"], ["FILHO", "Filho(a)"], ["ENTEADO", "Enteado(a)"], ["PAI", "Pai"], ["MAE", "Mãe"], ["TUTELADO", "Tutelado(a)"], ["OUTRO", "Outro"]];
const NOVO_DEP: Dependent = { name: "", relationship: "FILHO", birth_date: "", cpf: "", income_tax: false, family_allowance: false, health_plan: false };

const semPermissao = (e: unknown) => (e as { response?: { status?: number } })?.response?.status === 403;

/*
 * Dados pessoais, documentos, endereço, salário, conta e dependentes do
 * funcionário. Só aparece para quem tem o módulo Recursos humanos no perfil de
 * acesso (ou é administrador): é dado pessoal protegido pela LGPD.
 */
// Tamanho das colunas no banco: sem o limite, o texto longo voltava com um erro que não diz o campo.
// CPF, PIS, CEP e CNH ficam livres porque aceitam máscara (o servidor tira).
const TAMANHO: Partial<Record<keyof PersonalData, number>> = {
  rg: 20, rg_issuer: 20, ctps_number: 20, ctps_series: 10, voter_title: 20, street_number: 20, bank_account: 20, bank_agency: 10,
  passport: 20, rnm: 15, payroll_registration: 20, military_certificate: 30, emergency_phone: 30, personal_phone: 30,
  nationality: 60, district: 100, complement: 100, birth_city: 100, city: 100, pix_key: 140,
  father_name: 200, mother_name: 200, emergency_name: 200, street: 200, personal_email: 254,
};

export function FuncionarioRhPanel({ code }: { code: number }): JSX.Element {
  const [p, setP] = useState<PersonalData | null>(null);
  const [deps, setDeps] = useState<Dependent[]>([]);
  const [dep, setDep] = useState<Dependent>(NOVO_DEP);
  const [negado, setNegado] = useState(false);
  const [paises, setPaises] = useState<CountryDTO[]>([]);
  const [enc, setEnc] = useState<Encargos | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    let vivo = true; setP(null); setNegado(false);
    Promise.all([getPersonalData(code), listDependents(code)])
      .then(([x, d]) => { if (vivo) { setP(x); setDeps(d); } })
      .catch((e) => { if (!vivo) return; if (semPermissao(e)) setNegado(true); else setFeedback({ type: "error", message: errMessage(e) }); });
    return () => { vivo = false; };
  }, [code]);
  // O percentual de encargos é da VFUN0200: sem ela no perfil, nem pergunta (a
  // recusa entraria no registro de acessos negados a dado do RH).
  const role = useAuthStore((s) => s.user?.role);
  const acesso = useAcessoStore((s) => s.acesso);
  const veEncargos = !acesso?.restrito || screensForRole(ERP_SCREENS, role, acesso).some((s) => s.code === "VFUN0200");
  useEffect(() => { listCountries().then(setPaises).catch(() => setPaises([])); }, []);
  useEffect(() => { if (veEncargos) getEncargos().then(setEnc).catch(() => setEnc(null)); else setEnc(null); }, [veEncargos]);

  if (negado) return <div className="erp-feedback info">Dados pessoais, salário e dependentes ficam no módulo Recursos humanos. Peça ao administrador para incluí-lo no seu perfil de acesso.</div>;
  if (!p) return <div className="erp-fieldset"><div className="erp-fieldset-body">{feedback ? <div className="erp-feedback error">{feedback.message}</div> : <span className="erp-spin" />}</div></div>;

  const set = (k: keyof PersonalData, v: string | boolean) => { setP({ ...p, [k]: v, ...(k === "birth_country" && v && v !== "BRA" ? { birth_uf: "" } : {}) }); setFeedback(null); };
  const estrangeiroNasc = !!p.birth_country && p.birth_country !== "BRA";
  const estrangeiro = estrangeiroNasc || (!!p.nationality_country && p.nationality_country !== "BRA") || !!p.passport || !!p.rnm;
  const txt = (label: string, k: keyof PersonalData, c = "erp-c3", extra: Record<string, unknown> = {}) => (
    <div className={`erp-field ${c}`}><label className="erp-label">{label}</label>
      <input className="erp-input" value={p[k] as string} maxLength={TAMANHO[k]} onChange={(e) => set(k, e.target.value)} {...extra} /></div>
  );
  const dt = (label: string, k: keyof PersonalData, c = "erp-c2") => txt(label, k, c, { type: "date" });
  const sel = (label: string, k: keyof PersonalData, opts: (string[] | readonly string[])[] | string[], c = "erp-c2") => (
    <div className={`erp-field ${c}`}><label className="erp-label">{label}</label>
      <select className="erp-input" value={p[k] as string} onChange={(e) => set(k, e.target.value)}>
        <option value="">—</option>
        {opts.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o as string} value={o as string}>{o as string}</option>))}
      </select></div>
  );

  const gravar = async () => {
    setBusy(true); setFeedback(null);
    try { setP(await savePersonalData(code, p)); setFeedback({ type: "success", message: "Dados pessoais gravados." }); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };
  const gravarDep = async () => {
    if (!dep.name.trim()) { setFeedback({ type: "error", message: "Informe o nome do dependente." }); return; }
    setBusy(true); setFeedback(null);
    try { await saveDependent(code, dep); setDeps(await listDependents(code)); setDep(NOVO_DEP); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };
  const apagarDep = async (d: Dependent) => {
    if (!(await confirmar({ titulo: "Excluir dependente", assunto: d.name, mensagem: "O dependente e os dados dele são apagados.", rotulo: "Excluir", tom: "perigo" }))) return;
    const id = d.id!;
    setBusy(true);
    try { await deleteDependent(code, id); setDeps(await listDependents(code)); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };

  return (<>
    {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
    <div className="erp-fieldset"><div className="erp-fieldset-head">Dados pessoais</div><div className="erp-fieldset-body">
      {txt("CPF", "cpf", "erp-c2")}{dt("Nascimento", "birth_date")}{sel("Sexo", "gender", [["M", "Masculino"], ["F", "Feminino"], ["O", "Outro"]])}
      {sel("Estado civil", "marital_status", ESTADO_CIVIL)}{sel("Escolaridade", "education_level", ESCOLARIDADE, "erp-c2")}{sel("Raça/cor", "race", RACA)}
      {sel("País de nacionalidade", "nationality_country", paises.map((x) => [x.sigla, x.name]), "erp-c3")}
      {sel("País de nascimento", "birth_country", paises.map((x) => [x.sigla, x.name]), "erp-c3")}
      {txt(estrangeiroNasc ? "Cidade de nascimento" : "Naturalidade (cidade)", "birth_city")}
      {!estrangeiroNasc && sel("UF natal", "birth_uf", UFS, "erp-c1")}
      {txt("Nome da mãe", "mother_name", "erp-c4")}{txt("Nome do pai", "father_name", "erp-c4")}
      <div className="erp-field erp-c2"><label className="erp-label">Pessoa com deficiência</label>
        <input type="checkbox" checked={p.has_disability} onChange={(e) => set("has_disability", e.target.checked)} aria-label="Pessoa com deficiência" /></div>
      {p.has_disability && txt("Qual deficiência", "disability_notes", "erp-c6")}
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">Documentos</div><div className="erp-fieldset-body">
      {txt("RG", "rg", "erp-c2")}{txt("Órgão emissor", "rg_issuer", "erp-c2")}{sel("UF do RG", "rg_uf", UFS, "erp-c1")}{dt("Emissão do RG", "rg_issue_date")}
      {txt("PIS/NIS", "pis", "erp-c2")}{txt("CTPS nº", "ctps_number", "erp-c2")}{txt("Série", "ctps_series", "erp-c1")}{sel("UF da CTPS", "ctps_uf", UFS, "erp-c1")}
      {txt("Título de eleitor", "voter_title", "erp-c2")}{txt("Reservista", "military_certificate", "erp-c2")}
      {txt("CNH nº", "cnh_number", "erp-c2")}{sel("Categoria", "cnh_category", CNH, "erp-c1")}{dt("Validade da CNH", "cnh_expiry")}
      {estrangeiro && (<>
        {txt("Passaporte", "passport", "erp-c2")}{txt("RNM (Registro Nacional Migratório)", "rnm", "erp-c3")}{dt("Chegada ao Brasil", "arrival_date")}
        <span className="erp-hint erp-c12">Estrangeiro que trabalha no Brasil também tem CPF e CTPS; o RNM substituiu o antigo RNE.</span>
      </>)}
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">Endereço e contato pessoal</div><div className="erp-fieldset-body">
      {txt("CEP", "zip_code", "erp-c2")}{txt("Logradouro", "street", "erp-c5")}{txt("Número", "street_number", "erp-c1")}{txt("Complemento", "complement", "erp-c2")}
      {txt("Bairro", "district", "erp-c3")}{txt("Cidade", "city", "erp-c3")}{sel("UF", "uf", UFS, "erp-c1")}
      {txt("E-mail pessoal", "personal_email", "erp-c3", { type: "email" })}{txt("Telefone pessoal", "personal_phone", "erp-c2")}
      {txt("Contato de emergência", "emergency_name", "erp-c3")}{txt("Telefone de emergência", "emergency_phone", "erp-c2")}
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">Remuneração e conta</div><div className="erp-fieldset-body">
      {txt("Salário (R$)", "salary", "erp-c2", { className: "erp-input num", inputMode: "decimal" })}{sel("Tipo", "salary_type", [["MENSAL", "Mensalista"], ["HORISTA", "Horista"]])}
      <div className="erp-field erp-c2"><label className="erp-label">Custo-hora (calculado)</label>
        <div className="erp-input num" aria-label="Custo-hora calculado" style={{ background: "var(--v-surface-2, #f4f6f5)" }}>{Number(p.hourly_cost) > 0 ? Number(p.hourly_cost).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—"}</div></div>
      <div className="erp-field erp-c2"><label className="erp-label">Com encargos</label>
        <div className="erp-input num" aria-label="Custo-hora com encargos" style={{ background: "var(--v-surface-2, #f4f6f5)" }}
          title={enc ? `Encargos de ${Number(enc.pct).toLocaleString("pt-BR")}% — ${origemEncargos(enc)}` : undefined}>
          {Number(p.hourly_cost) > 0 && enc ? (Number(p.hourly_cost) * (1 + Number(enc.pct) / 100)).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—"}</div></div>
      <span className="erp-hint erp-c4" style={{ alignSelf: "end" }}>Calculado ao gravar: mensalista = salário ÷ (jornada semanal × 5); horista = o próprio salário. O custo real da OF usa o valor com encargos (Folha do mês › Encargos). Sem salário ou jornada, a OF usa a taxa do centro de trabalho.</span>
      {txt("Banco (código)", "bank_code", "erp-c1")}{txt("Agência", "bank_agency", "erp-c2")}{txt("Conta", "bank_account", "erp-c2")}
      {sel("Tipo de conta", "bank_account_type", [["CORRENTE", "Corrente"], ["POUPANCA", "Poupança"], ["SALARIO", "Salário"]])}{txt("Chave PIX", "pix_key", "erp-c3")}{txt("Matrícula no contador", "payroll_registration", "erp-c2")}
      <div className="erp-field erp-c12" style={{ justifyContent: "flex-end" }}>
        <button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => void gravar()}>Gravar dados pessoais</button>
        {p.updated_at && <span className="erp-hint">Última alteração: {new Date(p.updated_at).toLocaleString("pt-BR")}</span>}
      </div>
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">Dependentes</div><div className="erp-fieldset-body">
      <span className="erp-hint erp-c12">O sistema não calcula a folha: quem desconta IR, paga salário-família e inclui no plano de saúde é o contador. Aqui fica o cadastro que vai para ele (e para o eSocial), com as marcações de cada benefício.</span>
      <div className="erp-field erp-c12">
      <table className="erp-grid">
        <thead><tr><th>Nome</th><th>Parentesco</th><th>Nascimento</th><th>CPF</th><th>IR</th><th>Salário-família</th><th>Plano de saúde</th><th style={{ width: 120 }} /></tr></thead>
        <tbody>
          {deps.length === 0 && <tr><td colSpan={8} className="erp-grid-empty">Nenhum dependente.</td></tr>}
          {deps.map((d) => (
            <tr key={d.id}>
              <td>{d.name}</td><td>{PARENTESCO.find((x) => x[0] === d.relationship)?.[1] ?? d.relationship}</td>
              <td>{d.birth_date ? new Date(`${d.birth_date}T12:00:00`).toLocaleDateString("pt-BR") : "—"}</td><td>{d.cpf || "—"}</td>
              <td>{d.income_tax ? "Sim" : "—"}</td><td>{d.family_allowance ? "Sim" : "—"}</td><td>{d.health_plan ? "Sim" : "—"}</td>
              <td><button className="erp-btn erp-btn-sm" onClick={() => setDep({ ...d, birth_date: d.birth_date ?? "", cpf: d.cpf ?? "" })}>Editar</button>
                <button className="erp-btn erp-btn-sm erp-btn-danger" aria-label={`Excluir dependente ${d.name}`} title="Excluir" onClick={() => void apagarDep(d)}>×</button></td>
            </tr>
          ))}
          <tr>
            <td><input className="erp-input" aria-label="Nome do dependente" maxLength={200} value={dep.name} onChange={(e) => setDep({ ...dep, name: e.target.value })} /></td>
            <td><select className="erp-input" aria-label="Parentesco" value={dep.relationship} onChange={(e) => setDep({ ...dep, relationship: e.target.value })}>{PARENTESCO.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
            <td><input className="erp-input" type="date" aria-label="Nascimento do dependente" value={dep.birth_date} onChange={(e) => setDep({ ...dep, birth_date: e.target.value })} /></td>
            <td><input className="erp-input" aria-label="CPF do dependente" value={dep.cpf} onChange={(e) => setDep({ ...dep, cpf: e.target.value })} /></td>
            <td><input type="checkbox" aria-label="Dependente de IR" checked={dep.income_tax} onChange={(e) => setDep({ ...dep, income_tax: e.target.checked })} /></td>
            <td><input type="checkbox" aria-label="Salário-família" checked={dep.family_allowance} onChange={(e) => setDep({ ...dep, family_allowance: e.target.checked })} /></td>
            <td><input type="checkbox" aria-label="Plano de saúde" checked={dep.health_plan} onChange={(e) => setDep({ ...dep, health_plan: e.target.checked })} /></td>
            <td><button className="erp-btn erp-btn-sm erp-btn-primary" disabled={busy} onClick={() => void gravarDep()}>{dep.id ? "Salvar" : "+ Incluir"}</button>
              {dep.id && <button className="erp-btn erp-btn-sm" onClick={() => setDep(NOVO_DEP)}>Cancelar</button>}</td>
          </tr>
        </tbody>
      </table>
    </div></div></div>
    <HoleritesPanel code={code} />
  </>);
}
