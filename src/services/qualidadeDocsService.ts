import { httpClient } from '@/services/fiscalShared';
import { downloadResponse } from '@/services/fileDownload';
import type { Arquivo } from '@/services/arquivosService';

// Certificado de qualidade ao cliente e documentos controlados da qualidade.
const CERT = '/api/quality/certificados';
const DOC = '/api/quality/documentos';

export interface CaracResumo {
  nome: string; tipo: string; nominal?: string; minimo?: string; maximo?: string; unidade?: string; n: number;
  medido_minimo?: string; medido_maximo?: string; media?: string; nao_conformes: number; instrumentos?: string[]; critica: boolean;
}
export interface LoteResumo {
  id: number; numero: number; origem: string; decisao: string; concessao: boolean; tratamento?: string; qtd_aproveitada: string;
  decidido_em: string; amostra?: string; caracteristicas: CaracResumo[];
}
export interface Certificado {
  id: number; numero: number; customer_code?: number; fiscal_exit_id?: number; sales_order_code?: number; item_code: string; mask: string;
  lote?: string; quantidade: number; corrida?: string; certificado_usina?: string; lotes_inspecao: number[]; observacoes?: string;
  status: 'EMITIDO' | 'CANCELADO'; motivo_cancelamento?: string; emitido_em: string;
  conteudo: {
    empresa: { nome: string; cnpj?: string }; cliente?: { codigo?: number; nome: string; cnpj?: string };
    item_code: string; item_nome: string; lote?: string; corrida?: string; certificado_usina?: string; quantidade: string;
    nf?: { numero: number; serie: string; data: string }; pedido_venda?: number; lotes: LoteResumo[]; observacoes?: string;
  };
}
export interface EmissaoDTO {
  item_code: string; mask?: string; lote?: string; quantidade: string; lotes_inspecao?: number[];
  customer_code?: number; fiscal_exit_id?: number; sales_order_code?: number; observacoes?: string;
}

export async function listarCertificados(f: { item?: string | number; cliente?: number; status?: string } = {}): Promise<Certificado[]> {
  const params: Record<string, string> = {};
  if (f.item) params.item_code = String(f.item);
  if (f.cliente) params.cliente = String(f.cliente);
  if (f.status) params.status = f.status;
  const { data } = await httpClient.get(CERT, { params });
  return (data ?? []) as Certificado[];
}
export async function emitirCertificado(dto: EmissaoDTO): Promise<Certificado> {
  const { data } = await httpClient.post(CERT, dto);
  return data as Certificado;
}
export async function cancelarCertificado(id: number, motivo: string): Promise<Certificado> {
  const { data } = await httpClient.post(`${CERT}/${id}/cancelar`, { motivo });
  return data as Certificado;
}
export async function baixarPdfCertificado(id: number, numero: number): Promise<void> {
  const resp = await httpClient.get(`${CERT}/${id}/pdf`, { responseType: 'blob' });
  downloadResponse(resp.data as Blob, resp.headers as Record<string, unknown>, `certificado-${numero}.pdf`);
}

export type TipoDocumento =
  | 'IT' | 'PROCEDIMENTO' | 'FORMULARIO' | 'PLANO_INSPECAO' | 'ESPECIFICACAO'
  | 'DESENHO' | 'MODELO_3D' | 'NORMA' | 'FISPQ' | 'CERTIFICADO' | 'OUTRO';

export const ROTULO_TIPO_DOCUMENTO: Record<TipoDocumento, string> = {
  IT: 'Instrução de trabalho', PROCEDIMENTO: 'Procedimento', FORMULARIO: 'Formulário', PLANO_INSPECAO: 'Plano de inspeção',
  ESPECIFICACAO: 'Especificação', DESENHO: 'Desenho', MODELO_3D: 'Modelo 3D', NORMA: 'Norma', FISPQ: 'FISPQ',
  CERTIFICADO: 'Certificado', OUTRO: 'Outro',
};

export type AlvoVinculo = 'ITEM' | 'ETAPA' | 'OPERACAO' | 'PLANO_INSPECAO';
export interface VinculoDoc {
  /** item_code: código do item (o servidor devolve o código comercial e aceita os dois). */
  id?: number; alvo: AlvoVinculo; item_code?: number | string; route_operation_id?: number; operation_id?: number; inspection_plan_id?: number;
  /** Texto pronto do alvo (item, etapa do roteiro, operação, plano). */
  descricao?: string;
}
export interface ArquivoDaRevisao extends Arquivo {
  ordem: number;
  /** Conteúdo removido para liberar espaço (VADM0300): o registro fica, o arquivo não abre. */
  removido_em?: string; removido_por?: string; removido_motivo?: string;
}
export interface RevisaoDoc {
  id: number; revisao: number; status: 'RASCUNHO' | 'VIGENTE' | 'OBSOLETA'; descricao_mudanca: string; conteudo?: string;
  arquivo_nome?: string; tem_arquivo: boolean; arquivos: ArquivoDaRevisao[];
  elaborado_por: string; elaborado_em: string; aprovado_por?: string; vigente_desde?: string; obsoleta_em?: string;
}
export interface Distribuicao {
  mostrar_no_posto: boolean; imprimir_com_of: boolean; exige_ciencia: boolean; exige_vigente_para_of: boolean;
}
export interface DocumentoQ extends Distribuicao {
  id: number; codigo: string; titulo: string; tipo: TipoDocumento; area?: string; ativo: boolean;
  vinculos: VinculoDoc[]; vigente?: RevisaoDoc; rascunho?: RevisaoDoc; revisoes?: RevisaoDoc[];
}
export interface FiltroDocumentos {
  tipo?: string; busca?: string; item?: number | string; etapa?: number; operacao?: number; plano?: number;
}
export interface DocumentoDTO extends Partial<Distribuicao> {
  codigo: string; titulo: string; tipo: string; area?: string; ativo?: boolean;
  /** Lista completa; omitida mantém os vínculos atuais. */
  vinculos?: VinculoDoc[];
}

export async function listarDocumentos(f: FiltroDocumentos = {}): Promise<DocumentoQ[]> {
  const params: Record<string, string> = {};
  if (f.tipo) params.tipo = f.tipo;
  if (f.busca) params.busca = f.busca;
  // item_code (e não item): o servidor traduz o código comercial para a chave interna.
  if (f.item) params.item_code = String(f.item);
  if (f.etapa) params.etapa = String(f.etapa);
  if (f.operacao) params.operacao = String(f.operacao);
  if (f.plano) params.plano = String(f.plano);
  const { data } = await httpClient.get(DOC, { params });
  return (data ?? []) as DocumentoQ[];
}
export async function obterDocumento(id: number): Promise<DocumentoQ> {
  const { data } = await httpClient.get(`${DOC}/${id}`);
  return data as DocumentoQ;
}
export async function salvarDocumento(id: number | null, dto: DocumentoDTO): Promise<DocumentoQ> {
  const { data } = id ? await httpClient.put(`${DOC}/${id}`, dto) : await httpClient.post(DOC, dto);
  return data as DocumentoQ;
}
/** arquivo_ids: lista completa dos arquivos da revisão (omitida mantém os atuais). */
export async function gravarRascunho(id: number, dto: { descricao_mudanca: string; conteudo?: string; arquivo_ids?: string[] }): Promise<DocumentoQ> {
  const { data } = await httpClient.put(`${DOC}/${id}/rascunho`, dto);
  return data as DocumentoQ;
}
export async function aprovarDocumento(id: number): Promise<DocumentoQ> {
  const { data } = await httpClient.post(`${DOC}/${id}/aprovar`, {});
  return data as DocumentoQ;
}
export async function descartarRascunho(id: number): Promise<DocumentoQ> {
  const { data } = await httpClient.delete(`${DOC}/${id}/rascunho`);
  return data as DocumentoQ;
}
/** Arquivo único das revisões antigas (antes do serviço de arquivos). */
export async function baixarArquivoRevisao(rev: RevisaoDoc): Promise<void> {
  const resp = await httpClient.get(`${DOC}/revisoes/${rev.id}/arquivo`, { responseType: 'blob' });
  downloadResponse(resp.data as Blob, resp.headers as Record<string, unknown>, rev.arquivo_nome || `revisao-${rev.revisao}`);
}
/** Endereço do arquivo da revisão (o visualizador e o download usam). */
export function urlArquivoDaRevisao(revisaoId: number, arquivoId: string): string {
  return `${DOC}/revisoes/${revisaoId}/arquivos/${arquivoId}/download`;
}
