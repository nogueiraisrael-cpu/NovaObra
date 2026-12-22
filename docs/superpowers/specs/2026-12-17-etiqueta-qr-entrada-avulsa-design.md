# Entrada avulsa com foto da NF + etiqueta QR por material

Data: 17/12/2026 · Decidido pelo Israel nesta conversa.

## Por quê

Hoje o material só entra no estoque quando um pedido chega em "No almoxarifado". O que é comprado
no balcão, sem pedido, não tem como entrar, e a baixa é digitada procurando o material numa lista.
O Israel quer: lançar o que chegou com a foto da nota como comprovante, colar uma etiqueta QR em cada
material e dar saída apontando a câmera do celular. **Sem custo por uso.**

## Objetivos

1. **Entrada avulsa:** lançar uma nota (ou cupom) com uma foto e uma ou mais linhas (material,
   quantidade). Cada linha vira uma Entrada no estoque daquela obra.
2. **Etiquetas:** imprimir, numa folha A4, um QR por material do estoque da obra (um por insumo).
3. **Saída pela câmera:** botão **Ler etiqueta** no Estoque abre a câmera dentro do app; ler a
   etiqueta abre a baixa daquele material (quantidade, frente), com o saldo à vista.

## Fora deste lote (non-goals)

- Ler a nota automaticamente (IA). Decidido: a foto é só comprovante.
- Valores, financeiro da obra, cotação × composição. Ficam para outra conversa.
- Etiqueta por lote/caminhão. Decidido: uma por material da obra.
- Funcionar sem internet.

## O que faria isto dar errado mesmo funcionando (anti-goals)

- O Gerente ver o preço (a foto da nota) por qualquer caminho.
- Etiqueta de uma obra dar baixa no estoque de outra sem a pessoa perceber.
- Nota meio gravada (cabeçalho sem linhas, ou linhas sem cabeçalho) sem aviso.
- Clique duplo ou leitura dupla do QR lançar a baixa duas vezes.

## Abordagens consideradas (leitura do QR)

| | Como | Troca |
|---|---|---|
| **Leitor dentro do app (escolhido)** | Botão "Ler etiqueta" abre a câmera no app | Duas bibliotecas gratuitas (gerar e ler), carregadas só quando usadas. A pessoa não sai do app, a obra fica a mesma, igual em Android e iPhone |
| Câmera do celular | QR guarda um link; a câmera nativa abre o link | Só uma biblioteca, mas no iPhone abre sempre no Safari (login de novo para quem usa Chrome) e são dois toques |
| Só o leitor nativo do navegador | `BarcodeDetector`, sem biblioteca | Não existe no Safari do iPhone: descartado sozinho |

O Israel escolheu o leitor dentro do app. O QR guarda mesmo assim um link do app
(`<site>/?etiqueta=<insumo_id>`), para a câmera do celular servir de reserva sem custo extra.

## Permissões (decididas pelo Israel em 17/12/2026, entram no quadro, seção 8)

| Estoque: entrada avulsa | Engenheiro | Gerente |
|---|---|---|
| Lançar (material, quantidade, data, foto da NF) | pode | pode |
| Ver quantidade e data | pode | pode |
| Ver a foto da NF (mostra preço) | pode | · |
| Apagar a entrada (banco recusa saldo negativo) | pode | · |

- **Saída pelo QR = a baixa manual que já existe** (`estoque.baixa_manual`): Engenheiro e Gerente,
  sem mudança no quadro.
- **Imprimir etiquetas:** quem vê o estoque (`estoque.ver`). Etiqueta não mostra preço.
- Mudar o quadro é mudar junto: `QUEM-PODE-O-QUE.md`, `quadro.json`, `permissoes.js`, RLS e
  `supabase/testes/permissoes.sql`, no mesmo lote.

## Como funciona

### Entrada avulsa

- Em Materiais → Estoque, botão **+ Entrada com nota**. Campos: data (hoje por padrão,
  `hojeISO()`), foto da nota (obrigatória: é o comprovante), fornecedor e nº da nota (opcionais),
  e as linhas: material (do catálogo, ou "+ material novo", que o Gerente já pode criar) e
  quantidade (> 0). Pelo menos uma linha.
- Ao salvar: a foto sobe (redesenhada no aparelho por `uploadFoto`/`encolherFoto`, como as outras,
  o que tira o GPS) para `<obra_id>/nota-fiscal/<id>.jpg`; depois grava a nota e as linhas.
  O insumo do material na obra nasce na primeira entrada (`garantirInsumo`, que já existe).
- No histórico do insumo, a entrada aparece como "Entrada · Nota" (com fornecedor/nº se houver).
  Só o Engenheiro vê o botão de abrir a foto.
- Apagar (só Engenheiro): apaga a nota, as entradas dela vão junto, e depois o arquivo. O banco
  já recusa se algum saldo ficar negativo (trigger da migration -07): a tela diz qual material.

### Etiquetas

- Em Estoque, **Imprimir etiquetas**: escolhe os materiais (todos marcados por padrão) e abre uma
  folha A4 para imprimir (`window.print`), várias etiquetas por folha. Cada etiqueta: QR, nome do
  material, unidade e nome da obra (para ninguém colar na obra errada).
- O QR é do **insumo** (material numa obra), não do material do catálogo: o mesmo cimento em duas
  obras tem duas etiquetas diferentes.

### Saída pela câmera

- Em Estoque, **Ler etiqueta** abre a câmera traseira dentro do app.
- Leu uma etiqueta desta obra: abre a baixa daquele material com o saldo, quantidade, frente e
  data (hoje). Confirmar usa `registrarBaixa`, que já existe. Botão travado enquanto grava.
- Leu uma etiqueta de **outra obra que a pessoa vê**: não dá baixa; diz "Esta etiqueta é da obra X"
  e oferece trocar de obra. Etiqueta de obra que ela não vê, ou QR que não é do app: "Etiqueta não
  reconhecida".
- Sem permissão de câmera, ou câmera indisponível: a tela diz como liberar e oferece escolher o
  material na lista (o caminho de hoje).
- Aberto pelo link (câmera do celular): o app lê `?etiqueta=` ao carregar, aplica as mesmas regras
  e limpa o endereço.

## Restrições do projeto que valem aqui

- Multi-obra: a nota tem `obra_id` obrigatório, entra em `TABELAS_DA_OBRA`, regras com
  `privado.vejo_obra(obra_id)`, linha em `tests/multiobra.mjs`. As telas nunca passam `obra_id`.
- Migration nova com RLS, `grant` só para `authenticated`/`service_role` e `revoke all ... from anon`.
  Regenerar `tests/_schema-snapshot.json`. Rodar permissões, gravações, teste do estranho e intruso
  (a tabela nova entra na lista dos dois). Atualizar `banco-resumo.md`.
- Os textos de `origem` (CHECK) iguais aos de `src/lib/listas.js`.
- **Storage:** hoje `privado.pode_foto` só deixa o Engenheiro mandar, ler e apagar em
  `nota-fiscal`. O Gerente precisa **mandar** a foto sem poder **ler** nem **apagar**: separar a
  regra de mandar da de ler/apagar para esse caminho. Conferir no teste de permissões que o Gerente
  não lê o arquivo (nem pelo endereço assinado).
- Bibliotecas novas (gerar e ler QR): exceção à regra "só supabase-js", autorizada pelo Israel em
  17/12/2026. Carregar sob demanda (`import()`), versão fixa, e anotar no AGENTS.md como as outras.
- Regras puras em `src/lib/` com teste: ler o conteúdo do QR (link ou id) → insumo ou "não
  reconhecido"; validar a nota (foto, ≥1 linha, quantidade > 0, material repetido na mesma nota).

## Decisões que ficaram para o construtor

- **Como gravar a nota sem ficar pela metade.** Preferir uma função no banco que grava cabeçalho e
  linhas numa transação só. Se for em passos, seguir o padrão da medição (linhas falharam → desfaz o
  cabeçalho) e lembrar que o Gerente não apaga: o desfazer precisa funcionar para ele também.
  Registrar a escolha nas Armadilhas do AGENTS.md.
- Formato das tabelas: nova `notas_entrada` (cabeçalho) e `movimentos_estoque.nota_id` + origem
  `'Nota'`, ou outro desenho equivalente.
- Quais bibliotecas (gerar: pequena e sem dependência; ler: usar o `BarcodeDetector` quando o
  aparelho tiver, e a biblioteca só no resto). Conferir licença e segurança antes de instalar.
- Quantas etiquetas por folha e o tamanho (legível a ~30 cm por celular simples).

## Mudança de 18/12/2026: nota em PDF (decidido pelo Israel)

Testando com uma NF-e real, ela chegou em **PDF** (DANFE por e-mail), não em foto. Decidido: a entrada
aceita **foto ou PDF**. A foto segue por `uploadFoto` (encolhe, tira o GPS). O **PDF é guardado como veio**
(redesenhar como imagem de 1200 px deixa a letra da nota ilegível), em `<obra_id>/nota-fiscal/<id>.pdf`,
até 10 MB. A pasta `fotos` passa a aceitar `application/pdf`, só no caminho `nota-fiscal`. Ler e apagar
continuam só do Engenheiro; o Gerente manda. "Ver nota" abre o PDF numa aba nova (endereço assinado).
Para depois, fora deste lote: preencher a nota a partir do texto do PDF (pdf.js já está no app, sem custo).

## Chamadas minhas (para o Israel conferir)

- Foto da nota **obrigatória** na entrada avulsa.
- Fornecedor e nº da nota opcionais; **sem campo de valor** (o valor fica só na foto).
- Etiqueta só para material que já está no estoque da obra.
- Mesmo material duas vezes na mesma nota: a tela junta ou avisa (não grava duas linhas).
