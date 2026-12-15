// Texto de um PDF, página a página e linha a linha. O pdfjs (pesado) só é
// carregado quando alguém importa um arquivo: não pesa na abertura da tela.
// shortcut: PDF escaneado (imagem) não tem texto e volta vazio; OCR só se aparecer caso real.
export async function linhasDoPdf(arquivo: File): Promise<string[][]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) });
  const doc = await tarefa.promise;
  try {
    const paginas: string[][] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const c = await (await doc.getPage(n)).getTextContent();
      // Junta os pedaços da mesma altura (y) numa linha, da esquerda para a direita.
      const linhas: { y: number; partes: { x: number; s: string }[] }[] = [];
      for (const it of c.items) {
        if (!("str" in it) || !it.str.trim()) continue;
        const [x, y] = [it.transform[4], it.transform[5]];
        let l = linhas.find((k) => Math.abs(k.y - y) < 3);
        if (!l) { l = { y, partes: [] }; linhas.push(l); }
        l.partes.push({ x, s: it.str });
      }
      paginas.push(linhas.sort((a, b) => b.y - a.y).map((l) => l.partes.sort((a, b) => a.x - b.x).map((p) => p.s).join(" ").replace(/\s+/g, " ").trim()));
    }
    return paginas;
  } finally {
    void tarefa.destroy();
  }
}
