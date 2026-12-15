import { useEffect, useMemo, useState } from "react";
import {
  type AcaoAcesso, type ModuloAcesso, type PerfilAcesso, type UsuarioAcesso, ROTULO_ACAO,
  acessoDaPessoa, definirAcessoDaPessoa,
} from "@/services/acessoService";
import { ERP_SCREENS, TELA_LIMITA, permissaoDa } from "@/types/erpScreen";
import { errMessage } from "@/services/fiscalShared";
import { confirmar } from "@/components/ui/dialogos";

const ACOES: AcaoAcesso[] = ["LER", "INCLUIR_ALTERAR", "EXCLUIR", "APROVAR", "AUTORIZAR", "EXECUTAR"];
const k = (m: string, a: string) => `${m}:${a}`;

/** Telas do menu de cada módulo de permissão. */
const TELAS_DO_MODULO: Record<string, { code: string; title: string }[]> = (() => {
  const out: Record<string, { code: string; title: string }[]> = {};
  for (const s of ERP_SCREENS) {
    const m = TELA_LIMITA[s.code] ?? permissaoDa(s);
    if (m) (out[m] ??= []).push({ code: s.code, title: s.title });
  }
  return out;
})();

/**
 * O acesso de UMA pessoa: marcar o módulo libera todas as telas dele; abrir o
 * módulo e marcar telas limita o menu a elas. As ações (incluir, excluir,
 * aprovar…) valem para o módulo inteiro. O que vem de um perfil aparece marcado
 * e travado: para tirar, tire o perfil.
 */
export function AcessoDaPessoaPanel({ usuario, funcionario, catalogo, perfis, onGravou }: {
  usuario: UsuarioAcesso; funcionario?: string; catalogo: ModuloAcesso[]; perfis: PerfilAcesso[]; onGravou: (msg: string) => void;
}): JSX.Element {
  const [carregado, setCarregado] = useState(false);
  const [meusPerfis, setMeusPerfis] = useState<number[]>([]);
  const [diretas, setDiretas] = useState<Set<string>>(new Set());
  const [telas, setTelas] = useState<Set<string>>(new Set());
  const [aberto, setAberto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const admin = usuario.papel.toUpperCase() === "ADMIN";

  useEffect(() => {
    if (admin) { setCarregado(true); return; }
    let vivo = true;
    setCarregado(false); setErro("");
    acessoDaPessoa(usuario.user_id).then((a) => {
      if (!vivo) return;
      setMeusPerfis(a.perfis); setDiretas(new Set(a.permissoes.map((p) => k(p.modulo, p.acao)))); setTelas(new Set(a.telas)); setCarregado(true);
    }).catch((e) => vivo && setErro(errMessage(e)));
    return () => { vivo = false; };
  }, [usuario.user_id, admin]);

  // O que vem dos perfis marcados (ativos): aparece travado.
  const doPerfil = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of perfis) if (p.ativo && meusPerfis.includes(p.id)) for (const x of p.permissoes) if (!m.has(k(x.modulo, x.acao))) m.set(k(x.modulo, x.acao), p.nome);
    return m;
  }, [perfis, meusPerfis]);
  const tem = (m: string, a: string) => diretas.has(k(m, a)) || doPerfil.has(k(m, a));

  const alternarAcao = (m: string, a: AcaoAcesso) => setDiretas((d) => {
    const n = new Set(d);
    if (n.has(k(m, a))) {
      n.delete(k(m, a));
      if (a === "LER") { ACOES.forEach((x) => n.delete(k(m, x))); setTelas((t) => new Set([...t].filter((c) => !TELAS_DO_MODULO[m]?.some((s) => s.code === c)))); }
    } else { n.add(k(m, a)); n.add(k(m, "LER")); }
    return n;
  });
  // Marcar o módulo = consultar com todas as telas; desmarcar tira tudo dele.
  const alternarModulo = (m: string) => {
    if (tem(m, "LER")) { if (diretas.has(k(m, "LER"))) alternarAcao(m, "LER"); return; }
    setDiretas((d) => new Set(d).add(k(m, "LER")));
    setTelas((t) => new Set([...t].filter((c) => !TELAS_DO_MODULO[m]?.some((s) => s.code === c))));
  };
  const alternarTela = (m: string, code: string) => {
    setTelas((t) => { const n = new Set(t); if (n.has(code)) n.delete(code); else n.add(code); return n; });
    if (!tem(m, "LER")) setDiretas((d) => new Set(d).add(k(m, "LER")));
  };
  const telasMarcadas = (m: string) => (TELAS_DO_MODULO[m] ?? []).filter((s) => telas.has(s.code)).length;

  async function gravar(limpar = false) {
    if (limpar && !(await confirmar({ titulo: "Voltar ao papel", assunto: usuario.nome || usuario.email, rotulo: "Tirar restrições",
      mensagem: `Tira perfis, permissões e telas desta pessoa: ela volta a valer só pelo papel (${usuario.papel}), que libera todos os módulos de escritório.` }))) return;
    setBusy(true); setErro("");
    try {
      await definirAcessoDaPessoa(usuario.user_id, limpar ? { perfis: [], permissoes: [], telas: [] } : {
        perfis: meusPerfis,
        permissoes: [...diretas].map((x) => { const [modulo, acao] = x.split(":"); return { modulo, acao: acao as AcaoAcesso }; }),
        telas: [...telas],
      });
      onGravou(limpar ? `${usuario.nome || usuario.email} voltou a valer só pelo papel.` : `Acesso de ${usuario.nome || usuario.email} gravado. Vale a partir da próxima tela aberta (até 15 s).`);
    } catch (e) { setErro(errMessage(e)); } finally { setBusy(false); }
  }

  const cabecalho = (
    <div className="erp-fieldset-head">{usuario.nome || usuario.email} <span style={{ fontWeight: 400, opacity: 0.7 }}>· {usuario.email}{funcionario ? ` · funcionário ${funcionario}` : " · sem funcionário ligado"}</span></div>
  );
  if (admin) {
    return (
      <div className="erp-fieldset">{cabecalho}<div className="erp-fieldset-body"><div className="erp-field erp-c12">
        <div className="erp-feedback info"><b>Administrador:</b> acesso total a todos os módulos, telas e ações, inclusive esta tela. Não é restringido por perfil nem por tela. Para limitar esta pessoa, primeiro mude o papel dela para Usuário no cadastro de usuários; o sistema não deixa a empresa sem nenhum administrador.</div>
      </div></div></div>
    );
  }
  if (!carregado) return <div className="erp-fieldset">{cabecalho}<div className="erp-fieldset-body">{erro ? <div className="erp-feedback error">{erro}</div> : <span className="erp-spin" />}</div></div>;

  const restrito = meusPerfis.length > 0 || diretas.size > 0 || telas.size > 0;
  return (
    <div className="erp-fieldset">{cabecalho}<div className="erp-fieldset-body">
      {erro && <div className="erp-field erp-c12 erp-feedback error">{erro}</div>}
      <div className="erp-field erp-c12">
        <span className="erp-hint">{restrito
          ? "Esta pessoa só vê e faz o que está marcado abaixo (mais as rotinas pessoais: senha, avisos, aprovações e pendências)."
          : `Nada marcado: vale só o papel (${usuario.papel}) e a pessoa vê todos os módulos de escritório. Marque módulos ou telas para restringir.`}</span>
      </div>
      {perfis.length > 0 && (
        <div className="erp-field erp-c12"><label className="erp-label">Perfis (modelos prontos, somam ao que for marcado na pessoa)</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
            {perfis.map((p) => (
              <label key={p.id} className="erp-check" style={{ opacity: p.ativo ? 1 : 0.55 }} title={p.descricao}>
                <input type="checkbox" checked={meusPerfis.includes(p.id)} onChange={(e) => setMeusPerfis((x) => (e.target.checked ? [...x, p.id] : x.filter((i) => i !== p.id)))} /> {p.nome}{!p.ativo && " (inativo)"}
              </label>
            ))}
          </div></div>
      )}
      <div className="erp-field erp-c12">
        <table className="erp-grid" aria-label="Acesso por módulo e tela">
          <thead><tr><th>Módulo (marque para liberar todas as telas)</th><th>Telas</th>{ACOES.map((a) => <th key={a} style={{ textAlign: "center" }}>{ROTULO_ACAO[a]}</th>)}</tr></thead>
          <tbody>
            {catalogo.map((m) => {
              const lista = TELAS_DO_MODULO[m.modulo] ?? [];
              const n = telasMarcadas(m.modulo);
              const ler = tem(m.modulo, "LER");
              return [
                <tr key={m.modulo}>
                  <td><label className="erp-check" title={doPerfil.get(k(m.modulo, "LER")) ? `vem do perfil ${doPerfil.get(k(m.modulo, "LER"))}` : undefined}>
                    <input type="checkbox" checked={ler} disabled={!diretas.has(k(m.modulo, "LER")) && doPerfil.has(k(m.modulo, "LER"))} onChange={() => alternarModulo(m.modulo)} /> <b>{m.nome}</b></label></td>
                  <td>{lista.length === 0 ? <small style={{ opacity: 0.7 }}>dentro de outras telas</small> : (
                    <button className="erp-btn erp-btn-sm" aria-expanded={aberto === m.modulo} onClick={() => setAberto(aberto === m.modulo ? null : m.modulo)}>
                      {!ler ? `Escolher (${lista.length})` : n > 0 ? `Só ${n} de ${lista.length}` : `Todas (${lista.length})`} {aberto === m.modulo ? "▴" : "▾"}</button>
                  )}</td>
                  {ACOES.map((a) => {
                    const perfil = doPerfil.get(k(m.modulo, a));
                    return (
                      <td key={a} style={{ textAlign: "center" }}>
                        {m.acoes.includes(a)
                          ? <input type="checkbox" aria-label={`${m.nome} — ${ROTULO_ACAO[a]}`} title={perfil ? `vem do perfil ${perfil}` : undefined}
                              checked={tem(m.modulo, a)} disabled={!!perfil && !diretas.has(k(m.modulo, a))} onChange={() => alternarAcao(m.modulo, a)} />
                          : <span style={{ opacity: 0.3 }}>—</span>}
                      </td>
                    );
                  })}
                </tr>,
                aberto === m.modulo && (
                  <tr key={`${m.modulo}-telas`}><td colSpan={2 + ACOES.length} style={{ background: "var(--v-surface-2)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                      <small>Sem nenhuma marcada, a pessoa vê todas as telas do módulo. Marcando, vê só as marcadas.</small>
                      {n > 0 && <button className="erp-btn erp-btn-sm" onClick={() => setTelas((t) => new Set([...t].filter((c) => !lista.some((s) => s.code === c))))}>Liberar todas</button>}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "4px 14px" }}>
                      {lista.map((s) => (
                        <label key={s.code} className="erp-check"><input type="checkbox" checked={telas.has(s.code)} onChange={() => alternarTela(m.modulo, s.code)} /> <code>{s.code}</code> {s.title}</label>
                      ))}
                    </div>
                  </td></tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
      <span className="erp-hint erp-c12">O servidor confere módulo e ação em toda operação. A escolha de telas esconde as outras telas do módulo no menu e impede abri-las; pesquisar itens, clientes e fornecedores segue liberado para todos.</span>
      <div className="erp-field erp-c12" style={{ flexDirection: "row", gap: 8 }}>
        <button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => void gravar()}>Gravar acesso</button>
        {restrito && <button className="erp-btn" disabled={busy} onClick={() => void gravar(true)}>Tirar restrições (voltar ao papel)</button>}
      </div>
    </div></div>
  );
}
