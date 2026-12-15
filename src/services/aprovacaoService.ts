import { httpClient } from '@/services/fiscalShared';

// Motor de aprovação: solicitações (os aprovadores decidem nível a nível) e as
// políticas de alçada da empresa (administrador).
const BASE = '/api/aprovacoes';

export type StatusAprovacao = 'PENDENTE' | 'APROVADA' | 'REPROVADA' | 'CANCELADA';

export interface EventoAprovacao {
  evento: string; nivel?: number; ator: string; ator_nome: string; justificativa?: string; created_at: string;
  /** Decidiu como substituto, em nome deste aprovador. */
  em_nome_de?: string;
}

export interface SolicitacaoAprovacao {
  id: number;
  tipo: string;
  tipo_nome: string;
  documento_codigo: number;
  valor: number | string;
  descricao: string;
  solicitante: string;
  solicitante_nome: string;
  status: StatusAprovacao;
  niveis_exigidos: number;
  nivel_atual: number;
  posso_aprovar: boolean;
  /** Posso aprovar como substituto (delegação) deste aprovador. */
  como_substituto_de?: string;
  motivo_bloqueio?: string;
  created_at: string;
  concluida_at?: string;
  eventos?: EventoAprovacao[];
}

/** gestor: aprova o gestor de quem pediu (subindo a hierarquia); perfil_id junto = substituto quando não há gestor com login. */
export interface NivelAprovacao { ordem?: number; valor_ate: number | string | null; perfil_id?: number | null; user_id?: string | null; gestor?: boolean; }

export interface PoliticaAprovacao {
  tipo: string; nome: string; existe: boolean; descricao?: string; ativa: boolean; segregacao: boolean;
  niveis: NivelAprovacao[]; updated_at?: string;
}

export async function listarSolicitacoes(status = ''): Promise<SolicitacaoAprovacao[]> {
  const { data } = await httpClient.get(`${BASE}/solicitacoes`, { params: status ? { status } : undefined });
  return data as SolicitacaoAprovacao[];
}
export async function obterSolicitacao(id: number): Promise<SolicitacaoAprovacao> {
  const { data } = await httpClient.get(`${BASE}/solicitacoes/${id}`);
  return data as SolicitacaoAprovacao;
}
export async function aprovarSolicitacao(id: number, justificativa: string): Promise<SolicitacaoAprovacao> {
  const { data } = await httpClient.post(`${BASE}/solicitacoes/${id}/aprovar`, { justificativa });
  return data as SolicitacaoAprovacao;
}
export async function reprovarSolicitacao(id: number, justificativa: string): Promise<SolicitacaoAprovacao> {
  const { data } = await httpClient.post(`${BASE}/solicitacoes/${id}/reprovar`, { justificativa });
  return data as SolicitacaoAprovacao;
}
export async function listarPoliticasAprovacao(): Promise<PoliticaAprovacao[]> {
  const { data } = await httpClient.get(`${BASE}/politicas`);
  return data as PoliticaAprovacao[];
}
export async function salvarPoliticaAprovacao(tipo: string, p: { descricao?: string; ativa: boolean; segregacao: boolean; niveis: NivelAprovacao[] }): Promise<void> {
  await httpClient.put(`${BASE}/politicas/${tipo}`, p);
}

// ── Delegação: o titular passa as aprovações a um substituto por um período ──
export interface DelegacaoAprovacao {
  id: number; titular: string; titular_nome: string; substituto: string; substituto_nome: string;
  inicio: string; fim: string; motivo?: string; pela_ausencia: boolean;
  situacao: 'VIGENTE' | 'PROGRAMADA' | 'ENCERRADA' | 'CANCELADA'; posso_cancelar: boolean;
}
export async function listarDelegacoes(): Promise<DelegacaoAprovacao[]> {
  const { data } = await httpClient.get(`${BASE}/delegacoes`);
  return (data ?? []) as DelegacaoAprovacao[];
}
/** titular vazio = quem está logado (delegar por outra pessoa é do administrador). */
export async function criarDelegacao(d: { titular?: string; substituto: string; inicio: string; fim: string; motivo?: string }): Promise<DelegacaoAprovacao> {
  const { data } = await httpClient.post(`${BASE}/delegacoes`, d);
  return data as DelegacaoAprovacao;
}
export async function cancelarDelegacao(id: number): Promise<void> {
  await httpClient.post(`${BASE}/delegacoes/${id}/cancelar`);
}
export async function usuariosParaDelegar(): Promise<{ user_id: string; nome: string }[]> {
  const { data } = await httpClient.get(`${BASE}/usuarios`);
  return (data ?? []) as { user_id: string; nome: string }[];
}
