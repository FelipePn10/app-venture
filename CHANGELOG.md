# Changelog

## Unreleased

## [v1.19.40] — 2026-12-26

## Novidades
- **Cadastro de fornecedor (VSUP0500)**: tela em abas, com CNPJ conferido na Receita, documentos com validade, bloqueio por compras, recebimento ou pagamento, pendências e histórico de alterações.
- **Contas bancárias e PIX do fornecedor**: conta nova ou alterada só vale depois de confirmada por outra pessoa do financeiro.
- **Solicitação, cotação e pedido de compra**: cada quantidade é comprada uma vez só, e o pedido cancelado devolve o saldo à solicitação.
- **Contrato de fornecimento (VCON0200)**: saldo por item, pedido ou título gerado no dia útil combinado, renovação e reajuste pelo índice.
- **Conferência da chegada (VAVR0200)**: fila do recebimento, conferência com fotos e laudo, divergências registradas sozinhas e reclamação ao fornecedor em PDF.
- **Reclamações ao fornecedor (VATC0320)**, **Lotes de inspeção (VINS0300)** e **Metrologia (VINS0600)** ligados à chegada do material.
- **Avaliação de fornecedores (VAVF0300)**: IQF por recebimento, com classe A, B, C ou D que vale na aprovação do pedido.
- **Contas a pagar (VFIN0200)**: regra opcional para que outra pessoa aprove o título lançado à mão.

## [v1.19.38] — 2026-12-22

## Novidades
- **Reforma Tributária 2027**: o sistema está pronto para o IBS e a CBS. Até 28/02/2027 as notas seguem com PIS/COFINS e mostram o IBS/CBS só como informação. A partir de 01/03/2027 o IBS/CBS é cobrado e o PIS/COFINS sai da nota.
- **Prontidão para a reforma (VFIS0670)**: mostra o que falta na empresa, como contas contábeis, classificação dos CFOPs e alíquotas do ano.
- **Nota de crédito e nota de débito (VFIS0200)**: ajustam o valor de uma nota já emitida, abatendo do título e entrando na apuração.
- **Simples Nacional**: as notas do Simples levam o grupo próprio do IBS/CBS, e é possível optar pelo regime regular.
- **Venda ao governo e crédito presumido de resíduos**: tratados na nota e na apuração.
- **Prévia da NF-e**: mostra o IBS/CBS de cada item e avisa quando uma remessa, transferência ou bonificação ainda não tem a classificação cadastrada.

## Correções
- **Entrada de nota**: a entrada manual e por XML trazem o IBS/CBS no total, no crédito e na duplicata. O custo do estoque não inclui o imposto recuperável.
- **Apuração**: é refeita depois de nota de crédito, entrada ou cancelamento, sem somar o crédito duas vezes.

## [v1.19.37] — 2026-12-22

## Correções
- **Aprovações e desligamento**: só o administrador passa alçadas, aprovações pendentes e subordinados de outra pessoa, ou indica o substituto dela. O valor da alçada aceita vírgula (10.000,00).
- **Funcionários e LGPD**: o relatório do titular traz só os dados da pessoa. A anonimização e a exclusão de ausência encerram a delegação ligada a elas. O desligamento pede confirmação, avisando quando a data é futura.
- **Ponto e Banco de Horas**: as regras do banco gravam sem redigitar o mês de início. O turno da noite que vira o mês fica no dia em que começou. O arquivo do relógio sem verificação (REP-A) é aceito. Café curto antes do almoço não acusa intervalo menor que 1 h.
- **Folha do Mês**: valores sem ponto de milhar (1234,56) são lidos inteiros. Os PDFs não são baixados duas vezes no mesmo clique.
- **Pagamento ao banco**: a baixa usa o valor pago pelo banco, com juros e multa. A chave PIX aleatória vai em minúsculas.
- **Beneficiamento com várias remessas**: todas as remessas precisam ser do mesmo pedido e devolver alguma quantidade. A remessa com nota em aberto não entra em outra.
- **Plano de Contas**: editar a conta sem mexer no pai mantém o pai. Trocar o pai para uma conta de baixo é recusado.
- **Nota fiscal**: o pedido do cliente não é dado como citado só porque o número aparece numa lei (ART. 402). Notas de mesmo número e série diferente são citadas as duas.
- **Inspeção por amostragem**: o filtro por item aceita código com letras.
- **Expedição**: romaneio expedido não volta a cancelado.
- **Ajuda**: incluídas a Folha do Mês e o Ponto e Banco de Horas.

## [v1.19.36] — 2026-12-16

## Correções
- **Plano de Contas Gerencial**: a conta pai pode ser trocada mesmo em conta já usada. Só são aceitos pais ativos e do mesmo tipo, que não recebem lançamento. A conta nova sugere pai, tipo e natureza pelo código (4.1.07 → 4.1). O grupo cadastrado com o tipo errado pode ser corrigido quando todas as filhas já são do tipo certo.
- **Beneficiamento**: o material de várias notas do mesmo cliente volta numa nota só, com o serviço cobrado uma vez e todas as notas de origem citadas. A remessa que já está na nota de outra não pode ser faturada de novo enquanto essa nota não for autorizada ou descartada.
- **Nota fiscal**: os dados adicionais trazem o número da nota de origem e o pedido de compra do cliente, também na nota de beneficiamento sem serviço. A prévia em PDF mostra a nota de origem pelo número.

## [v1.19.35] — 2026-12-15

## Novidades
- **Cadastro de Funcionário**: ficha em abas (dados gerais, acesso e funções, habilitações e treinamentos, EPI e ferramentas, dados pessoais, ausências e ASO, histórico, desligamento e LGPD), com foto, papéis nas telas, crachá e PIN.
- **Férias**: controle do período aquisitivo (direito pelas faltas, até 3 partes, prazo para gozar e aviso de dobra) e alerta de férias a vencer.
- **Aprovações**: delegação para um substituto no período (ex.: férias); ele aprova em nome do titular e o histórico mostra os dois.
- **Folha do Mês**: lança no contas a pagar o resumo do contador lido dos PDFs e da remessa, com holerite por pessoa, encargos e provisão de férias e 13º.
- **Ponto e Banco de Horas**: importação do arquivo do relógio, jornadas, tratamento das marcações, banco com validade e arquivo para o contador.
- **Chão de fábrica**: habilitação exigida por operação e máquina, PIN, ajudantes e custo real de mão de obra por pessoa; equipe do posto na capacidade da fábrica.
- **Desligamento assistido**: passagem das pendências a outro responsável e bloqueio do login.
- **Segurança do trabalho**: entrega de EPI com baixa no estoque e assinatura pelo PIN (ficha NR-6), ferramentas em posse, treinamentos e exigências do setor.
- **Responsáveis nas telas**: comprador, planejador, inspetor, técnico, motorista, conferente e responsável da OF escolhidos entre os funcionários.

## Correções
- **Inspeção e qualidade**: cancelar lote, cancelar CAPA, baixar instrumento e cancelar certificado pedem confirmação; a CAPA não limpa o formulário quando a gravação falha.
- **Planejamento**: um segundo clique enquanto a ação roda não a executa de novo.
- **Nota fiscal**: a prévia mostra o IBS/CBS das notas de 2027.

## [v1.19.34] — 2026-12-10

## Novidades
- **Reforma Tributária (2027)**: notas emitidas a partir de 01/01/2027 saem sem PIS/COFINS, com IPI zero (exceto NCM da Zona Franca) e com CBS de 10,4% e IBS de 0,05% + 0,05% somados ao total; notas de 2026 continuam iguais.
- **Reforma Tributária (IBS/CBS)**: escolha do preço de venda a partir de 2027 — IBS/CBS por fora ou já embutido no preço.
- **Configuração Fiscal**: padrão da NFS-e (Nacional ou da prefeitura).
- **NFS-e**: campos da NFS-e Nacional (código de tributação nacional, NBS, classificação do IBS/CBS, consumidor final) e coluna IBS/CBS na lista.
- **Tabelas Tributárias**: marcação do NCM que mantém o IPI na Zona Franca de Manaus.

## [v1.19.33] — 2026-12-10

## Correções
- **Login da Líder Aço**: os e-mails @lideracoms.com.br entram no servidor da Líder Aço, com a opção de escolher o ambiente de Treino; antes caíam no servidor de outra empresa e davam "E-mail ou senha incorretos".

## [v1.19.32] — 2026-12-09

## Correções
- **NFS-e**: nota em processamento mostra "Em processamento" e o botão **Consultar retorno**; o formulário novo sai com a data de hoje; vencimento antes da emissão não trava mais a tela.
- **Ordem de Serviço**: custos e preços com vírgula (ex.: 1.234,56) gravam certo; o horário do agendamento aparece e é gravado na hora local.
- **Expedição**: ao abrir outro romaneio, o transporte e a NF-e mostrados são os dele (antes podiam ficar os do anterior e ser gravados por cima); cancelar o romaneio pede confirmação; transporte não se altera em romaneio despachado ou cancelado.
- **Faturamento da carga**: "Abrir DANFE" funciona com a nota recém-criada, sem escolher de novo.
- **Documentos controlados**: fechar a tela interrompe o envio de arquivos; descartar o rascunho pede confirmação; o campo de arquivos esvazia ao trocar de documento; botões não executam duas vezes no duplo clique.
- **Visualizador de arquivos**: abrir vários desenhos 3D, PDF e DXF seguidos não esgota mais a memória e o vídeo (tela preta); trocar de PDF não mostra o erro do anterior.
- **Rotinas**: se uma tela não carregar (ex.: queda de rede), aparece um aviso com "Recarregar a janela" em vez da janela em branco.
- **Entrada de nota fiscal**: o CFOP da nota só aparece quando é o de saída do fornecedor; a coluna do CFOP de entrada não quebra mais o rótulo.
- **Beneficiamento**: a "Nota sem serviço" de uma remessa não interfere na proposta de outra.

## [v1.19.31] — 2026-12-09

## Correções
- **Entrada de nota fiscal**: a tela mostra o CFOP da nota (o do fornecedor, ex.: 5101) e o CFOP de entrada (ex.: 1101) lado a lado, para conferir com o DANFE. A entrada continua escriturada com o CFOP de entrada, como exige a lei.

## [v1.19.30] — 2026-12-08

## Correções
- **Acesso pelo navegador e tablet** (ex.: o posto de apontamento no chão de fábrica): o app aberto fora do instalador era recusado com "Atualização necessária" em tudo, inclusive no login. Agora ele se identifica pela própria versão.
- **Login**: uma senha errada contava como quatro tentativas e, com vários colegas atrás do mesmo endereço de internet, esgotava o limite de login de todos. Agora é uma tentativa só, com a mensagem "E-mail ou senha incorretos".
- **Beneficiamento**: marcar e desmarcar **Nota sem serviço** deixava as linhas como sobra (5903); agora voltam a processado (5902).
- **Pedido de Venda**: se o pedido passou do limite de crédito com a condição nova e a liberação não chegou a ser pedida, escolher a mesma condição de novo pede a liberação.
- **Pedido de Venda**: se a troca da condição de pagamento der erro, o pedido é recarregado e mostra a condição e a situação que ficaram gravadas.
- **Rotinas em janela própria**: carregam o perfil de acesso do usuário — os botões restritos (ex.: aprovação da qualidade) aparecem bloqueados para quem não pode, e rotina fora do perfil não abre pela rota direta. As permissões são limpas ao sair.
- **Financiamentos**: número do contrato limitado a 50 caracteres (o título da parcela leva "nº/total"); a busca também encontra pelo nome do fornecedor cadastrado; a lista não fica mais com "carregando" solto depois de gravar ou encerrar.
- **Versão Demo** do desktop: instalação à parte da de produção (não mistura login e empresa) e sem atualização automática pelo canal de produção.
- Segurança: o desktop de produção não fala mais com endereços locais; documentos (DANFE, XML) só abrem de endereço https; um aviso do cadastro do item com "%" não quebra mais a resposta.

## [v1.19.29] — 2026-12-07

## Melhorias
- **Beneficiamento**: a nota de devolução ao cliente passa a citar a **nota fiscal de entrada** nos dados adicionais, pelo número, no mesmo texto que a Usimac já usava (ex.: "RETORNO REF NF 17242").
- **Prévia do DANFE**: a nota referenciada aparece como "NF-e 17242, série 2", e não mais como a chave de acesso de 44 dígitos.
- **Pedido de Venda**: a **condição de pagamento** pode ser trocada no pedido já gravado, até ele ser faturado. A troca fica no histórico do pedido; se o pedido já estava confirmado, o crédito do cliente é conferido de novo com a condição nova.
- **Beneficiamento**: para **cobrar o serviço**, a remessa precisa ter o pedido de beneficiamento vinculado (botão **Vincular pedido**) — é dele que vem a condição de pagamento da nota. Sem pedido, só dá para emitir a nota **sem serviço** (sobra e sucata).

## Correções
- **Prévia da NF-e**: o aviso de nota sem condição de pagamento indicava o Cadastro de Cliente, que não tem mais esse campo. Agora indica o Pedido de Venda e, na nota de beneficiamento sem pedido, o botão Vincular pedido da tela de Beneficiamento.

## [v1.19.28] — 2026-12-07

## Correções
- **Notas de beneficiamento em São Paulo** eram rejeitadas pela SEFAZ por falta do **código de benefício fiscal (cBenef)** no material que volta ao cliente. Agora, em SP, a nota sai com o código **SP054020** (art. 402 do RICMS/SP) quando a Configuração Fiscal não informa outro. Vale também para a remessa para industrialização.
- Em São Paulo, a prévia da NF-e passa a avisar **antes de transmitir** quando falta o cBenef, em vez de a nota ser rejeitada pela SEFAZ.
- **Configuração Fiscal** (VFIS0100): os campos de cBenef explicam o código usado em São Paulo quando ficam vazios.

## [v1.19.27] — 2026-12-07

## Novidades
- **Beneficiamento — nota só de sobra e sucata, sem cobrar serviço** (VBEN0100): na aba Faturamento, marque **Nota sem serviço** para devolver ao cliente apenas a sobra ou a sucata (CFOP 5903). A nota sai sem cobrança: não gera duplicata nem conta a receber e não mexe no pedido de beneficiamento. O material processado continua voltando na nota com o serviço.
- **Configuração Fiscal** (VFIS0100): novo campo **Texto legal da nota de retorno sem serviço**. Em São Paulo, vazio usa o art. 402 do RICMS/SP; nas demais UFs é obrigatório para emitir essa nota.

## Correções
- Devolver **sucata** na nota de beneficiamento deixava a nota em rascunho sem baixar o saldo do cliente. Agora a nota é gerada e o saldo baixado normalmente.
- Gerar de novo o faturamento com quantidades diferentes enquanto há uma nota em rascunho agora avisa para transmitir ou descartar o rascunho, em vez de reaproveitar a nota antiga com outro conteúdo.
- A prévia da nota que não cobra nada mostra **sem cobrança** em vez de "à vista".

## [v1.19.26] — 2026-12-03

## Novidades
- Nova tela **Financiamentos e Empréstimos** (VFIN0220): lance o contrato uma vez e todas as parcelas (até 600) entram no Contas a Pagar, vencendo todo mês no mesmo dia. Aceita parcela fixa do contrato, Tabela Price, SAC ou sem juros, mostra o cronograma antes de gravar e separa principal e juros de cada parcela no plano de contas.

## Correções
- No **lançamento manual da NF-e de entrada**, o ICMS passou a respeitar a **base de cálculo reduzida** da nota: informe a base e o ICMS fecha com o da nota. As colunas agora se chamam **Valor ICMS** e **Valor IPI**, e a tela avisa quando o valor digitado parece ser a alíquota.
- O lançamento manual aceita as **duplicatas exatamente como estão na nota**, com o vencimento e o valor de cada uma.
- Na conferência da nota de entrada, o **CFOP impresso na nota (ex.: 5101)** é aceito e convertido para o CFOP de entrada (1101), em vez de dar erro.
- O **CFOP de entrada corrigido à mão** na conferência deixou de voltar ao automático quando a nota era gravada de novo ou quando uma unidade era resolvida.
- Ao encerrar um contrato ou cancelar um título a pagar, título com **adiantamento abatido** não é mais cancelado.
- **MRP**: o **estoque de segurança** do cadastro do item passou a gerar sugestão (antes era ignorado), inclusive para item que nunca teve entrada no estoque e em plano sem outra demanda. Saldo acima da segurança não gera compra.
- **MRP mínimo-máximo** usa o **Estoque mínimo** da aba Estoque do item. Mínimo-máximo e ponto de pedido respeitam lote mínimo e múltiplo, sugerem **produção** para item fabricado e consideram o pedido de compra em aberto.
- Item que **não aceita quantidade fracionada** recebe sugestão inteira no MRP (antes podia sugerir 0,042 chapa).
- Se o MRP não conseguir ler o estoque, a estrutura ou as regras, o cálculo termina com **erro** em vez de "Concluído" com sugestões erradas.
- Notas recebidas na SEFAZ: a tela avisa quando a Focus NF-e está em **homologação** (ambiente de testes). Nesse ambiente a SEFAZ não entrega as notas reais, por isso a lista ficava vazia sem explicação.

## [v1.19.25] — 2026-12-03

## Correções
- A **Estrutura de Produto** voltou a mostrar a descrição dos componentes e do item pai ao informar o código. Na versão anterior, itens cujo nome nunca tinha sido trocado apareciam sem descrição.

## [v1.19.23] — 2026-12-03

## Novidades
- Adicionamos **documentos com arquivos de verdade** no item, na etapa do roteiro e no plano de inspeção: desenhos, modelos 3D (STEP, IGES, STL), DXF, PDFs de instrução, fotos e vídeos, em documentos controlados por revisão (quem elabora não aprova, e a revisão aprovada não muda). Os arquivos abrem dentro do sistema, sem programa externo, e o envio de arquivos grandes continua de onde parou se a conexão cair.
- A **ordem de produção** passa a guardar, na liberação, a revisão vigente dos documentos do item, das etapas e da inspeção. Se sair uma revisão nova, a OF avisa e o PCP decide quando atualizar, informando o motivo. A etapa que exige leitura só começa depois que o operador confirma que leu, e a OF impressa sai com os documentos carimbados como cópia controlada.
- Nova tela **Espaço para Arquivos** (Cadastros): mostra em gráficos quanto a empresa usa, separado por situação e por tipo de documento, os arquivos que mais ocupam e permite ao administrador liberar espaço removendo arquivos de revisões antigas que nenhuma ordem de produção usa. A revisão continua no histórico do documento, com quem removeu, quando e por quê.

## Correções
- Ao trocar o nome de um item, a descrição passa a mudar também na estrutura de produto, no onde-se-usa, nas buscas e no romaneio. Para item já usado em pedidos, ordens ou notas, a troca pede um motivo, que fica no histórico do item.

## [v1.19.18] — 2026-11-25

## Novidades
- Adicionamos a busca por lupa no campo **Cód. Filho** do detalhe lateral da Estrutura de Produto, com filtros por tipo de item, pesquisa por código ou descrição e **seleção múltipla** para incluir vários componentes de uma só vez já preenchidos.
- Adicionamos setas de navegação entre níveis na Estrutura de Produto (**Subnível →** / **Nível →** na grade e no detalhe, além de **← Voltar nível**, **⇈ Item raiz** e atalho `Alt + ←`), facilitando abrir subconjuntos e voltar aos níveis anteriores com aviso caso existam edições não salvas.

## Correções
- Ajustamos a Estrutura de Produto para sinalizar todos os indicadores na grade, selecionar almoxarifados e centro de custo pela lupa, bloquear a perda percentual quando há fórmula de perda, preservar a quantidade base em itens com fórmula e pedir confirmação antes de excluir um componente salvo.

## [v1.19.17] — 2026-11-25

## Novidades
- Adicionamos o botão **XML da prévia** na prévia da NF-e: ele mostra o XML com o que seria enviado à SEFAZ, para conferir os impostos antes de transmitir, com **Copiar XML** e **Baixar XML**. Esse XML não tem validade fiscal até a nota ser autorizada.

## [v1.19.16] — 2026-11-25

## Novidades
- Adicionamos o botão **XML** nas notas fiscais emitidas (NF-e e NFS-e): ele mostra o XML da nota com a chave de acesso e o protocolo, para conferir o cálculo dos impostos e enviar a quem precisar, com **Copiar XML** e **Baixar XML**. Na nota cancelada, a aba **Cancelamento** traz também o XML do cancelamento.

## [v1.19.15] — 2026-11-23

## Melhorias
- Ordem de produção: na aba Resumo, o botão **Incluir observação** (ou **Alterar observação**) registra a instrução para o operador mesmo com a ordem em produção — ela sai na ordem impressa.

## Correções
- A prioridade da ordem de produção aparece em português (Alta, Normal, Baixa, Urgente), na tela e na ordem impressa.
- A ordem impressa traz, em cada etapa, a instrução do roteiro, as pausas e retomadas com o motivo e quem concluiu a etapa; as assinaturas saem com o nome e a data de quem emitiu, separou, executou e liberou a ordem na qualidade.

## [v1.19.14] — 2026-11-23

## Melhorias
- Na tela de NF-e de Saída, o botão **Descartar** tira de uso a nota em rascunho ou rejeitada que não vai ser transmitida — ela não vai à SEFAZ e o romaneio e o saldo do pedido ficam livres para uma nota nova. A nota descartada aparece como "Descartada", sem número.

## Correções
- A NF-e emitida pelo romaneio baixa o pedido na autorização e devolve tudo no cancelamento (atendido, situação do pedido e reserva); o mesmo pedido não é mais faturado duas vezes por dois romaneios.
- A remessa para o terceiro leva a peça que realmente sai (não o produto acabado da OF), com o valor certo em poder do terceiro; no Paraná, a NF-e de remessa já sai com o código de benefício fiscal.
- O romaneio mostra o número da NF-e autorizada (antes aparecia "NF-e 0").
- A promessa de entrega usa o mesmo prazo do MRP, inclusive a etapa no terceiro.

## [v1.19.13] — 2026-11-23

## Novidades
- **Portal do cliente:** gere na ficha do cliente (aba "Portal do cliente") um link pessoal com validade. Pelo link, que abre no celular ou no computador em cliente.venturerp.com, o seu cliente acompanha os pedidos (o que está acontecendo com cada um, itens, preços, entrega e parcelas), baixa a nota fiscal oficial em PDF (DANFE) e o XML, copia o PIX ou o boleto e pede de novo um pedido — que chega para você confirmar. Na tela de Pedido de Venda aparece o aviso "pedidos feitos pelo cliente no portal" com o filtro para vê-los, e o pedido ganha o selo "Portal". O cliente não vê pedido de outro cliente, orçamento nem rascunho do vendedor; o mesmo pedido não é pedido duas vezes enquanto aguarda; pedido recusado aparece como "Não confirmado".
- **Cobrança com boleto e PIX pelo Banco Inter:** emita a cobrança do título em Contas a Receber ("Cobrar") e avise o cliente por e-mail ou WhatsApp. Quando ele paga, o título baixa sozinho. Cancelar ou quitar o título à mão cancela também o boleto no banco. Em Contas Bancárias aparece o quadro "Integrações" com o que está ligado.
- **Expedição guiada:** na Expedição, a aba "Por pedido (guiado)" leva do pedido ao caminhão passo a passo: montar o romaneio, separar, conferir item a item, emitir a NF-e e despachar, com cotação de frete e rastreio da carga.
- **Apontamento no tablet (VPRO0950):** nova tela para o chão de fábrica. O operador lê a etiqueta da etapa, ajusta as peças boas e o refugo com botões grandes e aponta; a tela mostra o material que foi baixado do estoque.
- **Central de Pendências (VPEN0100):** o que o seu perfil tem para resolver hoje, com o atalho para a tela certa — inclusive os pedidos que os clientes fizeram pelo portal.
- **Painel de Implantação (VADM0800):** um placar do que falta cadastrar para a empresa rodar o ERP inteiro.
- **Indicadores Gerenciais (VIND0100):** OEE por máquina, giro do estoque, pontualidade de fornecedores e da promessa de entrega.
- **Modo simulação (VADM0900):** copie os dados de hoje da Tecnofer para o ambiente de treino com um clique. Para treinar, escolha "Tecnofer — Treino" no login; enquanto estiver no treino, uma faixa laranja "TREINO" fica na tela.

## Melhorias
- Prazo possível no pedido de venda: o sistema diz quando dá para entregar o saldo do pedido.
- Pedido de compra também por WhatsApp, além do e-mail.
- Assistente de conversão (aba da VSUP0110): calcula o peso da peça pelas medidas e sugere as conversões e o lote múltiplo.
- Custos: variação entre o custo-padrão e o real de cada OF (VCUS0100), margem por pedido (VCUS0200) e apuração de todos os itens de uma vez.
- Financeiro: retorno do banco (CNAB) baixa os títulos pagos (VFIN0610), fluxo de caixa com os pedidos ainda não faturados (VFIN0300) e DRE pelo plano de contas (VFIN0500).
- Serviços de terceiros: o que está com cada fornecedor (aba "Em poder de terceiros"), a nota de remessa para industrialização e o retorno registrado pela nota do terceiro.
- Promessa de entrega: simule pelo estoque antes de prometer (VDPR0100).
- Repetir pedido de venda com o preço de hoje.

## Correções
- O romaneio montado a partir do pedido volta a separar, inclusive quando a linha do pedido não tem depósito; a falta de estoque aponta a linha e a quantidade.
- O inventário compara com o saldo da hora da contagem e não deixa sobra errada.
- A baixa automática aparece nos consumos da OF, também na leitura do coletor.
- Cancelar a NF-e reabre o romaneio; a NF-e autorizada consome a reserva do romaneio.
- Material comprado não acusa mais "componente ainda não tem OF".
- Resíduo de conversão (0,000001 UN) não aparece mais no estoque nem distorce o custo médio.
- O fechamento mostra a produção do mês mesmo com a contabilização desligada.
- Datas do portal não aparecem mais um dia antes.

## [v1.19.12] — 2026-11-21

## Correções
- **Login da Truckparts com o e-mail @truckpartsir.com.br:** o e-mail da Truckparts já abre na Truckparts. O computador lembra a empresa escolhida para cada domínio de e-mail, então quem entra na Tecnofer com @tecnofer.com.br e na Truckparts com @truckpartsir.com.br não precisa trocar a empresa no seletor toda vez.

## [v1.19.11] — 2026-11-20

## Correções
- **Trocar de empresa no mesmo computador (Tecnofer ↔ Truckparts):** ao sair, as rotinas abertas fecham e as listas dos campos de busca recomeçam do zero, então a outra empresa não mostra mais cadastros da anterior. O plano escolhido (VPRO0200, VMRP0100), o almoxarifado e as ondas da VEST0150 e as preferências do SPED (VFIS0600) passam a ser guardados por empresa.

## [v1.19.10] — 2026-11-20

## Novidades
- **Tecnofer e Truckparts no mesmo login:** quem é da Tecnofer escolhe em **Entrar em: Tecnofer | Truckparts** e entra com o mesmo e-mail e a mesma senha. O sistema lembra a última empresa usada no computador. Para trocar de empresa, saia e entre escolhendo a outra.

## Correções
- **Trocar senha no login:** a troca vai para a empresa escolhida, não mais para a última usada no computador.

## [v1.19.9] — 2026-11-19

## Novidades
- **Ordem de Produção (VPRO0900) reorganizada:** abas **Resumo, Execução, Materiais e Custo**. A Execução mostra o roteiro em sequência, cada etapa com o material dela, as horas e as peças. A OF mostra para qual cliente, projeto e OF pai ela é, e a árvore agrupa as OFs por pedido.
- **Projetos (VPLA0120):** cadastro de projetos da obra ou do cliente. A OF herda cliente e projeto do pedido, da demanda ou da OF pai.
- **Cronômetro da etapa:** concluir ou pausar sem digitar grava o tempo corrido e as peças da OF. Etapa esquecida aberta por mais de 12 horas pede as horas trabalhadas.
- **Código de barras na própria etapa,** com **Imprimir etiqueta** e **Etiquetas das etapas** (uma por etapa a fazer).
- **Baixa automática do material:** o material da OF sai do estoque no apontamento, na proporção do que foi produzido.
- **Custo real sempre em dia:** atualiza sozinho também ao concluir uma etapa com horas e no apontamento pelo código de barras. OFs antigas que nunca tiveram custo recebem o custo sozinhas.

## Correções
- **Programação (VPRO0210):** uma OF que não cabe em um ano de máquina não trava mais a programação. Ela fica de fora, as outras são programadas, e o aviso diz a OF, a etapa e as horas pedidas.
- **OF manual:** a estrutura é copiada já na unidade de conversão atual. Linha sem conversão é apontada antes de criar a OF.
- **Pedido de venda:** não recusa mais com "já existe um registro" depois de pedidos importados.
- **Tabela de preço de compra:** linha gravada sem fornecedor vale como preço para qualquer fornecedor.
- **Planos (VMRP0100):** "Agrupar ordens do mesmo item no mesmo dia" pode ser marcado ao criar e ao alterar o plano.
- **Número da OF:** beneficiamento e programação mostram o mesmo número de OF das outras telas.

## [v1.19.8] — 2026-11-19

## Novidades
- **Cadeia de OFs (OF filha → OF pai):** a OF de um componente fabricado (bucha, tubo) nasce ligada ao pedido e à OF do produto que vai usá-lo. O que ela produz fica reservado para essa OF e não se mistura com outro pedido. As telas da OF mostram a OF pai, as OFs filhas e a reserva.
- **Ordem da fabricação:** as etapas seguem a ordem do roteiro, e a programação começa por baixo (o componente termina antes de o produto começar). Ao iniciar uma OF com componente ainda em fabricação, o sistema avisa ou bloqueia, conforme o parâmetro da empresa.
- **Preço de compra com descontos da tabela (VSUP0120):** descontos e acréscimos da tabela de preço de compra passam a valer no pedido digitado, no pedido gerado pela solicitação ou cotação e na aprovação das sugestões do MRP. O preço digitado pelo comprador continua como foi digitado.

## Correções
- **Faixa de quantidade da tabela de preço:** a quantidade mínima é comparada na unidade da tabela (5 chapas não pegam mais o preço da faixa de 10).
- **Fornecedor (VSUP0500):** tabela de preço de compra, tipo de nota padrão e tipo de fornecedor para comprar são escolhidos pela busca, não mais digitados como número. Ao gravar, a tela continua na mesma pasta e mostra o aviso de salvo.
- **Busca dos campos:** encontra pelo código que aparece na tela (transportadora, OF, tabela de preço).
- **Central de notificações (VNOT0100):** a configuração fiscal do e-mail é escolhida pela razão social da própria empresa.
- **Plano de corte (VCUT0100):** depósito escolhido pela busca de almoxarifados; os padrões da empresa aparecem ao abrir a tela.
- **Estrutura e MRP:** linha de estrutura numa unidade sem conversão é apontada na tela, e a conversão padrão recalcula as estruturas que a usam.

## [v1.19.7] — 2026-11-18

## Novidades
- **Fornecedor Preferencial por Item (VSUP0130) refeito:** cada fornecedor do item tem prazo de entrega, quantidade mínima, múltiplo de compra, cota da compra (%) e vigência; situação na lista (Vigente, Bloqueado, Vencido, Ainda não vigente); **Bloquear** e **Desbloquear** com motivo e histórico; código e descrição do fornecedor vêm da nota fiscal, somente leitura, com **Limpar**. A lista carrega ao escolher o item e avisa quando o item não tem fornecedor vigente.
- **Item sem fornecedor não é comprado:** sem fornecedor vigente na VSUP0130 o item não entra em pedido de compra nem em remessa ao terceiro. A solicitação (VSUP0300) continua livre e mostra **Sem fornecedor** na linha.
- **Sugestões do MRP (VPDC0200):** coluna **Fornecedor sugerido**, escolhido pelo planejamento (preferencial, ranking ou cota), já preenchido ao aprovar.

## Correções
- **Solicitação (VSUP0300):** o fornecedor na geração de pedidos é escolhido por busca, não por código digitado; a quantidade a atender não passa do saldo da linha.

## [v1.19.5] — 2026-11-17

## Novidades
- **Prévia da NF-e (VFIS0200):** botões **Imprimir** (a folha da prévia sozinha, em A4, com a tarja "sem valor fiscal") e **Exportar PDF** (a prévia no layout do DANFE, com os mesmos campos da tela, para guardar ou mandar para conferência).

## Correções
- **MRP com tempo no roteiro:** o planejamento recusava com "produtividade inválida" quando a produtividade da máquina (VMAQ0200) estava sem tempo, mesmo com o tempo cadastrado na etapa do roteiro — o tempo tinha de ser digitado duas vezes. Agora, com tempo no roteiro, basta a máquina cadastrada na produtividade; o tempo da produtividade só é pedido quando a etapa do roteiro não tem tempo. As mensagens dizem o código do item e o centro, por exemplo: "cadastre o RN-01001 na produtividade de uma máquina de cada centro do roteiro (o tempo vem do roteiro)".
- **VMAQ0200:** o tempo de produção pode ficar em branco quando o roteiro do item tem tempo no centro daquela máquina; a lista mostra "Tempo do roteiro".

## [v1.19.4] — 2026-11-17

## Novidades
- **Cadastro de Transportadora (VSUP0140) completo:** veículo com os dados do MDF-e (UF da placa, RENAVAM conferido, tara, rodado, carroceria e proprietário TAC com RNTRC) e motorista com CPF, categoria e validade da CNH; tabela de frete com **fator de cubagem** e **taxa de despacho**; marca **aceita produto perigoso**; a transportadora nunca usada pode ser **excluída**.
- **Cadastros de apoio na própria VSUP0140:** tipos de veículo (escolhido na frota, preenche rodado, carroceria, eixos e capacidade) e tipos de ocorrência (com *conta como falha* para a avaliação).
- **Pendências antes de vencer:** RNTRC, seguro e CNH aparecem 30 dias antes do vencimento, além de veículo sem UF ou tara (o MDF-e não sai).
- **Cotação comparativa de frete:** destino por UF, cidade ou CEP (a UF sai do CEP); a região da cidade vale só para ela; peso cobrado pelo maior entre real e cubado; prazo em dias úteis; quem tem RNTRC ou seguro vencido, carga acima da cobertura ou nenhum veículo que comporte aparece como *não pode levar* e não é indicada como mais barata ou mais rápida; produto perigoso tira quem não aceita.
- **Carga e romaneio (VEXP0100):** a placa é sugerida pela frota da transportadora e já traz o motorista e o documento.
- **Ocorrência de entrega** ligada ao romaneio (pelo número) e ao pedido de venda, conferidos.

## Correções
- **Segurança do cadastro:** transportadora em documento não é excluída; com romaneio, carga, pedido de compra ou aviso em aberto (ou cliente ativo que a usa como padrão) não é inativada; o fornecedor não é trocado depois de usada; veículo em carga aberta não sai da frota; fornecedor com transportadora ativa não é inativado; o cliente não grava transportadora inativa.
- **VSUP0500:** saíram os botões *Consultar SEFAZ* (falhava sempre) e *Padrões de compra*.
- Documentos antigos com transportadora inativada continuam mostrando o nome dela.

## [v1.19.1] — 2026-11-17

## Novidades
- **Revisão automática do crédito (a cada 3 meses, configurável):** o sistema refaz a análise de cada cliente com os pagamentos e as compras do período. Reduz o limite na hora quando o cliente atrasa ou piora (zera num bloqueio), aumenta o bom pagador com histórico até +50% por revisão (configurável), respeita a exceção aprovada por administrador enquanto o cliente não piora e renova a validade, para o pedido não travar por limite vencido. Cliente sem histórico de pagamento ou bloqueado não é mexido: o limite vence na data dele e uma pessoa revisa. Cada decisão aparece na trilha como *Revisão automática*, com o motivo.
- **Crédito sem depender de dado público:** em *Crédito → Faturamento declarado* registre a DRE, o balanço ou o IRPF que o cliente entregou. A capacidade do cliente novo passa a ser o maior entre o capital social (Receita) e o faturamento declarado — serve para pessoa física e para empresa sem capital informado ou com capital que não reflete o porte. Empresa recém-implantada informa o próprio faturamento mensal na *Política de crédito*.
- **VCLI0510 — Saneamento do cadastro de clientes:** lista o que faz a NF-e ser rejeitada, o pedido travar ou o crédito errar (documento e IE inválidos, sem endereço, SUFRAMA inválida ou vencida, CNPJ irregular sem bloqueio, limites vencidos ou nunca analisados) com como resolver.
- **Tipo de NF (VFIS0305):** agora dá para marcar *Exige SUFRAMA do cliente* — o faturamento já conferia a marca, mas ela não aparecia na tela.

## Correções
- **Impressões com perfil de acesso restrito:** pedido de venda, proposta, ficha do cliente, cotação de compra, nota de entrada, contas a pagar e a receber, plano de materiais, capacidade, programação, kardex, romaneio e custo de produção davam "esta operação ainda não pertence a nenhum módulo de permissão". Agora cada impressão segue a permissão do módulo da rotina.
- **Política de crédito:** dias e meses só aceitam número inteiro; *Faturamento declarado* aceita "2.400.000,50" e "2400000.50".
- **VCLI0510 — exportar** leva todas as pendências do filtro, não só a categoria aberta.
- **Notas especiais de ajuste (VFIS0560):** alterar a nota pela lista não apaga mais o código de ajuste nem a linha de apuração.
- **Campos sem efeito aposentados de vez:** as colunas que nenhum cálculo lia (VFIS0320, VFIS0300, VFIS0350, VFIS0360, Tipo de NF, Portador, Tipo de imposto e os itens da nota especial) saíram do banco; nas bases de produção nenhuma tinha valor preenchido, e o conteúdo foi arquivado.

## [v1.19.0] — 2026-11-17

## Novidades
- **Cadastro de cliente (VCLI0500):** passe o mouse sobre qualquer campo (ⓘ) para ver o que ele é, onde o sistema o usa e onde se cadastra. O **código do cliente é automático** (o próximo livre da sequência). Endereços e contatos já podem ser incluídos no cadastro novo e são gravados junto com o cliente.
- **Limite de crédito de cliente novo** sai de uma conta: o menor entre a capacidade do cliente (% do capital social) e o apetite da empresa (% do faturamento médio mensal dela, com piso). O novo percentual fica na *Política de crédito*.
- **Venda para a Zona Franca (SUFRAMA):** a inscrição válida do cliente vai na NF-e e, com a regra de ICMS/IPI marcada *Venda para a Zona Franca* (VFIS0320), a nota sai com ICMS isento e o valor desonerado abatido do total (motivo SUFRAMA), PIS/COFINS a alíquota zero, CFOP 6109/6110 e o cBenef do PR. A regra ganhou o código de enquadramento do IPI. A inscrição tem o dígito conferido; vencida, a prévia avisa. Tipo de NF que exige SUFRAMA não fatura sem ela.
- **Tipo de NF do pedido vale no faturamento** (pelo pedido e pela carga): o da linha, senão o padrão do pedido. Linhas de tipos diferentes saem em notas separadas, com aviso na prévia.

## Correções
- **Lei da Transparência na NF-e:** na venda a consumidor final, a nota agora leva o valor aproximado dos tributos (federais, estaduais e municipais), calculado pela tabela IBPT da VFIS0110 — antes a IBPT era importada e não chegava à nota.
- **Simulador de tributação (VFIS0325):** passa a considerar a SUFRAMA do cliente e mostra o ICMS desonerado da Zona Franca, como a nota.
- **Telas fiscais revisadas:** saíram a VFIS0220 (CT-e — o frete recebido fica na VFIS0210, aba *Fretes*), a VFIS0340 (Simples — a apuração é no PGDAS-D; o crédito do Simples fica na VFIS0100) e a VFIS0550 (ressarcimento de ST), além das abas *Ajuste de ICMS (5.2 a 5.7)* e *Motivos DAPI* da VFIS0510 e de *Idiomas/Atributos* da VFIS0350: gravavam dados que nada usava.
- **Notas especiais de ajuste (VFIS0560):** a nota agora pode ser **emitida** — só a emitida entra na apuração e vai ao SPED (E111); antes nenhuma saía do rascunho e nenhum ajuste chegava ao SPED. **Cancelar** tira a nota da apuração. Alterar a nota voltou a funcionar e grava período, data, código de ajuste e linha de apuração (antes eram descartados). A tela mostra só o que vale: código de ajuste, valor do ICMS e descrição; itens, CFOP e "gera resumo" saíram. O campo "Empresa" saiu: vale a empresa em que você está logado.
- **Menu fiscal organizado** em *Documentos fiscais*, *Regras de tributação*, *Tabelas e cadastros*, *Apuração e obrigações* e *Configuração*, com a descrição de cada tela dizendo para que ela serve e o que a separa das vizinhas. VFIS0320 passa a se chamar **Regras de ICMS/IPI**.
- **Campos sem efeito saíram das telas** (o valor já gravado é preservado): na VFIS0320, os que nenhum cálculo da venda usava (máscara, fornecedor, estabelecimento, tipo de NF de entrada, CST de entrada e de devolução, acréscimos e modalidades da ST, FCP-ST, campos de custo); na VFIS0300, utilização, indicador e tipo de utilização, DIFAL e doação; na VFIS0350, apuração; na VFIS0360, classificação e tipo de fornecedor.
- VFIS0100: abrir a tela sem logo cadastrado não registra mais erro.
- NF-e recebidas na SEFAZ (VFIS0210): com o token da Focus recusado, a tela agora pede para conferir o token na VFIS0100, em vez de "tente de novo em instantes".
- O **indicador de IE** é calculado pela inscrição estadual, como a NF-e faz (antes o campo da tela era ignorado).
- Pedido de venda (VVND0200): saiu o segundo campo "Portador", que não era usado; textos de condição de pagamento e tipo de NF não falam mais em "padrão do cliente".
- Cadastros de apoio → Portador mostra só o que tem efeito (os demais campos continuam gravados).

## [v1.18.2] — 2026-11-16

## Novidades
- **Cadastro de cliente (VCLI0500) refeito:** abas *Visão 360* (faturamento, títulos, pedidos e crédito num só lugar), *Crédito* e cadastros de apoio com inativar/reativar. Condição de pagamento, tabela de venda e tipo de NF saíram do cliente: pertencem ao pedido e ao item.
- **Limite de crédito calculado:** o sistema sugere o limite com nota de 0 a 1000 e classe de risco A–E, explicando cada fator (inclusive o grupo econômico pela raiz do CNPJ). Um valor diferente do sugerido exige justificativa e fica na trilha de auditoria com quem aprovou; acima da tolerância, só ADMIN. Limites manuais antigos vencem em 30 dias para revisão.
- **Pedido de compra do cliente:** cliente que exige nº do pedido de compra não tem o pedido confirmado sem ele, e o número vai na NF-e.
- **Preferência de nome do cliente:** escolha, na engrenagem do painel, se as listas mostram razão social ou nome fantasia.
- **Tipo de NF (VFIS0305)** ganhou tela própria no módulo Fiscal, só com os campos que o cálculo usa.
- **NF-e com transportadora e entrega:** a nota leva a transportadora (a preferencial do cliente por padrão), a modalidade de frete correta e o local de entrega quando ele difere do endereço do cliente. A prévia avisa IE com dígito errado e transportadora ou entrega incompletas.
- **Transportadora de verdade** em romaneio, carga, pedido de compra (com redespacho) e aviso de recebimento: os campos buscam no cadastro de transportadoras. Em branco, o romaneio herda a do cliente (ou do pedido de compra) e o aviso, a do pedido de compra.

## Correções
- Os campos de *Portador (cobrança)* das telas de venda deixaram de se chamar "Transportadora".
- Frete comercial do orçamento (FOB CONTRAT., RETIRA, CORTESIA…) não trava mais o faturamento do pedido convertido.
- Faturamento parcial e certificado de qualidade exigidos pelo cliente são conferidos ao faturar.
- O valor de cada linha no faturamento do pedido é arredondado ao centavo, e as buscas mostram no máximo 2 casas.
- Cliente inativo não recebe pedido novo, conversão de orçamento nem contrato de venda.

## [v1.18.1] — 2026-11-13

## Correções
- **Conciliação bancária por OFX (VFIN0620):** o extrato importado agora aparece na nova aba *Extrato e conciliação*, com os lançamentos pendentes e conciliados, os totais e o saldo da conta. Em cada lançamento pendente: **Conciliar…** com o pagamento ou recebimento de mesmo valor baixado na conta, **Lançar no caixa** o que não tem título (tarifa, IOF, aplicação, resgate) e **Desfazer**. O botão *Conciliar automaticamente* casa de novo depois de baixar os títulos.
- Extratos que repetem o código do lançamento (Caixa) não perdem mais lançamentos iguais do mesmo dia. Reimportar o mesmo arquivo recupera o que tinha faltado, sem duplicar o resto.
- A importação mostra quantos lançamentos aguardam conciliação e compara o saldo informado pelo banco com o do sistema.
- A conta do arquivo com o dígito junto (Caixa) não dá mais aviso falso de "conta diferente".
- O saldo da conta não é mais somado duas vezes quando o movimento é conciliado.

## [v1.18.0] — 2026-11-12

## Novidades
- **Linha do pedido confirmado (VVND0200):** cancele o saldo de uma linha ou altere a quantidade dela sem mexer no resto do pedido. A reserva de estoque acompanha: diminui, cresce ou é solta junto.
- **NFS-e gera o título a receber (VNFS0100):** com o cliente do cadastro, a nota autorizada lança o título pelo valor líquido, com o vencimento escolhido (vazio = emissão + 30 dias). A nota rejeitada pode ser autorizada de novo.
- **Inscrição municipal da empresa (VEMP0100)**, usada como prestador na NFS-e.
- **Exceções do MRP:** "Falta sem sugestão" para item que o cadastro deixa fora da geração de ordens e "Início já vencido" para a sugestão que já devia ter começado.

## Correções
- Pedido faturado não pode mais ser cancelado. A NF-e cancelada devolve a reserva ao pedido.
- Romaneio (VEXP0100): avisa quando a linha já foi baixada pela NF-e.
- Documentos impressos: o item cadastrado pelo PDM sai com a descrição, o kardex impresso fecha com o da tela, o CEP de entrega sai formatado e "Pagamento à vista" não sobrepõe mais o texto.
- O demonstrativo de títulos a receber (VFIN0210) e a programação de pagamentos (VFIN0200) seguem todos os filtros da carteira: situação, período por emissão, somente vencidos, nº do documento, faixa de valor, conta do plano e centro de custo.

## [v1.17.0] — 2026-11-12

## Novidades
- **Documentos impressos com cara própria:** cada rotina imprime o documento dela, completo e sem texto cortado — pedido de venda para o cliente (VVND0200), proposta comercial (VVND0300), espelho da nota de entrada com a conferência do pedido de compra (VFIS0210), demonstrativo de títulos a receber (VFIN0210) e programação de pagamentos com alçada (VFIN0200).
- **Planejamento e produção no papel:** plano de materiais com a árvore da estrutura (VMRP0100), mapa de carga dos centros (VPRO0200), programação da produção com Gantt por máquina (VPRO0210), custo da OF e da produção do período (VPRO0900 e VCUS0100) e kardex do item ou de todos os itens (VEST0100).
- **Compras:** solicitação de cotação para enviar a cada fornecedor e mapa comparativo para aprovação (VSUP0400); o pedido de compra (VPDC0200) ganhou novo layout.
- **Novos layouts também para** romaneio com canhoto de recebimento (VEXP0100), ficha cadastral do cliente com a posição comercial (VCLI0500), certificado de qualidade (VINS0700) e mapa de corte com uma página por chapa ou barra (VCUT0100).

## Melhorias
- A exportação de listas em PDF quebra o texto em vez de cortar e vira a página sozinha quando a tabela é larga.
- O botão de impressão mostra "Gerando PDF…" e explica o motivo quando o documento não pode ser gerado.

## [v1.16.0] — 2026-11-11

## Novidades
- **Menos telas, nenhuma função a menos:** o catálogo passa de 211 para 117 telas. Rotinas que eram telas soltas viraram abas ou botões da tela onde o trabalho acontece (ex.: reprogramação de entrega na aba Entrega do pedido, parâmetros do orçamento no botão Parâmetros, prontidão do item na aba Prontidão da VENT0200, tipos de máquina na aba Centros de trabalho da VMAQ0200, cadastros de apoio do cliente na VCLI0500).
- **Condição de pagamento única (VFIN0110):** a mesma condição vale para cliente, fornecedor, orçamento, pedido e nota, com parcelas em percentual, "prazo conta de" e simulação em dinheiro. As condições antigas são migradas automaticamente.
- **Centro de custo único (VCTB0102):** um cadastro só para o financeiro e a fábrica, com responsável, aprovador e conta contábil padrão.
- **Versões da estrutura (VENT0210 › Versões):** aprovar a versão de fabricação guarda uma foto da estrutura; "O que mudou" mostra o que entrou, saiu ou mudou desde a aprovação. Para o item que controla versão, a OF só é criada com a versão aprovada.
- **Plano de Contas Gerencial (VFIN0120)** com a conta contábil ligada; apuração de impostos no módulo Fiscal.

## Correções
- Ordens de serviço de terceiros (VTPS0100): a ordem concluída não aparece mais como vencida; histórico com nomes legíveis.
- Mensagens do sistema passam a apontar para as telas que existem.

## [v1.15.0] — 2026-11-10

## Novidades
- **Roteiro de Fabricação unificado (VENT0202):** uma tela só para roteiros do item, roteiros modelo e biblioteca de operações. A VENT0115 foi retirada (o atalho abre a VENT0202).
- **Roteiro modelo:** crie o roteiro uma vez e copie para vários itens, com etapas, centros, ferramentas, documentos e inspeção.
- **Alternativo por tamanho de lote:** cada roteiro alternativo pode valer para uma faixa de quantidade; a OP e o MRP escolhem pelo tamanho da ordem.
- **Tempo por medida do item:** etapa cobrada por peça, m², metro, perímetro ou atributo do item.
- **Componente por etapa:** cada componente da estrutura pode ser ligado à etapa em que entra; o MRP pede o material para quando a etapa começa.
- **Padrão × real:** compare o tempo do roteiro com o apontado nas OPs e veja o ajuste sugerido.
- **Ordem de produção impressa (VPRO0900 → Imprimir OP):** ficha em preto e branco no formato de chão de fábrica, com código de barras, roteiro com campos de apontamento, serviço externo com NF de remessa e retorno, lista de separação com conferência, ferramentas, liberação da qualidade e assinaturas.
- **Custo da OF por componente:** material, máquina e preparação, mão de obra, serviços de terceiros e indiretos, com o real e o padrão lado a lado. O administrador pode reapurar de uma vez as OFs já apuradas.

## Melhorias
- **Etapa em terceiro:** anda pela ordem de serviço — a remessa põe a etapa em andamento e o recebimento de todas as peças a conclui. Com parte das peças de volta, a etapa seguinte já pode começar.
- **MRP mais completo:** conta a OF aberta e o pedido de compra já lançado, e pede o material das OFs abertas que ainda não foi baixado.
- **Fila do comprador (VPDC0200):** a compra firmada no MRP aparece como "Firmada no MRP" até virar pedido, com o alerta do MRP ("não precisa mais", "pode adiar", "antecipar").
- **Carga de máquina (CRP) e sequenciamento (APS):** seguem as etapas que faltam de cada OF, na ordem do roteiro, esperando o prazo do terceiro.
- **VPRO0900 por perfil:** o operador abre a OF, executa etapas, aponta, consome e imprime; criar, iniciar, entregar, encerrar, cancelar e custo ficam com o PCP. Ler o código de barras da ordem impressa na busca abre a OF.
- **Concluir com material não baixado** pede confirmação: o custo ficaria sem esse material.
- **Exceções do MRP** dizem onde ajustar quando a origem é uma OF ou um pedido.

## Correções
- Cancelar a OF cancela junto a OS do terceiro e a inspeção abertas, e explica por que não pode quando já há apontamento, consumo ou peças com o terceiro.
- A barra de progresso da OF mostra só o que entrou no estoque; OF encerrada não mostra saldo a produzir.
- Custo de compra (VCUS0100) passou a gravar o valor informado.
- Situação "Concluída" da OS traduzida e "A receber dos terceiros" no lugar de "Em poder de terceiros".

## [v1.14.1] — 2026-11-09

## Melhorias
- **Beneficiamento com pasta própria:** as telas de beneficiamento (VBEN0100 Remessas e Retorno Fiscal, VBEN0200 Estoque de Terceiros e VBEN0300 Horas de Beneficiamento) saíram de Almoxarifado e ganharam a pasta **Beneficiamento** em Industrial & Produção. Os códigos, favoritos e permissões continuam os mesmos.

## [v1.14.0] — 2026-11-09

## Novidades
- **Unidades e Conversões (VSUP0110) refeita:** a tela reúne o catálogo de unidades da empresa, os sinônimos que chegam nas notas, as conversões padrão (1 KG = 1.000 G) e as conversões de cada item (1 CX = 12 UN, 3 M2 = 1 chapa).
- **Unidade cadastrada vale no sistema todo:** a unidade criada no catálogo aparece no cadastro do item, na estrutura, nos pedidos de compra e de venda, no orçamento, no contrato de fornecimento, no aviso de recebimento e na nota digitada, sempre com o nome ("GL — Galão"). As telas já abertas recebem a unidade nova assim que você volta para elas.
- **Conversões em cadeia e exatas:** se o item tem 1 CX = 12 UN e 1 UN = 0,5 KG, o sistema converte caixa em quilo sozinho, sem arredondar no meio do caminho.
- **Vigência e histórico:** a conversão pode valer a partir de uma data futura, a anterior fica guardada como encerrada e toda alteração pede o motivo e mostra antes o que será afetado (notas pendentes, pedidos, estrutura).
- **Simulador:** mostra as conversões já cadastradas do item, converte qualquer quantidade e testa uma conversão nova antes de gravar.
- **Nota de entrada entende a unidade do fornecedor:** "Kg.", "KGS", "PC" ou o apelido que cada fornecedor usa são reconhecidos pelos sinônimos, e a quantidade entra no estoque já convertida, mostrando de onde veio a conversão.
- **Unidade fiscal:** cada unidade tem o código que vai na NF-e e no SPED (TONELADA vai como T). A prévia da nota avisa antes de transmitir se alguma unidade não tiver código fiscal válido.

## Melhorias
- **Segunda unidade e embalagens do item contam como conversão:** o peso por peça do cadastro do item e os níveis de embalagem (1 CX = 12 UN) já convertem nas notas e nos pedidos, sem precisar cadastrar de novo. Quando a VSUP0110 tem um fator diferente, a tela avisa.
- **Conversão por máscara e por lote:** um item pode ter um fator por máscara (espessura, bitola) e um lote pode ter o peso real dele.
- **Pedido de compra:** aceita o sinônimo da unidade (BMB = bombona) e recusa unidade que não está no catálogo, em vez de pedir uma conversão que não existe.
- **Unidade de venda:** o pedido e o orçamento começam na unidade do item e só aceitam unidades do catálogo.
- **Frete:** o peso para o cálculo do frete entende tonelada e miligrama.


## [v1.13.0] — 2026-11-07

## Novidades
- **Cadastro de Itens renovado:** a tela ganhou o visual do restante do sistema e passou a guardar tudo o que se digita nela.
- **Código de barras e unidade tributável:** o GTIN é conferido no cadastro e vai para a nota e para a EFD.
- **Tipo do item na EFD:** agora é informado no cadastro, inclusive produto em processo e intermediário.
- **Validade e tolerâncias por item:** o lote recebe a validade do item, o recebimento recusa lote com pouca vida útil e cada item pode ter sua tolerância e seu roteiro de inspeção.
- **Padrão descritivo (PDM):** cada grupo e modificador tem seus atributos, e a descrição técnica é gerada sempre do mesmo jeito.
- **Prontidão e prévia fiscal:** o cadastro mostra se o item está pronto para comprar, produzir, vender e faturar, e o que a SEFAZ recusaria.
- **Impacto antes de salvar:** alterações que afetam saldo, pedidos e ordens são mostradas antes de gravar, e as que quebrariam o estoque são recusadas.
- **Política por status:** cada empresa define o que um item bloqueado ou descontinuado ainda pode fazer em cada documento.
- **Níveis de embalagem:** a caixa contém unidades, o palete contém caixas, e o total é calculado sozinho. A nota usa esses níveis para a quantidade tributável.
- **Atributos livres:** características fora do padrão descritivo, como tonalidade e acabamento, que também acham o item na busca.
- **Saldo por lote nas duas unidades:** o peso real de cada lote aparece por almoxarifado.
- **Revisão com data futura:** entra em vigor sozinha na data, e a ordem de fabricação já nasce nela.
- **Setores e responsáveis por grupo:** a VNOT0100 ganhou a aba **Setores** (Compras, PCP…) com as pessoas de cada um, e a VITE0114 diz qual setor planeja e qual compra cada grupo. O item mostra quem responde por ele, e a cobertura do MRP mostra o setor no lugar do antigo planejador.

## Melhorias
- **Código digitado sem ambiguidade:** o cadastro não aceita código anterior ou referência do fabricante igual ao código de outro item, nem item novo com o código antigo ou de fornecedor de outro. A busca mostra por qual código achou o item.
- **Cuidados de armazenagem e segurança onde o material é manuseado:** produto perigoso e condição de armazenagem aparecem na OF, na entrada de nota, na requisição, na separação, no recebimento, nas etiquetas e na expedição.
- **Marcações que se contradizem:** a tela não deixa marcar, por exemplo, sucata que é item base ou fantasma comprado, e diz o motivo; ligar o número de série torna o item de quantidade inteira.
- **Tanques / linhas de capacidade:** cadastro em VPME0102 com capacidade por dia; o item escolhe a linha numa lista e a promessa de entrega usa a capacidade de cada uma.
- **Ponto de pedido por dia trabalhado:** o consumo é por dia em que a empresa trabalha e o prazo conta os sábados e feriados do calendário industrial.
- **Impostos:** a aba Contábil explica de onde vem cada imposto da nota (NCM e regras), sem campos de alíquota que o cálculo não usava.
- **Cadastro de Itens mais enxuto:** Estoque e Suprimentos viraram a aba **Estoque e compras**; saíram campos repetidos (unidade de compra e almoxarifado em duas abas) e campos que nada no sistema usava (fator de conversão de volume, item de embalagem, agrupamento, cobertura de segurança, grupo de inventário, classificações, insumo, planejador e comprador). Cada campo explica para que serve.
- **Busca de item por qualquer código:** código anterior, referência do fabricante, código do item no fornecedor, GTIN e atributos livres acham o item em todos os seletores e nas buscas de OF, demanda e política de planejamento. Quem digita um desses códigos num campo de item recebe o código atual na mensagem.
- **Ponto de pedido:** basta o consumo médio; o tempo de reposição e os dias úteis do mês têm padrão.
- **NF-e:** o CEST do item vai para a nota, e a nota sai com o código comercial e a descrição comercial do item.
- **Recebimento:** as tolerâncias do item olham o total da linha, e a entrada por nota segue o roteiro de recebimento do cadastro.
- **Despacho:** a embalagem baixa pela quantidade conferida, e a falta de embalagem não segura mais a carga.
- **MRP com o mesmo ponto de pedido da reposição:** o item em modo por dia trabalhado entra no MRP com o ponto calculado pelo calendário industrial, e não mais pela conta fixa de segunda a sexta.
- **IPI do pedido de compra:** sem IPI digitado, a linha usa a classificação fiscal do item e o IPI do NCM na tabela tributária (VFIS0110), o mesmo da nota.
- **Classificação fiscal (VFIS0350):** a lista e o formulário mostram o IPI do NCM, só para leitura, e a tela explica que IPI e exceções de PIS/COFINS vêm do NCM.
- **Prévia de impostos no cadastro de itens:** quem cadastra item vê os impostos sem precisar de acesso ao módulo fiscal.
- **Romaneio:** sai com o código comercial do item e com uma seção de cuidados no transporte e na armazenagem, sem cortar o texto.
- **Validade no item novo:** informar validade ao cadastrar já liga o controle de lote do item.

## Correções
- **Prévia fiscal do item:** os impostos mostrados passam a vir do mesmo cálculo da nota (dentro e fora do estado); antes a prévia mostrava as alíquotas da classificação, como PIS/COFINS 0%, que a nota não usa.
- **Campos do item que dependem de outros:** campos de OF só para item fabricado, de estoque desligados para serviço, validade só com lote, escala e CNPJ do fabricante só com CEST; revenda exige item comprado e o mínimo de venda precisa ser múltiplo do múltiplo.
- **Separação FEFO/FIFO:** a sugestão de separação passa a seguir a regra do item; antes, item FIFO era sugerido em FEFO.
- **Contagem cíclica pela curva ABC:** itens sem intervalo próprio passam a ser contados pela classe (A a cada 90 dias, B 180, C 365). Antes, só o item com intervalo digitado entrava no inventário rotativo.
- **Alerta de contagem vencida e de estoque abaixo do mínimo:** ligado o alerta, ele passa a avisar também o que já estava vencido ou abaixo do mínimo antes.
- **Itens com barra no código:** itens como TP-0120/50-E voltam a salvar e a abrir saldo, fornecedores, custo, MRP, qualidade, estrutura e demais consultas por item.
- **Nota de palete sem código de barras:** a linha sai SEM GTIN em vez de levar o código da unidade, e a SEFAZ autoriza.
- **Data de entrega:** a linha sem data segue a data do pedido, sem antecipar o MRP.
- **Estorno de ajuste:** o saldo da segunda unidade volta ao valor anterior.
- **Código do fornecedor igual ao de outro item:** o vínculo item × fornecedor (VSUP0130) e a entrada de nota recusam, explicando o motivo, o código do fornecedor que é o código atual de outro item nosso. Na entrada de nota, a mensagem orienta a desmarcar "lembrar vínculo" e lançar a nota.
- **Validade sem lote:** o servidor recusa validade em item sem controle de lote, e desligar o lote de item com validade é recusado com o motivo.
- **Faturar pedido de cliente com CNPJ formatado:** a nota não é mais recusada por "mais caracteres" quando o CNPJ ou a IE do cliente têm pontos e barras.
- **Prévia de impostos do item:** calculava a venda como para consumidor final (IPI na base do ICMS); agora é venda a empresa contribuinte, como diz a tela.
- **Pedido de compra sem IPI:** a linha ficava com IPI zero mesmo com a classificação do item informada.
- **VPME0102:** o cadastro de tanques / linhas aparecia repetido debaixo de cada parâmetro; agora é uma seção só, no fim da tela.

## [v1.12.2] — 2026-11-06

## Melhorias
- **Consignação de fornecedor:** a nota de faturamento gera a conta a pagar e reconhece o material já consumido, que não entra de novo no estoque. A tela mostra quanto falta faturar.

## [v1.12.1] — 2026-11-06

## Novidades
- **Consignação (VEST0100):** mercadoria nossa com clientes e material de fornecedores conosco, com saldo, vencimento, venda, consumo e devolução. A remessa e a venda saem pela NF-e, nos tipos de nota de consignação.
- **Transferência entre CNPJs:** a nota de transferência para outro estabelecimento da mesma raiz deixa o material em trânsito, e a entrada no destino conclui.
- **Cadernos e etiquetas de contagem (VEST0200):** o inventário se divide em cadernos para imprimir, com etiquetas e código de barras. O papel não traz o saldo.
- **Limite de ajuste por perfil:** cada perfil de acesso tem um valor até o qual fecha o inventário sem aprovação.
- **Reposição por máscara:** mínimo e máximo por item configurado, levados até a requisição e o pedido de compra.
- **Contabilização no fechamento de estoque:** consumo e entrada de produção, mão de obra absorvida e provisão de obsoletos, com estorno na reabertura.

## Melhorias
- **Bloco H:** o que está consignado sai com o proprietário e o participante certos.
- **Cadernos e etiquetas:** o papel traz o nome do item, não só o código.
- **Máscara:** a política de reposição e o material consignado escolhem a máscara na lista, e o material do fornecedor passa a aceitar máscara e lote.

## Correções
- **Consignação:** a baixa de quantidade fracionada não passa mais do saldo por arredondamento.
- **Inventário:** a data da lista segue o formato dd/mm/aaaa.
- **Política de reposição:** ao editar, item, máscara e almoxarifado ficam travados: para mudá-los, crie outra política.
- **Etiquetas:** código de item com acento não derruba mais a impressão; sai o código em texto.

## [v1.11.0] — 2026-11-05

## Novidades
- **Estoque por endereço e lote, de ponta a ponta:** inventário com conferência, recontagem e aprovação por tolerância; controle de lote e endereço por item; situações de lote (quarentena, reprovado) e regra FEFO ou FIFO.
- **Fechamento mensal de estoque (VEST0200):** com simulação, foto do mês e recálculo do custo, que agora chega do componente ao produto.
- **Reposição por almoxarifado (VEST0100):** mínimo e máximo por almoxarifado, origem por compra, transferência ou produção, sugestão pelo consumo e cartões kanban.
- **Transferência em duas etapas:** envio em trânsito e recebimento no destino.
- **Ondas de separação ligadas ao pedido e à carga:** a nota fiscal sai no lote e no endereço separados.
- **Coletor de estoque (VEST0150):** tela para leitor de código de barras, com separar, contar, mover, receber, receber compra e contagem cíclica.
- **Análises:** acuracidade do inventário, idade do estoque e dos lotes, demanda aberta, falta e provisão de obsoletos.

## Melhorias
- **Parâmetros de estoque:** limite de lançamento retroativo, tolerância por classe ABC e motivos de divergência.
- **Mensagens de erro:** as regras de negócio agora dizem o motivo em vez de "erro interno".

## Correções
- **Custo do produto fabricado:** a entrada da produção ficava sem valor e agora vale o que a ordem gastou.
- **Baixa de material em dobro:** a entrega não baixa de novo o que o apontamento já baixou.
- **Duas pessoas no mesmo item:** lançamentos ao mesmo tempo deixam de dar erro.
- **Notificações, situação de compras e exclusão de divisão de vendas:** voltam a funcionar.
- **Reposição:** ordens de produção abertas passam a contar, sem pedir em dobro.

## [v1.10.2] — 2026-11-05

## Correções
- **Itens com código numérico:** nas empresas em que o código de um item é um número (as chapas "5", "10"…), algumas telas confundiam esse item com outro. Agora cada tela trata o código do item exatamente como ele aparece no cadastro. Corrigido em: documentos da qualidade (VINS0800), abertura de lote de inspeção (VINS0300), certificado de qualidade (VINS0700), reposição do almoxarifado, reprogramação de entrega (VEXR0100 e VDPR0100), avaliação de restrições do configurador e reajuste da venda recorrente.
- **Itens com letras no código** (como RN-01001): essas mesmas telas perdiam o item ao gravar ou mostravam 0 no lugar do código. A reprogramação de entrega em lote recusava o item como "código do item inválido".

## [v1.10.1] — 2026-11-03

## Correções
- **Busca de cadastros entre telas abertas:** o item (ou cliente, fornecedor etc.) gravado numa tela passa a aparecer na hora na busca das outras telas que já estavam abertas. Antes, por exemplo, o item cadastrado na VENT0200 não aparecia em "Item do cadastro" na VBEN0100 até fechar e reabrir a tela.

## [v1.10.0] — 2026-11-03

## Novidades
- **Política de lote (VPLA0310):** **lote por período** (dia, semana ou mês — as necessidades do item no período viram uma ordem só, na data da primeira; a empresa tem o seu no parâmetro 50) e **lote máximo** na política do item (a necessidade acima dele vira várias ordens). A consulta "política que vale para um item" mostra os dois com a origem.
- **Exceções do MRP (VMRP0100):** a demanda de estoque que venceu sem venda e a de amostra/feira/projeto atrasada com saldo aparecem como exceção, com **Encerrar saldo** na própria linha.
- **Demanda independente (VPLA0102):** o que a OF de uma demanda de amostra, feira, consumo interno, assistência ou projeto entrega fica **reservado** para ela — nenhum pedido de venda pega. A saída pelo **Atender** consome a reserva; encerrar a demanda a libera. A tela mostra o reservado.

## Melhorias
- **Valores exatos:** o financeiro e a nota fiscal de entrada passam a calcular com valores decimais exatos em todo o caminho (antes passavam por ponto flutuante na entrada). Nada muda na tela; conferido com as notas reais.

## Correções
- **MRP:** o almoxarifado de destino e o centro de custo da demanda independente chegam à ordem planejada e à OF (o centro também à requisição, com a aprovação do centro). A OF firmada pelo MRP podia ficar com o centro de custo errado.

## [v1.9.1] — 2026-11-02

## Novidades
- **Adiantamentos (VFIN0600):** novo botão **Cancelar** para adiantamento lançado por engano (pede o motivo e devolve o valor ao banco); datas em dd/mm/aaaa; o saldo do título oferecido para aplicação desconta pagamentos, descontos e abatimentos; cancelados ficam fora dos totais.
- **Adiantamentos contabilizados (VCTB0200):** duas contas novas na contabilização automática — Adiantamentos a fornecedores e Adiantamentos de clientes.
- **Tabelas Tributárias (VFIS0110):** só o administrador altera (valem para todas as empresas); a tela explica e indica a VFIS0320 para exceções da empresa. A VFIS0320 mostra a ordem de precedência das alíquotas.
- **Manifestação e inutilização (VFIS0620):** campos guiados no lugar do formulário técnico — chave, manifestação escolhida na lista e justificativa; inutilização com série, faixa e justificativa.
- **Tabela IBPT (VFIS0630) e Consultas fiscais (VFIS0660):** UF e direção escolhidas em lista.
- **Atalhos antigos:** VFIS0120 abre a VFIS0110 e VFIS0610 abre a VFIS0210, onde a mesma função tem conferência.
- **Número da NF-e pela emissora (VFIS0200):** a Nova NF-e não pede mais número nem série: quem numera é a Focus, na autorização, seguindo a sequência configurada para a empresa. Até lá a nota aparece sem número em todas as telas.
- **Tipo de nota com efeito de verdade (VCLI0530 e VFIS0200):** o tipo escolhido decide se a nota gera título, mexe no estoque, baixa o pedido e entra como receita. Bonificação e remessa saem "sem pagamento" e sem conta a receber.
- **Travas antes de sair a nota (VFIS0200):** emitente, destinatário, datas, nota de origem, NCM, CFOP e as contas de linha e total são conferidos na prévia e na transmissão.
- **Travas na entrada (VFIS0210):** XML de outro destinatário, com chave que não confere, não autorizado ou de homologação em produção é recusado. No lançamento manual, a chave é conferida com número, série, modelo, emitente, UF e mês, e as somas precisam fechar com a nota.
- **ICMS-ST e outras despesas no lançamento manual (VFIS0210):** a nota com esses valores agora fecha com o total do fornecedor.
- **Pendências completas (VFIS0210):** a tela mostra tudo o que impede a aprovação, inclusive unidade sem conversão, imposto e centro de custo. O botão "+ Parcela", repetido com o plano de parcelas, saiu.
- **Plano de parcelas com percentual e parcelas (VFIN0200 e VFIS0210):** combine, por exemplo, 30% de entrada mais 2 parcelas, ou 3 parcelas e 40% ao final. Um bloco pode ficar com o que sobrar, e a tela avisa quando o plano não fecha.
- **Sugestões no lançamento manual (VFIS0210):** informando o item ou o código do fornecedor, a linha sugere preço (pedido em aberto ou última compra), ICMS, IPI e CFOP. O que você digita prevalece.
- **Código do fornecedor na nota manual (VFIS0210):** reconhece o item pelo vínculo e, com **Lembrar vínculo**, memoriza um código novo para a próxima nota.
- **Lançamento manual da NF-e de entrada refeito (VFIS0210):** fornecedor num campo só, com os dados vindos do cadastro; a chave preenche número e série; o item traz NCM, unidade e descrição; a mesma nota do mesmo fornecedor é recusada.
- **Receber remessa (VBEN0100):** busca de item e de material do cliente, com descrição, NCM, unidade e valor preenchidos.
- **Faturamento de carga (VFIS0640) em tela própria:** o cliente e o endereço vêm do cadastro, sem digitar de novo.
- **Remessa CNAB 240 (VFIN0610) e SPED ECD (VCTB0600) em telas próprias**, com os dados de empresa, conta e pagador vindos dos cadastros.
- **Busca no lugar de código digitado** em telas fiscais, financeiras e contábeis (VFIS0220, VFIS0320, VFIS0345, VFIS0360, VFIS0550, VFIS0670, VFIN0100, VFIN0120, VCTB0102, VCTB0200).
- **Nova NF-e refeita (VFIS0200):** o destinatário agora é um campo só: escolhido o cliente, CNPJ, inscrição estadual, endereço e contato vêm do cadastro. Escolhido o item, a linha traz descrição, NCM, unidade, origem, CFOP e preço. O CFOP acompanha o estado do destinatário.
- **NFS-e e CT-e:** tomador, remetente e destinatário podem ser buscados no cadastro de clientes, sem digitar de novo.
- **Prévia da nota no formato do DANFE (VFIS0200):** "Documento que será transmitido" agora mostra a nota como o cliente recebe, com todos os quadros, no lugar do texto técnico.
- **Janelas do sistema padronizadas:** confirmações e pedidos de justificativa (cancelar nota, CC-e, rejeitar título e outras telas) deixam de usar a caixa do sistema operacional. A janela mostra o registro afetado, conta os caracteres e só libera o botão com o texto válido.
- **VFIS0200:** busca e filtro por situação, botão **DANFE**, **Baixar XML**, e Status, Efeitos e CC-e abrindo em janela em vez de um painel no topo da lista. Botões de ação alinhados e espaçados em toda grade do sistema.
- **Horas de Beneficiamento (VBEN0300):** relatório das horas apontadas por ordem de fabricação, com cliente, pedido e período, sem consumo de estoque.
- **Movimentação de terceiros (VBEN0200):** nova aba com as entradas e saídas do material do cliente, por período e tipo, ao lado do inventário.
- **Pedido de beneficiamento (VBEN0100):** a remessa é ligada ao pedido de venda do cliente. O faturamento traz o serviço da linha do pedido e a dá por atendida quando a nota é autorizada.
- **Componente fornecido pelo cliente (VENT0210):** marcado na estrutura, fica fora do MRP, do custo e da baixa de material; ao concluir a ordem, o produto não entra no estoque próprio.

- **Nota de retorno na própria remessa (VBEN0100):** a remessa mostra a nota em rascunho ou rejeitada, com o motivo, e permite **Transmitir** ou **Descartar**. Descartar devolve o saldo e tira o atendido do pedido.
- **Vincular pedido à ordem aberta à mão (VBEN0300):** as horas passam a aparecer no cliente certo.
- **Beneficiamento fora de SP (VFIS0100):** novos campos **cBenef da suspensão** e **Texto legal da nota de retorno de industrialização**, a definir com a contabilidade.

## Melhorias
- **Beneficiamento (VBEN0100 e VBEN0200):** telas refeitas no novo padrão visual, com busca de cliente, pedido, item e ordem de fabricação.
- **Histórico e auditoria (VBEN0100):** valores, situações e tipos de movimento aparecem formatados, em vez do valor gravado.
- **Mensagens do beneficiamento:** erros e avisos passam a dizer o que fazer, sem termos técnicos. Token recusado aponta para a Configuração Fiscal, e a nota autorizada com efeito pendente avisa na própria tela.
- **Chave de acesso da remessa (VBEN0100):** a chave com menos de 44 dígitos ou com erro de digitação é recusada no recebimento.
- **Recebimento da remessa (VBEN0100):** data de emissão no futuro, CFOP e NCM inválidos são recusados na hora, em vez de voltarem como rejeição da SEFAZ na nota de retorno. NCM copiado com pontos é aceito.
- **Estoque de Terceiros (VBEN0200):** avisa quando a movimentação passa de 5.000 linhas e os totais ficam incompletos.
- **Horas de Beneficiamento (VBEN0300):** as datas só valem ao clicar em **Consultar**, sem refazer a consulta a cada dígito.
- **Exportação de remessas (VBEN0100):** traz o nome do cliente e a situação da nota; remessa encerrada sai com saldo zero.

## Correções
- **Distribuir proporcionalmente (VFIS0210):** o botão não dava retorno quando não havia nada a mudar, e uma parcela menor que a nota recebia o valor inteiro. Agora cada parcela fecha no próprio valor, e a tela diz o que fez ou por que não fez.
- **Listas desatualizadas:** o que era cadastrado em uma tela (como a operação de entrada em VFIS0360) só aparecia nas buscas das outras depois de entrar de novo no sistema.
- **Divergência falsa de imposto (VFIS0210):** a nota manual gravava alíquota zero e acusava divergência mesmo com o imposto certo.
- **Documento da parcela (VFIS0210):** a parcela de nota manual agora traz o número da duplicata e a forma de pagamento mostrada na tela.
- **Validar UF × Natureza (VFIS0360):** usa busca no lugar do código digitado.
- **Cancelar nota de entrada:** o custo médio do item ficava inflado pelo preço da nota cancelada. Agora volta ao que era, assim como no estorno de movimento de estoque.
- O selo com o código da rotina não cobre mais os botões do canto direito da barra.
- Na remessa de beneficiamento, código de item com letras não se perde mais ao salvar.
- **Nota avulsa com quantidade zerada:** a quantidade digitada na Nova NF-e não era gravada, e a nota saía com ICMS zero. Agora é gravada, e a linha sem quantidade é recusada com o motivo.
- **Número de nota repetido:** informar à mão um número já usado criava outra nota com ele. Agora a tela avisa e não cria.
- **Pedido da remessa (VBEN0100):** com nota pendente, não dá mais para trocar o pedido; a nota autorizada depois atenderia o pedido antigo.
- **Horas de Beneficiamento (VBEN0300):** ordem sem pedido não conta mais como cliente no total, o período não repete o mesmo dia e pedido cancelado não pode ser ligado à ordem.
- **Beneficiamento (VBEN0200 e VBEN0300):** a resposta atrasada de uma consulta anterior não troca mais a tela pelo resultado de outro cliente.
- **Faturamento de beneficiamento:** duplicata, conta a receber e receita passam a considerar só o serviço; o material devolvido não é mais cobrado do cliente.
- **MRP (VMRP0100):** a ordem firme conta só pelo que falta entregar. Com a ordem de fabricação concluída ou cancelada, o próximo pedido do item volta a ser planejado.
- **MRP e beneficiamento:** a peça pronta que aguarda a nota de retorno não é produzida de novo.
- **Horas de Beneficiamento (VBEN0300):** a ordem gerada pelo MRP mostra o cliente e o pedido que a originaram.
- **Nota de retorno:** o texto legal e a referência à nota do cliente passam a sair na nota; cliente sem inscrição estadual é avisado antes de gerar a nota, e o diferimento total não é mais rejeitado pela SEFAZ.
- **MRP (VMRP0100):** a ordem firme de compra conta só pelo que falta receber.
- **Estoque de Terceiros (VBEN0200):** remessa encerrada sai do inventário, e os movimentos mostram o número da ordem de fabricação e o valor da nota do cliente.

## [v1.9.0] — 2026-10-29

## Novidades
- **Demanda independente (VPLA0102) refeita:** produzir ou comprar sem pedido de venda, por motivo — expectativa de venda (estoque, reposição, antecipação) ou finalidade própria (amostra, feira, consumo interno, assistência, projeto). Programação de entregas, almoxarifado e cliente de destino, prioridade, **Atender** pela saída de estoque, **Gerar OF agora** para urgência e a lista das ordens ligadas à demanda.
- **Consumo pela venda:** o pedido de venda consome a previsão e a demanda de estoque do item; o MRP planeja o maior dos dois, nunca a soma. A aba **Consumo** mostra quais pedidos consumiram cada demanda e cada semana de previsão.
- **Política de planejamento por item (VPLA0310):** por item ou por classificação — consumo pela venda ou sob encomenda, janela de consumo, horizonte firme e tempo de segurança. O que não for definido segue os parâmetros da empresa (VPLA0300).

## Melhorias
- **MRP (VMRP0100):** o pedido de venda não conta mais duas vezes; rascunho e orçamento ficam fora do cálculo. A regra configurada de prazo e lote mínimo agora vale, com o novo campo **Condição da máscara**. O prazo do item vem da regra, do fornecedor preferencial (comprado) ou do roteiro (fabricado). Nova exceção **Horizonte firme**.
- **Ordem de produção (VPRO0900):** a nova OF informa início, término, almoxarifado que recebe e centro de custo.
- **Planos do MRP:** o plano de um item de pedido é escolhido pelo número do pedido e pela linha.
- **Cenários:** aplicar a demanda ao plano real respeita o que já saiu da demanda.

## [v1.8.0] — 2026-10-28

## Novidades
- **CIAP (VFIS0345):** o ICMS dos bens do ativo imobilizado deixa de ir para o custo e passa a ser crédito em 48 parcelas. As notas de entrada com CFOP de ativo entram sozinhas no controle; bens antigos podem ser incluídos à mão. A apuração do mês calcula a parcela pelo índice das saídas tributadas e de exportação, grava, fecha o mês e vai para o SPED (Bloco G e ajuste da apuração do ICMS).
- **Centro de custo único (VCTB0102):** um só cadastro para o financeiro e a contabilidade, em árvore, com responsável e aprovador, orçamento por mês (com aviso de estouro), aprovações pendentes e regra de obrigatoriedade por conta (VFIN0120, "exige centro"). O código VFIN0130 continua abrindo, agora na VCTB0102. As requisições geradas pelo MRP também passam pela aprovação do centro.
- **Fundação enterprise:** qualidade (amostragem, lote de inspeção com laudo do fornecedor, CAPA/8D, metrologia, certificados e documentos), pós-venda (séries, garantia, ordem de serviço, SLA e indicadores), governança do cadastro de item, devolução e contrato de venda, alçada de desconto e escolha da empresa no login.

## Melhorias
- **Identificação da empresa num lugar só (VEMP0100):** dados da empresa atual e cadastro de nova empresa; a VFIS0100 fica só com os parâmetros fiscais. O token de produção da Focus não pode mais ser trocado pela tela.
- **CFOP (VFIS0300):** tabela oficial completa, com busca, filtro, vigência e indicadores. **Tipos de entrada (VFIS0360):** natureza oficial e créditos conferidos com o CFOP.

## [v1.7.1] — 2026-10-19

## Melhorias
- **Uma tela só para cada cadastro:** tolerâncias de pedido de compra e máscaras de lote tinham duas telas cada, uma delas um formulário genérico. Os códigos antigos (VSUP0630 e VEST0300) continuam abrindo — agora a tela completa (VPCT0100 e VLOT0100) — e saíram do menu e da busca.
- **Máscaras de lote (VLOT0100):** alterar a máscara e cada parte, desativar parte, escolher a aplicação numa lista, gerar o lote pelo item (como o recebimento faz) e ver o código gerado de forma legível. Máscaras desativadas saem da lista (com opção de mostrá-las).

## Correções
- **Central de Estoque, Lançamentos:** a grade voltou a mostrar o endereço do movimento (e origem → destino nas transferências).

## [v1.7.0] — 2026-10-17

## Estoque e suprimentos
- **VEST0100 virou a Central de Estoque**, com uma aba por assunto e o item escolhido valendo para todas: Posição (ATP que separa o que está em inspeção, posição valorizada em qualquer data com a segunda unidade — metros e quilos, por exemplo), Extrato (kardex com saldo acumulado e estorno na linha), Lançamentos (com tipo de movimento e centro de custo, unidade sempre visível), Transferências (entre almoxarifados numa operação só), Requisições ao almoxarifado, Reservas, Separação e guarda, Lotes, Reposição (ponto de pedido com geração da requisição de compra) e Análises (giro, cobertura, itens parados, curva ABC e lotes a vencer).
- **VEST0200:** inventário que corrige o saldo de verdade — abre com a foto do estoque, conta e reconta, mostra a diferença valorizada e lança os ajustes no fechamento. Antes criar o inventário dava erro e o fechamento não mexia no saldo. Tipos de movimento com as regras do lançamento (exige centro de custo, permite lançamento manual, atualiza custo, considera consumo) e alteração.
- **VENT0800:** almoxarifado pode ser alterado (antes salvar um carregado dava código duplicado) e ganhou a opção de permitir saldo negativo.
- **Nota de entrada:** a coluna de unidade mostra a quantidade que entra no estoque e avisa quando falta a conversão.

## Novidades
- **Alterar e excluir plano de contas e centro de custo** (VFIN0120, VFIN0130 e VCTB0102). Clique na linha para carregar o cadastro: a tela mostra onde ele é usado e libera só o que pode mudar sem afetar o que já foi lançado — em uso, descrição e situação (no centro industrial, também a data final); sem uso, tudo. Desative o que não deve mais ser escolhido: o histórico continua apontando para ele. Excluir é só do administrador, só sem uso e pede confirmação. A lista do cadastro mostra os inativos para reativar.

## Correções
- **VCTB0102:** salvar um centro de custo carregado para edição tentava criá-lo de novo e dava "código duplicado"; agora altera o cadastro. A data inicial carregada também deixou de aparecer em branco.
- **Código IBGE do município (VFIS0100):** aceita só dígitos, avisa quando não tem 7 dígitos ou é de outra UF e lembra que é obrigatório para a NF-e.
- **VSUP0660** (parâmetros do fornecedor) e **VAPS0600** (reprogramar operação) chamavam rotas que não existiam no servidor; **VINS0400** (abrir ordem de inspeção) passa a funcionar com a rota nova do backend.

## [v1.6.3] — 2026-10-16

## Correções
- **NF-e rejeitada** mostra o motivo da SEFAZ ao consultar o status, e o número da nota (não o código interno) nas mensagens.
- **Campo de código do item** aceita também a descrição do item.

## [v1.6.0] — 2026-10-14

## Novidades
- **Cenários de simulação no planejamento.** Crie um cenário sobre um plano, simule mudanças de demanda (pedido maior, data nova, pedido novo), de estoque, de prazo de compra/fabricação e de capacidade de máquina (outro turno, parada), calcule sem tocar no plano real e veja lado a lado o que muda: ordens, itens críticos, carga dos centros e pedidos com falta. Gostou? Aplique a demanda ao plano real com um clique.
- **Rastreamento no MRP.** Veja, para cada pedido ou demanda, a cadeia inteira até as compras dos componentes — o que sai do estoque, o que vem de ordem e onde falta. E, de qualquer sugestão ou ordem, "para quem é": até o pedido que depende dela.
- **Cobertura de materiais no MRP.** Nova aba mostra, para cada item do plano, até quando o estoque cobre, até quando o estoque e as ordens firmes cobrem e quanto falta sem as planejadas, com farol (crítico, atenção, coberto). Filtre pelos itens do seu planejador e firme as planejadas que cobrem a falta sem sair da tela.
- **Agir direto na exceção do MRP.** Reprograme a ordem para a data que o cálculo pediu, cancele a ordem que não tem mais necessidade ou marque a mensagem como tratada com uma observação. A exceção mostra quem tratou, quando e como, e as pendentes ficam separadas das tratadas.
- **Faltas de material na ordem de produção.** Antes de iniciar a produção, a ordem mostra o que ainda falta baixar, o saldo livre no depósito e o que as ordens da frente vão consumir. A lista de ordens marca as que estão com falta, e iniciar uma ordem com falta pede confirmação.
- **Execução automática do planejamento.** Ligue o cálculo noturno do MRP → CRP → APS, escolha o horário e o plano, rode na hora quando precisar e acompanhe o histórico de cada execução: quem disparou, quantas ordens saíram e se o plano ficou viável.
- **Atendimento do pedido pelo MRP.** No pedido de venda, a nova aba "Atendimento (MRP)" mostra, linha a linha, quanto sai do estoque, de ordens e de sugestões, o que falta, quando fica pronto e a cadeia até as compras — sem abrir o MRP.
- **Cadeia atrasada no rastreamento.** O rastreamento destaca a ordem que termina depois da necessidade (pela fila das máquinas) ou que já devia ter começado, diz o motivo e conta os pedidos com atraso; dá para filtrar só os atrasados. A comparação de cenário também mostra quantos pedidos ficam com a cadeia atrasada.
- **Exceção diz a quem afeta.** A mensagem de exceção de uma ordem planejada mostra os pedidos e demandas que dependem dela, e a busca encontra a exceção pelo pedido. As ordens planejadas ganham o botão "Para quem é".
- **Efeitos da NF-e à vista.** Se a nota foi autorizada (ou cancelada) mas os títulos, a baixa de estoque ou o pedido não entraram, a tela de NF-e avisa na hora e o botão "Efeitos" mostra a pendência, o motivo, quantas tentativas já houve e quando será a próxima. O sistema tenta de novo sozinho, e "Reprocessar agora" resolve na hora quando o problema já foi corrigido.
- **Custo não apurado na ordem de produção.** A ordem encerrada cujo custo não pôde ser apurado mostra o aviso com o motivo até "Apurar custo" dar certo.

## Melhorias
- **MRP reorganizado em abas por etapa do trabalho.** Visão geral com os números do plano e os próximos passos, sugestões com filtros e "firmar várias de uma vez", ordens planejadas com firmar, liberar e voltar em lote, exceções por tipo, perfil do item com a primeira data de falta, cadastro de planos e relatórios com colunas em português.
- **Capacidade (CRP) mais fácil de ler.** O plano vem da lista, a carga aparece ao abrir, cada centro mostra a ocupação e o pico, e um mapa de cores mostra em que dia cada centro aperta.
- **Sequenciamento (APS) com o quadro do mês na entrada.** Navegue de mês em mês, escolha a ordem e o centro em listas e remaneje uma operação a partir da própria linha do quadro.
- **Ordem de produção no formato lista e detalhe.** As ordens ficam à esquerda com busca, situação e andamento; a ordem aberta mostra cabeçalho, o caminho até o encerramento e abas de resumo, apontamento, etapas, materiais, consumos e custo. A nova OF é criada numa janela própria.
- **Pipeline e alertas do MRP.** O resultado do pipeline mostra o que cada etapa fez e se o plano é viável; os parâmetros de planejamento se editam na própria linha. A consulta de exceções não dispara mais o envio de alertas.

## Correções
- **Remanejar operação no sequenciamento** avisa quando não deu para conferir a capacidade do centro, em vez de dizer que não há conflito.
- **Rodapé da NF-e de saída** contava zero notas autorizadas mesmo com notas autorizadas na lista.
- **Datas mal digitadas** em títulos, notas, demandas, reservas e relatórios financeiros passam a ser recusadas com a mensagem do campo, em vez de gravar uma data vazia.
- **Apontar produção na ordem de produção voltou a funcionar** — a tela recusava todo apontamento. O operador passa a ser obrigatório no apontamento, como o sistema já exigia.
- **Rodar o pipeline de planejamento voltou a funcionar** — ele recusava a execução quando a data de início ficava em branco.
- **Concluir a ordem de produção agora conclui.** A entrega ao estoque nunca marcava a ordem como concluída (e por isso ela não podia ser encerrada). Agora dá para fazer entregas parciais e marcar a última, que conclui a ordem.
- **A máquina escolhida na ordem e no apontamento é a máquina gravada** — antes ia o código no lugar do identificador interno.
- **Consulta da fila por centro no sequenciamento** voltou a responder, e o percentual concluído das operações deixou de aparecer sempre como zero.
- **Datas do perfil do MRP e término previsto das sugestões** passam a aparecer, e na hora certa.
- **Cadastros fiscais da apuração de ICMS voltaram a gravar o que foi digitado.** CFOP, base e valor do lançamento de resumo, a regra de redução e substituição de ICMS, a nota especial de ajuste (com a data certa) e os demais cadastros da apuração perdiam quase todos os campos ao salvar.
- **Escolher CFOP, dispositivo legal, tipo de nota, linha e código de ajuste da apuração, item, cliente ou fornecedor nos cadastros fiscais grava o registro escolhido** — antes podia gravar outro ou nenhum.
- **O responsável pela manutenção da máquina e o operador da leitura por código de barras** passam a ser gravados corretamente.
- **Datas digitadas à noite** deixam de ir com o dia seguinte nas telas fiscais.
- **A data de hoje sugerida nas telas é a do dia local.** Depois das 21h, cerca de 30 telas (estoque, financeiro, fiscal, comercial, produção, assistência…) preenchiam a data com o dia seguinte.
- **Validade nos cadastros de apoio do cliente** usa o seletor de data — antes pedia a data num formato técnico.
- **O quadro mensal do sequenciamento mostra o código e o nome do item** na barra da ordem.
- **As mensagens de exceção do MRP citam o código do item** que o planejador conhece (RODA-200) e a quantidade como se lê (80 un., 12,5 un.), em vez do código interno e de "80.00".
- **CFOP só é incluído ou alterado pelo perfil ADMIN** — o cadastro vale para todas as empresas do banco. Os demais perfis consultam e usam normalmente, com o aviso na tela. A confirmação "CFOP cadastrado/atualizado" também voltou a aparecer (sumia na hora).
- **Dados da etapa da OF não somem mais** quando o operador digita o próximo motivo enquanto a etapa anterior ainda está salvando.
- **Falhas parciais passam a ser avisadas**: a lista de OFs sem a conferência de faltas, a OF aberta sem custo/materiais e o cenário sem a comparação mostram o que não carregou, em vez de parecer vazio.
- **"Pronto em" no rastreamento e no atendimento do pedido** passa a ser o dia em que a cadeia fica pronta de fato — o fim programado na máquina quando a fabricação termina depois da necessidade.
- **Mensagens de erro mais claras.** Muitas validações que apareciam como "erro interno" passam a dizer o que está errado (dado obrigatório, registro não encontrado, situação que não permite a operação).
- **Apagar o horário da execução automática não salva mais a execução à meia-noite** — a tela pede o horário.
- **Item com operação externa deixou de pedir componentes em dobro** no MRP, e o perfil do item não mostra mais "ordens planejadas" negativas quando o estoque sobra.
- **As exceções de atraso do MRP apontam a data certa.** Cada ordem é comparada com a necessidade que ela de fato atende, e ordens atrasadas e excessos de estoque que não apareciam passam a aparecer.

## [v1.5.1] — 2026-10-07

## Novidades
- **O pedido de compra vira um documento que você envia ao fornecedor.** Gere o PDF do pedido e mande por e-mail direto da tela: o sistema sugere os contatos do fornecedor, guarda o histórico de cada envio e só deixa enviar pedido já aprovado.
- **Acompanhamento de entregas em uma tela só.** Veja o que está atrasado, o que chega nos próximos sete dias e o que o fornecedor ainda não prometeu. A cada ligação você registra o contato e a nova data, e ela passa a valer como a data prevista da linha.
- **Histórico de preço do item na hora de comprar.** Ao escolher o item, o sistema mostra as últimas compras, o preço médio, o mínimo e o máximo do ano, e quanto foi pago no último pedido — para você perceber na hora quando o preço subiu.
- **As notas que atenderam o pedido, linha por linha.** Dá para ver quanto de cada item já chegou com nota fiscal, de qual nota veio e quanto ainda falta.
- **Previsão de pagamentos da compra.** O sistema projeta as parcelas de cada pedido pela condição de pagamento e pela data prevista de entrega, e o total aparece também no Contas a Pagar.
- **Comparar as cotações dos fornecedores no mesmo mapa.** O mapa destaca o melhor preço de cada item, calcula a economia contra o segundo colocado, mostra quem não cotou tudo e compara dividir a compra entre fornecedores ou concentrar em um só — e gera os pedidos dos escolhidos.

## Melhorias
- **Os totais do pedido de compra passam a ser somados.** Antes ficavam em zero, e por isso a aprovação por valor nunca barrava nada: agora o pedido acima do limite do comprador fica aguardando autorização, e quem autoriza encontra o pedido na lista.
- **Corrigir o pedido antes de aprovar, e cortar o que não vem depois.** Enquanto o pedido não foi aprovado você altera ou remove linhas. Depois de aprovado, o combinado não muda: você elimina o saldo que não vai mais receber, informando o motivo, que fica registrado na linha.
- **O almoxarifado de entrada vem do cadastro do item.** Não é mais preciso preenchê-lo a cada linha; e, quando o cadastro do item não tem um, o aviso diz exatamente onde cadastrar.
- **As sugestões de compra do MRP ficam na própria tela de pedidos**, com a escolha do fornecedor em lista. O pedido gerado por sugestão, requisição ou cotação passa pela mesma aprovação por valor que o pedido digitado.

## Correções
- **Relacionar a linha da nota de compra ao item cadastrado voltou a funcionar.** A tela dizia "o item não existe" quando o código mostrado era diferente do código interno; o mesmo acontecia no lançamento manual da nota.
- **O item escolhido na tela é o item que o sistema grava.** Em plano de corte, substituição de item na ordem de produção, regras de custo indireto, relatório de margem e matriz de preparação de máquina, o código da tela era gravado como se fosse outro item.
- **Pedido com material já recebido não é mais cancelado por inteiro** — o que chegou continua no estoque e na nota, e você elimina apenas o saldo em aberto.
- **O fornecedor do pedido tem de ser da sua empresa e estar ativo.** Informar o código de um fornecedor de outra empresa gravava o pedido, que depois saía sem fornecedor no documento e sem e-mail para enviar.

## [v1.5.0] — 2026-10-07

## Novidades
- **Nota fiscal de compra conferida de ponta a ponta.** Importe o arquivo da nota (ou baixe da Receita pela chave) e o sistema confere cada item com o cadastro, sugere o item certo, separa o valor por plano de contas e monta as parcelas do contas a pagar. Se o fornecedor ou um item ainda não estiver cadastrado, você cadastra ali mesmo, com os dados que vieram na nota.
- **Notas emitidas contra a sua empresa chegam sozinhas.** O sistema busca na Receita, de hora em hora, as notas que fornecedores emitiram para você, e avisa quando o prazo para confirmar ou recusar uma delas está acabando.
- **Frete da compra no custo do produto.** Lance o conhecimento de transporte da transportadora e o valor do frete é distribuído entre os itens da compra, entra no custo do estoque e gera a conta a pagar da transportadora.
- **Devolução ao fornecedor a partir da nota de compra.** Escolha o que vai voltar e o sistema emite a nota de devolução, tira do estoque e abate o valor do que você ainda deve ao fornecedor — o que sobrar fica como crédito a receber dele.
- **Arquivo do SPED Fiscal pronto a partir das suas notas.** O arquivo mensal para a Receita sai montado com as notas de compra, de venda, os fretes, a apuração do ICMS e do IPI e, quando precisar, o inventário do estoque — e a tela avisa o que falta no cadastro antes de você enviar.

## Melhorias
- **Contabilidade do dia a dia sem digitação.** Pagamentos, recebimentos e notas de venda passam a gerar os lançamentos contábeis sozinhos, inclusive juros, multas e descontos.
- **Desconto na hora de pagar ou receber.** A baixa de um título aceita o desconto negociado, e o saldo mostrado passa a considerar descontos e adiantamentos já abatidos.

## Correções
- **A emissão de notas fiscais de venda foi ajustada ao padrão atual da Receita**, incluindo os novos campos da reforma tributária exigidos em 2026. Uma nota recusada pela Receita agora pode ser corrigida e reenviada, e o cancelamento pela tela voltou a funcionar.

## [v1.4.1] — 2026-10-01

## Correções
- **Cadastrar fornecedor que não é contribuinte de ICMS voltou a funcionar.** A tela exigia Inscrição Estadual de todo fornecedor que não fosse transportadora, mas quem não é contribuinte legitimamente não tem inscrição — prestador de serviço, pessoa física e boa parte dos MEI. Agora a obrigatoriedade segue o campo **Contrib. ICMS**: marque *não contribuinte* ou *isento* e a inscrição deixa de ser pedida. Nunca preencha a inscrição com um número qualquer para liberar o cadastro: ela entra na apuração de ICMS de todas as notas de entrada daquele fornecedor.

## [v1.4.0] — 2026-10-01

## Novidades
- **Industrialização com material do cliente.** Quando o cliente manda a chapa para ser trabalhada, o sistema registra a remessa, mantém o saldo dele separado do estoque próprio e acompanha cada baixa. O serviço é apontado por horas, e a nota de retorno sai numa única emissão com a linha do serviço e a do material devolvido, cada uma com a tributação que o contador confirmou. Se a emissão falhar no meio, repetir o faturamento retoma a mesma nota em vez de criar outra. Uma baixa feita por engano pode ser estornada, com motivo registrado e histórico de quem fez o quê.
- **Custo do item aberto por onde o dinheiro vai.** Em vez de um valor único, o custo mostra material, preparação, máquina, mão de obra, serviço de terceiro e custos indiretos — cada um com o seu valor. Os indiretos deixam de ser zero: dá para cadastrar a regra que a empresa usa (um percentual sobre o material, um valor por hora de máquina, um valor por peça) e o sistema mostra o que foi aplicado em cada apuração, com o histórico para comparar com o mês passado.
- **Contas a pagar e a receber com filtro de verdade.** Agora dá para ver só o que é de um cliente, só de um fornecedor, só de um período, só o que está em aberto ou vencido, por forma de pagamento ou por documento — e combinar esses filtros. Antes os campos existiam na tela mas a lista vinha inteira do mesmo jeito.

## Melhorias
- **Lupa para procurar item, cliente, fornecedor e conta bancária.** Nenhum campo exige mais que você saiba o código de cabeça: a lupa abre a busca por nome ou descrição. E nenhuma tela pede mais um "ID" — o que aparece é o número do documento que você reconhece.
- **Telas fiscais, financeiras e de custo refeitas.** Classificação tributária, contas a pagar e a receber, movimentação de caixa, conciliação bancária e custo do item ganharam o mesmo layout organizado do resto do sistema, sem campos esmagados num canto da tela.
- **O manual de treinamento ganhou uma seção explicando campo por campo** a classificação tributária e os parâmetros fiscais, e o mesmo detalhe para as telas de financeiro e de custos.

## Correções
- **A classificação fiscal digitada com pontos deixava a nota sair sem imposto.** Se o código do produto estava cadastrado como 8466.20.90 num lugar e 84662090 no outro, o sistema não reconhecia que era o mesmo código e emitia a nota com IPI, PIS e COFINS zerados — sem nenhum aviso. Agora o código é guardado sempre do mesmo jeito, a tela mostra com os pontos e a busca encontra nos dois formatos. Notas já emitidas não mudam.
- **Cadastrar cliente ou fornecedor voltou a funcionar em empresas com muitos registros.** Quando o último código cadastrado passava de 2 bilhões, criar um novo falhava com uma mensagem técnica em inglês.
- **A importação de extrato bancário passou a conferir o arquivo.** Antes qualquer arquivo era aceito e a tela dizia "importado com sucesso" sem ter importado nenhum lançamento. Agora, se o arquivo não for um extrato OFX do banco, o sistema diz o que recebeu e o que esperava.


## [v1.3.1] — 2026-09-28

## Correções
- Corrigimos a abertura das rotinas em novas janelas: quem entra sem marcar “manter conectado” continua autenticado enquanto usa o sistema, sem voltar inesperadamente à tela de login.

## [v1.3.0] — 2026-09-27

## Novidades
- **Confira a nota fiscal antes de emitir.** Na tela de NF-e de Saída, o botão **Prévia** abre a nota inteira do jeito que ela será enviada à Receita: quem emite e para quem, com o endereço completo; cada item com NCM, CFOP e os impostos; os totais com a conta escrita por extenso; e as parcelas com valor e vencimento. No topo fica a conferência, separando o que **impede** a emissão do que é só **atenção** — e cada linha diz em qual tela se resolve. Enquanto houver algo que impede, o botão de emitir fica bloqueado. A prévia não envia nada e pode ser aberta quantas vezes quiser. Emitir é para sempre: nota autorizada só se desfaz por cancelamento, com prazo e justificativa.
- **A nota já sabe o endereço do cliente.** Ao informar o cliente, a nota traz nome, CNPJ, inscrição estadual e o endereço do cadastro — o de entrega quando existe, senão o de cobrança. Para uma entrega pontual em outro lugar, basta digitar o endereço na própria nota.
- **Condição de pagamento com entrada e entrega, do jeito que o cliente negocia.** Agora é possível cadastrar "30% de entrada, 20% na entrega e o restante em 28/56 dias": cada parcela diz quanto leva do total e de que evento o prazo conta — emissão, entrada (no ato), entrega ou faturamento. Antes a condição só guardava os dias, e todos contavam da emissão; a segunda metade da negociação era acertada por fora do sistema.
- **A condição pode ser conferida em dinheiro antes de ser usada.** Informe um valor de referência e a data de entrega e veja as parcelas com valor e vencimento. Nada é gravado: é a conferência do cadastro.
- **O orçamento mostra quanto o cliente paga e quando.** A nova aba Pagamento resolve a condição do orçamento em parcelas com valor e data, marcando como *estimada* a parcela que depende de uma entrega ainda não confirmada.
- **Dois representantes podem receber comissão no mesmo pedido.** O representante da região e o parceiro que trouxe o cliente, cada um com o seu percentual — e o percentual muda de pedido para pedido. Cada linha diz sobre o que a comissão incide (total dos produtos ou total líquido do documento), e o sistema mostra o valor em reais de cada um. O rateio do orçamento vai junto quando ele vira pedido.
- **Produto, IPI e produto + IPI: três formas de ver o mesmo orçamento.** A capa mostra os três valores, o ST aparece em coluna própria (é cobrado por fora) e um alternador troca a coluna em destaque da grade de itens — sem conta de cabeça.
- **Novo cadastro de transportadora (VSUP0140).** RNTRC/ANTT com validade, categoria (ETC/CTC/TAC), modal, tabela de frete (piso, R$ por kg, ad valorem, GRIS e pedágio por 100 kg), seguro de carga, frota com placa, capacidade e motorista, e as regiões atendidas com prazo por UF ou faixa de CEP.
- **Cotação comparativa de frete.** Informe destino, peso e valor da carga e veja quem leva, por quanto e em quantos dias — com o frete aberto em componentes, a mais barata e a mais rápida marcadas, e quem não atende o destino listado à parte.
- **Ocorrências de entrega da transportadora.** Registre atraso, avaria, extravio e afins; a tela mostra ocorrências, atraso médio e custo dos últimos 12 meses. É o que transforma "essa transportadora atrasa" em número.

## Melhorias
- **O número da nota fiscal deixou de ser digitado à mão.** Deixe o campo em branco e o sistema usa o próximo número da sequência da empresa. Informar o número continua possível, para quem precisa retomar uma numeração existente.
- Emitir passou a pedir confirmação com o valor, o destinatário e o ambiente (produção ou homologação) à vista, porque a nota autorizada não volta atrás.
- **Estoque, MRP e Ordem de Produção deixaram de ser uma rolagem sem fim.** Cada tela foi dividida em abas pelo que a pessoa está fazendo: no Estoque, *Saldos e ATP · Movimentos · Reservas · Separação e guarda · Lotes*; no MRP, *Plano · Resultado · Item · Relatórios*; na Ordem de Produção, *Ordens · Apontamento · Etapas · Materiais* — e abrir uma ordem já leva para o apontamento.
- A conversão de unidade por item (VSUP0110) deixou de ser exclusiva do administrador: quem cadastra o item é quem sabe a conversão dele. Toda alteração continua registrada no histórico.
- A tela de conversão passou a mostrar os dois sentidos da conversão, avisa quando o par de unidades não envolve a unidade de estoque nem a de compra do item, permite alterar uma conversão já cadastrada e explica a consequência antes de excluir.
- No cadastro da condição de pagamento, a próxima parcela já vem numerada, escolher "entrada" zera e trava o prazo em dias, e o rodapé da lista diz se os percentuais fecham 100%.
- A transportadora avisa o que impede transportar antes de a expedição descobrir: habilitação ou seguro vencido, frota sem veículo ativo, tabela de frete em branco, nenhuma região cadastrada.

## Correções
- **Uma falha ao carregar a comissão podia apagar o rateio.** Se a leitura do rateio falhasse, a aba mostrava uma lista vazia e editável como se o documento não tivesse representante; incluir um e gravar apagava o rateio real. Agora a falha é dita na tela e a edição fica bloqueada até a leitura dar certo.
- **Na transportadora, limpar um valor de frete da região gravava zero.** Campo em branco significa "usa a tabela de frete da transportadora", mas virava uma cobrança de zero — diferença que só aparecia na cotação. Em branco voltou a significar "herda o padrão".
- **Depois de abrir uma transportadora não havia como voltar à comparação de frete.** A tela ficava presa no cadastro; agora existe o caminho de volta.
- **Alterar uma conversão e trocar a unidade criava outra conversão** em vez de alterar a que estava na tela, deixando a antiga para trás. As unidades identificam a conversão e passam a ficar travadas durante a alteração.
- **O botão "Autorizar" nunca aparecia numa nota nova.** A listagem de NF-e não reconhecia a situação da nota, então a nota em rascunho ficava sem ação nenhuma — não dava para emitir pela tela. E uma nota apenas *aguardando autorização* já aparecia como autorizada, oferecendo cancelamento e carta de correção. A situação agora é exibida em português e cada ação aparece na hora certa.
- **A nota fiscal saía sem o endereço do destinatário** — logradouro, bairro, município e CEP são obrigatórios, e a Receita recusaria a emissão. Nenhuma nota tinha onde guardar esses dados.
- **A nota declarava "dinheiro à vista" mesmo numa venda a prazo** e não levava as duplicatas. Agora cada parcela vai com a sua forma de pagamento e o seu vencimento.
- **O faturamento gerava um único título de 30 dias, sem cliente.** Uma venda em 28/56/84 virava uma parcela só no contas a receber, e o título não tinha dono — extrato por cliente, atrasos e limite de crédito ficavam cegos. Agora sai um título por parcela da condição de pagamento, com o cliente e o pedido.
- **Toda nota digitada nascia com o número 0.**
- **Converter parte de um orçamento criava um pedido valendo mais do que os seus itens**: a capa levava o total do orçamento inteiro.
- O aviso de "orçamento convertido em pedido" saía com todos os itens sem descrição.
- **"Manter conectado" não funcionava.** A caixa na tela de login era só um desenho: marcá-la não mudava nada, e ao reabrir o sistema a senha era pedida de novo. Agora ela vale de verdade — a sessão dura uma semana e é renovada a cada vez que você abre o sistema (até 30 dias), o e-mail do último acesso volta preenchido e a caixa continua marcada. Sem marcar, a sessão vale só enquanto o sistema está aberto e nada fica guardado no computador. Trocar a senha continua encerrando a sessão.
- **Cadastrar uma condição de pagamento não funcionava mais.** A tela devolvia um erro técnico do banco; nenhuma condição nova podia ser criada.
- **Todo plano de pagamento saía como "à vista".** O sistema lia a condição sem as parcelas, por mais parcelada que ela fosse.
- **O valor "líquido com IPI" do orçamento somava o ICMS-ST**, apesar do nome — e esse valor inflado era copiado para o pedido na conversão.
- **Converter apenas parte do orçamento levava o valor da quantidade inteira** para o item do pedido.
- **Cadastrar um representante não o vinculava à empresa**: ele existia, mas não podia ser usado em pedido nem em orçamento ("representante não encontrado na empresa autenticada").
- Cada empresa passa a ver somente as suas condições de pagamento e os seus representantes — inclusive no relatório e no acompanhamento de representantes.
- Em Serviços de Terceiros, a situação da ordem oferecia opções que o sistema recusava (Aberta, Em andamento). Agora a lista traz as situações reais — Planejada, Firme, Liberada com/sem pedido de compra, Concluída, Cancelada — e só as transições permitidas a partir da situação atual.

## [v1.2.0] — 2026-09-24

## Novidades
- **Veja em que dia a capacidade estoura.** O planejamento de capacidade ganhou um gráfico por centro de trabalho: a barra é a carga do dia, a linha tracejada é a capacidade, e o dia que passa dela salta à vista — sem comparar números linha a linha.
- **O quadro de sequenciamento virou uma linha do tempo.** Cada ordem aparece na data em que vai rodar, empilhada por recurso. Duas ordens disputando o mesmo centro no mesmo dia ficam evidentes, e o dia sem expediente e o "hoje" ficam marcados.
- **O roteiro avisa o que falta antes de você rodar o planejamento.** Ao montar as etapas, o sistema confere se cada centro tem máquina apta, tarifa por hora e prazo de terceiro — e lista o que impede o planejamento, em vez de recusar no meio do cálculo.
- **A ficha de ferramenta antecipa a troca.** Liste as ferramentas a partir de 80% da vida útil e veja quanto de cada uma já foi consumido. Iniciar uma etapa com ferramenta vencida passa a avisar.
- **Antes de inativar um item, o cadastro mostra onde ele é usado.** Você vê as montagens que consomem aquele item e decide com a informação na frente.
- **Novo perfil de acesso: Operador.** Aponta produção no chão de fábrica e enxerga só as rotinas que usa. Antes, apontar exigia a permissão de criar ordem planejada, que abre o planejamento inteiro.

## Melhorias
- **O sistema abre mais rápido.** Cada tela passou a ser carregada quando você a abre: o pacote inicial ficou quatro vezes menor e a atualização baixa só o que mudou.
- A busca de item deixou de oferecer itens inativos — e a mesma regra vale para fornecedor inativo, cliente bloqueado e máquina inativa. Eles continuam aparecendo no próprio cadastro, que é onde se reativa, e continuam identificados pela descrição nos lançamentos que já existem.
- O campo Item da barra de ferramentas ficou bem maior e acompanha o tamanho da janela: a descrição inteira do item selecionado cabe na tela, sem cortar no meio.
- Quatro telas que pediam o código do item digitado passaram a ter busca por lista: Estoque, Custo Padrão, Previsão de Demanda e Regras de Item.
- No Roteiro de Fabricação, o campo antes chamado "Máquina" passou a se chamar "Tempo de máquina". Ele sempre foi um tempo; o nome sugeria a escolha do equipamento, que é feita pelo centro de trabalho.
- A Produtividade por Máquina explica o que cada cadastro decide e mostra os dois tempos lado a lado, avisando quando eles divergem demais — o roteiro define quanto a etapa leva, a produtividade define em qual máquina, com que rendimento e com quantas paradas.
- O Histórico de Alterações passou a filtrar por período e por ação, com a opção de ver só o que foi recusado ou falhou.

## Correções
- **A lista de contas a pagar e a receber voltava "erro interno" quando havia um título sem pagamento lançado** — ou seja, no caso mais comum de todos, o de um título recém-criado.
- **O Histórico de Alterações dizia "Registrou uma ação" em todas as linhas.** Agora diz o que foi feito, em qual cadastro e se deu certo. Os filtros também não filtravam nada: a tela pedia e o sistema devolvia a lista inteira.
- A eficiência e as paradas para troca de consumível cadastradas por máquina voltaram a influenciar o planejamento dos itens que têm roteiro. Antes bastava a etapa informar tempo para esses dois dados serem ignorados, e uma peça que rende 85% numa máquina era planejada como se rendesse 100%.
- Concluir uma etapa da ordem de fabricação agora pede as horas trabalhadas e as peças produzidas. Sem esse apontamento, a vida útil das ferramentas nunca era descontada e o aviso de troca não chegava.
- Criar uma ordem de fabricação deixou de ser recusada quando uma etapa de inspeção está sem plano cadastrado. A ordem é criada e a etapa aparece marcada com a pendência.
- Item inativo deixou de ser aceito em pedido de venda, orçamento, ordem de fabricação e estrutura de produto — inclusive quando lançado por integração ou importação, que não passam pelas telas.
- Cada empresa passa a ver somente o seu financeiro: contas bancárias, plano de contas, centros de custo, títulos a pagar e a receber, movimento de caixa e apuração de impostos.

## [v1.1.30] — 2026-09-22

## Novidades
- Acompanhe início, pausa, interrupção, retomada e conclusão de cada etapa, com histórico de quem realizou a ação e quando.

## Melhorias
- Organizamos a consulta de custos em abas que preservam os campos preenchidos.
- Facilitamos a conversão de unidades com seleção das unidades disponíveis.
- Preservamos a sequência de fabricação das ordens abertas quando o roteiro é alterado.

## Correções
- Corrigimos a seleção de centros de trabalho que podia rejeitar referências já cadastradas.
- Evitamos ordens duplicadas em liberações simultâneas e entregas repetidas no estoque.
- Bloqueamos a entrega final enquanto houver etapas, inspeções ou serviços pendentes.

## [v1.1.29] — 2026-09-19

## Novidades
- **Os tempos do roteiro entram em segundos.** A ficha de fábrica diz "setup 300 s, 15 s por peça" — agora é isso que se digita. Antes era preciso dividir por 3600 à mão e lançar 0,0833 e 0,0042, e era ali que o arredondamento entrava, virando minutos perdidos num lote de 500.
- **Tutorial de roteiro em PDF** (`docs/treinamento-pratico/tutorial-roteiro.pdf`): 26 páginas montando os nove roteiros do RN 01001 do zero, com a cadeia da bucha que sai para cementação em terceiro.

## Melhorias
- **A conversão de unidade se cadastra no sentido que você sabe.** "1 barra = 6.000 mm" é o que está na nota do fornecedor; "1 mm = 0,000166667 barra" é o mesmo número e ninguém confere. A tela e a mensagem de erro passaram a mostrar o sentido legível, e o cadastro aceita qualquer um dos dois — o sistema usa a inversa.

## Correções
- **A conversão de unidade perdia precisão e dava dois números diferentes para a mesma linha.** Para 104 mm de uma barra de 6 metros, a quantidade gravada era 0,017333 e o recálculo pelo fator dava 0,017368 — meio por cento a mais, sempre para o mesmo lado, reaparecendo no consumo da ordem, no custo e no saldo do estoque.

## [v1.1.28] — 2026-09-18

## Novidades
- **O roteiro de fabricação virou seis abas.** Eram sete blocos empilhados numa rolagem só; agora cada aba responde a uma pergunta, na ordem em que se desenha um processo: biblioteca de operações, roteiros do item, etapas do roteiro, recursos e ferramentas, rede de dependências, e tempo e custo do lote.
- **Refugo por operação — a conta de quantas peças soltar.** Se o corte refuga 3% e a solda 1%, entregar 100 boas exige soltar mais na primeira etapa. A tela mostra a cascata etapa a etapa para o lote que você digitar, e o número entra no prazo, na capacidade reservada na máquina e na ordem de produção. Antes a ordem saía curta e as peças faltavam na expedição.
- **Terceirização agora se cadastra na etapa do roteiro.** Uma bucha torneada aqui, cementada num terceiro e retificada aqui é cadastrada como três etapas — a do meio com fornecedor, custo por peça e prazo. A etapa que sai da fábrica aparece destacada na grade, e o MRP gera a ordem de serviço sozinho.
- **Ponto de inspeção no roteiro.** Marque que depois de uma etapa a peça para para ser conferida, descreva o que medir, a amostra e o nível de aceitação. A ordem de produção abre o registro de inspeção ao chegar naquela etapa.
- **Documento de processo por operação.** Desenho, instrução de trabalho, ficha e norma, com a revisão vigente. A instrução genérica fica na operação e vale em todo roteiro; o desenho fica na etapa, porque é do item. O operador vê os dois juntos.
- **A tela de serviços de terceiros (VTPS0100) virou quatro abas** e passou a mostrar o que já existia sem aparecer: preço com frete, imposto e vigência, reajuste e troca de terceirizado em lote, ordens com o que foi enviado, o que voltou e o que ainda está lá, e o registro de remessa e retorno com nota e lote.

## Melhorias
- **A estrutura agora exige conversão quando a unidade difere.** Dava para cadastrar uma chapa em quilo no item e escrever "2 m²" na estrutura — e o sistema passava a reservar 2 kg. Agora a diferença só é aceita com a conversão cadastrada, e a tela mostra "2 m² = 31,4 kg" ao lado do campo. É esse valor que o MRP reserva, a ordem consome e o custo rateia.
- **O prazo do terceiro aparece separado das horas.** São dois relógios: horas de trabalho nosso (8 h por dia útil) e dias corridos no fornecedor. Somar os dois num número só dava uma conta que não batia com nenhum deles.
- **Confirmação de desativar passou a ser uma janela do sistema**, em português, dizendo qual registro será afetado e o que acontece depois — não a caixa do navegador.
- A resposta de gravar uma etapa passou a trazer a linha completa (nome da operação, centro, tempos). Antes a linha aparecia em branco até alguém recarregar a tela, e parecia que não tinha gravado.

## Correções
- **Criar roteiro com data no formato da tela falhava.** A data "17/09/2026" voltava um erro técnico sobre formato de hora. Agora a tela e a API falam a mesma língua.
- **Roteiro duplicado devolvia o erro cru do banco.** Agora explica que já existe um roteiro com aquela alternativa e o que fazer.
- **O MRP travava o plano depois de terminar com ressalvas.** O cálculo rodava inteiro, gravava as sugestões e falhava exatamente ao registrar o próprio término — e como é esse registro que libera a trava, toda tentativa seguinte de planejar respondia "já existe um cálculo em andamento", sem saída pela tela. Bastava uma ressalva (um item sem produtividade cadastrada) para o plano travar de vez.
- **Cálculo interrompido não bloqueia mais o plano.** Se o serviço reinicia no meio de um MRP, o registro ficava "rodando" para sempre. Agora ele é encerrado automaticamente e o planejamento segue.
- O refugo cadastrado na operação voltava zerado ao reabrir o cadastro. Gravava certo, mas a tela mostrava 0 — e quem "corrigisse" apagava o valor certo.

## [v1.1.27] — 2026-09-17

## Novidades
- **Simulação de margem na VCUS0200.** Antes de fechar o pedido, veja o que sobra: preço, quantidade, custo, impostos e comissão devolvem a cascata inteira — e o que o prazo de pagamento custa aparece como linha, não sumido na conta. Informando a margem desejada, a tela devolve o **preço mínimo** que a atinge, com a diferença para o preço simulado. Venda que dá prejuízo é avisada em vermelho.
- **Unidade de tempo em segundos** na produtividade por item. A ficha traz "85 s por peça" e agora é lançado direto.
- **Famílias de preparação.** Agrupe os itens que custam o mesmo para trocar na máquina e escreva a regra entre famílias — quarenta chapas pedem três regras, não mil e seiscentos pares. A tela mostra quantos pares cada família dispensa.

## Melhorias
- **O terminal de parada de máquina (VPRO1200) foi redesenhado.** A cor passa a carregar o estado: máquina parada tinge a tela de âmbar e o cronômetro fica grande o bastante para ler do outro lado do corredor. Os motivos viraram seis alvos grandes em vez de uma lista de linhas finas.
- A aba Paradas separa **"a máquina parou agora"** de **"lançar parada que já aconteceu"** — antes os dois tinham um campo "Motivo" e não dava para saber qual usar.
- O seletor de base de custo da VCUS0200 cortava o texto no meio da frase.

## [v1.1.26] — 2026-09-16

## Novidades
- **A tela de máquinas virou nove abas.** Eram sete cadastros empilhados numa rolagem só; agora cada aba responde a uma pergunta, na ordem em que a fábrica cadastra: centros de trabalho, máquinas, turnos, paradas, consumíveis, produtividade, preparação, simulador e agenda.
- **Cadastro de turnos.** Calendário por regime de trabalho, com as horas de cada turno calculadas na hora. Turno que vira o dia — 22:00 às 06:00 — é aceito e a tela avisa que termina no dia seguinte.
- **Registro de paradas de máquina.** Quebra, manutenção e parada programada, com hora exata. Antes só dava para escolher um calendário já existente; não havia como criar um nem como registrar uma quebra.
- **Cadastro de consumíveis** — gás de corte, eletrodo, arame — com a autonomia da carga e o tempo de troca. O consumo por hora fica na produtividade do item, e o simulador mostra quantas trocas a ordem vai exigir e quantos minutos a máquina fica parada nelas.
- **A produtividade ganhou forma de produção** (contínua ou ciclos fechados) e eficiência do próprio item.

## Melhorias
- A grade de recursos mostra a **jornada de cada máquina** — o calendário de turnos com o total semanal, ou as horas por dia de quem não usa calendário. É o que governa a capacidade, e antes não aparecia em lugar nenhum.
- A lista de produtividade mostra o consumo configurado de cada item.
- As sugestões do MRP mostram **em qual máquina a ordem foi alocada** e quantos minutos vai ocupar, ao lado do término previsto.
- O simulador informa a eficiência aplicada e de onde ela veio — item ou máquina.

## [v1.1.25] — 2026-09-14

## Correções
- **O portão de release passou a conferir as notas da versão que está sendo publicada.** Ele validava a seção da versão anterior, então uma nota fora do padrão só quebrava no final do pipeline — com a tag já publicada e sem instalador gerado.
- **Buscar pelo código exato abre o item certo.** Digitar `5` no campo de busca trazia `900500` na frente — o `5` está dentro dele —, e o item errado abria. Como cada produto tem a sua estrutura, a tela mostrava uma estrutura vazia e parecia que o cadastro tinha sumido. A busca agora ordena por relevância: código exato primeiro, depois começa-com, depois contém. Vale para todos os campos de seleção do sistema.

## Melhorias
- **Material prático atualizado** (15 PDFs, 334 páginas). O Dia 2 ganhou o almoxarifado endereçado — endereço, FEFO × FIFO, onda de separação, sugestão de guarda, curva ABC e transferência entre endereços —, com o roteiro dizendo de onde tirar os 10 minutos e quando pular o bloco.
- **A conta da perda está documentada.** O material dizia que o MRP "soma a perda"; a conta padrão é `base ÷ (1 − perda)`. Para 2.250 peças com 5%, são 2.368,42 — não 2.362,50. O Dia 3 passa a documentar o parâmetro 20 e as três fórmulas.
- **Mensagens de erro da estrutura** (ciclo, componente duplicado, situação em branco) entraram nos erros comuns do Dia 1, com o que fazer em cada caso.
- Corrigido o código do movimento de ajuste no material: é `ADJUSTMENT`, não `ADJUST`.

## [v1.1.23] — 2026-09-13

## Estoque e almoxarifado
- **Saldo por endereço.** O sistema sabia quanto havia de um item no almoxarifado, mas não onde. Agora o endereço entra no saldo e no movimento, e a tela mostra onde o material entrou e saiu — uma transferência aparece como `ALM-MP-A01 → ALM-MP-A02` numa linha só.
- **Separação FEFO.** O que vence antes sai antes, com a corrida e o certificado do lote na própria linha, para o separador não precisar de uma segunda tela. Lote vencido nunca é sugerido: aparece contado à parte, em vez de fingir que o saldo está disponível.
- **A lista de separação sai na ordem do galpão.** O FEFO decide qual lote; a sequência de rota decide o caminho, para não cruzar o corredor a cada linha.
- **Onda de separação.** Várias necessidades numa caminhada só, com reserva por endereço — duas ondas não prometem mais a mesma peça. A onda nasce mesmo faltando saldo, sinalizando o que não coube.
- **Sugestão de onde guardar o recebimento**, explicando o porquê: endereço fixo do item, consolidação com o que já está lá, endereço vazio da zona ou qualquer um com espaço. Endereço bloqueado nunca é sugerido e a capacidade é respeitada.
- **Transferência entre endereços**, com o lote acompanhando o material.
- **Curva ABC calculada pelo valor consumido**, não pela quantidade — mil parafusos baratos não são item A. A classe passa a definir de quanto em quanto tempo o item é contado; antes, item sem intervalo digitado à mão nunca era contado.
- **Contagem por endereço confiável.** A quantidade esperada passou a considerar o endereço; antes comparava com o saldo do almoxarifado inteiro e acusava divergência em toda contagem.
- **Validade do lote** no cadastro, que é o que ordena o FEFO. Data inválida agora é recusada com aviso, em vez de ser descartada em silêncio.

## Correções
- **Consultas por código de item não funcionavam em boa parte do sistema.** Saldo, ATP, movimentos, lotes, ficha técnica e outras telas ou davam erro com códigos como `TP-01001-A`, ou — pior — respondiam saldo zerado sem erro nenhum, o que levava a promessa de entrega errada.
- **Planejamento e fábrica calculavam a perda da estrutura de formas diferentes.** O MRP comprava uma quantidade e a ordem de produção consumia outra, e o custo saía sobre uma terceira. Agora a conta é a mesma nos quatro lugares.
- **Movimento de estoque com tipo inválido era aceito e não mexia no saldo.** O registro aparecia no extrato e o estoque não mudava. Agora é recusado com aviso.
- **Saídas de estoque ficavam com valor zero** nos relatórios de valorização, embora o saldo baixasse pelo custo certo.
- **Telas que davam "erro interno do servidor"** ao salvar — previsão de venda, contas bancárias, tabela de NCM — agora explicam o que está errado. Digitar mais caracteres do que o campo aceita também deixou de ser erro interno.
- **Campo de data recusado ao salvar** em cabeçalho de estrutura e classificação fiscal.
- **Cadastro de máquina: abrir e salvar sem mexer em nada dava erro.**
- **Ao gravar um cadastro parcial, marcações ligadas voltavam a desligadas** sozinhas (tipo de máquina e característica do configurador).
- **Alterar característica pela rotina apagava máscara, limites numéricos, fórmula e opções.**
- **Endereço agora é escolhido em modal**, como os demais códigos do sistema, em vez de digitado à mão.
- Mensagens que mostravam nome interno de campo (`item_code é obrigatório`) passaram a usar o nome que aparece na tela; mensagens sem acentuação e trechos em inglês foram corrigidos.

## Segurança
- **Funcionários e centros de custo não eram separados por empresa.** Uma empresa via — e podia alterar ou inativar — o cadastro da outra. Nenhum dado vazou até aqui, porque só há uma empresa em operação.
- A apuração de custo-padrão registrava como autor quem o cliente informasse; agora usa o usuário autenticado.

## [v1.1.22] — 2026-09-11

## Correções
- **Campos de busca não encontravam códigos com letras.** Procurar por `TP-01001-A` respondia "Nenhum resultado" e só restava digitar o código à mão. Valia para todos os campos de busca do sistema. A busca também deixou de diferenciar acentos.
- **Cadastro de item: o que você salvava voltava ao padrão ao reabrir.** Tipo de venda, tipo de IPI de venda e de compra, origem da mercadoria, unidade de compra, consumo médio, contagem cíclica e "ativo no planejamento" não eram lidos de volta — e a gravação seguinte apagava o que estava guardado. Um item de revenda virava venda sozinho. O mesmo acontecia ao copiar um item-base: esses campos não vinham junto.
- **Todo item novo nascia marcado como "Item Base".** Agora, sem marcação, o item é Genérico.
- **Estrutura de produto: o duplo clique não abria o componente.** O clique caía no campo da linha e só selecionava o texto. Agora abre a estrutura do componente — inclusive de um componente sem filhos, que é como se monta um nível novo — e há um botão de abrir na coluna Ações.
- **Ao descer um nível, a máscara usada era a do item pai**, e não a do componente.
- Origem da mercadoria oferecia apenas três opções; agora traz as nove da tabela oficial (0 a 8).

## Melhorias
- **Cadastro de item**: o campo Nome ficou maior, que é o que aparece nas listas.
- **Estrutura de produto**: código do item pai e código do filho com mais espaço, coluna "Health" renomeada para "Situação" e um botão para recolher o painel de detalhe e usar a tela inteira para a grade.
- **Botão Conferir mais completo**: além dos erros de preenchimento, aponta componente repetido, componente igual ao pai, componente fora de vigência e configuração incompleta.
- Almoxarifado de transferência, de assistência técnica, de suprimentos e grupo de inventário passaram a ter busca em vez de digitação do código.

## [v1.1.21] — 2026-09-10

## Correções
- Corrigimos o cadastro de estruturas com códigos de item alfanuméricos.
- O sistema agora mostra a causa real quando um componente não pode ser salvo.
- Evitamos inclusões duplicadas quando uma requisição é repetida.

## [v1.1.19] — 2026-09-10

## Correções
- O campo **Altura (mm)** do cadastro de item passou a aceitar espessuras decimais, como 6,35 mm, preservando o valor correto ao gravar e reabrir o item.

## [v1.1.18] — 2026-09-09

## Correções
- **Campos de busca diziam "nenhum registro cadastrado" quando na verdade a consulta tinha falhado.** Qualquer instabilidade — token expirado, rede oscilando — transformava a lista em vazia, e o vazio ficava guardado pelo resto da sessão: mesmo depois de a conexão voltar, o campo continuava mudo e só restava digitar o código de cabeça. Agora o campo mostra o que deu errado e oferece **Tentar de novo**. Vale para todos os campos de busca do sistema.
- **Máquinas e tipos de máquina não podiam ser alterados.** Não havia como corrigir nome, capacidade ou qualquer outro dado depois de cadastrar — só criar e excluir. Os dois passaram a ter alteração.
- Na fila da máquina, a **prioridade manual** era gravada e nunca reaparecia na tela; e excluir um item que não existia respondia "sucesso". Ambos corrigidos.
- A fila de uma empresa podia ser lida e alterada por outra informando o código. Todas as consultas da agenda passaram a respeitar a empresa da sessão.
- O tipo de máquina "Injeção" era recusado na gravação. "Moinho" e "Imprensa" viraram **Fresadora** e **Prensa**, que é como a fábrica chama.
- As mensagens de recusa do cadastro de item que ainda saíam em inglês foram traduzidas, e a da curva ABC passou a dizer o nome do campo na tela.

## Novidades
- **Cadastro de máquina completo (VMAQ0200).** A tela pedia sete campos; o sistema guarda vinte. Entraram centro de custo, localização no chão de fábrica, uso do recurso, marca, fornecedor, data de aquisição, responsável pela manutenção, tempo de preparação e os marcadores **gargalo** e **preferencial** — que são o que o sequenciamento usa para decidir o que roda onde. O formulário foi dividido em blocos (identificação, capacidade, chão de fábrica, aquisição) e a lista mostra os marcadores como etiquetas.
- **Cadastro de tipos de máquina na própria tela**, com alteração e o campo *exige operador* — antes só existia pela tela genérica de rotinas.
- **Telefone e e-mail do contato do fornecedor** podem ser informados junto com o contato, e aparecem na lista. Antes o contato nascia sem forma de ser contatado.

## Melhorias
- A curva ABC do item ficou como campo próprio, com as três opções explicadas — ela decide o rigor do controle de estoque, não é a classificação do item.

## [v1.1.17] — 2026-09-09

## Correções
- **Cadastro de item recusava a gravação com "classe ABC inválida"**: o campo Classificação da aba Planejamento estava ligado à lista de classificações do item, mas era gravado como curva ABC — que só aceita A, B ou C. Agora é um campo próprio, **Curva ABC**, com as três opções explicadas.
- **A busca de item base abria vazia** e obrigava a digitar o código na mão: a lista passou a aceitar tanto o marcador novo quanto os cadastros antigos e, quando nenhum item está marcado como base, mostra todos em vez de nada.
- **Fornecedor sumia da listagem depois de ser alterado**: qualquer edição devolvia o cadastro como inativo. A situação agora é carregada, aparece como a caixa **Ativo** e só muda quando você marca. O mesmo acerto vale para cliente, representante, transportadora, condição de pagamento, tabela de venda, tipo de nota, máquina, classificação fiscal e demais cadastros de apoio.
- O cargo do contato do fornecedor era descartado na gravação; o contato também passou a ter tipo e ordem.
- A quantidade de ferramentas por operação do roteiro era descartada — um jogo de quatro insertos virava um.
- O ajuste de inventário não acontecia: o sistema exigia o tipo de acerto, que a tela nunca enviava. Agora o acerto é deduzido da diferença (entrada, saída ou sem diferença) e aceita um motivo por linha.
- A conversão de unidade de item que não aceita fração recusava tudo, porque a política de arredondamento nunca era informada; o resultado também deixou de aparecer como texto técnico.
- A reprogramação de entregas ignorava os pedidos escolhidos e reprogramava a faixa inteira de datas.

## Novidades
- **Fila da máquina (VMAQ0200)**: a agenda passou a ser uma fila de verdade — dá para subir e descer a ordem, forçar prioridade sem renumerar tudo, corrigir horários, apontar o que foi produzido e remover o slot que não vai rodar.
- **Parâmetros e reajustes da venda recorrente (VVRE0200)**: dia limite de faturamento, dias de entrega, representante e plano genéricos, datas de reajuste por cliente e o reajuste em massa com simulação antes de aplicar.
- **CT-e com autorização na SEFAZ (VFIS0220)**: o conhecimento passou a aceitar os dados de emissão (trajeto, partes, tomador, produto predominante) e a ser enviado à SEFAZ pela própria tela.
- **Origem do item no pedido de compra**: cada linha pode apontar a requisição (e a linha atendida), a cotação, o contrato, a ordem planejada, o pedido de venda ou a ordem de produção que a originou.
- **Corte de forma real**: peças irregulares podem ter o contorno informado ponto a ponto, com prévia do desenho — sem ele, a peça era encaixada pelo retângulo que a envolve e sobrava material entre as curvas.
- **Restrições por classificação ou divisão de vendas**: a regra pode ser escrita uma vez para a família inteira, em vez de repetida item a item.
- **Descontos e acréscimos na tabela de preço de compra**, aplicados em cadeia, e a opção de levar o preço negociado para o valor de reposição do item.

## Melhorias
- O custo padrão passou a diluir a preparação pelo lote de referência informado, em vez de cobrar o setup inteiro de cada peça.
- O apontamento de produção aceita a data do turno (para lançar a noite na manhã seguinte), a máquina e o operador; o consumo pode ser amarrado ao apontamento e registrar o item que substituiu.
- Contas a pagar e a receber ganharam o vínculo com o pedido de compra e o pedido de venda, e as buscas de fornecedor e cliente deixaram de pedir o código digitado.
- O rateio de custos indiretos passou a aceitar a conta do plano de contas e a base de alocação (horas-máquina, área, pessoas).
- O plano de produção pode valer para todos os itens, para uma classificação ou para um item de ordem.
- A meta do grupo comercial pode ser repartida entre os clientes que o compõem.
- O lote de matéria-prima registra o fornecedor e a data de recebimento; a nota de entrada registra o CT-e do transporte e a de saída, o cupom fiscal que substitui.

## [v1.1.16] — 2026-09-07

## Novidades
- **Pedido de compra (VPDC0200)**: nova tela com capa, itens e transporte/pagamento, mostrando situação e alçada de aprovação por extenso, saldo de cada item (pedido, recebido, cancelado e a receber) e o total do pedido no rodapé.
- **Mapa de cotação**: a cotação de compras passou a montar a matriz item × fornecedor, destacando o melhor preço de cada item, quanto se economiza em relação ao segundo colocado e se compensa pulverizar ou concentrar a compra em um único fornecedor.
- **Configurador do produto (VCFG0100)**: virou um roteiro de cinco passos — conjuntos, perguntas, perguntas do item, gerar máscara e restrições — para você cadastrar as perguntas (comprimento, profundidade, cor…), amarrar as respostas ao item e gerar as máscaras dos itens configurados sem sair da tela.
- **Restrições de configuração**: as combinações proibidas agora aceitam os operadores igual, diferente, maior, menor, pertence e não pertence, explicam a precedência em português e mostram quais combinações foram bloqueadas na geração da máscara.
- **Tempo e custo do roteiro**: o roteiro de fabricação simula o lote informado e separa setup, tempo de máquina e tempo de mão de obra, mostrando o custo por peça — que cai conforme o lote cresce, como acontece na fábrica.
- **Testar fórmula na estrutura**: o cadastro de estrutura ganhou o teste de fórmula, que pergunta os valores das variáveis e mostra a quantidade bruta, arredondada, com perda e por pedido.
- **Histórico da estrutura**: dá para ver quem mudou o quê na estrutura do produto, com o antes e o depois em português.
- **Abrir item para alterar**: no cadastro de item de engenharia (VENT0200) agora é possível abrir um item já cadastrado e alterar suas informações; o código fica protegido durante a alteração.

## Melhorias
- O cadastro de item passou a gravar as pastas de planejamento, engenharia e recebimento por inteiro: lote mínimo e múltiplo, estoque de segurança, item crítico e exclusivo, classe ABC, tanque, ponto de pedido, dimensões, roteiro de conferência no recebimento e safra.
- A classificação fiscal do item (VFIS0320) foi reorganizada em blocos — chave, ICMS, ST, IPI e casos especiais — e deixou de perder informação ao abrir um registro para alterar.
- O plano de corte passou a calcular os metros de fita de borda por peça e a registrar a rastreabilidade da chapa.
- O cadastro de cliente (VCLI0530), a matriz de PIS/COFINS (VFIS0350), as metas de venda (VVND0500), a reserva de estoque, a NFS-e e a inspeção de recebimento passaram a expor os campos que o sistema já guardava, mas que não apareciam na tela.
- As buscas de item base, ferramenta, centro de custo, tipo de nota e dispositivo legal ganharam lista de pesquisa.

## Correções
- Campos que eram preenchidos na tela e descartados em silêncio na gravação — condição de pagamento do fornecedor, máscara do lote e horizonte da manutenção preventiva — agora chegam ao sistema.
- Máquinas e tipos de máquina passaram a nascer ativos, em vez de inativos.
- Perguntas do configurador e restrições que ficavam invisíveis por causa de dois códigos diferentes do mesmo item voltaram a aparecer, e as combinações proibidas voltaram a bloquear de fato.
- Situações que respondiam "erro interno do servidor" — como informar um ano inválido no gráfico de Gantt — agora explicam o que precisa ser corrigido.
- Traduzimos as mensagens que ainda chegavam em inglês nas rotinas do sistema.

## [v1.1.15] — 2026-09-05

## Melhorias
- Registros que antes apareciam como texto técnico — genealogia de lote, programa de corte, resultado do planejamento e inspeção — passaram a ser exibidos como tabelas em português.
- Campos que pediam um "id" agora mostram o nome do cadastro que você está informando.

## Correções
- Quando um cadastro não existe, o sistema informa isso claramente em vez de "erro interno do servidor".
- Cadastrar um código já usado agora avisa que o registro existe, em vez de apresentar uma falha genérica.
- A consulta de máquina deixou de trazer o tipo de máquina no lugar da máquina.
- Traduzimos as últimas mensagens que ainda chegavam em inglês e corrigimos a acentuação das demais.
- Corrigimos o Aviso de Recebimento, que exibia rótulos e botões sobrepostos e agora abre listas de busca para empresa, fornecedor, transportadora e item.

## [v1.1.14] — 2026-09-04

## Novidades
- O cadastro de estrutura de produto ganhou o botão **Configurador**: responda as perguntas do item e o sistema monta a máscara, valida as combinações proibidas e já calcula as quantidades que vêm de fórmula, aplicando tudo na estrutura.

## Melhorias
- Centralizamos o roteiro de fabricação nas telas de engenharia, com operações, precedências, recursos, ferramentas e cálculo de lead time em um lugar só.
- Os cadastros de apoio do fornecedor (tipos de fornecedor, tipos de contato e parâmetros de compras) passaram para dentro do cadastro de fornecedor, no botão **Cadastros de apoio**.
- A comparação de previsto e realizado de vendas passou a mostrar o realizado, a diferença e o percentual de aderência, podendo considerar pedidos, faturamento ou os dois.
- Traduzimos quase trezentos campos que ainda apareciam em inglês nas rotinas do sistema.
- Datas deixaram de aparecer no formato técnico e passaram a usar o seletor de dia, mês, ano e horário.
- Operações que tinham o mesmo nome dentro de uma rotina ganharam nomes distintos, deixando claro o que cada uma faz.
- As classificações fiscais de venda e compra do item agora abrem a lista de busca com todos os cadastros.
- O cadastro de fornecedor indica quando a inscrição estadual é obrigatória.
- Telas que existiam apenas repetindo outra saíram do menu e, se abertas por um atalho antigo, explicam para onde a função foi.

## Correções
- Você não é mais desconectado ao reabrir o aplicativo com uma sessão válida.
- Corrigimos a consulta dos endereços de almoxarifado da produção, que não retornava nada.

## [v1.1.13] — 2026-09-02

## Correções
- Corrigimos o cadastro de classificações em níveis para reconhecer o código da classificação pai.
- Classificações principais agora são salvas sem uma referência de pai vazia.
- Os filtros de classificação do planejamento e do MRP deixam de ser confundidos com códigos de itens.

## [v1.1.12] — 2026-09-02

## Melhorias
- Deixamos todas as telas comerciais, de engenharia, manufatura, suprimentos, almoxarifado e produção com textos em português, sem termos técnicos em inglês.
- Agora os campos de item, classificação, máscara, característica, cliente, fornecedor, representante, plano, ordem, máquina, centro de custo e afins abrem uma lista de busca com todos os cadastros, mantendo a opção de digitar o código manualmente.
- Corrigimos a exportação de relatórios em dezenas de telas, que antes exibiam "Nada para exportar".
- As mensagens de erro passaram a ser claras e em português, explicando o que ajustar em vez de mostrar códigos técnicos.

## Correções
- Corrigimos o cadastro de preços em tabelas de venda, a formação de preço e a geração em lote, que rejeitavam itens com código alfanumérico.
- Corrigimos a reativação e exclusão de divisões de vendas, a reprogramação de entrega com sugestão automática de data e o bloqueio de fornecedores.
- Corrigimos a estrutura de produto (BOM): inclusão, atualização, remoção e navegação entre os níveis com a unidade e a descrição preenchidas automaticamente.
- Corrigimos a contagem cíclica, o inventário, os saldos por almoxarifado e o cadastro de almoxarifado.
- Corrigimos a criação de políticas comerciais (desconto e frete), permitindo salvar as alterações e buscar itens e máscaras.
- Corrigimos o cadastro de grupo PDM e de roteiros de fabricação, com códigos gerados automaticamente quando não informados.

## [v1.1.11] — 2026-08-25

## Correções
- A consulta de CNPJ do cadastro de cliente agora preenche corretamente a inscrição estadual e mostra o endereço encontrado, que é salvo junto com o cadastro.

## [v1.1.10] — 2026-08-21

## Melhorias
- O sistema agora verifica a compatibilidade da versão durante todo o uso, inclusive em telas que já estavam abertas.
- Quando uma atualização for indispensável para operar com segurança, o ERP bloqueia novas operações e oferece a instalação antes de continuar.
- Atualizações compatíveis permanecem opcionais, evitando interrupções desnecessárias no trabalho.

## [v1.1.9] — 2026-08-20

## Novidades
- Adicionamos uma Central de Alertas para configurar avisos internos, acompanhar entregas de e-mail e reenviar mensagens que falharam.
- A nova rotina de Contagem Cíclica permite acompanhar e executar as conferências geradas automaticamente pelas políticas dos itens.

## Melhorias
- A consulta de CNPJ agora preenche também inscrição estadual, endereço, telefone, e-mail e demais informações cadastrais disponíveis.
- A busca de telas ficou mais precisa e coloca primeiro o código ou nome pesquisado, sem resultados repetidos ou sem relação.
- Deixamos os formulários e materiais de treinamento mais claros, com termos em português e orientações para trabalhar com autonomia.

## Correções
- Corrigimos campos e botões sobrepostos, conteúdo cortado e problemas de navegação em diferentes tamanhos de janela.
- Reforçamos a integração com itens alfanuméricos, parametrização fiscal, estoque, máquinas e plano de corte.

## [v1.1.8] — 2026-08-13

## Melhorias
- O cadastro do item agora permite selecionar o mestre fiscal e mostra os valores que serão herdados em compra e venda.
- A classificação fiscal passa a cadastrar vigência, origem, ICMS, unidades e cálculo padrão de PIS/COFINS.
- O treinamento do Dia 4 agora explica como herdar o cálculo de PIS/COFINS ou definir explicitamente Sim e Não no item.

## Correções
- Removemos a última lupa em formato de emoji e mantivemos a pesquisa profissional também nos campos alfanuméricos.

## [v1.1.7] — 2026-08-13

## Correções
- O cadastro completo de itens agora aceita códigos com letras e símbolos permitidos, além de permitir a geração automática quando o código fica vazio.
- Corrigimos campos de item no planejamento, MRP, estoque, compras, custos, engenharia e serviços para não restringirem a digitação a números.
- Itens-base e itens de embalagem passam a preservar integralmente o código comercial informado.

## [v1.1.6] — 2026-08-13

## Novidades
- Adicionamos códigos alfanuméricos aos itens, preservando letras, símbolos permitidos e zeros à esquerda em todas as rotinas.
- O calendário industrial agora pode preparar automaticamente os dias do mês sem apagar ajustes já revisados.
- A ordem de produção passa a gerar e ler códigos de barras seguros para iniciar, apontar e concluir operações.
- O cadastro de fornecedor consulta os dados do CNPJ e permite revisá-los antes de salvar.
- Relatórios de qualidade podem ser anexados ao item do fornecedor e associados à inspeção de recebimento.

## Melhorias
- As rotinas que possuem consulta e cadastro passam a abrir primeiro na busca ou listagem.
- O relatório de itens usa o espaço da página com mais segurança, evitando que a identificação da empresa seja encoberta.

## Correções
- Códigos comerciais de item deixam de ser convertidos em números nas telas de estoque, vendas, engenharia, planejamento, produção, fiscal e suprimentos.

## [v1.1.5] — 2026-08-12

## Melhorias
- A busca de telas agora coloca o resultado mais exato em primeiro lugar, facilitando abrir a rotina desejada pelo código.
- Substituímos a lupa em formato de emoji por um ícone mais profissional e consistente.
- Reorganizamos os campos em janelas menores para evitar informações juntas ou sobrepostas.
- O Histórico de Alterações ficou mais fácil de entender, mostrando quem fez a ação, quando aconteceu e qual cadastro foi afetado.

## Correções
- Centralizamos o cadastro de itens na tela completa, evitando registros incompletos em uma opção resumida.

## [v1.1.4] — 2026-08-10

## Novidades
- Adicionamos lupas para pesquisar itens, máquinas e outros cadastros relacionados sem precisar memorizar códigos.

## Melhorias
- Deixamos as rotinas operacionais mais claras, com situações, datas e informações apresentadas em português.
- A estrutura do produto agora permite escolher o item e suas máscaras já cadastradas em listas pesquisáveis.
- Ampliamos o treinamento do primeiro dia para ensinar a criação da máscara antes da estrutura do produto.

## Correções
- Removemos endereços técnicos e identificadores internos que apareciam em algumas telas.
- O responsável pelos registros passa a ser identificado automaticamente, sem solicitar códigos internos do usuário.

## [v1.1.3] — 2026-08-09

## Novidades
- Agora você pode escolher um item-base como modelo e copiar automaticamente as configurações de estoque, engenharia, planejamento, vendas, contabilidade e suprimentos.

## Melhorias
- O cadastro de itens ficou mais simples, com nomes de campos claros e sem descrições repetidas.
- Itens Genéricos e Configurados podem ser cadastrados sem item-base; quando um modelo é usado, o código e o nome do novo item são preservados.

## Correções
- As mensagens de validação do nome e do item-base passam a ser exibidas em português.

## [v1.1.2] — 2026-08-09

## Novidades
- O cadastro de itens agora salva também as informações Comerciais e Contábeis, incluindo garantia, tipo de venda, origem, CEST e unidades de compra e venda.

## Melhorias
- O cadastro de Grupo PDM passa a sugerir o próximo código automaticamente.
- A montagem da descrição técnica do item ficou mais clara, sem exibir informações em formato JSON.
- A prioridade das ordens explica claramente as faixas de quantidade e impede intervalos sobrepostos.

## Correções
- O Centro de Custo Contábil agora confere se o centro pai existe antes de salvar, evitando hierarquias quebradas.
- Códigos técnicos sem utilidade deixaram de aparecer como zero na lista de prioridades.

## [v1.1.1] — 2026-08-03

- **Correção — Cadastro de Item (VITM0100)**: o cadastro rápido deixou de gravar e passou a exibir "item name is required" após a atualização do servidor. Foi adicionado o campo **Nome**, agora obrigatório, e o item volta a ser criado normalmente.

## [v1.1.0] — 2026-07-25

- **Orçamento de Venda renovado (VVND0300)**: agora dá para editar o orçamento depois de criado, anexar documentos (até 10 MB), acompanhar todo o histórico do pedido, bloquear/liberar comercialmente e gerar o DAV/Pré-Venda. O cancelamento passa a exigir um motivo cadastrado, e o descancelamento reabre a proposta com o mesmo motivo.
- **Nova tela: Parâmetros de Orçamento (VVND0310)** — cadastre aqui os motivos de cancelamento, os padrões de comissão e as regras de frete e NFC-e da empresa. É pré-requisito para cancelar orçamentos.
- **Divisão de Vendas (VVND0100)**: novo indicador "permite condição livre", que autoriza usar no orçamento uma condição de pagamento diferente da cadastrada no cliente. Prazos, PIS e COFINS também passaram a ser editáveis — antes eram zerados sem aviso ao salvar.
- **Cadastro de Item (VITM0100)**: novo tipo **Serviço**, necessário para vender serviço com NFC-e.
- **Confirmação de download**: ao exportar um relatório ou baixar um arquivo, o sistema agora avisa que o download terminou e mostra o nome do arquivo. Antes o arquivo era salvo em silêncio.
- **Correção — Contas a Pagar e a Receber**: o painel de vencimentos mostrava R$ 0,00 em todas as faixas; agora exibe os valores reais por faixa, com o total.
- **Correção — Apuração de Impostos**: a tabela de ICMS, IPI, PIS e COFINS aparecia zerada; agora traz os valores apurados de cada imposto.
- **Correção — Previsão Estatística**: o modelo, o erro (MAPE) e as quantidades previstas não apareciam.
- **Correção — Perfil do MRP**: as colunas de ordens planejadas, ordens firmes e estoque projetado apareciam zeradas.
- **Correção — Contas Bancárias**: a coluna de saldo mostrava R$ 0,00; passa a exibir o saldo inicial (o saldo movimentado continua no Fluxo de Caixa).
- **Correções menores**: descrição e unidade do item do fornecedor, indicador de IPI do fornecedor, quantidade alocada na ordem de produção e marcação de dia útil no quadro do APS voltaram a aparecer.
- **Downloads mais confiáveis**: corrigido um problema que podia interromper o download do arquivo logo após iniciar.

## [v1.0.3] — 2026-07-20

- Visual renovado: todas as telas do sistema adotaram o novo padrão, mais organizado, consistente e fácil de ler.
- Novidades mais legíveis: o painel de novidades passa a exibir as notas de atualização já formatadas (sem símbolos técnicos na tela).
- Seu nome real passa a aparecer no topo do sistema após entrar (antes mostrava "Usuário ERP").
- Correção: no painel inicial, o relógio e as informações do topo não se sobrepõem mais.
- Exportação de listas (Excel, PDF e CSV) mais confiável.
- Segurança: o token da integração fiscal (Focus NF-e) passa a ser protegido e apenas administradores podem alterar a configuração fiscal.

## [v1.0.2] — 2026-07-16

- Correção: a trava de compatibilidade não reaparece mais ao abrir cada tela — só a janela principal valida no login; as telas abrem sem o "load" de validação.
- Novo: troca de senha direto da tela de login ("Trocar senha") — solicitar e concluir, integrado ao fluxo com aprovação de administrador.
- Novo: tela de **Novidades** (login e painel) mostrando o que cada atualização traz.
- A versão real do app passa a ser exibida no login (sem números fictícios).

## [v1.0.1] — 2026-07-16

## [v1.0.0] — 2026-07-16

- Atualizador nativo assinado, trava de compatibilidade e painel de atualização segura do backend.
