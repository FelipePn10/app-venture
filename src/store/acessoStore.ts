import { create } from 'zustand';
import { type AcaoAcesso, type MinhasPermissoes, minhasPermissoes } from '@/services/acessoService';
import { useAuthStore } from '@/store/authStore';

/**
 * Permissões do usuário na empresa da sessão. Não fica guardada no disco: é
 * lida de novo a cada abertura do painel, porque o administrador pode mudar o
 * perfil a qualquer momento. Falha de leitura não esconde nada — o backend
 * continua recusando o que o perfil não permite.
 */
interface AcessoState {
  acesso: MinhasPermissoes | null;
  /** A última leitura falhou: não se sabe o perfil (diferente de "sem perfil"). */
  falhou: boolean;
  carregar: () => Promise<void>;
  limpar: () => void;
}

export const useAcessoStore = create<AcessoState>((set) => ({
  acesso: null,
  falhou: false,
  carregar: async () => {
    try { set({ acesso: await minhasPermissoes(), falhou: false }); } catch { set({ acesso: null, falhou: true }); }
  },
  limpar: () => set({ acesso: null, falhou: false }),
}));

/**
 * usePode: o usuário pode a ação no módulo? Sem perfil (ou administrador) vale
 * o papel, como no servidor — que continua recusando o que o perfil não dá; a
 * tela só não oferece o botão que seria recusado.
 */
export function usePode(modulo: string, acao: AcaoAcesso): boolean {
  const isAdmin = useAuthStore((s) => s.user?.role?.toUpperCase() === 'ADMIN');
  const acesso = useAcessoStore((s) => s.acesso);
  return !acesso?.restrito || isAdmin || acesso.permissoes.some((p) => p.modulo === modulo && p.acao === acao);
}

/**
 * usePodeExplicitamente: como usePode, mas o usuário sem perfil NÃO pode — só
 * o administrador ou um perfil que dê a ação (autorizar a alçada do pedido).
 */
export function usePodeExplicitamente(modulo: string, acao: AcaoAcesso): boolean {
  const isAdmin = useAuthStore((s) => s.user?.role?.toUpperCase() === 'ADMIN');
  const acesso = useAcessoStore((s) => s.acesso);
  return isAdmin || (!!acesso?.restrito && acesso.permissoes.some((p) => p.modulo === modulo && p.acao === acao));
}

// Saiu ou trocou de usuário: as permissões do anterior não podem ficar na tela
// (estação compartilhada mostrava, por um instante, os botões do outro perfil).
useAuthStore.subscribe((agora, antes) => {
  if (agora.token !== antes.token && (!agora.token || agora.user?.id !== antes.user?.id)) {
    useAcessoStore.getState().limpar();
  }
});
