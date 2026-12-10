import { httpClient, parseStr, parseNum, parseBool, unwrapArray, unwrapObject } from '@/services/fiscalShared';

const BASE = '/api/fiscal/nfse';

export interface NfseDTO {
  id?: number;
  numero_rps: number;
  serie_rps: string;
  tipo_rps: number;
  data_emissao: string;
  natureza_operacao: number;
  optante_simples: boolean;
  tomador_cnpj_cpf: string;
  tomador_razao_social: string;
  tomador_email?: string;
  tomador_codigo_municipio: string;
  tomador_uf: string;
  /**
   * Endereço do tomador. A prefeitura recusa o RPS sem logradouro, número, CEP
   * e bairro — a tela pedia só município e UF, e a nota voltava rejeitada.
   */
  tomador_logradouro?: string;
  tomador_numero?: string;
  tomador_complemento?: string;
  tomador_bairro?: string;
  tomador_cep?: string;
  /** Contribuinte enquadrado como incentivador cultural. */
  incentivador_cultural?: boolean;
  item_lista_servico: string;
  codigo_tributario_municipio: string;
  /** Padrão nacional: código de tributação nacional (6 dígitos); vazio = deduzido do item (14.01 → 140101). */
  codigo_tributacao_nacional?: string;
  /** NBS do serviço (9 dígitos). Obrigatória na nota nacional com IBS/CBS (fora do Simples). */
  codigo_nbs?: string;
  /** IBS/CBS da nota nacional: vazios = tributação integral (CST 000, cClassTrib 000001, indicador 100301). */
  ibscbs_cst?: string;
  ibscbs_cclass_trib?: string;
  ibscbs_indicador_operacao?: string;
  consumidor_final?: boolean;
  discriminacao: string;
  codigo_municipio: string;
  valor_servicos: number;
  valor_deducoes: number;
  aliquota_iss: number;
  iss_retido: boolean;
  /** Cliente do título a receber: com ele, a autorização gera o título pelo valor líquido. */
  customer_code?: number;
  /** Vencimento do título (AAAA-MM-DD); vazio = emissão + 30 dias. */
  data_vencimento?: string;
  status?: string;
  valor_iss?: number;
  valor_liquido?: number;
  /** IBS e CBS gravados na transmissão (estimativa; base da apuração de 2027). */
  valor_ibs?: number;
  valor_cbs?: number;
  numero_nfse?: string;
  codigo_verificacao?: string;
}

function parseNfse(raw: unknown): NfseDTO {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    numero_rps: parseNum(o, 'numero_rps', 'NumeroRps'),
    serie_rps: parseStr(o, 'serie_rps', 'SerieRps'),
    tipo_rps: parseNum(o, 'tipo_rps', 'TipoRps'),
    data_emissao: parseStr(o, 'data_emissao', 'DataEmissao'),
    natureza_operacao: parseNum(o, 'natureza_operacao', 'NaturezaOperacao'),
    optante_simples: parseBool(o, 'optante_simples', 'OptanteSimples'),
    tomador_cnpj_cpf: parseStr(o, 'tomador_cnpj_cpf', 'TomadorCnpjCpf'),
    tomador_razao_social: parseStr(o, 'tomador_razao_social', 'TomadorRazaoSocial'),
    tomador_email: parseStr(o, 'tomador_email', 'TomadorEmail'),
    tomador_codigo_municipio: parseStr(o, 'tomador_codigo_municipio', 'TomadorCodigoMunicipio'),
    tomador_uf: parseStr(o, 'tomador_uf', 'TomadorUf'),
    tomador_logradouro: parseStr(o, 'tomador_logradouro', 'TomadorLogradouro') || undefined,
    tomador_numero: parseStr(o, 'tomador_numero', 'TomadorNumero') || undefined,
    tomador_complemento: parseStr(o, 'tomador_complemento', 'TomadorComplemento') || undefined,
    tomador_bairro: parseStr(o, 'tomador_bairro', 'TomadorBairro') || undefined,
    tomador_cep: parseStr(o, 'tomador_cep', 'TomadorCep') || undefined,
    incentivador_cultural: parseBool(o, 'incentivador_cultural', 'IncentivadorCultural'),
    item_lista_servico: parseStr(o, 'item_lista_servico', 'ItemListaServico'),
    codigo_tributario_municipio: parseStr(o, 'codigo_tributario_municipio', 'CodigoTributarioMunicipio'),
    codigo_tributacao_nacional: parseStr(o, 'codigo_tributacao_nacional') || undefined,
    codigo_nbs: parseStr(o, 'codigo_nbs') || undefined,
    ibscbs_cst: parseStr(o, 'ibscbs_cst') || undefined,
    ibscbs_cclass_trib: parseStr(o, 'ibscbs_cclass_trib') || undefined,
    ibscbs_indicador_operacao: parseStr(o, 'ibscbs_indicador_operacao') || undefined,
    consumidor_final: parseBool(o, 'consumidor_final'),
    discriminacao: parseStr(o, 'discriminacao', 'Discriminacao'),
    codigo_municipio: parseStr(o, 'codigo_municipio', 'CodigoMunicipio'),
    valor_servicos: parseNum(o, 'valor_servicos', 'ValorServicos'),
    valor_deducoes: parseNum(o, 'valor_deducoes', 'ValorDeducoes'),
    aliquota_iss: parseNum(o, 'aliquota_iss', 'AliquotaIss'),
    iss_retido: parseBool(o, 'iss_retido', 'IssRetido'),
    customer_code: parseNum(o, 'customer_code', 'CustomerCode') || undefined,
    data_vencimento: parseStr(o, 'data_vencimento', 'DataVencimento').slice(0, 10) || undefined,
    status: parseStr(o, 'status', 'Status'),
    valor_iss: parseNum(o, 'valor_iss', 'ValorIss'),
    valor_liquido: parseNum(o, 'valor_liquido', 'ValorLiquido'),
    valor_ibs: parseNum(o, 'valor_ibs', 'ValorIBS'),
    valor_cbs: parseNum(o, 'valor_cbs', 'ValorCBS'),
    numero_nfse: parseStr(o, 'numero_nfse', 'NumeroNfse'),
    codigo_verificacao: parseStr(o, 'codigo_verificacao', 'CodigoVerificacao'),
  };
}

export async function listNfse(): Promise<NfseDTO[]> {
  const { data } = await httpClient.get(`${BASE}/list`);
  return unwrapArray(data).map(parseNfse);
}
export async function getNfse(code: number): Promise<NfseDTO> {
  const { data } = await httpClient.get(`${BASE}/${code}`);
  return parseNfse(data);
}
/** XML autorizado da NFS-e (cópia guardada no ERP) com número e código de verificação. */
export interface XmlDaNFSe { numero_nfse: string; codigo_verificacao: string; url: string; xml: string }
export async function getNfseXml(code: number): Promise<XmlDaNFSe> {
  const { data } = await httpClient.get(`${BASE}/${code}/xml`);
  const o = unwrapObject(data);
  return { numero_nfse: parseStr(o, 'numero_nfse'), codigo_verificacao: parseStr(o, 'codigo_verificacao'), url: parseStr(o, 'url'), xml: parseStr(o, 'xml') };
}
export async function createNfse(dto: NfseDTO): Promise<NfseDTO> {
  const { data } = await httpClient.post(`${BASE}/create`, dto);
  return parseNfse(data);
}
export async function authorizeNfse(code: number): Promise<NfseDTO> {
  const { data } = await httpClient.post(`${BASE}/${code}/authorize`, {});
  return parseNfse(data);
}
export async function cancelNfse(code: number, justificativa: string): Promise<NfseDTO> {
  const { data } = await httpClient.post(`${BASE}/${code}/cancel`, { justificativa });
  return parseNfse(data);
}
