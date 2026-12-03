import { httpClient } from '@/services/httpClient';
import type { ArquivoDaRevisao, TipoDocumento } from '@/services/qualidadeDocsService';

// Documentos controlados da OF: revisão congelada na liberação, ciência do
// operador antes da etapa e atualização de revisão pelo PCP.

export interface DocumentoDaOF {
  /** Linha congelada; 0 enquanto a OF está aberta (prévia do que será congelado). */
  id: number;
  documento_id: number; codigo: string; titulo: string; tipo: TipoDocumento;
  mostrar_no_posto: boolean; imprimir_com_of: boolean; exige_ciencia: boolean; exige_vigente_para_of: boolean;
  origem: 'ITEM' | 'ETAPA' | 'OPERACAO' | 'PLANO_INSPECAO';
  etapa_id?: number; sequencia?: number; etapa_nome?: string;
  revisao_id: number; revisao: number; conteudo?: string; arquivos: ArquivoDaRevisao[];
  revisao_vigente?: number; congelado_em?: string; ciencia_em?: string;
}
export interface EventoDocumentoDaOF {
  codigo: string; revisao_de?: number; revisao_para: number; motivo: string; usuario: string; em: string;
}

export function revisaoNova(d: DocumentoDaOF): boolean {
  return d.revisao_vigente != null && d.revisao_vigente !== d.revisao;
}
export function cienciaPendente(d: DocumentoDaOF): boolean {
  return d.exige_ciencia && d.id > 0 && !d.ciencia_em;
}

export async function listarDocumentosDaOF(ordem: number): Promise<DocumentoDaOF[]> {
  const { data } = await httpClient.get(`/api/production-order/${ordem}/documents`);
  return (data ?? []) as DocumentoDaOF[];
}
export async function eventosDosDocumentosDaOF(ordem: number): Promise<EventoDocumentoDaOF[]> {
  const { data } = await httpClient.get(`/api/production-order/${ordem}/documents/events`);
  return (data ?? []) as EventoDocumentoDaOF[];
}
export async function darCiencia(ordem: number, linha: number): Promise<DocumentoDaOF[]> {
  const { data } = await httpClient.post(`/api/production-order/${ordem}/documents/${linha}/ack`, {});
  return (data ?? []) as DocumentoDaOF[];
}
export async function atualizarDocumentosDaOF(ordem: number, motivo: string): Promise<{ atualizados: number; documentos: DocumentoDaOF[] }> {
  const { data } = await httpClient.post(`/api/production-order/${ordem}/documents/refresh`, { motivo });
  return data as { atualizados: number; documentos: DocumentoDaOF[] };
}
export function urlArquivoDaOF(ordem: number, documentoId: number, arquivoId: string): string {
  return `/api/production-order/${ordem}/documents/${documentoId}/files/${arquivoId}/download`;
}
