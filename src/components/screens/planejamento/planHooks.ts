import { useCallback, useRef, useState } from "react";
import { errMessage } from "@/services/fiscalShared";
import type { Feedback } from "./planFormat";
import { criarExecutor } from "./executor";

/** Executa uma ação da tela com indicador de ocupado e mensagem de erro legível. */
export function useAcao() {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const executor = useRef<ReturnType<typeof criarExecutor> | null>(null);
  executor.current ??= criarExecutor(setBusy, (e) => setFeedback(e === null ? null : { type: "error", message: errMessage(e) }));
  const run = useCallback((fn: () => Promise<void>) => executor.current!(fn), []);
  return { busy, feedback, setFeedback, run };
}

/** Seleção múltipla de linhas por chave. */
export function useSelecao<K extends string | number>() {
  const [sel, setSel] = useState<Set<K>>(new Set());
  const alternar = useCallback((k: K) => setSel((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; }), []);
  const definir = useCallback((ks: K[]) => setSel(new Set(ks)), []);
  const limpar = useCallback(() => setSel(new Set()), []);
  return { sel, alternar, definir, limpar };
}
