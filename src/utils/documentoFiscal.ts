/** CNPJ ou CPF com a máscara; outro valor volta como veio. */
export function documentoComMascara(valor?: string): string {
  // CNPJ alfanumérico (IN RFB 2.229/2024): letras nas 12 primeiras posições.
  const d = (valor ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (/^[0-9A-Z]{12}\d{2}$/.test(d)) return d.replace(/^(.{2})(.{3})(.{3})(.{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (/^\d{11}$/.test(d)) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return valor ?? "";
}

/** Chave de acesso em grupos de 4, como no DANFE. */
export function chaveEmGrupos(chave?: string): string {
  return (chave ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/(.{4})(?=.)/g, "$1 ");
}
