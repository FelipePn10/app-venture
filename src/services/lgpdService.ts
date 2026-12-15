import { httpClient, unwrapObject } from '@/services/fiscalShared';

/** LGPD: direitos do titular (acessos, relatório) e anonimização do ex-funcionário. */
const base = (code: number) => `/api/employee-rh/${code}/lgpd`;

export type AcessoAoDado = { at: string; user: string; email: string; what: string; status: number; ip: string; collective: boolean };
export type Guarda = { terminated: boolean; until?: string; reason: string; can_anonymize: boolean; anonymized_at?: string };
export type SituacaoLGPD = { code: number; name: string; retention: Guarda; accesses: AcessoAoDado[] };

export const situacaoLGPD = async (code: number) => unwrapObject((await httpClient.get(base(code))).data) as unknown as SituacaoLGPD;
export async function relatorioDoTitular(code: number): Promise<Blob> {
  const { data } = await httpClient.get(`${base(code)}/report`, { responseType: 'blob' });
  return data as Blob;
}
export const anonimizar = async (code: number, motivo: string) => { await httpClient.post(`${base(code)}/anonymize`, { reason: motivo }); };
