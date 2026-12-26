// Formatação e conferências da VSUP0500 (cadastro de fornecedor), sem rede.
const {
  mascararDocumento, validarPix, rotuloSituacaoDocumento, abaDaPendencia, somenteDigitos, validarTitular,
} = await import('../src/components/screens/suprimento/fornecedor/formato.ts');

const falhar = (m) => { throw new Error(m); };
const igual = (obtido, quer, caso) => { if (obtido !== quer) falhar(`${caso}: ${JSON.stringify(obtido)} ≠ ${JSON.stringify(quer)}`); };

igual(mascararDocumento('52454668000102', 'CNPJ'), '52.454.668/0001-02', 'CNPJ mascarado');
igual(mascararDocumento('52.454.668/0001-02', 'CNPJ'), '52.454.668/0001-02', 'CNPJ já mascarado fica igual');
igual(mascararDocumento('5245466', 'CNPJ'), '52.454.66', 'CNPJ parcial enquanto digita');
igual(mascararDocumento('11144477735', 'CPF'), '111.444.777-35', 'CPF mascarado');
igual(mascararDocumento('AB-123', 'ESTRANGEIRO'), 'AB-123', 'estrangeiro não é mascarado');
igual(somenteDigitos('52.454.668/0001-02'), '52454668000102', 'só dígitos');

igual(validarPix('EMAIL', 'a@b.com'), null, 'e-mail válido');
if (!validarPix('EMAIL', 'ab.com')) falhar('e-mail sem @ aceito');
igual(validarPix('CNPJ', '52454668000102'), null, 'CNPJ válido');
if (!validarPix('CNPJ', '52454668000103')) falhar('CNPJ com dígito errado aceito');
igual(validarPix('CPF', '111.444.777-35'), null, 'CPF mascarado válido');
igual(validarPix('TELEFONE', '+5554999998888'), null, 'telefone +55');
if (!validarPix('TELEFONE', '54999998888')) falhar('telefone sem +55 aceito');
igual(validarPix('ALEATORIA', '123e4567-e89b-12d3-a456-426614174000'), null, 'chave aleatória');
if (!validarPix('ALEATORIA', 'qualquer')) falhar('chave aleatória inválida aceita');
if (!validarPix('EMAIL', '  ')) falhar('chave vazia aceita');

igual(rotuloSituacaoDocumento('A_VENCER'), 'Vence em breve', 'a vencer');
igual(rotuloSituacaoDocumento('VENCIDO'), 'Vencido', 'vencido');
igual(rotuloSituacaoDocumento('VIGENTE'), 'Vigente', 'vigente');
igual(rotuloSituacaoDocumento('SEM_VALIDADE'), 'Sem validade', 'sem validade');

igual(abaDaPendencia('SEM_CONTA_PAGAMENTO'), 'financeiro', 'conta de pagamento');
igual(abaDaPendencia('SEM_ENDERECO'), 'enderecos', 'endereço');
igual(abaDaPendencia('SEM_EMAIL'), 'contatos', 'e-mail');
igual(abaDaPendencia('IE_OBRIGATORIA'), 'fiscal', 'IE');
igual(abaDaPendencia('RECEITA_IRREGULAR'), 'fiscal', 'Receita irregular');
igual(abaDaPendencia('RECEITA_NAO_CONSULTADA'), 'fiscal', 'Receita não consultada');
igual(abaDaPendencia('DOCUMENTO_VENCIDO'), 'documentos', 'documento vencido');
igual(abaDaPendencia('DOCUMENTO_A_VENCER'), 'documentos', 'documento a vencer');
igual(abaDaPendencia('DESCONHECIDA'), 'dados', 'pendência nova cai em Dados');
igual(validarTitular('', ''), null, 'sem titular: a conta é do próprio fornecedor');
igual(validarTitular('Factoring X', '11.444.777/0001-61'), null, 'titular com CNPJ válido');
igual(validarTitular('João', '529.982.247-25'), null, 'titular com CPF válido');
igual(validarTitular('Factoring X', ''), 'Informe o nome e o CPF/CNPJ do titular da conta, ou deixe os dois em branco.', 'titular sem documento');
igual(validarTitular('', '11444777000161'), 'Informe o nome e o CPF/CNPJ do titular da conta, ou deixe os dois em branco.', 'documento sem nome');
igual(validarTitular('Factoring X', '11.444.777/0001-62'), 'O CPF/CNPJ do titular da conta não é válido.', 'titular com dígito errado');
console.log('formato do fornecedor: ok');
