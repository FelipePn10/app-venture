import { httpClient, parseBool, parseStr, parseNum, unwrapObject, type Obj } from '@/services/fiscalShared';

const BASE = '/api/fiscal/config';
const BRANDING_PATH = '/api/fiscal/config/branding';
const BRANDING_LOGO_PATH = '/api/fiscal/config/logo';

// ─── Types ──────────────────────────────────────────────────────────────────

/** `"1"` Simples · `"2"` Lucro Presumido · `"3"` Lucro Real */
export type RegimeTributario = '1' | '2' | '3';
export type FocusAmbiente = 'homologacao' | 'producao';
/** NACIONAL: NFS-e pelo emissor nacional (DPS, com IBS/CBS) · MUNICIPAL: padrão da prefeitura. */
export type NFSePadrao = 'NACIONAL' | 'MUNICIPAL';

export interface FiscalConfig {
  /** Id da configuração da empresa (a VNOT0100 grava esse id para a marca do e-mail). */
  id?: number;
  cnpj_empresa: string;
  razao_social: string;
  ie_empresa?: string;
  regime_tributario: RegimeTributario;
  uf_empresa: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  municipio?: string;
  codigo_municipio?: string;
  cep?: string;
  telefone?: string;
  brand_color?: string;
  icms_interno_aliquota: number;
  icms_diferimento_percentual: number;
  /** Linha de nota sem regra de ICMS/IPI não é transmitida. */
  exigir_regra_icms_ipi: boolean;
  /** pCredSN (%) do optante do Simples Nacional. */
  aliquota_credito_simples: number;
  /** cBenef do diferimento (CST 51), ex.: PR830001 no Paraná. */
  cbenef_diferimento: string;
  cbenef_suspensao: string;
  obs_retorno_industrializacao: string;
  /** Texto legal da nota de retorno sem serviço (só sobra e sucata, CFOP 5903). */
  obs_retorno_sem_servico: string;
  focus_nfe_configured: boolean;
  focus_nfe_token?: string;
  focus_nfe_ambiente: FocusAmbiente;
  /** Em produção, token e ambiente só mudam pela Venture ERP (comando no servidor). */
  focus_producao_travado?: boolean;
  nome_fantasia?: string;
  juros_mes: number;
  multa_atraso: number;
  vencimento_icms_dia: number;
  vencimento_ipi_dia: number;
  vencimento_pis_cofins_dia: number;
  nfse_padrao: NFSePadrao;
}

export const MAX_BRANDING_LOGO_BYTES = 2 * 1024 * 1024;
export const BRAND_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

export async function validateBrandingLogo(file: File): Promise<void> {
  if (file.size > MAX_BRANDING_LOGO_BYTES) throw new Error('O logo deve ter no máximo 2 MB.');
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const png = bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b);
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!png && !jpeg) throw new Error('O logo deve ser um arquivo PNG ou JPEG válido.');
}

// ─── Parser ─────────────────────────────────────────────────────────────────

function parseConfig(raw: unknown): FiscalConfig {
  const o: Obj = unwrapObject(raw);
  const regime = parseStr(o, 'regime_tributario', 'RegimeTributario') || '3';
  const amb = parseStr(o, 'focus_nfe_ambiente', 'FocusNfeAmbiente') || 'homologacao';
  return {
    id: parseNum(o, 'id', 'ID') || undefined,
    cnpj_empresa: parseStr(o, 'cnpj_empresa', 'CnpjEmpresa'),
    razao_social: parseStr(o, 'razao_social', 'RazaoSocial'),
    ie_empresa: parseStr(o, 'ie_empresa', 'IeEmpresa'),
    // Texto antigo da coluna ("simples_nacional", "lucro_real") vira o código, pela mesma regra do servidor.
    regime_tributario: (/^1$|simples/i.test(regime) ? '1' : /^2$|presumido/i.test(regime) ? '2' : '3') as RegimeTributario,
    uf_empresa: parseStr(o, 'uf_empresa', 'UfEmpresa'),
    logradouro: parseStr(o, 'logradouro', 'Logradouro'),
    numero: parseStr(o, 'numero', 'Numero'),
    complemento: parseStr(o, 'complemento', 'Complemento'),
    bairro: parseStr(o, 'bairro', 'Bairro'),
    municipio: parseStr(o, 'municipio', 'Municipio'),
    codigo_municipio: parseStr(o, 'codigo_municipio', 'CodigoMunicipio'),
    cep: parseStr(o, 'cep', 'Cep'),
    telefone: parseStr(o, 'telefone', 'Telefone'),
    brand_color: parseStr(o, 'brand_color', 'BrandColor'),
    icms_interno_aliquota: parseNum(o, 'icms_interno_aliquota', 'IcmsInternoAliquota'),
    icms_diferimento_percentual: parseNum(o, 'icms_diferimento_percentual', 'IcmsDiferimentoPercentual'),
    exigir_regra_icms_ipi: parseBool(o, 'exigir_regra_icms_ipi', 'ExigirRegraICMSIPI'),
    aliquota_credito_simples: parseNum(o, 'aliquota_credito_simples', 'AliquotaCreditoSimples'),
    cbenef_diferimento: parseStr(o, 'cbenef_diferimento', 'CBenefDiferimento'),
    cbenef_suspensao: parseStr(o, 'cbenef_suspensao', 'CBenefSuspensao'),
    obs_retorno_industrializacao: parseStr(o, 'obs_retorno_industrializacao', 'ObsRetornoIndustrializacao'),
    obs_retorno_sem_servico: parseStr(o, 'obs_retorno_sem_servico', 'ObsRetornoSemServico'),
    focus_nfe_configured: parseBool(o, 'focus_nfe_configured', 'FocusNfeConfigured'),
    focus_nfe_token: parseStr(o, 'focus_nfe_token', 'FocusNfeToken'),
    focus_nfe_ambiente: (amb === 'producao' ? 'producao' : 'homologacao') as FocusAmbiente,
    focus_producao_travado: parseBool(o, 'focus_producao_travado', 'FocusProducaoTravado'),
    nome_fantasia: parseStr(o, 'nome_fantasia', 'NomeFantasia'),
    juros_mes: parseNum(o, 'juros_mes', 'JurosMes'),
    multa_atraso: parseNum(o, 'multa_atraso', 'MultaAtraso'),
    vencimento_icms_dia: parseNum(o, 'vencimento_icms_dia', 'VencimentoIcmsDia'),
    vencimento_ipi_dia: parseNum(o, 'vencimento_ipi_dia', 'VencimentoIpiDia'),
    vencimento_pis_cofins_dia: parseNum(o, 'vencimento_pis_cofins_dia', 'VencimentoPisCofinsDia'),
    nfse_padrao: parseStr(o, 'nfse_padrao', 'NFSePadrao') === 'MUNICIPAL' ? 'MUNICIPAL' : 'NACIONAL',
  };
}

// ─── API ────────────────────────────────────────────────────────────────────

export async function getFiscalConfig(): Promise<FiscalConfig> {
  const { data } = await httpClient.get(BASE);
  return parseConfig(data);
}

/** Campos da identificação: mantidos na VEMP0100, não vão nesta gravação. */
const IDENTIFICACAO: Array<keyof FiscalConfig> = [
  'cnpj_empresa', 'razao_social', 'ie_empresa', 'regime_tributario', 'uf_empresa', 'logradouro', 'numero',
  'complemento', 'bairro', 'municipio', 'codigo_municipio', 'cep', 'telefone', 'nome_fantasia',
];

/** Grava só os parâmetros fiscais; a identificação da empresa fica como está. */
export async function updateFiscalConfig(cfg: FiscalConfig): Promise<FiscalConfig> {
  const payload: Partial<FiscalConfig> = { ...cfg };
  delete payload.focus_nfe_configured;
  delete payload.focus_producao_travado;
  for (const k of IDENTIFICACAO) delete payload[k];
  if (!payload.focus_nfe_token?.trim()) delete payload.focus_nfe_token;
  const { data } = await httpClient.put(BASE, payload);
  return parseConfig(data);
}

export async function updateFiscalBranding(input: { logo?: File; brandColor?: string }): Promise<void> {
  const color = input.brandColor?.trim() ?? '';
  if (!input.logo && !color) throw new Error('Selecione um logo e/ou informe a cor da marca.');
  if (color && !BRAND_COLOR_PATTERN.test(color)) throw new Error('A cor deve estar no formato hexadecimal #RRGGBB.');
  if (input.logo) await validateBrandingLogo(input.logo);

  const body = new FormData();
  if (input.logo) body.append('logo', input.logo, input.logo.name);
  if (color) body.append('brand_color', color.toUpperCase());
  await httpClient.post(BRANDING_PATH, body, { headers: { 'Content-Type': 'multipart/form-data' } });
}

export async function getFiscalBrandingLogo(): Promise<Blob | null> {
  try {
    const { data, status } = await httpClient.get<Blob>(BRANDING_LOGO_PATH, { responseType: 'blob' });
    // 204 = sem logo configurado.
    if (status === 204 || !data || data.size === 0) return null;
    return data;
  } catch (error: unknown) {
    const status = typeof error === 'object' && error !== null && 'response' in error
      ? (error as { response?: { status?: number } }).response?.status
      : undefined;
    if (status === 404) return null;
    throw error;
  }
}
