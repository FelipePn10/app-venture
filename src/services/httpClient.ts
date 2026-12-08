import axios from 'axios';
import { useAuthStore } from '@/store/authStore';
import { getClientVersion } from '@/services/clientVersion';
import { notifyClientUpgradeRequired, type ClientUpgradeRequiredDetail } from '@/services/versionCompatibility';
import { urlDaApiAtiva } from '@/services/tenantDirectory';

const API_TIMEOUT_MS = Number(import.meta.env.VITE_API_TIMEOUT_MS ?? 15000);

export const httpClient = axios.create({
  timeout: API_TIMEOUT_MS,
  headers: {
    'Content-Type': 'application/json',
  },
});

httpClient.interceptors.request.use(async (config) => {
  const token = useAuthStore.getState().token;

  // O endereço da API é resolvido A CADA requisição, não na criação do cliente.
  // Um instalador só atende várias empresas, e qual servidor responde depende do
  // domínio do e-mail com que a pessoa entrou — decisão que não existe ainda no
  // momento em que este módulo é carregado. Vazio significa mesma origem, que é
  // como o ambiente de desenvolvimento fala com o proxy do vite.
  const baseURL = urlDaApiAtiva();
  config.baseURL = baseURL || undefined;

  config.headers = config.headers ?? {};
  config.headers['X-ERP-Client-Version'] = await getClientVersion();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

/** Evento da política "com aviso" do cadastro do item (cabeçalho X-Item-Aviso). */
export const ITEM_AVISO_EVENT = 'erp:item-aviso';

httpClient.interceptors.response.use(
  (response) => {
    const aviso = response.headers?.['x-item-aviso'];
    if (typeof aviso === 'string' && aviso) {
      // Um % solto no aviso faria o decodeURIComponent lançar e quebrar uma
      // resposta 200; nesse caso o aviso vai como veio.
      let texto = aviso.replace(/\+/g, ' ');
      try { texto = decodeURIComponent(texto); } catch { /* mantém o texto cru */ }
      window.dispatchEvent(new CustomEvent<string>(ITEM_AVISO_EVENT, { detail: texto }));
    }
    return response;
  },
  (error) => {
    const responseBody = error?.response?.data;
    const apiMessage = typeof responseBody === 'string'
      ? responseBody.trim()
      : responseBody?.error ?? responseBody?.message;
    if (typeof apiMessage === 'string' && apiMessage.trim()) {
      error.message = apiMessage.trim();
    }

    if (error?.response?.status === 426) {
      const body = error.response.data as ClientUpgradeRequiredDetail | undefined;
      notifyClientUpgradeRequired({
        clientVersion: body?.client_version ?? body?.clientVersion,
        minClient: body?.min_client ?? body?.minClient,
        message: body?.message,
      });
    }

    if (error?.response?.status === 401) {
      // A recusa de login ou de renovação não invalida o token atual. Uma
      // resposta atrasada de uma sessão anterior também não pode derrubar a nova.
      const path = String(error.config?.url ?? '');
      const sentToken = String(error.config?.headers?.Authorization ?? '').replace(/^Bearer\s+/i, '');
      if (!/\/users\/(login|session\/renew)(?:\?|$)/.test(path) &&
          sentToken && useAuthStore.getState().token === sentToken) {
        useAuthStore.getState().clearAuthData();
      }
    }

    return Promise.reject(error);
  },
);
