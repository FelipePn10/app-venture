import fs from 'node:fs';
import path from 'node:path';

// Validações da rodada de suprimentos/compras. Rode com: npm run test:suprimentos
const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const checks = [];
const check = (name, condition) => {
  if (!condition) throw new Error(`Falhou: ${name}`);
  checks.push(name);
  console.log(`✓ ${name}`);
};

const vpct = read('src/components/screens/suprimento/Vpct0100Page.tsx');
const routineCatalog = read('src/components/screens/operationalRoutines.ts');
const routinePage = read('src/components/screens/OperationalRoutinePage.tsx');
const enumLabels = read('src/utils/enumLabels.ts');

check('VPCT0100 "avaliar" mostra resultado legível (não JSON cru)', !/JSON\.stringify\(evResult/.test(vpct) && /Resultado da avaliação/.test(vpct));
check('VPCT0100 fornecedor usa modal', /loader=\{loadSuppliers\}/.test(vpct));
{
  // VSUP0630 duplicava a VPCT0100 como rotina genérica (com applies_to RECEIPT,
  // valor que o backend não reconhece). Tela desativada sai de vez: só a VPCT0100.
  const rotinas = fs.readFileSync(path.join(process.cwd(), 'src/components/screens/operationalRoutines.ts'), 'utf8');
  const host = fs.readFileSync(path.join(process.cwd(), 'src/components/screens/ScreenHostPage.tsx'), 'utf8');
  const catalogo = fs.readFileSync(path.join(process.cwd(), 'src/types/erpScreen.ts'), 'utf8');
  check('VSUP0630 removida (só a VPCT0100 existe)', !/VSUP0630/.test(rotinas) && !/VSUP0630/.test(host) && !/"VSUP0630"/.test(catalogo));
}
check('VTER0100 usa freight_type FIXED/PERCENT (não CIF)', !/freight_type":"CIF"/.test(routineCatalog));
check('rotina oferece opções PT-BR para freight_type/scope/domain', /freight_type: \["FIXED", "PERCENT"\]/.test(routinePage) && /scope: \["GLOBAL"/.test(routinePage) && /domain: \["PURCHASE_TABLE"/.test(routinePage));
check('enumLabel traduz enums de compras (GLOBAL, PO_CONFIRMATION, etc.)', /GLOBAL: 'Global'/.test(enumLabels) && /PO_CONFIRMATION: 'Confirmação de pedido'/.test(enumLabels) && /RECEIVING_NOTICE/.test(enumLabels));

// ── Situação do fornecedor sobrevive à edição ──────────────────────────────
//
// O `PUT /api/suppliers` grava `is_active` direto do corpo. Como a tela não lia
// nem enviava o campo, toda edição devolvia o fornecedor como inativo e ele
// sumia da listagem, que mostra só os ativos. A correção é dos dois lados: o
// backend passou a tratar o campo como opcional (nil = manter) e a tela passou
// a carregar, exibir e enviar a situação.
const vsup0500 = read('src/components/screens/suprimento/Vsup0500Page.tsx');
const abaDados = read('src/components/screens/suprimento/fornecedor/AbaDados.tsx');
const abaContatos = read('src/components/screens/suprimento/fornecedor/AbaContatos.tsx');
check('VSUP0500 lê a situação ao abrir o fornecedor',
  /is_active: o\.is_active !== false && o\.IsActive !== false/.test(vsup0500));
check('VSUP0500 envia a situação ao atualizar',
  /const dto: SupplierDTO = \{ \.\.\.form, is_active: form\.is_active !== false/.test(vsup0500) && /updateSupplier\(dto\)/.test(vsup0500));
check('VSUP0500 mostra a situação como caixa "Ativo"',
  /checked=\{form\.is_active !== false\}[\s\S]{0,160}Ativo/.test(abaDados));
check('cadastro novo de fornecedor nasce ativo', /is_active: true,/.test(vsup0500));

// O cargo do contato vai em `position`; enviado como `role`, era descartado.
check('VSUP0500 envia o cargo do contato como position',
  /position: c\.position \|\| undefined/.test(abaContatos));
check('VSUP0500 classifica o contato por tipo',
  /contact_type_id: c\.contact_type_id/.test(abaContatos));

// O servidor devolve o ID do tipo; o formulário e a gravação usam o CÓDIGO
// (o catálogo é por empresa, código ≠ id). Ler o id como código trocava o tipo
// a cada "Salvar". Transportadora e região iam de volta vazias e eram apagadas.
check('VSUP0500 traduz o id do tipo de fornecedor para o código',
  /types\.find\(\(t\) => t\.id === tipoId\)\?\.code/.test(vsup0500) && !/supplier_type_code: parseNum\(o, "supplier_type_id"/.test(vsup0500));
check('VSUP0500 lê e devolve transportadora e região',
  /carrier_id: parseNum\(o, "carrier_id"/.test(vsup0500) && /region_id: parseNum\(o, "region_id"/.test(vsup0500));
// A abrangência "Novos pedidos" só vale quando o pedido conferir o bloqueio.
check('VSUP0500 não oferece abrangência que nada confere',
  !/valor: "PEDIDO"/.test(read('src/components/screens/suprimento/fornecedor/formato.ts')));

// contas_pagar.fornecedor_id e contas_receber.cliente_id guardam o CÓDIGO: o
// mapa de nomes do aging (VFIN0500 R09/R10) é por código, não por id — por id,
// mostrava o nome de outro cadastro quando um código coincidia com outro id.
check('nomes do aging são buscados pelo código do fornecedor/cliente',
  /const codigo = parseNum\(o, 'code', 'codigo'\)/.test(read('src/services/lookupNames.ts')) && !/parseNum\(o, 'id', 'code'/.test(read('src/services/lookupNames.ts')));

// Fornecedor escolhido pela busca (nome, CNPJ, inativo marcado), não digitado às cegas.
check('CAPA de fornecedor (VINS0500) escolhe o fornecedor pela busca',
  /loader=\{loadSuppliers\} entityLabel="fornecedor"/.test(read('src/components/screens/inspecao/Vins0500Page.tsx')));
check('processo de importação (VIMP0200) escolhe o fornecedor pela busca',
  /loader=\{loadSuppliers\} entityLabel="fornecedor"/.test(read('src/components/screens/importacao/Vimp0200Page.tsx')));

// CNPJ consultado no "Novo": a situação na Receita é gravada junto com o cadastro,
// senão o fornecedor nascia com a pendência "CNPJ não conferido na Receita".
check('VSUP0500 grava a consulta à Receita feita no cadastro novo',
  /await atualizarDaReceita\(created\.code\)\.catch\(/.test(vsup0500));

// supplier_contacts.contact_type_id aponta para o ID do tipo de contato.
check('VSUP0500 grava e mostra o tipo de contato pelo id',
  /<option key=\{t\.id\} value=\{String\(t\.id\)\}>/.test(abaContatos) && /contactTypes\.find\(\(t\) => t\.id === tipo\)/.test(abaContatos));

// O bairro vai em `neighborhood`; enviado como `district`, era descartado.
check('VSUP0500 envia o bairro como neighborhood',
  /neighborhood: ""/.test(read('src/components/screens/suprimento/fornecedor/AbaEnderecos.tsx')));

console.log(`\n${checks.length}/${checks.length} validações de suprimentos aprovadas.`);
