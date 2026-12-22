// Leitura dos arquivos que o contador manda no fim do mês: o PDF com o líquido
// de cada pessoa, as guias (DARF/DCTFWeb, FGTS Digital) e a remessa CNAB 240 de
// pagamento de salários. Tudo aqui é texto → números; nada é lançado sem a
// conferência na tela.

export type GuiaTipo = "FGTS" | "INSS" | "IRRF" | "OUTRO";
export type PessoaParaCasar = { employee_id: number; name: string; cpf?: string };
export type LiquidoLido = { employee_id: number; centavos: number; vencimento?: string; origem: string };
export type GuiaLida = { kind: GuiaTipo; centavos: number; vencimento?: string; barcode?: string; descricao?: string; origem: string };
export type Leitura = { liquidos: LiquidoLido[]; guias: GuiaLida[]; naoCasadas: string[]; duvidas: string[] };

export const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const digitos = (s: string) => s.replace(/\D/g, "");
// Com ou sem ponto de milhar (1.234,56 ou 1234,56), sem cortar dígitos à esquerda.
const VALOR = /(?<![\d.])(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}(?!\d)/g;
const CPF = /\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/;
const DATA = /(\d{2})\/(\d{2})\/(\d{4})/;

/** "1.234,56" → 123456. */
export function centavosDe(v: string): number {
  return Number(v.replace(/\./g, "").replace(",", ""));
}
const iso = (m: RegExpMatchArray) => `${m[3]}-${m[2]}-${m[1]}`;

/** Dígito verificador módulo 10 (bloco da linha digitável de arrecadação). */
export function dvModulo10(n: string): number {
  let soma = 0;
  for (let i = n.length - 1, peso = 2; i >= 0; i--, peso = peso === 2 ? 1 : 2) {
    const p = Number(n[i]) * peso;
    soma += p > 9 ? p - 9 : p;
  }
  return (10 - (soma % 10)) % 10;
}
/** Dígito verificador módulo 11 (arrecadação, referência 8 ou 9). */
export function dvModulo11(n: string): number {
  let soma = 0;
  for (let i = n.length - 1, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) soma += Number(n[i]) * peso;
  const r = soma % 11;
  return r === 0 || r === 1 ? 0 : 11 - r;
}

/**
 * Linha digitável de arrecadação (48 dígitos, começa com 8: DARF, DAE, guias
 * de convênio). Confere o dígito de cada bloco; devolve o código de barras (44)
 * e o valor, quando o código traz valor em reais (referência 6 ou 8).
 */
export function lerLinhaDigitavel(texto: string): { barcode: string; linha: string; centavos?: number } | null {
  const d = digitos(texto);
  if (d.length !== 48 || d[0] !== "8") return null;
  const ref = d[2];
  const dv = ref === "6" || ref === "7" ? dvModulo10 : ref === "8" || ref === "9" ? dvModulo11 : null;
  if (!dv) return null;
  const blocos = [0, 12, 24, 36].map((i) => d.slice(i, i + 12));
  if (blocos.some((b) => dv(b.slice(0, 11)) !== Number(b[11]))) return null;
  const barcode = blocos.map((b) => b.slice(0, 11)).join("");
  return { barcode, linha: d, centavos: ref === "6" || ref === "8" ? Number(barcode.slice(4, 15)) : undefined };
}
const LINHA_DIGITAVEL = /8\d{10}[ .-]?\d[ .-]*\d{11}[ .-]?\d[ .-]*\d{11}[ .-]?\d[ .-]*\d{11}[ .-]?\d/g;

/** A página é de guia (e não da relação de líquidos)? */
export function pareceGuia(texto: string): boolean {
  const t = normalizar(texto);
  // Regex sem /g: o .test de uma global guarda posição entre chamadas.
  return /DOCUMENTO DE ARRECADACAO|\bDARF\b|\bGUIA\b|FGTS DIGITAL|\bGFD\b|\bGPS\b|\bDAE\b/.test(t) || new RegExp(LINHA_DIGITAVEL.source).test(t);
}

export function tipoDaGuia(texto: string): { kind: GuiaTipo; descricao?: string } {
  const t = normalizar(texto);
  if (/\bFGTS\b|\bGFD\b/.test(t)) return { kind: "FGTS" };
  if (/DCTFWEB|PREVIDENCI|\bINSS\b|\bGPS\b|CONTRIBUICOES SOCIAIS/.test(t)) return { kind: "INSS" };
  if (/\bIRRF\b|\b0561\b|RENDA RETID|\bDARF\b/.test(t)) return { kind: "IRRF" };
  return { kind: "OUTRO", descricao: "Guia importada" };
}

/** Guias de uma página: pela linha digitável; sem ela (FGTS Digital é PIX), pelo "total a recolher". */
export function lerGuias(linhas: string[], origem: string): GuiaLida[] {
  const texto = linhas.join("\n");
  const { kind, descricao } = tipoDaGuia(texto);
  let vencimento: string | undefined;
  for (let i = 0; i < linhas.length && !vencimento; i++) {
    if (!/VENCIMENTO|PAGAR (ESTE DOCUMENTO )?ATE|PAGAVEL ATE|DATA LIMITE/.test(normalizar(linhas[i]))) continue;
    // Rótulos em cabeçalho ("Apuração | Vencimento") com as datas embaixo: o vencimento é a maior.
    const datas = [...(linhas[i] + " " + (linhas[i + 1] ?? "")).matchAll(new RegExp(DATA.source, "g"))].map(iso).sort();
    if (datas.length) vencimento = datas[datas.length - 1];
  }
  const achadas: GuiaLida[] = [];
  for (const m of texto.replace(/\n/g, " ").matchAll(LINHA_DIGITAVEL)) {
    const l = lerLinhaDigitavel(m[0]);
    if (l && l.centavos && !achadas.some((a) => a.barcode === l.barcode)) achadas.push({ kind, descricao, centavos: l.centavos, vencimento, barcode: l.linha, origem });
  }
  if (achadas.length) return achadas;
  for (let i = 0; i < linhas.length; i++) {
    const rotulo = normalizar(linhas[i]).match(/TOTAL A RECOLHER|VALOR A RECOLHER|VALOR TOTAL|TOTAL A PAGAR/);
    if (!rotulo) continue;
    // O valor é o que vem DEPOIS do rótulo ("Multa 10,00 | Total a recolher 1.500,00").
    const depois = (normalizar(linhas[i]).slice((rotulo.index ?? 0) + rotulo[0].length)) + " " + (linhas[i + 1] ?? "");
    const v = [...depois.matchAll(VALOR)].map((x) => x[0]);
    if (v.length) return [{ kind, descricao, centavos: centavosDe(v[0]), vencimento, origem }];
  }
  return [];
}

/**
 * Relação de líquidos: casa cada linha com um funcionário pelo CPF ou, sem CPF,
 * pelo nome completo; o valor é o último da linha (a coluna do líquido).
 */
export function lerLiquidos(linhas: string[], pessoas: PessoaParaCasar[], origem: string): Pick<Leitura, "liquidos" | "naoCasadas" | "duvidas"> {
  const porCpf = new Map(pessoas.filter((p) => p.cpf && digitos(p.cpf).length === 11).map((p) => [digitos(p.cpf!), p]));
  const porNome = pessoas.map((p) => ({ p, n: normalizar(p.name) })).filter((x) => x.n.length >= 5).sort((a, b) => b.n.length - a.n.length);
  const liquidos: LiquidoLido[] = [], naoCasadas: string[] = [], duvidas: string[] = [];
  for (const linha of linhas) {
    const valores = linha.match(VALOR);
    if (!valores) continue;
    const t = normalizar(linha);
    if (/\bTOTA(L|IS)\b|SUBTOTAL/.test(t)) continue;
    const cpf = linha.match(CPF);
    const quem = (cpf && porCpf.get(digitos(cpf[0]))) || porNome.find((x) => ` ${t} `.includes(` ${x.n} `))?.p;
    if (!quem) {
      if (/[A-Z]{3,} [A-Z]{2,}/.test(t)) naoCasadas.push(linha.trim());
      continue;
    }
    const c = centavosDe(valores[valores.length - 1]);
    const ja = liquidos.find((l) => l.employee_id === quem.employee_id);
    if (!ja) liquidos.push({ employee_id: quem.employee_id, centavos: c, origem });
    else if (ja.centavos !== c) duvidas.push(`${quem.name}: aparece com mais de um valor (${linha.trim()}) — ficou o primeiro`);
  }
  return { liquidos, naoCasadas, duvidas };
}

const ROTULO_LIQUIDO = /LIQUIDO A RECEBER|VALOR LIQUIDO|LIQUIDO A PAGAR|TOTAL LIQUIDO|LIQUIDO DO MES|^LIQUIDO\b/;

/**
 * Holerite (recibo de pagamento): o nome ou o CPF fica no cabeçalho e o líquido
 * numa linha própria ("Líquido a receber", "Valor líquido"). Cada rótulo de
 * líquido vale para a pessoa mais próxima ACIMA dele — assim uma página com dois
 * recibos (ou com a via do empregador repetida) também casa certo.
 */
export function lerHolerites(linhas: string[], pessoas: PessoaParaCasar[], origem: string): Pick<Leitura, "liquidos" | "naoCasadas" | "duvidas"> {
  const porCpf = new Map(pessoas.filter((p) => p.cpf && digitos(p.cpf).length === 11).map((p) => [digitos(p.cpf!), p]));
  const porNome = pessoas.map((p) => ({ p, n: normalizar(p.name) })).filter((x) => x.n.length >= 5).sort((a, b) => b.n.length - a.n.length);
  const quemNa = (linha: string) => {
    const cpf = linha.match(CPF);
    const t = ` ${normalizar(linha)} `;
    return (cpf && porCpf.get(digitos(cpf[0]))) || porNome.find((x) => t.includes(` ${x.n} `))?.p;
  };
  const liquidos: LiquidoLido[] = [], naoCasadas: string[] = [], duvidas: string[] = [];
  // quem: pessoa do cadastro; ou, se o recibo traz "Empregado: NOME" que não está no cadastro, esse nome.
  let quem: PessoaParaCasar | undefined, estranho: string | undefined;
  for (let i = 0; i < linhas.length; i++) {
    const achou = quemNa(linhas[i]);
    const rotulado = linhas[i].match(/^\s*(?:empregado|funcion[aá]rio|colaborador|nome)\s*:\s*([^\d|]+?)(?:\s{2,}|\s+CPF\b|\s+Cargo\b|$)/i);
    if (achou) { quem = achou; estranho = undefined; } else if (rotulado) { quem = undefined; estranho = rotulado[1].trim(); }
    if (!ROTULO_LIQUIDO.test(normalizar(linhas[i]).replace(/^[^A-Z]+/, ""))) continue;
    const v = [...(linhas[i].match(VALOR) ?? []), ...(linhas[i + 1]?.match(VALOR) ?? [])];
    if (!v.length) continue;
    const c = centavosDe(linhas[i].match(VALOR) ? linhas[i].match(VALOR)!.slice(-1)[0] : v[0]);
    // Líquido sem nome nenhum acima (página de resumo/totais) não é de ninguém: ignora.
    if (!quem && !estranho) continue;
    if (!quem) { naoCasadas.push(`${estranho} (${(c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })})`); estranho = undefined; continue; }
    const ja = liquidos.find((l) => l.employee_id === quem!.employee_id);
    if (!ja) liquidos.push({ employee_id: quem.employee_id, centavos: c, origem });
    else if (ja.centavos !== c) duvidas.push(`${quem.name}: dois holerites com líquidos diferentes — ficou o primeiro`);
  }
  return { liquidos, naoCasadas, duvidas };
}

/**
 * Remessa CNAB 240 de pagamento (padrão FEBRABAN): segmento A traz o nome, a
 * data e o valor; o segmento B seguinte traz o CPF do favorecido.
 */
export function lerCnab240(texto: string, pessoas: PessoaParaCasar[], origem: string): Pick<Leitura, "liquidos" | "naoCasadas"> {
  const pagos: { nome: string; data: string; centavos: number; cpf?: string }[] = [];
  for (const l of texto.split(/\r?\n/)) {
    if (l.length < 240 || l[7] !== "3") continue;
    if (l[13] === "A") {
      const d = l.slice(93, 101);
      pagos.push({ nome: l.slice(43, 73).trim(), data: `${d.slice(4, 8)}-${d.slice(2, 4)}-${d.slice(0, 2)}`, centavos: Number(l.slice(119, 134)) });
    } else if (l[13] === "B" && pagos.length && l[17] === "1") {
      pagos[pagos.length - 1].cpf = l.slice(18, 32).slice(-11);
    }
  }
  const porCpf = new Map(pessoas.filter((p) => p.cpf).map((p) => [digitos(p.cpf!), p]));
  // O campo do nome na remessa tem 30 posições: nome maior chega cortado, então casa pelo começo.
  const porNome = new Map(pessoas.map((p) => [normalizar(p.name).slice(0, 30).trim(), p]));
  const liquidos: LiquidoLido[] = [], naoCasadas: string[] = [];
  for (const p of pagos) {
    const quem = (p.cpf && porCpf.get(p.cpf)) || porNome.get(normalizar(p.nome).slice(0, 30).trim());
    if (quem) liquidos.push({ employee_id: quem.employee_id, centavos: p.centavos, vencimento: dataReal(p.data), origem });
    else naoCasadas.push(`${p.nome} (${(p.centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })})`);
  }
  return { liquidos, naoCasadas };
}

/** AAAA-MM-DD que existe no calendário (a remessa pode vir com 00000000). */
const dataReal = (d: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return undefined;
  const t = new Date(`${d}T12:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d ? d : undefined;
};

export const pareceCnab240 = (texto: string) => texto.split(/\r?\n/).filter((l) => l.length >= 240).length >= 3;

/** Lê as páginas (já em linhas) de um PDF: página de guia vira guia; o resto é relação de líquidos. */
export type HoleritePaginas = { employee_id: number; pages: number[] };

export function lerPaginas(paginas: string[][], pessoas: PessoaParaCasar[], origem: string): Leitura & { temGuia: boolean; temLiquidos: boolean; holerites: HoleritePaginas[] } {
  const out: Leitura = { liquidos: [], guias: [], naoCasadas: [], duvidas: [] };
  const holerites: HoleritePaginas[] = [];
  let temGuia = false;
  for (const [i, linhas] of paginas.entries()) {
    if (pareceGuia(linhas.join("\n"))) {
      temGuia = true;
      out.guias.push(...lerGuias(linhas, origem));
      continue;
    }
    // Página de holerite (rótulo de líquido com a pessoa acima) vale por ela; senão, relação de líquidos.
    const h = lerHolerites(linhas, pessoas, origem);
    const l = h.liquidos.length || h.naoCasadas.length ? h : lerLiquidos(linhas, pessoas, origem);
    // Holerite por pessoa: a página vai para quem é o único recibo nela (LGPD: página com dois recibos não é separada).
    if (l === h && h.liquidos.length + h.naoCasadas.length === 1 && h.liquidos.length === 1) {
      const quem = h.liquidos[0].employee_id;
      const ja = holerites.find((x) => x.employee_id === quem);
      if (ja) ja.pages.push(i + 1); else holerites.push({ employee_id: quem, pages: [i + 1] });
    } else if (l === h && h.liquidos.length + h.naoCasadas.length > 1) {
      out.duvidas.push(`${origem}, página ${i + 1}: mais de um recibo na página — o holerite dessas pessoas não é separado`);
    }
    for (const x of l.liquidos) if (!out.liquidos.some((y) => y.employee_id === x.employee_id)) out.liquidos.push(x);
    // Página sem ninguém do cadastro (resumo, totais por rubrica) não é lista de pessoas: só vale o que tem CPF.
    out.naoCasadas.push(...(l.liquidos.length || l === h ? l.naoCasadas : l.naoCasadas.filter((n) => CPF.test(n))));
    out.duvidas.push(...l.duvidas);
  }
  return { ...out, temGuia, temLiquidos: out.liquidos.length > 0, holerites };
}
