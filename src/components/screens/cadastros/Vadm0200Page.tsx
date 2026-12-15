import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type AcaoAcesso, type ModuloAcesso, type PerfilAcesso, type UsuarioAcesso, ROTULO_ACAO,
  atualizarPerfil, catalogoAcesso, criarPerfil, excluirPerfil, listarPerfis, listarUsuariosAcesso,
} from "@/services/acessoService";
import { type CompanyUser, listCompanyUsers } from "@/services/employeeService";
import { AcessoDaPessoaPanel } from "./AcessoDaPessoaPanel";
import { errMessage } from "@/services/fiscalShared";
import { ExportButton } from "@/components/ui/ExportButton";
import { useAuthStore } from "@/store/authStore";

type FeedbackState = { type: "success" | "error" | "info"; message: string } | null;
type Aba = "pessoas" | "perfis";
const ACOES: AcaoAcesso[] = ["LER", "INCLUIR_ALTERAR", "EXCLUIR", "APROVAR", "AUTORIZAR", "EXECUTAR"];
const chave = (modulo: string, acao: string) => `${modulo}:${acao}`;
const FORM_VAZIO = { id: 0, nome: "", descricao: "", ativo: true, marcadas: new Set<string>() };

export function Vadm0200Page(): JSX.Element {
  const isAdmin = useAuthStore((state) => state.user?.role?.toUpperCase() === "ADMIN");
  const [aba, setAba] = useState<Aba>("pessoas");
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [busy, setBusy] = useState(false);
  const [catalogo, setCatalogo] = useState<ModuloAcesso[]>([]);
  const [perfis, setPerfis] = useState<PerfilAcesso[]>([]);
  const [usuarios, setUsuarios] = useState<UsuarioAcesso[]>([]);
  const [form, setForm] = useState(FORM_VAZIO);
  const [ligados, setLigados] = useState<CompanyUser[]>([]);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [busca, setBusca] = useState("");

  const recarregar = useCallback(async () => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      const [c, p, u] = await Promise.all([catalogoAcesso(), listarPerfis(), listarUsuariosAcesso()]);
      setCatalogo(c); setPerfis(p); setUsuarios(u);
      listCompanyUsers().then(setLigados).catch(() => setLigados([]));
    } catch (e) {
      setFeedback({ type: "error", message: errMessage(e, "Falha ao carregar os perfis de acesso.") });
    } finally { setBusy(false); }
  }, [isAdmin]);
  useEffect(() => { void recarregar(); }, [recarregar]);

  const nomePerfil = useMemo(() => new Map(perfis.map((p) => [p.id, p.nome])), [perfis]);

  function editar(p: PerfilAcesso) {
    setForm({ id: p.id, nome: p.nome, descricao: p.descricao ?? "", ativo: p.ativo, marcadas: new Set(p.permissoes.map((x) => chave(x.modulo, x.acao))) });
    setFeedback(null);
  }

  function alternar(modulo: string, acao: AcaoAcesso) {
    setForm((f) => {
      const m = new Set(f.marcadas);
      const k = chave(modulo, acao);
      if (m.has(k)) {
        m.delete(k);
        // Sem consultar, nenhuma outra ação faz sentido no módulo.
        if (acao === "LER") ACOES.forEach((a) => m.delete(chave(modulo, a)));
      } else {
        m.add(k);
        m.add(chave(modulo, "LER"));
      }
      return { ...f, marcadas: m };
    });
  }

  function alternarModulo(mod: ModuloAcesso) {
    setForm((f) => {
      const m = new Set(f.marcadas);
      const todas = mod.acoes.every((a) => m.has(chave(mod.modulo, a)));
      mod.acoes.forEach((a) => (todas ? m.delete(chave(mod.modulo, a)) : m.add(chave(mod.modulo, a))));
      return { ...f, marcadas: m };
    });
  }

  async function gravarPerfil() {
    if (!form.nome.trim()) { setFeedback({ type: "error", message: "Informe o nome do perfil." }); return; }
    const permissoes = [...form.marcadas].map((k) => { const [modulo, acao] = k.split(":"); return { modulo, acao: acao as AcaoAcesso }; });
    const dto = { nome: form.nome.trim(), descricao: form.descricao.trim() || undefined, ativo: form.ativo, permissoes };
    setBusy(true); setFeedback(null);
    try {
      if (form.id) await atualizarPerfil(form.id, dto); else await criarPerfil(dto);
      setFeedback({ type: "success", message: `Perfil "${dto.nome}" gravado.` });
      setForm(FORM_VAZIO); await recarregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function removerPerfil(p: PerfilAcesso) {
    setBusy(true); setFeedback(null);
    try {
      await excluirPerfil(p.id);
      setFeedback({ type: "success", message: `Perfil "${p.nome}" excluído.` });
      if (form.id === p.id) setForm(FORM_VAZIO);
      await recarregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  const funcionarioDe = (u: UsuarioAcesso) => { const c = ligados.find((x) => x.user_id === u.user_id); return c?.employee_code ? `${c.employee_code} · ${c.employee_name ?? ""}` : undefined; };
  const pessoas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return usuarios.filter((u) => !q || `${u.nome} ${u.email}`.toLowerCase().includes(q));
  }, [usuarios, busca]);
  const atual = usuarios.find((u) => u.user_id === escolhido);
  const resumoDe = (u: UsuarioAcesso) => {
    if (u.papel.toUpperCase() === "ADMIN") return <span className="erp-badge ok">Acesso total</span>;
    if (u.perfis.length + u.diretas + u.telas === 0) return <small style={{ opacity: 0.7 }}>Só o papel (todos os módulos)</small>;
    return <small>{[u.perfis.length && `${u.perfis.length} perfil(is)`, u.diretas && `${u.diretas} permissão(ões) própria(s)`, u.telas && `${u.telas} tela(s) escolhida(s)`].filter(Boolean).join(" · ")}</small>;
  };

  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs"><span className="erp-crumb-mut">Cadastros</span><span className="erp-crumb-sep">›</span><span className="erp-crumb-cur">Acesso de Usuários</span><span className="erp-crumb-code">VADM0200</span></nav>
        <div className="erp-titlebar-spacer" />
      </header>

      <div className="erp-toolbar">
        <div className="erp-tgroup">
          <span className="erp-tgroup-label">Cadastro</span>
          <button className="erp-btn erp-btn-new" onClick={() => { setForm(FORM_VAZIO); setAba("perfis"); }} disabled={busy || !isAdmin}>+ Novo perfil (modelo)</button>
          <button className="erp-btn" onClick={() => void recarregar()} disabled={busy || !isAdmin}>Atualizar</button>
        </div>
        <div className="erp-tgroup">
          <span className="erp-tgroup-label">Relatório</span>
          <ExportButton title="VADM0200 — Perfis de Acesso" filename="vadm0200" />
        </div>
      </div>

      <div className="erp-content">
        <section className="erp-detail-panel">
          <div className="erp-tabs">
            <button className={`erp-tab ${aba === "pessoas" ? "active" : ""}`} onClick={() => setAba("pessoas")}>Pessoas</button>
            <button className={`erp-tab ${aba === "perfis" ? "active" : ""}`} onClick={() => setAba("perfis")}>Perfis (modelos)</button>
          </div>
          <div className="erp-detail-body">
            {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
            {!isAdmin && <div className="erp-feedback info">Somente o administrador da empresa define o acesso dos usuários.</div>}

            {isAdmin && aba === "perfis" && (<>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Como funciona</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <small>
                  O papel do usuário (Administrador, Usuário, Operador, Consulta) continua valendo. O perfil restringe dentro dele: quem tem
                  perfil nesta empresa só faz o que algum dos seus perfis permite; quem não tem perfil segue só com o papel. Administradores
                  não são restringidos. Pesquisar itens, clientes, fornecedores e outros cadastros de apoio é liberado para todos os perfis.
                </small>
              </div></div></div>

              <div className="erp-fieldset"><div className="erp-fieldset-head">{form.id ? `Editar perfil — ${form.nome}` : "Novo perfil"}</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c4"><label className="erp-label erp-req">Nome</label>
                  <input className="erp-input" maxLength={80} value={form.nome} onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))} placeholder="Ex.: Vendas, Faturamento, PCP" /></div>
                <div className="erp-field erp-c6"><label className="erp-label">Descrição</label>
                  <input className="erp-input" value={form.descricao} onChange={(e) => setForm((f) => ({ ...f, descricao: e.target.value }))} /></div>
                <div className="erp-field erp-c2"><label className="erp-label">Situação</label>
                  <select className="erp-input" value={form.ativo ? "1" : "0"} onChange={(e) => setForm((f) => ({ ...f, ativo: e.target.value === "1" }))}>
                    <option value="1">Ativo</option><option value="0">Inativo</option>
                  </select></div>
                <div className="erp-field erp-c12">
                  <table className="erp-grid">
                    <thead><tr><th>Módulo</th>{ACOES.map((a) => <th key={a} style={{ textAlign: "center" }}>{ROTULO_ACAO[a]}</th>)}<th style={{ width: 90 }} /></tr></thead>
                    <tbody>
                      {catalogo.map((m) => (
                        <tr key={m.modulo}>
                          <td>{m.nome}</td>
                          {ACOES.map((a) => (
                            <td key={a} style={{ textAlign: "center" }}>
                              {m.acoes.includes(a)
                                ? <input type="checkbox" aria-label={`${m.nome} — ${ROTULO_ACAO[a]}`} checked={form.marcadas.has(chave(m.modulo, a))} onChange={() => alternar(m.modulo, a)} />
                                : <span style={{ opacity: 0.3 }}>—</span>}
                            </td>
                          ))}
                          <td><button className="erp-btn erp-btn-sm" onClick={() => alternarModulo(m)}>Tudo</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="erp-field erp-c12">
                  <button className="erp-btn erp-btn-primary" onClick={() => void gravarPerfil()} disabled={busy}>{form.id ? "Atualizar perfil" : "Gravar perfil"}</button>
                  {form.id > 0 && <> <button className="erp-btn" onClick={() => setForm(FORM_VAZIO)} disabled={busy}>Cancelar edição</button></>}
                </div>
              </div></div>

              <div className="erp-fieldset"><div className="erp-fieldset-head">Perfis da empresa — <span style={{ fontWeight: 400, opacity: 0.65 }}>{perfis.length}</span></div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <table className="erp-grid">
                  <thead><tr><th>Perfil</th><th>Situação</th><th>Módulos</th><th className="num">Usuários</th><th style={{ width: 170 }}>Ações</th></tr></thead>
                  <tbody>
                    {perfis.length === 0 && <tr><td colSpan={5} className="erp-grid-empty">Nenhum perfil: todos os usuários seguem só com o papel.</td></tr>}
                    {perfis.map((p) => (
                      <tr key={p.id}>
                        <td style={{ fontWeight: 600 }}>{p.nome}{p.descricao && <><br /><small style={{ opacity: 0.7 }}>{p.descricao}</small></>}</td>
                        <td>{p.ativo ? <span className="erp-badge erp-badge-green">Ativo</span> : <span className="erp-badge erp-badge-gray">Inativo</span>}</td>
                        <td><small>{[...new Set(p.permissoes.map((x) => catalogo.find((m) => m.modulo === x.modulo)?.nome.split(" (")[0] ?? x.modulo))].join(", ") || "—"}</small></td>
                        <td className="num">{p.usuarios}</td>
                        <td>
                          <button className="erp-btn erp-btn-sm" onClick={() => editar(p)}>Editar</button>{" "}
                          <button className="erp-btn erp-btn-sm" onClick={() => void removerPerfil(p)} disabled={busy || p.usuarios > 0} title={p.usuarios > 0 ? "Retire o perfil dos usuários ou inative-o" : undefined}>Excluir</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div></div></div>
            </>)}

            {isAdmin && aba === "pessoas" && (<>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Quem acessa o sistema — <span style={{ fontWeight: 400, opacity: 0.65 }}>{usuarios.length}</span></div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <span className="erp-hint">Escolha a pessoa e marque os módulos (libera todas as telas do módulo) ou só algumas telas. Perfis são modelos prontos para não repetir a marcação em cada pessoa. Administrador tem acesso total.</span>
                <input className="erp-input" style={{ maxWidth: 320, margin: "6px 0" }} placeholder="Buscar por nome ou e-mail" aria-label="Buscar usuário" value={busca} onChange={(e) => setBusca(e.target.value)} />
                <table className="erp-grid" aria-label="Usuários da empresa">
                  <thead><tr><th>Pessoa</th><th>Funcionário</th><th>Papel</th><th>Acesso</th></tr></thead>
                  <tbody>
                    {pessoas.length === 0 && <tr><td colSpan={4} className="erp-grid-empty">Ninguém encontrado.</td></tr>}
                    {pessoas.map((u) => {
                      const f = funcionarioDe(u);
                      return (
                        <tr key={u.user_id} onClick={() => setEscolhido(u.user_id)} className={escolhido === u.user_id ? "selected" : undefined} style={{ cursor: "pointer" }}>
                          <td style={{ fontWeight: 600 }}>{u.nome || u.email}<br /><small style={{ opacity: 0.7, fontWeight: 400 }}>{u.email}</small>{!u.ativo && <span className="erp-badge erp-badge-gray" style={{ marginLeft: 6 }}>Inativo</span>}</td>
                          <td>{f ?? <span className="erp-badge erp-badge-amber" title="Ligue o login ao funcionário em Cadastros › Funcionários, aba Acesso e funções">Sem funcionário</span>}</td>
                          <td>{u.papel === "ADMIN" ? "Administrador" : u.papel === "USER" ? "Usuário" : u.papel === "OPERATOR" ? "Operador" : u.papel === "VIEWER" ? "Consulta" : u.papel}</td>
                          <td>{resumoDe(u)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div></div></div>
              {atual && <AcessoDaPessoaPanel key={atual.user_id} usuario={atual} funcionario={funcionarioDe(atual)} catalogo={catalogo} perfis={perfis}
                onGravou={(msg) => { setFeedback({ type: "success", message: msg }); void recarregar(); }} />}
            </>)}
          </div>
        </section>
      </div>

      <footer className="erp-statusbar">
        <div style={{ display: "contents" }}>
          <div className="erp-status-item">Perfis: <strong>{perfis.length}</strong></div>
          <div className="erp-status-item">Usuários restritos: <strong>{usuarios.filter((u) => u.papel !== "ADMIN" && u.perfis.length + u.diretas + u.telas > 0).length}</strong></div>
          <div className="erp-status-item">Administradores: <strong>{usuarios.filter((u) => u.papel === "ADMIN").length}</strong></div>
          {form.id > 0 && <div className="erp-status-item">Editando: <strong>{nomePerfil.get(form.id)}</strong></div>}
        </div>
        <div className="erp-status-spacer" /><span className="erp-status-brand">GRUPO VENTURE LTDA — VentureERP</span>
      </footer>
    </div>
  );
}
