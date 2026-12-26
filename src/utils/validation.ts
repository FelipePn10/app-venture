/**
 * Brazilian document (CPF / CNPJ) check-digit validation.
 *
 * Accepts values with or without punctuation. Detects the document type by the
 * length: 11 → CPF, 14 → CNPJ (numeric or alphanumeric). False for anything else.
 */

function onlyDigits(value: string): string {
  return (value ?? '').replace(/\D/g, '');
}

/** Validates an 11-digit CPF by its two check digits. */
export function validateCPF(value: string): boolean {
  if (/[A-Z]/.test(limparDocumento(value))) return false; // CPF não tem letra
  const cpf = onlyDigits(value);
  if (cpf.length !== 11) return false;
  // Reject sequences of identical digits (000..., 111..., etc.) — pass the
  // arithmetic but are never valid documents.
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  const digits = cpf.split('').map(Number);

  const calcCheck = (count: number): number => {
    let sum = 0;
    for (let i = 0; i < count; i++) {
      sum += digits[i] * (count + 1 - i);
    }
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };

  return calcCheck(9) === digits[9] && calcCheck(10) === digits[10];
}

/**
 * Tira a máscara de um CNPJ/CPF guardando números e letras em maiúscula. O CNPJ
 * alfanumérico (IN RFB 2.229/2024, emitido desde 07/2026) tem letras nas 12
 * primeiras posições: apagar o que não é número destrói a inscrição. Use esta
 * função (e não "só dígitos") em todo CNPJ.
 */
export function limparDocumento(value: string): string {
  return (value ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

/** O CNPJ (com ou sem máscara) tem letra. */
export function cnpjAlfanumerico(value: string): boolean {
  return /[A-Z]/.test(limparDocumento(value));
}

/**
 * Máscara do CNPJ enquanto o usuário digita: 12.ABC.345/01DE-35. As 12
 * primeiras posições aceitam letra; o dígito verificador, só número.
 */
export function mascararCNPJ(value: string): string {
  const limpo = limparDocumento(value);
  let d = '';
  for (const c of limpo) {
    if (d.length >= 14) break;
    if (d.length >= 12 && !/[0-9]/.test(c)) break;
    d += c;
  }
  const partes = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 8), d.slice(8, 12), d.slice(12, 14)];
  let out = partes[0];
  if (partes[1]) out += '.' + partes[1];
  if (partes[2]) out += '.' + partes[2];
  if (partes[3]) out += '/' + partes[3];
  if (partes[4]) out += '-' + partes[4];
  return out;
}

/**
 * Valida o CNPJ, numérico ou alfanumérico: 12 posições [0-9A-Z] + 2 dígitos
 * (módulo 11, pesos 2..9 da direita para a esquerda, cada caractere vale
 * código ASCII − 48).
 */
export function validateCNPJ(value: string): boolean {
  const cnpj = limparDocumento(value);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj)) return false;
  if (/^(.)\1{13}$/.test(cnpj)) return false;

  const valores = cnpj.split('').map((c) => c.charCodeAt(0) - 48);

  const calcCheck = (count: number): number => {
    // Weights run 2..9 cycling, applied from right to left.
    let weight = 2;
    let sum = 0;
    for (let i = count - 1; i >= 0; i--) {
      sum += valores[i] * weight;
      weight = weight === 9 ? 2 : weight + 1;
    }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };

  return calcCheck(12) === valores[12] && calcCheck(13) === valores[13];
}

/**
 * Validates a value as either a CPF or a CNPJ, auto-detecting by length.
 * Used by Cliente / Fornecedor / NF-e screens for the document field.
 */
export function validateCNPJOrCPF(value: string): boolean {
  const digits = limparDocumento(value);
  if (digits.length === 11) return validateCPF(digits);
  if (digits.length === 14) return validateCNPJ(digits);
  return false;
}
