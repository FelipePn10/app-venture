/**
 * Formatação e conferências da VSUP0500, sem dependência de tela nem de rede
 * (é testado direto pelo Node em `scripts/test-fornecedor-formato.mjs`, por
 * isso não importa nada: o Node exige a extensão `.ts` e o projeto a proíbe).
 * As mensagens repetem as do backend, que continua sendo quem decide.
 */

export type AbaFornecedor = "dados" | "fiscal" | "compras" | "financeiro" | "enderecos" | "contatos" | "documentos" | "historico";

export const somenteDigitos = (v: string): string => (v ?? "").replace(/\D/g, "");

function aplicar(digitos: string, molde: string): string {
  let out = "";
  let i = 0;
  for (const c of molde) {
    if (i >= digitos.length) break;
    if (c === "9") out += digitos[i++];
    else out += c;
  }
  return out;
}

/** CNPJ/CPF sem máscara: números e letras em maiúscula (CNPJ alfanumérico, IN RFB 2.229/2024). */
export const limparDocumento = (v: string): string => (v ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");

/** CNPJ (12 posições com letra ou número + 2 dígitos) sem o que passou do formato. */
function cnpjDigitado(v: string): string {
  let d = "";
  for (const c of limparDocumento(v)) {
    if (d.length >= 14 || (d.length >= 12 && !/[0-9]/.test(c))) break;
    d += c;
  }
  return d;
}

/** CNPJ e CPF com pontuação, inclusive enquanto o usuário digita; outros tipos ficam como vieram. */
export function mascararDocumento(valor: string, tipo: string): string {
  if (tipo === "CNPJ") return aplicar(cnpjDigitado(valor), "99.999.999/9999-99");
  if (tipo === "CPF") return aplicar(somenteDigitos(valor).slice(0, 11), "999.999.999-99");
  return valor;
}

function digitoOk(base: string, pesos: number[]): number {
  // Cada caractere vale ASCII − 48 (CNPJ alfanumérico); número continua igual.
  const soma = pesos.reduce((s, p, i) => s + (base.charCodeAt(i) - 48) * p, 0);
  const r = soma % 11;
  return r < 2 ? 0 : 11 - r;
}

export function cnpjValido(v: string): boolean {
  const d = limparDocumento(v);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(d) || /^(.)\1+$/.test(d)) return false;
  const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d1 = digitoOk(d, p1);
  const d2 = digitoOk(d, [6, ...p1]);
  return d1 === Number(d[12]) && d2 === Number(d[13]);
}

export function cpfValido(v: string): boolean {
  if (/[A-Z]/.test(limparDocumento(v))) return false; // CPF não tem letra
  const d = somenteDigitos(v);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const conta = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return conta(9) === Number(d[9]) && conta(10) === Number(d[10]);
}

export type TipoChavePix = "CNPJ" | "CPF" | "EMAIL" | "TELEFONE" | "ALEATORIA";
export const TIPOS_CHAVE_PIX: { valor: TipoChavePix; rotulo: string }[] = [
  { valor: "CNPJ", rotulo: "CNPJ" }, { valor: "CPF", rotulo: "CPF" }, { valor: "EMAIL", rotulo: "E-mail" },
  { valor: "TELEFONE", rotulo: "Telefone" }, { valor: "ALEATORIA", rotulo: "Aleatória" },
];

/** Titular da conta (quando não é o fornecedor): nome e CPF/CNPJ juntos e válidos — mesma regra do servidor. */
export function validarTitular(nome: string, documento: string): string | null {
  const n = nome.trim(), d = limparDocumento(documento);
  if (!n && !d) return null;
  if (!n || !d) return "Informe o nome e o CPF/CNPJ do titular da conta, ou deixe os dois em branco.";
  if (!(d.length === 14 ? cnpjValido(d) : d.length === 11 && cpfValido(d))) return "O CPF/CNPJ do titular da conta não é válido.";
  return null;
}

/** null quando a chave serve; senão a mensagem para o usuário. */
export function validarPix(tipo: string, chave: string): string | null {
  const c = (chave ?? "").trim();
  if (!c) return "Informe a chave PIX.";
  switch (tipo) {
    case "CNPJ": return cnpjValido(c) ? null : "A chave PIX não é um CNPJ válido.";
    case "CPF": return cpfValido(c) ? null : "A chave PIX não é um CPF válido.";
    case "EMAIL": return c.includes("@") && !/\s/.test(c) ? null : "A chave PIX não é um e-mail válido.";
    case "TELEFONE": return /^\+55\d{10,11}$/.test(c) ? null : "A chave PIX de telefone vai no formato +55 com DDD (ex.: +5554999998888).";
    case "ALEATORIA": return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c) ? null : "A chave PIX aleatória tem o formato 123e4567-e89b-12d3-a456-426614174000.";
    default: return "Escolha o tipo da chave PIX.";
  }
}

export type SituacaoDocumento = "SEM_VALIDADE" | "VIGENTE" | "A_VENCER" | "VENCIDO";
const ROTULO_SITUACAO: Record<SituacaoDocumento, string> = {
  SEM_VALIDADE: "Sem validade", VIGENTE: "Vigente", A_VENCER: "Vence em breve", VENCIDO: "Vencido",
};
export const rotuloSituacaoDocumento = (s: string): string => ROTULO_SITUACAO[s as SituacaoDocumento] ?? s;
/** Classe do selo da situação (erp-badge). */
export const corSituacaoDocumento = (s: string): string => (s === "VENCIDO" ? "err" : s === "A_VENCER" ? "warn" : s === "VIGENTE" ? "ok" : "draft");

const ABA_DA_PENDENCIA: Record<string, AbaFornecedor> = {
  SEM_ENDERECO: "enderecos",
  SEM_EMAIL: "contatos",
  SEM_CONTA_PAGAMENTO: "financeiro",
  IE_OBRIGATORIA: "fiscal",
  RECEITA_IRREGULAR: "fiscal",
  RECEITA_NAO_CONSULTADA: "fiscal",
  DOCUMENTO_VENCIDO: "documentos",
  DOCUMENTO_A_VENCER: "documentos",
};
/** Em que aba se resolve a pendência; uma pendência nova que a tela não conhece abre em Dados. */
export const abaDaPendencia = (codigo: string): AbaFornecedor => ABA_DA_PENDENCIA[codigo] ?? "dados";

export const TIPOS_DOCUMENTO: { valor: string; rotulo: string }[] = [
  { valor: "CND_FEDERAL", rotulo: "CND federal" }, { valor: "CNDT", rotulo: "CNDT (débitos trabalhistas)" },
  { valor: "CRF_FGTS", rotulo: "CRF do FGTS" }, { valor: "ISO9001", rotulo: "ISO 9001" },
  { valor: "IATF16949", rotulo: "IATF 16949" }, { valor: "ISO14001", rotulo: "ISO 14001" },
  { valor: "LICENCA_AMBIENTAL", rotulo: "Licença ambiental" }, { valor: "ALVARA", rotulo: "Alvará" },
  { valor: "OUTRO", rotulo: "Outro" },
];
export const rotuloTipoDocumento = (t: string): string => TIPOS_DOCUMENTO.find((x) => x.valor === t)?.rotulo ?? t;

export const REGIMES: { valor: string; rotulo: string }[] = [
  { valor: "NORMAL", rotulo: "Lucro presumido / real" }, { valor: "SIMPLES", rotulo: "Simples Nacional" }, { valor: "MEI", rotulo: "MEI" },
];
export const FORMAS_PAGAMENTO: { valor: string; rotulo: string }[] = [
  { valor: "BOLETO", rotulo: "Boleto" }, { valor: "PIX", rotulo: "PIX" }, { valor: "TRANSFERENCIA", rotulo: "Transferência (TED)" },
  { valor: "DEBITO_AUTOMATICO", rotulo: "Débito automático" }, { valor: "CARTAO", rotulo: "Cartão" }, { valor: "DINHEIRO", rotulo: "Dinheiro" },
];
// O que cada abrangência impede: TUDO = compra + entrada + pagamento.
export const ABRANGENCIAS_BLOQUEIO: { valor: string; rotulo: string; explica: string }[] = [
  { valor: "TUDO", rotulo: "Tudo", explica: "não compra, não dá entrada em nota e não paga" },
  { valor: "PEDIDO", rotulo: "Novas compras", explica: "não aceita pedido, cotação nem OS de terceiro; o que já foi pedido ainda entra e é pago" },
  { valor: "RECEBIMENTO", rotulo: "Recebimento", explica: "não dá entrada em nota do fornecedor" },
  { valor: "PAGAMENTO", rotulo: "Pagamento", explica: "segura os pagamentos ao fornecedor" },
];
export const rotuloAbrangencia = (v: string): string => ABRANGENCIAS_BLOQUEIO.find((x) => x.valor === v)?.rotulo ?? v;
export const TIPOS_CONTA: { valor: string; rotulo: string }[] = [
  { valor: "CORRENTE", rotulo: "Corrente" }, { valor: "POUPANCA", rotulo: "Poupança" }, { valor: "PAGAMENTO", rotulo: "Pagamento" },
];
