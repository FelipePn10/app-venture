import { httpClient } from '@/services/httpClient';

// Serviço de arquivos do ERP: o conteúdo vai em partes (até 8 MB cada), e uma
// queda no meio retoma de onde parou — o servidor diz quanto já recebeu.
const BASE = '/api/arquivos';
const TENTATIVAS_POR_PARTE = 4;
const TEMPO_POR_PARTE_MS = 120_000;

export type FormatoArquivo =
  | 'PDF' | 'IMAGEM' | 'VIDEO' | 'DXF' | 'DWG' | 'STEP' | 'IGES' | 'STL' | 'OBJ' | 'GLTF'
  | 'CAD_NATIVO' | 'OFFICE' | 'TEXTO' | 'ZIP';

export interface Arquivo {
  id: string;
  nome: string;
  tipo_conteudo: string;
  formato: FormatoArquivo;
  tamanho: number;
  sha256: string;
  criado_por: string;
  criado_em: string;
}

interface Envio {
  id: string;
  nome: string;
  tamanho: number;
  recebido: number;
  expira_em: string;
  tamanho_da_parte: number;
}

export interface ProgressoDoEnvio {
  arquivo: string;
  enviado: number;
  total: number;
}

let extensoesCache: string[] | null = null;

/** Extensões aceitas pelo servidor (para o seletor de arquivo). */
export async function extensoesPermitidas(): Promise<string[]> {
  if (extensoesCache) return extensoesCache;
  const { data } = await httpClient.get(`${BASE}/formatos`);
  extensoesCache = ((data?.extensoes ?? []) as string[]).map((e) => (e.startsWith('.') ? e : `.${e}`));
  return extensoesCache;
}

function esperar(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function cancelado(sinal?: AbortSignal): boolean {
  return Boolean(sinal?.aborted);
}

/**
 * Envia um arquivo e devolve o registro pronto para vincular (revisão de
 * documento etc.). Cada parte é repetida algumas vezes; entre as tentativas o
 * servidor informa o que já recebeu, e o envio segue daquele ponto.
 */
export async function enviarArquivo(
  arquivo: File,
  aoProgredir?: (p: ProgressoDoEnvio) => void,
  sinal?: AbortSignal,
): Promise<Arquivo> {
  const { data: inicio } = await httpClient.post(`${BASE}/envios`, { nome: arquivo.name, tamanho: arquivo.size });
  const envio = inicio as Envio;
  const parte = envio.tamanho_da_parte || 8 * 1024 * 1024;
  let recebido = envio.recebido ?? 0;
  try {
    while (recebido < arquivo.size) {
      if (cancelado(sinal)) throw new DOMException('Envio cancelado', 'AbortError');
      const fim = Math.min(recebido + parte, arquivo.size);
      let ok = false;
      for (let tentativa = 1; tentativa <= TENTATIVAS_POR_PARTE && !ok; tentativa++) {
        try {
          const { data } = await httpClient.put(`${BASE}/envios/${envio.id}/partes`, arquivo.slice(recebido, fim), {
            params: { inicio: recebido },
            headers: { 'Content-Type': 'application/octet-stream' },
            timeout: TEMPO_POR_PARTE_MS,
            signal: sinal,
          });
          recebido = (data as Envio).recebido;
          ok = true;
        } catch (erro) {
          if (cancelado(sinal) || tentativa === TENTATIVAS_POR_PARTE) throw erro;
          await esperar(800 * tentativa);
          // Retoma pelo que o servidor confirmou (a parte pode ter chegado).
          const { data } = await httpClient.get(`${BASE}/envios/${envio.id}`);
          recebido = (data as Envio).recebido;
          ok = recebido >= fim;
        }
      }
      aoProgredir?.({ arquivo: arquivo.name, enviado: recebido, total: arquivo.size });
    }
    const { data } = await httpClient.post(`${BASE}/envios/${envio.id}/concluir`, {}, { timeout: TEMPO_POR_PARTE_MS });
    return data as Arquivo;
  } catch (erro) {
    // Envio abandonado não fica ocupando a cota até expirar.
    if (cancelado(sinal)) await httpClient.delete(`${BASE}/envios/${envio.id}`).catch(() => undefined);
    throw erro;
  }
}

/** Baixa o conteúdo autenticado (a visualização usa os bytes, não uma URL). */
export async function baixarConteudo(url: string, signal?: AbortSignal): Promise<Blob> {
  const { data } = await httpClient.get(url, { responseType: 'blob', timeout: 300_000, signal });
  return data as Blob;
}

export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1).replace('.', ',')} MB`;
  const gb = mb / 1024;
  if (gb < 1024) return `${gb.toFixed(2).replace('.', ',')} GB`;
  return `${(gb / 1024).toFixed(2).replace('.', ',')} TB`;
}

/** Abre no visualizador interno: PDF, imagem, vídeo, 3D (STL/OBJ/GLB/STEP/IGES) e DXF. */
export function visualizavel(a: Pick<Arquivo, 'formato' | 'nome'>): boolean {
  const ext = a.nome.toLowerCase().split('.').pop() ?? '';
  switch (a.formato) {
    case 'PDF': case 'IMAGEM': case 'VIDEO': case 'STL': case 'OBJ': case 'STEP': case 'IGES': case 'DXF':
      return true;
    case 'GLTF':
      return ext === 'glb';
    default:
      return false;
  }
}

/** Espaço para arquivos da empresa. Os limites são definidos pela VentureERP (só leitura aqui). */
export interface ParametrosDeArquivos {
  cota_bytes: number;
  tamanho_maximo: number;
  usado_bytes: number;
  arquivos: number;
  personalizado: boolean;
  atualizado_em?: string;
  alterado_por?: string;
  observacao?: string;
  armazenamento_ativo: boolean;
  disco_livre?: number;
  disco_total?: number;
  /** Abaixo deste espaço livre o servidor não aceita envio de nenhuma empresa. */
  disco_reserva?: number;
  cota_padrao: number;
  tamanho_maximo_padrao: number;
}

export type SituacaoNoEspaco = 'VIGENTE' | 'RASCUNHO' | 'OBSOLETA_EM_OF' | 'OBSOLETA_REMOVIVEL' | 'SEM_VINCULO' | 'ENVIO_EM_ANDAMENTO';

export interface FatiaDeUso { chave: string; rotulo: string; bytes: number; arquivos: number }

export interface VinculoNoEspaco {
  vinculo_id: number; arquivo_id: string; nome: string; formato: FormatoArquivo; tamanho: number;
  documento_id: number; documento_codigo: string; documento_titulo: string; documento_tipo: string;
  revisao_id: number; revisao: number; status_revisao: string; em_of: boolean; obsoleta_em?: string;
  situacao: SituacaoNoEspaco;
}

export interface UsoDoEspaco {
  por_situacao: FatiaDeUso[];
  por_tipo: FatiaDeUso[];
  maiores: (VinculoNoEspaco & { usos: number })[];
  removiveis: VinculoNoEspaco[];
  removiveis_bytes: number;
}

export async function obterParametrosDeArquivos(): Promise<ParametrosDeArquivos> {
  const { data } = await httpClient.get('/api/arquivos/parametros');
  return data as ParametrosDeArquivos;
}

export async function obterUsoDoEspaco(): Promise<UsoDoEspaco> {
  const { data } = await httpClient.get('/api/arquivos/espaco');
  return data as UsoDoEspaco;
}

/** Remove o conteúdo de revisões obsoletas fora de OF (o registro da revisão fica). */
export async function removerConteudoObsoleto(vinculos: number[], motivo: string): Promise<{ removidos: number; liberado_bytes: number }> {
  const { data } = await httpClient.post('/api/arquivos/espaco/remover', { vinculos, motivo });
  return data as { removidos: number; liberado_bytes: number };
}
