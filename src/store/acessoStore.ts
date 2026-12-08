import { create } from 'zustand';
import { type MinhasPermissoes, minhasPermissoes } from '@/services/acessoService';
import { useAuthStore } from '@/store/authStore';

/**
 * Permissões do usuário na empresa da sessão. Não fica guardada no disco: é
 * lida de novo a cada abertura do painel, porque o administrador pode mudar o
 * perfil a qualquer momento. Falha de leitura não esconde nada — o backend
 * continua recusando o que o perfil não permite.
 */
interface AcessoState {
  acesso: MinhasPermissoes | null;
  carregar: () => Promise<void>;
  limpar: () => void;
}

export const useAcessoStore = create<AcessoState>((set) => ({
  acesso: null,
  carregar: async () => {
    try { set({ acesso: await minhasPermissoes() }); } catch { set({ acesso: null }); }
  },
  limpar: () => set({ acesso: null }),
}));

// Saiu ou trocou de usuário: as permissões do anterior não podem ficar na tela
// (estação compartilhada mostrava, por um instante, os botões do outro perfil).
useAuthStore.subscribe((agora, antes) => {
  if (agora.token !== antes.token && (!agora.token || agora.user?.id !== antes.user?.id)) {
    useAcessoStore.getState().limpar();
  }
});
