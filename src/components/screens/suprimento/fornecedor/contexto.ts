import type { SupplierDTO } from "@/services/supplierService";
import type { Obj } from "@/services/fiscalShared";
import { enumLabel } from "@/utils/enumLabels";

export type Feedback = { type: "success" | "error" | "info"; message: string } | null;

/** O que toda aba da VSUP0500 recebe da casca. */
export interface AbaProps {
  form: SupplierDTO;
  setF: <K extends keyof SupplierDTO>(k: K, v: SupplierDTO[K]) => void;
  /** O fornecedor como veio do servidor, com as pastas (endereços, contatos…). */
  detail: Obj | null;
  busy: boolean;
  editing: boolean;
  /** Grava algo das pastas e recarrega o fornecedor, ficando na mesma aba. */
  run: (fn: () => Promise<void>, ok: string) => Promise<void>;
  setFeedback: (f: Feedback) => void;
}

/** Uma pasta do detalhe do fornecedor, aceitando snake_case ou PascalCase. */
export function linhas(detail: Obj | null, key: string): Obj[] {
  if (!detail) return [];
  const want = key.toLowerCase().replace(/_/g, "");
  for (const k of Object.keys(detail)) if (k.toLowerCase().replace(/_/g, "") === want && Array.isArray(detail[k])) return detail[k] as Obj[];
  return [];
}

/** Data AAAA-MM-DD ou ISO no formato dd/mm/aaaa. */
export function dataBr(v?: string): string {
  if (!v) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
}

export function dataHoraBr(v?: string): string {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/** Rótulos das opções do cadastro que o mapa geral não traduz. */
const ROTULOS: Record<string, string> = {
  CONTRIBUINTE: "Contribuinte", NAO_CONTRIBUINTE: "Não contribuinte", ISENTO: "Isento",
  JURIDICA: "Pessoa jurídica", FISICA: "Pessoa física", CNPJ: "CNPJ", CPF: "CPF", ESTRANGEIRO: "Estrangeiro",
  NUNCA: "Nunca", AS_VEZES: "Às vezes", SEMPRE: "Sempre",
  SSW: "SSW", FRETEWEB: "FreteWeb", ENGLOBA_SISTEMAS: "Engloba Sistemas", NENHUM: "Nenhuma",
  MENSAL: "Mensal", SEMANAL: "Semanal",
};
export const rotulo = (v: string): string => ROTULOS[v] ?? enumLabel(v);
