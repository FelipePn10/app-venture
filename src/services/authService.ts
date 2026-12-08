import axios from 'axios';
import { httpClient } from '@/services/httpClient';
import type { AuthResponse, LoginPayload, SessionProfileResponse, SessionRenewResponse } from '@/types/auth';

const AUTH_LOGIN_PATH = import.meta.env.VITE_AUTH_LOGIN_PATH ?? '/users/login';
const AUTH_ME_PATH = import.meta.env.VITE_AUTH_ME_PATH ?? '';
const AUTH_LOGIN_FIELD = import.meta.env.VITE_AUTH_LOGIN_FIELD ?? 'email';
const AUTH_LOGIN_FALLBACK_FIELDS = [AUTH_LOGIN_FIELD, 'email', 'username', 'login', 'userName'];
const AUTH_RENEW_PATH = '/users/session/renew';


/**
 * Deep-search flattens an unknown payload into a flat string→string map.
 * Keys are built as lowercased dot-separated paths (e.g. "data.user.name").
 * Only scalar values under depth 12 are collected to avoid cyclic/giant payloads.
 */
function flattenPayload(value: unknown, prefix = '', depth = 0): Record<string, string> {
  const out: Record<string, string> = {};
  if (depth > 12 || value === null || value === undefined) return out;

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed) out[prefix] = trimmed;
    return out;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    out[prefix] = String(value);
    return out;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      Object.assign(out, flattenPayload(value[i], `${prefix}[${i}]`, depth + 1));
    }
    return out;
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const [k, v] of Object.entries(obj)) {
      const path = prefix ? `${prefix}.${k.toLowerCase()}` : k.toLowerCase();
      if (v === null || v === undefined) continue;
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        const s = typeof v === 'string' ? v.trim() : String(v);
        if (s) out[path] = s;
      } else {
        Object.assign(out, flattenPayload(v, path, depth + 1));
      }
    }
  }

  return out;
}

/** Decodifica os claims de um JWT (payload base64url) sem validar assinatura. */
function decodeJwt(token: string): Record<string, unknown> | null {
  let part = token.split('.')[1];
  if (!part) return null;
  part = part.replace(/-/g, '+').replace(/_/g, '/');
  part += '='.repeat((4 - (part.length % 4)) % 4);
  try {
    return JSON.parse(atob(part)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Transforma um e-mail/usuário digitado em um nome legível ("felipe.panosso" → "Felipe Panosso"). */
function prettifyIdentity(identifier: string): string {
  const local = identifier.split('@')[0];
  const words = local.split(/[._-]+/).filter(Boolean);
  if (!words.length) return identifier;
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/** Search a flat map for any key ending with one of the candidates, returning the first match. */
function findInFlat(flat: Record<string, string>, ...candidates: string[]): string | undefined {
  for (const c of candidates) {
    const target = c.toLowerCase();
    // Exact match
    if (flat[target] && flat[target].length > 1) return flat[target];
    // Suffix match (e.g. any path ending with .name or .nome)
    for (const [path, val] of Object.entries(flat)) {
      if ((path === target || path.endsWith(`.${target}`)) && val.length > 1) return val;
    }
  }
  return undefined;
}

function extractAuthResponse(payload: unknown, typedIdentifier?: string): AuthResponse {
  const flat = flattenPayload(payload);

  const token =
    flat['token'] ??
    flat['accesstoken'] ??
    flat['access_token'] ??
    flat['jwt'] ??
    findInFlat(flat, 'token', 'accesstoken', 'access_token', 'jwt');

  if (!token) {
    throw new Error('Resposta de login inválida: token não encontrado.');
  }

  // O backend hoje devolve só o token; nome/role/id vêm do próprio JWT ou do
  // e-mail/usuário digitado no login (evita o placeholder "Usuário ERP").
  const claims = decodeJwt(token) ?? {};
  const claimStr = (k: string): string | undefined =>
    typeof claims[k] === 'string' && (claims[k] as string).trim() ? (claims[k] as string) : undefined;

  const NAME_CANDIDATES = [
    'username', 'name', 'nome', 'nom_usuario', 'nomusuario',
    'displayname', 'display_name', 'fullname', 'full_name',
    'login', 'apelido',
  ];

  const bodyName = findInFlat(flat, ...NAME_CANDIDATES);
  const bodyEmail = findInFlat(flat, 'email', 'e-mail') ?? flat['email'];

  const identity = (typedIdentifier ?? '').trim() || bodyEmail || '';
  const userName = bodyName ?? (identity ? prettifyIdentity(identity) : undefined) ?? 'Usuário';
  const userEmail = bodyEmail ?? (identity.includes('@') ? identity : undefined);

  const userRole =
    findInFlat(flat, 'role', 'perfil', 'tipo', 'cargo', 'funcao', 'type') ??
    flat['role'] ??
    flat['perfil'] ??
    claimStr('role');

  return {
    token,
    userName,
    refreshToken:
      flat['refreshtoken'] ??
      flat['refresh_token'] ??
      findInFlat(flat, 'refreshtoken', 'refresh_token'),
    expiresAt:
      flat['expiresat'] ??
      flat['expires_at'] ??
      findInFlat(flat, 'expiresat', 'expires_at') ??
      (typeof claims.exp === 'number' ? new Date(claims.exp * 1000).toISOString() : undefined),
    user: {
      id:
        flat['id'] ??
        flat['userid'] ??
        flat['user_id'] ??
        findInFlat(flat, 'id', 'userid', 'user_id') ??
        claimStr('user_id') ??
        claimStr('sub'),
      name: userName,
      email: userEmail,
      role: userRole,
    },
  };
}

/** Empresa a que o usuário tem acesso (escolha no login). */
export interface EmpresaDeAcesso { code: number; name: string }

/**
 * Senha conferida, mas o usuário tem acesso a mais de uma empresa: a tela
 * pergunta em qual entrar e reenvia com `enterpriseCode`.
 */
export class EmpresaObrigatoriaError extends Error {
  constructor(public readonly empresas: EmpresaDeAcesso[]) {
    super('Você tem acesso a mais de uma empresa: escolha em qual entrar.');
    this.name = 'EmpresaObrigatoriaError';
  }
}

async function tryLoginWithField(field: string, payload: LoginPayload): Promise<AuthResponse> {
  const identifier = payload.email.trim();
  const response = await httpClient.post(AUTH_LOGIN_PATH, {
    [field]: identifier,
    password: payload.password,
    // O prazo do token é decidido pelo backend a partir desta escolha.
    remember_me: payload.rememberMe === true,
    ...(payload.enterpriseCode ? { enterprise_code: payload.enterpriseCode } : {}),
  });

  const auth = extractAuthResponse(response.data, identifier);
  return { ...auth, rememberMe: payload.rememberMe === true };
}

async function loginWithApi(payload: LoginPayload): Promise<AuthResponse> {
  let lastError: unknown;

  for (const field of [...new Set(AUTH_LOGIN_FALLBACK_FIELDS)]) {
    try {
      return await tryLoginWithField(field, payload);
    } catch (error) {
      lastError = error;
      const corpo = axios.isAxiosError(error) ? (error.response?.data as { code?: string; empresas?: EmpresaDeAcesso[] } | undefined) : undefined;
      if (axios.isAxiosError(error) && error.response?.status === 409 && corpo?.code === 'EMPRESA_OBRIGATORIA') {
        throw new EmpresaObrigatoriaError(
          (corpo.empresas ?? []).map((e) => ({ code: Number(e.code), name: String(e.name ?? e.code) })),
        );
      }

      // 401 é senha/usuário errado, não campo errado: tentar os outros nomes
      // gastava 4 vezes o limite de login do IP e derrubava os colegas (429).
      if (axios.isAxiosError(error) && error.response?.status === 401) {
        throw new Error('E-mail ou senha incorretos.');
      }
      if (
        !axios.isAxiosError(error) ||
        ![400, 404, 422].includes(error.response?.status ?? 0)
      ) {
        throw error;
      }
    }
  }

  if (axios.isAxiosError(lastError)) {
    const apiMessage =
      (lastError.response?.data as { message?: string; error?: string } | undefined)?.message ??
      (lastError.response?.data as { message?: string; error?: string } | undefined)?.error;

    throw new Error(apiMessage ?? 'Falha ao autenticar com o backend.');
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Falha ao autenticar com o backend.');
}

export async function login(payload: LoginPayload): Promise<AuthResponse> {
  if (!payload.email.trim() || !payload.password) {
    throw new Error('Preencha usuário/e-mail e senha para continuar.');
  }
  return loginWithApi(payload);
}

/**
 * Renova a sessão: troca um token válido por outro com prazo cheio. É o que faz
 * o "manter conectado" durar mais que a validade de um token — o app chama na
 * abertura quando o vencimento está próximo.
 *
 * Devolve `null` quando o backend recusa (sessão passou do teto de 30 dias, ou
 * a rota não existe numa versão antiga do servidor): nesse caso a sessão segue
 * com o token atual até ele vencer de verdade.
 */
export async function renewSession(): Promise<SessionRenewResponse | null> {
  try {
    const response = await httpClient.post<unknown>(AUTH_RENEW_PATH, {});
    const flat = flattenPayload(response.data);
    const token = flat['token'] ?? findInFlat(flat, 'token');
    if (!token) return null;
    const claims = decodeJwt(token) ?? {};
    return {
      token,
      expiresAt:
        flat['expires_at'] ??
        findInFlat(flat, 'expires_at', 'expiresat') ??
        (typeof claims.exp === 'number' ? new Date(claims.exp * 1000).toISOString() : undefined),
      rememberMe: (flat['remember_me'] ?? findInFlat(flat, 'remember_me', 'rememberme')) === 'true',
    };
  } catch {
    return null;
  }
}

/**
 * Busca o perfil do usuário num endpoint de identidade, quando existe um.
 *
 * O backend não expõe `/users/me`: o nome, o e-mail e o perfil já vêm do login e
 * dos claims do JWT. Chamar um endereço inexistente a cada abertura do app
 * rendia dois 404 (o efeito roda duas vezes em StrictMode) numa rota que tem
 * limite de taxa — gastava a cota de autenticação e enchia o console de erro
 * que não era erro, escondendo os de verdade.
 *
 * Por isso a chamada só acontece quando `VITE_AUTH_ME_PATH` está configurado.
 * Sem ele, a identidade que o login resolveu continua valendo.
 */
export async function fetchSessionProfile(): Promise<SessionProfileResponse | null> {
  const mePath = AUTH_ME_PATH.trim();
  if (!mePath) return null;

  try {
    const response = await httpClient.get<unknown>(mePath);
    const flat = flattenPayload(response.data);

    const NAME_CANDIDATES = [
      'username', 'name', 'nome', 'nom_usuario', 'nomusuario',
      'displayname', 'display_name', 'fullname', 'full_name',
      'login', 'apelido',
    ];

    const fetchedName = findInFlat(flat, ...NAME_CANDIDATES);
    const fetchedEmail =
      findInFlat(flat, 'email', 'e-mail') ?? flat['email'];
    const fetchedRole =
      findInFlat(flat, 'role', 'perfil', 'tipo', 'cargo', 'funcao') ??
      flat['role'] ??
      flat['perfil'];

    if (fetchedName || fetchedEmail || fetchedRole) {
      return {
        userName: fetchedName,
        user: {
          id: flat['id'] ?? flat['userid'] ?? findInFlat(flat, 'id', 'userid', 'user_id'),
          name: fetchedName ?? '',
          email: fetchedEmail,
          role: fetchedRole,
        },
      };
    }

    return null;
  } catch (error) {
    if (axios.isAxiosError(error) && [401, 404, 405, 403].includes(error.response?.status ?? 0)) {
      return null;
    }
    throw error;
  }
}
