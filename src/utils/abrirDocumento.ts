/** Abre um documento (PDF, XML) fora do app: navegador padrão no desktop, nova aba na web. */
export async function abrirDocumento(url: string): Promise<void> {
  // O endereço vem da resposta do servidor: só documento web, nunca file:,
  // javascript: ou outro esquema que o sistema operacional executaria.
  let destino: URL;
  try {
    destino = new URL(url, window.location.href);
  } catch {
    throw new Error("Endereço do documento inválido.");
  }
  if (destino.protocol !== "https:" && !(destino.protocol === "http:" && ["localhost", "127.0.0.1"].includes(destino.hostname))) {
    throw new Error("O documento não veio de um endereço seguro (https) e não foi aberto.");
  }
  url = destino.toString();
  if ("__TAURI_INTERNALS__" in window) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
    return;
  }
  window.open(url, "_blank", "noopener");
}
