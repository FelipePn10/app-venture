/**
 * Executor com trava contra clique repetido (QA-020). Durante uma ação, um
 * novo clique (chamada vinda de um evento do navegador) é ignorado; já a
 * chamada aninhada — `run` chamado de dentro da ação em curso, como fazem
 * várias telas — passa. `ocupado` só volta a falso quando a ação de fora acaba.
 */
export function criarExecutor(ocupado: (b: boolean) => void, erro: (e: unknown) => void, eventoAtual: () => unknown = () => (typeof window !== "undefined" ? window.event : undefined)) {
  let emCurso = 0;
  let dentroDaAcao = false; // parte síncrona da ação em curso
  return async (fn: () => Promise<void>): Promise<void> => {
    if (emCurso > 0 && !dentroDaAcao && eventoAtual() !== undefined) return;
    emCurso++;
    ocupado(true); erro(null);
    try {
      const antes = dentroDaAcao;
      let p: Promise<void>;
      dentroDaAcao = true;
      try { p = fn(); } finally { dentroDaAcao = antes; }
      await p;
    } catch (e) { erro(e); } finally { if (--emCurso === 0) ocupado(false); }
  };
}
