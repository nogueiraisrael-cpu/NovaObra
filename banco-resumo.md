# Banco do Nova Obra — resumo

A memória do banco para os próximos módulos e para o passo 10 (login). Linguagem simples.
Detalhe técnico de cada coluna: `PRD-BACKEND.md` e as migrations em `supabase/migrations/`.

- **Onde fica:** Supabase, projeto `nova-obra`, região São Paulo (`sa-east-1`), plano gratuito.
- **Como o app entra:** endereço e chave publicável no `.env.local` (não vai para o Git).
- **Atualizado em:** 02/11/2026 (módulo Diário de Obra, v1.0, Materiais — quadro de pedidos e estoque —, Planejamento e Medições, etapa 1).

## Quem pode o quê no banco (desde 03/11/2026, migration -18)

As regras seguem `docs/permissoes/QUEM-PODE-O-QUE.md`. Quem não fez login não lê nada. Conta pendente ou
bloqueada não lê nada. O **Engenheiro** (admin_master) vê e faz tudo, em todas as obras. O **Gerente** lê e
grava só nas obras liberadas para ele em `membros`; não vê Medições; não apaga diário, frente, obra,
funcionário, equipamento, material do catálogo nem baixa manual de estoque, nota de entrada (só a vazia que ele lançou) nem linha de nota; apaga pedido só em "Solicitar".
Funcionários e equipamentos ele vê todos (só nome e função), porque o efetivo do dia mostra quem veio de outra
obra, mas só muda os das obras dele e os sem obra. Nem o Engenheiro apaga diário fechado ou com fotos. O **Cliente** (v1.1) só vê as obras dele, nenhum lançamento ainda. O teste
`supabase/testes/permissoes.sql` confere 132 casos (último resultado: 132 de 132, em 18/12/2026). A trava "presente em duas obras" do
gerente lê as outras obras pela função `efetivo_do_dia` (só quem está em qual obra no dia).

## O que ainda falta

1. **"Quem criou" do Eng. Ricardo de exemplo:** 3 diários antigos guardam o código dele de mentira. Quando ele
   tiver login, trocar pelo real e validar as ligações de `criado_por` (hoje `not valid`).
2. **O arquivo original da planilha de medição** ainda não é guardado (`caminho_planilha` vazio).
3. **Fotos estão no Storage desde 03/11/2026** (pasta privada `fotos`): a tabela guarda só o caminho. As 10
   fotos de exemplo antigas continuam dentro do registro (`data:`) e aparecem iguais.
4. **Histórico de mudanças** (quem mudou o quê) ainda não existe.

## As tabelas (27)

Em **todas** as tabelas existem `criado_por` (quem criou, ligado a `profiles`) e `updated_at` (a última
alteração). O próprio banco preenche as duas (gatilho `privado.carimbar`): o app nunca grava essas colunas, e
ninguém troca o dono de um registro depois.

Nas quatro tabelas de Materiais (`materiais`, `pedidos_material`, `insumos`, `movimentos_estoque`) existe
`updated_at`: a hora da última alteração, que o próprio banco atualiza. O app nunca grava essa coluna.

| Tabela | O que guarda | Uma linha é… |
|---|---|---|
| `profiles` | Cada login: nome, e-mail, perfil (`admin_master`, `gerente`, `cliente`; vazio enquanto pendente) e situação (`pendente`, `ativo`, `bloqueado`). Nasce sozinha no cadastro: **o primeiro cadastro vira admin_master ativo**; os outros, pendentes. Ninguém muda o próprio perfil ou situação, e só o admin ativo muda os dos outros (gatilho no banco) | uma pessoa com login |
| `membros` | Quais obras o gerente e o cliente veem (o admin vê todas). Só o admin mexe. Some junto quando a obra é apagada (migration -24) | uma pessoa liberada numa obra |
| `obras` | Cada obra: nome, código curto (único), tipo, cidade, cliente, contrato, datas, situação, e o calendário do Planejamento (`dias_trabalho`: 0 = domingo … 6 = sábado; `feriados`) | uma obra |
| `funcionarios` | O efetivo. Nome, função e a obra onde está lotado (pode ficar sem obra) | uma pessoa da equipe (não tem login) |
| `equipamentos` | Betoneira, andaime etc.: onde está (na obra, no conserto, no depósito) e desde quando | um equipamento |
| `frentes_servico` | Cada frente de serviço de uma obra e a situação dela (parada desde quando, por quê) | uma frente |
| `rdos` | O diário de uma obra em um dia: clima, se deu para trabalhar, ocorrências, aberto/fechado | uma obra num dia |
| `rdo_efetivo` | Quem estava no dia: presente, falta, atestado, deslocado ou veio de outra obra | uma pessoa num diário |
| `rdo_equipamentos` | Como cada equipamento passou o dia: operando, parado, quebrado, ou concluído (terminou o serviço e saiu da obra nesse dia, com a observação) | um equipamento num diário |
| `rdo_frentes` | O que aconteceu em cada frente no dia (e o motivo, se parou) | uma frente num diário |
| `rdo_frente_equipe` | Quem trabalhou em qual frente naquele dia | uma pessoa numa frente num dia |
| `fotos` | As fotos do dia, ligadas à obra, ao diário e à frente | uma foto |
| `materiais` | O catálogo de materiais (nome, unidade, categoria), igual para todas as obras | um material |
| `pedidos_material` | Cada pedido de material de uma obra: quantidade, frente, prioridade, em que coluna está (Solicitar → Entregue), fornecedor, previsão, checklist de recebimento, foto da NF e o histórico de colunas com data | um lote pedido |
| `insumos` | Cada material que a obra controla no estoque, com o saldo mínimo (0 = sem mínimo) | um material numa obra |
| `movimentos_estoque` | Cada entrada ou saída do estoque: do pedido recebido/entregue, da baixa manual ou de uma linha de nota de entrada (origem `Nota`, com `nota_id`). **O saldo não é guardado: é a soma destas linhas** | uma entrada ou saída |
| `notas_entrada` | A entrada avulsa com nota (desde 17/12/2026): obra, data, o caminho da nota no Storage (`<obra>/nota-fiscal/<id>.jpg` ou `.pdf`, sempre na pasta da própria obra: CHECK da -33), fornecedor e nº (opcionais). **Sem campo de valor: o preço fica só na foto, que só o Engenheiro abre.** As linhas são Entradas em `movimentos_estoque`; apagar a nota leva as linhas | uma nota fiscal ou cupom |
| `atividades` | O Planejamento: cada atividade da EAP de uma obra, com a atividade-mãe (`pai_id`), a posição entre as irmãs (`ordem`), início, fim, avanço real (`progresso`, 0 a 100, só nas atividades sem subatividade) e se está arquivada. **O código (1, 1.2, 1.2.1), o avanço dos grupos e o previsto não são guardados: saem da posição, das filhas e das datas.** Não se apaga, se arquiva. Tem `updated_at` automático | uma atividade |
| `restricoes` | O Médio prazo: cada restrição (impedimento) de uma atividade: descrição, tipo (Material, Mão de obra, Método, Equipamento, Projeto, Segurança, Logística), prazo para resolver, responsável e se já foi resolvida (e quando). **A coluna da semana no quadro é a do prazo**: mover de semana é mudar o prazo. Tem `updated_at` automático | uma restrição |
| `semana_atividades` | O Curto prazo: como cada atividade ficou numa semana (a semana é a segunda-feira): A fazer, Em andamento ou Concluído, e se foi "não realizada" com a causa raiz. Sem linha = A fazer. **O PPC não é guardado: sai destas linhas.** Concluir põe o avanço da atividade em 100% e guarda o de antes (`progresso_antes`) para devolver se voltar | uma atividade numa semana |
| `subtarefas` | O checklist dentro de cada atividade: feita, ou não realizada com a causa raiz | uma subtarefa |
| `medicoes` | Cada medição subida por planilha, do contrato (Boletim de Medição, aba BM) ou de um empreiteiro (uma aba por medição): nº, data, período, valor no período, desconto e valor a pagar (empreiteiro), nome do arquivo e da aba, e os avisos aceitos na conferência. **Os valores são os da planilha: o app não recalcula** | uma medição |
| `medicao_itens` | Cada serviço lido da planilha de uma medição: item, etapa e subetapa (contrato), descrição, unidade, preço, quantidade prevista, contratada (= adequada), no período e acumulada, e os valores. **Saldo e % não são guardados: contratado − acumulado.** Excluir a medição apaga as linhas dela | um serviço numa medição |
| `plantas_visuais` | Gestão à Vista: a planta da obra (uma por pavimento, normalmente): nome, pavimento, o caminho da imagem no Storage (`<obra>/plantas/<id>.png`), largura e altura em pixels, e a camada de texto do PDF (`textos`, para sugerir o nome da peça). (e `conta_no_andamento`: desligue na planta substituída por revisão, para não somar em dobro)  e os **tipos de sapata** (`tipos_de_peca`: lista de peças, medidas e aço de cada tipo, os tipos apagados ainda não aplicados, se falta aplicar e a versão, que sobe a cada gravação; os números vão para o quadro de peças) | uma planta |
| `planta_etapas` | As etapas da Gestão à Vista de cada obra (Escavado, Forma, Armado, Concretado…): cor, ordem, arquivada ou não, meta e unidade (un, m², m, m³, kg, t). Iguais para todas as plantas da obra (e, para o Engenheiro, o **item do contrato** que a etapa executa, `item_medicao`, ex.: "2.1", para comparar com a medição)  e o **"calcular como"** (`calcular_como`: como a etapa sai das medidas do tipo de sapata; um serviço por obra) | uma etapa numa obra |
| `planta_marcacoes` | Cada desenho pintado na planta, **guardado como vetor** (pontos em pixels da imagem, nunca da tela): etapa (texto, não ligação: apagar a etapa não some com a marcação), data, nome da peça, quantidade (vazia = vale 1), espessura, placa e nota do caminhão. **Avançar de etapa não muda a linha: nasce outra com `substitui` apontando a anterior** (é o histórico da peça). Apagar a planta leva as marcações | um desenho, numa etapa, num dia |
| `planta_quantitativos` | Gestão à Vista: o **quadro de peças** de cada planta: quanto cada peça (S1, S2…, cada uma com nome e tamanho próprios) vale em cada etapa medida (ex.: S3 · Escavado 0,72 m³). O valor de uma marcação é calculado a partir daqui (nunca gravado na marcação); a mesma peça conta uma vez por etapa. Um valor por planta, peça e etapa; apagar a planta leva o quadro | uma peça numa etapa, numa planta |

## As travas que o próprio banco garante

Mesmo que a tela erre, o banco recusa:

- **Lista fechada com o texto exato do app** (com acento e maiúscula): situação, clima, função, etapa,
  motivo de parada etc. Um valor diferente é recusado, nunca gravado pela metade.
- **Um diário por obra por dia.**
- **Trava de duas obras:** o mesmo funcionário só fica presente em uma obra por dia.
- **Obra só se apaga vazia:** nenhuma tabela apaga em cascata junto com a obra (só `membros`), então o banco
  recusa apagar obra com qualquer lançamento ou com funcionário/equipamento lotado nela.
- **Nada pendurado na obra errada:** a linha de efetivo, de equipamento ou de frente tem que ser da
  mesma obra do diário dela; a foto tem que ser da mesma obra do diário e da frente.
- **Pedido coerente:** quantidade maior que zero; frente preenchida; de Comprado em diante exige fornecedor e
  previsão; do almoxarifado em diante exige o checklist respondido e a quantidade que chegou.
- **Estoque coerente:** cada obra tem um insumo por material; a movimentação é da mesma obra do insumo;
  um pedido gera no máximo uma entrada e uma saída; linha de origem `Nota` sempre aponta a nota (e só ela aponta),
  é sempre Entrada e é da mesma obra da nota. **O saldo nunca fica negativo:** o banco soma as
  movimentações a cada gravação e recusa a que deixaria o insumo abaixo de zero, mesmo com dois aparelhos (vale
  também ao apagar uma nota: as linhas dela saem junto e a trava confere cada uma).
- **Nota de entrada:** o Gerente lança nota e linhas nas obras dele e manda a foto, mas não abre nem apaga a foto,
  não edita a nota, não apaga nem muda linha de nota. Apagar nota é do Engenheiro; a única exceção é o "desfazer":
  quem lançou apaga a própria nota enquanto ela não tem nenhuma linha.
- **Toda linha de lançamento tem obra.** Funcionário e equipamento podem ficar sem obra.
- **Coerência:** frente parada exige motivo; frente concluída exige data; deslocado exige a obra de
  destino; terceirizado exige o empreiteiro; equipamento "na obra" exige a obra (e fora dela, não tem).

- **Gestão à Vista coerente:** a marcação é da mesma obra da planta; `substitui` só aponta marcação da mesma
  planta (apagar a anterior solta o avanço, não o apaga); um nome de etapa por obra; tipo, unidade e espessura
  só os da lista; quem cria é quem está logado (o carimbo `criado_por`, como nas outras tabelas).
  Apagar a planta leva as marcações (decisão do Israel, 16/11/2026).
- **Medição coerente:** tipo só `Contrato` ou `Empreiteiro`; empreiteiro obrigatório só no tipo Empreiteiro (e
  vazio no Contrato); um nº por contrato (ou por empreiteiro) em cada obra; a linha é da mesma obra da medição.

Testado em 01/11/2026, com 8 tentativas proibidas recusadas e nada sobrando no banco. Medições: testado em
02/11/2026 (tipo inválido, empreiteiro vazio e nº repetido recusados; nada ficou gravado).

## Dados de exemplo (seed)

`supabase-seed.sql`, na raiz: os mesmos dados de `tests/apoio/mockData.js` (os exemplos dos testes), com as duas obras de exemplo
(Casa Alto da Serra 4 e UBS Nova Esperança, que não tem equipamento de propósito). As datas são
relativas ao dia em que roda; rodar de novo não duplica nada. Medições: a UBS tem 3 do contrato
(R$ 2.418.300,00 adequado, com um serviço medido acima do adequado) e 1 da Hidro Natal; a Serra não tem
nenhuma do contrato (lista vazia de propósito) e tem 3 de empreiteiro.

## Histórico das migrations

| Arquivo | O que fez |
|---|---|
| `20261101-01-diario-de-obra.sql` | Cria as 10 tabelas, as travas acima e liga a RLS em todas |
| `20261101-02-acesso-provisorio-dev.sql` | Abria tudo, provisório; fechado pela -18 |
| `20261101-03-indices-das-ligacoes.sql` | Índices para as buscas por diário (aviso de desempenho do Supabase) |
| `20261101-04-foto-na-frente-da-mesma-obra.sql` | A foto presa a uma frente tem que ser da mesma obra dessa frente (achado da revisão de código) |
| `20261101-05-materiais.sql` | Cria `materiais` e `pedidos_material` (antecipado da v2). ⚠️ Também abertas sem login, provisório até o passo 10 |
| `20261101-06-estoque.sql` | Cria `insumos` e `movimentos_estoque` e a quantidade recebida no pedido. ⚠️ Também abertas sem login, provisório até o passo 10 |
| `20261102-07-estoque-nunca-negativo.sql` | Trava no banco: nenhuma gravação deixa um insumo com saldo negativo (achado da revisão de código) |
| `20261102-08-materiais-updated-at.sql` | `updated_at` automático nas quatro tabelas de Materiais |
| `20261102-09-planejamento-eap.sql` | Cria `atividades` (Planejamento, antecipado em 02/11/2026). A mãe é sempre da mesma obra; o fim nunca antes do início. ⚠️ Também aberta sem login, provisório até o passo 10 |
| `20261102-10-planejamento-longo-prazo.sql` | Avanço real (`progresso`) nas atividades e o calendário da obra (`dias_trabalho`, `feriados`) em `obras` |
| `20261102-11-planejamento-restricoes.sql` | Cria `restricoes` (Médio prazo). A atividade é sempre da mesma obra; resolvida sempre tem data. ⚠️ Também aberta sem login, provisório até o passo 10 |
| `20261102-12-planejamento-curto-prazo.sql` | Cria `semana_atividades` e `subtarefas` (Curto prazo). Semana sempre é segunda-feira; uma linha por atividade por semana; não realizada sempre tem causa. ⚠️ Também abertas sem login, provisório até o passo 10 |
| `20261102-13-medicoes.sql` | Cria `medicoes` e `medicao_itens` (v1.3, etapa 1). Um nº por contrato/empreiteiro por obra; a linha é da mesma obra da medição. ⚠️ Também abertas sem login, provisório até o passo 10 (e lá, só Engenheiro) |
| `20261102-14-login-perfis-e-carimbos.sql` | Cria `profiles` e `membros` com as regras definitivas, o gatilho do cadastro (primeiro = admin), a trava de perfil, as funções das regras (schema `privado`) e o carimbo `criado_por`/`updated_at` em toda tabela (substitui `tocar_updated_at`). Testado em 03/11/2026: 14 provas, nada sobrou |
| `20261103-15-gerente-so-le-nomes.sql` | Achado da revisão: o gerente lia e-mail, perfil e situação de todos. Agora cada um lê o próprio perfil, só o admin lê os outros, e os nomes da equipe saem pela função `nomes_da_equipe()` (só id e nome, para admin e gerente ativos) |
| `20261103-16-fotos-no-storage.sql` | Cria a pasta privada `fotos` no Storage (só JPEG, até 2 MB) e as regras de ler, mandar e apagar: conta ativa, nas obras que vê; o diário para Engenheiro e Gerente, a nota fiscal só para o Engenheiro. Testado em 03/11/2026 |
| `20261103-17-fotos-nome-do-arquivo.sql` | Achado da revisão: a regra das fotos passa a exigir o nome que o app gera (`<id>.jpg`); vazio, `..` ou nome livre são recusados |
| `20261103-18-rls-por-perfil-e-obra.sql` | **Fecha o banco.** Apaga as 20 regras provisórias abertas, tira tudo de quem não fez login e põe as regras do quadro por perfil e por obra (função `privado.sou_equipe`). Testado em 03/11/2026: 40 de 40 |
| `20261103-19-perfis-sem-anon.sql` | `profiles` e `membros` sem a liberação padrão para quem não fez login |
| `20261103-20-correcoes-da-revisao-rls.sql` | Achados da revisão: o gerente só mexe em movimento de pedido (não na baixa manual), só muda funcionário e equipamento das obras dele, enxerga a trava de presença pela função `efetivo_do_dia`; diário fechado ou com fotos não se apaga. Testado: 48 de 48 |
| `20261103-21-painel-de-admin.sql` | Painel de admin: perfil e situação só mudam pela função `admin-usuarios` (nem o admin muda pelo navegador). Apagar o login leva o perfil e as obras liberadas; os lançamentos não vão junto, e conta que lançou algo o banco recusa inteira |
| `20261107-22-ultimo-admin-no-banco.sql` | Achado da revisão: o banco recusa tirar o último admin ativo (bloquear, rebaixar ou apagar), com uma fila que faz dois pedidos juntos esperarem um ao outro |
| `20261107-23-funcoes-da-equipe-real.sql` | Oito funções da equipe real da HB (planilha de funcionários, 07/11): Contramestre, Encarregado, Betoneiro, Auxiliar de pedreiro, Auxiliar de serviços gerais, Almoxarife, Motorista e Operador de máquina |
| `20261116-26-funcao-calceteiro.sql` | Função Calceteiro, da equipe real da HB (planilha de funcionários, 16/11) |
| `20261116-27-gestao-a-vista.sql` | Cria `plantas_visuais`, `planta_etapas` e `planta_marcacoes` com as regras por obra (equipe lê, cria e edita; marcação e etapa a equipe apaga; planta só o Engenheiro). A pasta `fotos` passa a aceitar PNG e até 10 MB, e a regra do Storage aceita `<obra>/plantas/<id>.png|.jpg` (apagar planta, só o Engenheiro). Testado em 16/11/2026: permissões 73 de 73, gravações 12 de 12 |
| `20261116-28-gestao-a-vista-sem-anon.sql` | Achado do teste do estranho: as três tabelas nasceram com a liberação padrão para quem não fez login. Tirada (a RLS já não deixava ver nada) |
| `20261116-29-gestao-a-vista-carimbo.sql` | As três tabelas passam ao padrão das outras: `created_by` vira `criado_por` (ligado a `profiles`, preenchido pelo banco), ganham `updated_at` e o carimbo `privado.carimbar`. Testado: permissões 74 de 74, gravações 12 de 12, estranho 105 de 105, intruso sem porta aberta |
| `20261119-30-gestao-a-vista-quantitativo.sql` | Quadro de peças (`planta_quantitativos`), `planta_etapas.item_medicao` e `plantas_visuais.conta_no_andamento`. Testado em 19/11/2026: permissões 13 de 13 na parte nova, gravações 6 de 6, estranho 109 de 109, intruso sem porta aberta |
| `20261119-31-gestao-a-vista-tipos-de-peca.sql` | Sapata por tipo: `plantas_visuais.tipos_de_peca` (os tipos de sapata da planta) e `planta_etapas.calcular_como` (Escavação, Lastro, Forma, Armação ou Concreto; um por obra). Testado em 19/11/2026: gravações 6 de 6 |
| `20261217-32-entrada-com-nota.sql` | Entrada avulsa com foto da nota: `notas_entrada` (regras por obra: a equipe lê e lança; editar e apagar, o Engenheiro, salvo a nota vazia de quem lançou), `movimentos_estoque.nota_id` e a origem `Nota` (só Entrada, sempre com a nota, mesma obra; apagar a nota leva as linhas). No Storage, a nova `privado.pode_mandar_foto` deixa a equipe mandar em `<obra>/nota-fiscal/`; abrir e apagar continuam só do Engenheiro. Testado em 18/12/2026: permissões 116 de 116, gravações 74 de 74, intruso 474 fechadas e 0 abertas (17 permitidas pelo quadro), estranho 114 de 114 |
| `20261218-33-nota-em-pdf.sql` | A nota também vem em PDF (decidido em 18/12/2026): a pasta `fotos` passa a aceitar `application/pdf`, e as regras `privado.pode_foto`/`pode_mandar_foto` aceitam `<obra>/nota-fiscal/<id>.pdf` (até 10 MB; `.pdf` em `diario` e `plantas` continua recusado, pela regra do caminho; o Gerente manda, só o Engenheiro abre e apaga). `notas_entrada` ganha o CHECK `foto like obra_id/nota-fiscal/%` (a nota não aponta arquivo de outra obra nem de outra pasta). Testado em 18/12/2026: permissões 132 de 132, gravações 76 de 76, intruso 485 fechadas e 0 abertas (18 permitidas pelo quadro), estranho 114 de 114 |
