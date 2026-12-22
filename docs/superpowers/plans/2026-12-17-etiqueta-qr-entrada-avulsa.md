# Entrada com nota + etiqueta QR por material — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lançar no estoque o material que chegou sem pedido, com a foto da nota como comprovante, imprimir uma etiqueta QR por material da obra e dar saída lendo a etiqueta com a câmera dentro do app.

**Architecture:** Uma tabela nova `notas_entrada` (cabeçalho: data, foto, fornecedor, nº) e as linhas viram `movimentos_estoque` com `origem = 'Nota'` e `nota_id`. O QR guarda um link `<site>/?etiqueta=<insumo_id>`; o leitor (câmera no app) e o link caem na mesma regra pura, que decide entre "baixa nesta obra", "é de outra obra" e "não reconhecida". A saída usa `registrarBaixa`, que já existe.

**Tech Stack:** React + Vite + Supabase (já em uso). Novas: `qrcode-generator` (gerar) e `jsqr` (ler, só quando o navegador não tem `BarcodeDetector`), ambas MIT e sem dependências, carregadas com `import()`.

**Spec:** `docs/superpowers/specs/2026-12-17-etiqueta-qr-entrada-avulsa-design.md`

## Global Constraints

- Regras do AGENTS.md valem inteiras: `obra_id` obrigatório, `obraAtual()` dentro de `dados.js`, telas nunca passam `obra_id`, `if` de negócio em `src/lib/`, `hojeISO()` para datas, `gravar`/`apagarDeVerdade` contra recusa calada.
- Textos do CHECK idênticos aos de `src/lib/listas.js`: `ORIGENS_MOVIMENTO = ['Pedido', 'Manual', 'Nota']`.
- Foto da nota no caminho `<obra_id>/nota-fiscal/<id>.jpg`, sempre por `uploadFoto(arquivo, 'nota-fiscal')` (encolhe e tira o GPS).
- Gerente **manda** a foto da nota, mas **não lê nem apaga** o arquivo.
- Permissões novas (decididas pelo Israel em 17/12/2026): `estoque.entrada_nota` [pode, pode, ·], `estoque.ver_foto_nota` [pode, ·, ·], `estoque.apagar_nota` [pode, ·, ·]. Saída pelo QR = `estoque.baixa_manual`. Imprimir etiquetas = `estoque.ver`.
- Bibliotecas em versão fixa (sem `^`), `npm audit` limpo para elas, anotadas no AGENTS.md como exceção autorizada em 17/12/2026.
- Nenhum campo de valor/preço. Foto obrigatória. Fornecedor e nº opcionais.
- Migration nova: `supabase/migrations/20261217-32-entrada-com-nota.sql`, com RLS, `grant` só a `authenticated`/`service_role`, `revoke all ... from anon`.
- Commit e subida só com o ok do Israel.

## Review Focus

1. **Etiqueta de outra obra lida com a obra errada aberta** → não dá baixa; diz de qual obra é e oferece trocar (teste em Task 1 e conferência na tela, Task 7).
2. **Leitura dupla do QR / toque duplo em Confirmar** → uma baixa só (botão travado enquanto grava; o leitor para a câmera na primeira leitura válida) — Task 7.
3. **Linhas da nota falham depois do cabeçalho gravado (inclusive para o Gerente)** → o cabeçalho vazio é desfeito; nada fica pela metade — Task 4 e caso no `gravacoes.sql` (Task 3).
4. **Gerente tenta abrir a foto da nota** (endereço assinado ou pela API) → recusado — `permissoes.sql` (Task 3).
5. **Apagar nota cujo material já saiu** (saldo ficaria negativo) → recusado com o nome do material — Task 4.

---

### Task 1: Regras puras da etiqueta e da nota

**Files:**
- Create: `src/lib/etiquetas.js`, `src/lib/notasEntrada.js`
- Modify: `src/lib/listas.js:52` (`ORIGENS_MOVIMENTO` ganha `'Nota'`)
- Test: `tests/etiquetas.mjs`, `tests/notasEntrada.mjs` (estilo `conferir` de `tests/estoque.mjs`)

**Interfaces:**
- Produces:
  - `linkDaEtiqueta(site: string, insumoId: string) -> string` → `${site}/?etiqueta=${insumoId}`
  - `lerEtiqueta(texto: string) -> string | null` → o `insumo_id` (uuid) de um link do app **ou** de um uuid puro; `null` para o resto.
  - `destinoDaEtiqueta(insumoId, { obraAtualId, insumosDaObra: {id}[], obraDoInsumo: {id, nome} | null }) -> { tipo: 'baixa' } | { tipo: 'outra_obra', obra: {id, nome} } | { tipo: 'desconhecida' }`
  - `validarNota({ foto, data, linhas: {material_id, quantidade}[] }, hoje: string) -> { [campo]: frase }` (vazio = ok)
  - `juntarLinhas(linhas) -> linhas` (mesmo material somado numa linha só)

- [ ] **Step 1: Testes que falham**

```js
conferir('link ida e volta', lerEtiqueta(linkDaEtiqueta('https://x.app', U1)), U1)
conferir('uuid puro', lerEtiqueta(U1), U1)
conferir('link de qualquer host com ?etiqueta=', lerEtiqueta(`http://localhost:5173/?etiqueta=${U1}`), U1)
conferir('link sem o parâmetro', lerEtiqueta(`https://x.app/?material=${U1}`), null)
conferir('parâmetro que não é uuid', lerEtiqueta('https://x.app/?etiqueta=abc'), null)
conferir('texto qualquer', lerEtiqueta('CIMENTO 50KG'), null)
conferir('vazio', lerEtiqueta(''), null)
conferir('desta obra', destinoDaEtiqueta(U1, { obraAtualId: 'o1', insumosDaObra: [{ id: U1 }], obraDoInsumo: null }), { tipo: 'baixa' })
conferir('de outra obra que vejo', destinoDaEtiqueta(U2, { obraAtualId: 'o1', insumosDaObra: [{ id: U1 }], obraDoInsumo: { id: 'o2', nome: 'Serra' } }), { tipo: 'outra_obra', obra: { id: 'o2', nome: 'Serra' } })
conferir('que não vejo', destinoDaEtiqueta(U3, { obraAtualId: 'o1', insumosDaObra: [{ id: U1 }], obraDoInsumo: null }), { tipo: 'desconhecida' })
conferir('nota sem foto', Object.keys(validarNota({ foto: null, data: HOJE, linhas: [L1] }, HOJE)), ['foto'])
conferir('nota sem linhas', Object.keys(validarNota({ foto: 'f', data: HOJE, linhas: [] }, HOJE)), ['linhas'])
conferir('quantidade zero', Object.keys(validarNota({ foto: 'f', data: HOJE, linhas: [{ material_id: 'm1', quantidade: '0' }] }, HOJE)), ['linhas'])
conferir('data no futuro', Object.keys(validarNota({ foto: 'f', data: '2099-01-01', linhas: [L1] }, HOJE)), ['data'])
conferir('mesmo material junta', juntarLinhas([{ material_id: 'm1', quantidade: '2' }, { material_id: 'm1', quantidade: 3 }]), [{ material_id: 'm1', quantidade: 5 }])
```

`lerEtiqueta` aceita link de **qualquer** host com `?etiqueta=<uuid>` (o site muda entre local, prévia e produção). A segurança não vem do link: é a RLS que diz se a pessoa vê aquele insumo.

- [ ] **Step 2:** `node tests/etiquetas.mjs` e `node tests/notasEntrada.mjs` → falham (módulo não existe).
- [ ] **Step 3:** Implementar. Quantidade com `lerQuantidade`/`filtrarQuantidade` de `materiais.js` (aceita vírgula). Somas sem erro de ponto flutuante como `saldoDe` faz.
- [ ] **Step 4:** Os dois testes passam; `node tests/run.mjs` verde.

---

### Task 2: Quadro de permissões

**Files:**
- Modify: `docs/permissoes/QUEM-PODE-O-QUE.md` (3 linhas em "Estoque" + seção 8: "17/12/2026, Israel: entrada com nota; o Gerente lança e manda a foto, mas não vê (mostra preço) nem apaga"), `docs/permissoes/quadro.json`, `src/lib/permissoes.js:82-85`, `docs/permissoes/quem-pode-o-que.html` se for gerado a partir do JSON (conferir como as linhas atuais chegaram lá).
- Test: `tests/permissoes.mjs` (já confere código × JSON)

**Interfaces:**
- Produces: ações `estoque.entrada_nota`, `estoque.ver_foto_nota`, `estoque.apagar_nota`, perguntadas por `posso(acao)`.

- [ ] **Step 1:** Adicionar as três no JSON (assunto "Estoque", ações "Lançar entrada com nota", "Ver a foto da nota" com condição "mostra preço", "Apagar entrada com nota" com condição "o banco recusa saldo negativo").
- [ ] **Step 2:** `node tests/permissoes.mjs` → falha (código não tem as ações).
- [ ] **Step 3:** Adicionar em `QUADRO` de `permissoes.js` e no `.md`.
- [ ] **Step 4:** `node tests/permissoes.mjs` → passa.

---

### Task 3: Banco — migration -32, regras e testes SQL

**Files:**
- Create: `supabase/migrations/20261217-32-entrada-com-nota.sql`
- Modify: `tests/_schema-snapshot.json` (regenerado), `banco-resumo.md` (tabela nova, coluna nova, trava nova, linha no histórico), `supabase/testes/permissoes.sql`, `supabase/testes/gravacoes.sql`, `supabase/testes/intruso.sql`, `teste-do-estranho.mjs` (`TABELAS` ganha `'notas_entrada'`), `supabase-seed.sql` (uma nota na UBS com 1 linha; a Serra sem nenhuma)

**Interfaces:**
- Produces:
  - `notas_entrada(id uuid pk, obra_id uuid not null → obras, data date not null, foto text not null, fornecedor text, numero text, criado_por, created_at, updated_at)` com o carimbo das outras tabelas (migration -14), `unique (id, obra_id)`, índice `(obra_id, data)`.
  - `movimentos_estoque.nota_id uuid`, FK `(nota_id, obra_id) → notas_entrada(id, obra_id) on delete cascade`; CHECK de `origem` com `'Nota'`; CHECK `(origem = 'Nota') = (nota_id is not null)` e `origem <> 'Nota' or tipo = 'Entrada'`.
  - Regras de `notas_entrada`: ler/criar = `sou_equipe() and vejo_obra(obra_id)`; editar = só admin; apagar = admin, **ou** quem criou enquanto a nota não tem nenhum movimento (é o "desfazer" do Gerente quando as linhas falham).
  - `movimentos_estoque`: a regra de apagar continua (Gerente só apaga origem `'Pedido'`); o Gerente insere `'Nota'` pela regra `equipe_cria` que já existe.
  - Storage: nova `privado.pode_mandar_foto(nome)` = `pode_foto(nome)` **ou** (`partes[2] = 'nota-fiscal'` e `sou_equipe()` e `vejo_obra(partes[1])`, nas mesmas checagens de formato); a regra `fotos_mandar` passa a usar ela. Ler e apagar continuam em `pode_foto` (nota só admin). `revoke execute ... from public, anon`, `grant execute ... to authenticated, service_role`. Partir do `pode_foto` mais recente (migration -27, linha 145), não da -16.

- [ ] **Step 1: Casos novos em `permissoes.sql`** (formato dos existentes; tudo dentro da transação desfeita):
  Gerente cria nota e movimento `'Nota'` na obra dele → ok; na obra que não é dele → recusado. Gerente lê `notas_entrada` da obra dele → vê. Gerente apaga nota **com** movimento → 0 linhas; apaga nota **vazia que ele criou** → 1 linha; apaga nota vazia de outro → 0. Gerente apaga movimento `'Nota'` → 0. Gerente muda `origem` de `'Nota'` para `'Pedido'` → 0. Storage como Gerente: `insert` em `<obra dele>/nota-fiscal/x.jpg` → ok; `select` do mesmo → 0; `delete` → 0; `<obra de outro>/nota-fiscal/x.jpg` → recusado. Engenheiro apaga nota com movimento → apaga as linhas junto. Pendente/bloqueado/cliente → nada.
- [ ] **Step 2: Casos em `gravacoes.sql`:** nota com fornecedor acentuado e quantidade `12.50` volta igual; movimento `'Nota'` sem `nota_id` → recusado; `'Nota'` com tipo `Saída` → recusado; apagar nota cujo saldo ficaria negativo → recusado pela trava da -07 (`saldo_negativo`).
- [ ] **Step 3:** Escrever a migration e aplicar pelo conector (`apply_migration`, mesma letra do arquivo).
- [ ] **Step 4:** Rodar `permissoes.sql`, `gravacoes.sql`, `intruso.sql` (execute_sql) → "RESULTADO: N de N" nos três; `node teste-do-estranho.mjs` → 100% 🔒. Advisors do Supabase conferidos e explicados.
- [ ] **Step 5:** Regenerar o retrato (`information_schema.columns`), atualizar `banco-resumo.md`, rodar o seed de novo (não duplica). `node tests/run.mjs` → `check-grants` e `check-schema` verdes.

---

### Task 3b: Nota em PDF no Storage (decidido em 18/12/2026)

**Files:**
- Create: `supabase/migrations/20261218-33-nota-em-pdf.sql`
- Modify: `supabase/testes/permissoes.sql`, `banco-resumo.md`, `tests/_schema-snapshot.json` só se mudar coluna

**Interfaces:**
- Produces: a pasta `fotos` aceita `application/pdf` (além do que já aceita, mantendo o limite de 10 MB); `pode_foto`/`pode_mandar_foto` aceitam `<obra>/nota-fiscal/<id>.pdf` e continuam recusando `.pdf` em qualquer outro módulo (`diario`, `plantas`).

- [ ] **Step 1:** Casos em `permissoes.sql`: Gerente manda `<obra dele>/nota-fiscal/x.pdf` → ok; lê → 0; Engenheiro lê → ok; Gerente manda `<obra>/diario/x.pdf` → recusado.
- [ ] **Step 2:** Migration (sem editar a -32, já aplicada); aplicar pelo conector; rodar `permissoes.sql`, `intruso.sql`, `node teste-do-estranho.mjs`; advisors.

---

### Task 4: Camada de dados

**Files:**
- Modify: `src/lib/dados.js` (`TABELAS_DA_OBRA` ganha `'notas_entrada'`; funções abaixo, perto de `registrarBaixa`), `tests/apoio/bancoMemoria.js` (tabela nova, regra de apagar nota com movimento, cascade dos movimentos), `tests/apoio/mockData.js` (uma nota na UBS), `tests/multiobra.mjs` (linha nova), `tests/estoque.mjs` ou novo `tests/notasEntradaDados.mjs`
- Interfaces:
  - Consumes: `validarNota`, `juntarLinhas` (Task 1); `garantirInsumo`, `uploadFoto`, `comEndereco`, `apagarArquivos`.
  - Produces:
    - `subirNota(arquivo: File) -> { ok: { caminho } } | { erro }` — imagem: igual a `uploadFoto(arquivo, 'nota-fiscal')`; PDF (`application/pdf`): sobe como veio, `contentType: 'application/pdf'`, caminho `<obra>/nota-fiscal/<uuid>.pdf`, recusa acima de 10 MB com frase. Qualquer outro tipo: "Mande uma foto ou o PDF da nota." Conferir que `caminhoEhDe` e `estaNoStorage` aceitam o `.pdf` (teste).
    - `lancarNota({ foto: caminho, data, fornecedor, numero, linhas }) -> { ok: nota } | { erro }` — valida; grava o cabeçalho; garante o insumo de cada material; grava **todas** as linhas num `inserirVarios` só (um pedido = um INSERT = tudo ou nada); se as linhas falharem, `apagarDeVerdade` do cabeçalho e devolve a frase do erro.
    - `apagarNota(notaId) -> { ok: true } | { erro }` — só a obra atual; `apagarDeVerdade('notas_entrada', …)` (as linhas vão junto); depois `apagarArquivos([nota.foto], obraId, 'nota-fiscal')`. `saldo_negativo` vira "O estoque de <material> ficaria negativo: esse material já saiu da obra."
    - `obterHistoricoInsumo` passa a trazer, em cada movimento `'Nota'`, `nota: { fornecedor, numero, foto_url }`, com `foto_url` só quando `posso('estoque.ver_foto_nota')` (para o Gerente nem se pede o endereço).
    - `localizarEtiqueta(insumoId) -> { ok: { obra: {id, nome} | null } }` — o insumo e a obra dele, só entre as obras que a pessoa vê (a RLS filtra; aqui é uma leitura de `insumos` por `id`, exceção de regra de negócio como a trava de presença — anotar no comentário).

- [ ] **Step 1: Testes que falham** (banco em memória): lançar nota com 2 materiais → 2 entradas e saldo sobe; o mesmo material 2× vira 1 linha; nota sem foto → `{ erro }` e nada gravado; linhas falham (forçar no banco em memória) → cabeçalho some; Gerente lança na obra dele → ok; apagar nota com material já baixado → frase com o nome; histórico do Gerente sem `foto_url`; nota da UBS não aparece com a obra Serra aberta (`multiobra.mjs`); `localizarEtiqueta` de insumo da Serra com a UBS aberta → devolve a Serra.
- [ ] **Step 2:** Rodar → falham.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `node tests/run.mjs` verde (inclui `check-schema`, `recusaCalada`, `multiobra`).

---

### Task 5: Bibliotecas do QR e a folha de etiquetas

**Files:**
- Modify: `package.json` (`qrcode-generator`, `jsqr` em versão exata, ver a atual com `npm view`), `AGENTS.md` (terceira exceção, autorizada em 17/12/2026, para que serve e "carregada sob demanda")
- Create: `src/screens/etiquetas.jsx`
- Modify: `src/screens/estoque.jsx` (botão **Imprimir etiquetas** quando `posso('estoque.ver')` e há insumos), CSS de impressão onde o app guarda o CSS (`@media print`: some tudo menos a folha)

**Interfaces:**
- Consumes: `linkDaEtiqueta` (Task 1), lista de insumos que a aba já tem.
- Produces: componente `FolhaEtiquetas({ linhas, obraNome, aoFechar })`.

- [ ] **Step 1:** Instalar com versão fixa; `npm audit` sem aviso dessas duas; conferir licença MIT no `package.json` delas.
- [ ] **Step 2:** Tela: lista com caixinhas (todas marcadas), botão **Imprimir**. Folha A4, 3 colunas × 7 linhas (21 por folha); cada etiqueta: QR (gerado em SVG por `qrcode-generator`, nível de correção M), nome do material, unidade, nome da obra. O site do link é `window.location.origin` (lido na tela, passado para `linkDaEtiqueta`).
- [ ] **Step 3:** `npm run build` e `npm run lint` limpos; conferir no navegador que o `import()` só acontece ao abrir a folha (aba Rede).

---

### Task 6: Tela "+ Entrada com nota"

**Files:**
- Create: `src/screens/entradaNota.jsx`
- Modify: `src/screens/estoque.jsx` (botão **+ Entrada com nota** quando `posso('estoque.entrada_nota')`; histórico mostra "Entrada · Nota · <fornecedor> nº <numero>" e, só para quem tem `foto_url`, **Ver nota**; botão **Apagar nota** quando `posso('estoque.apagar_nota')`), o texto do `Vazio` ("…ou lance uma entrada com nota.")

**Interfaces:**
- Consumes: `uploadFoto(arquivo, 'nota-fiscal')`, `lancarNota`, `apagarNota`, `validarNota`, catálogo de materiais e "+ material novo" do jeito que o pedido já faz (`materialEscrito`).

- [ ] **Step 1:** Formulário: foto (câmera ou galeria) **ou PDF** (`accept="image/*,application/pdf"`, sobe por `subirNota`; PDF escolhido mostra o nome do arquivo, não miniatura; **Ver nota** abre o PDF numa aba nova), data (`hojeISO()`), fornecedor, nº, linhas (material + quantidade, **+ linha**). Erros por campo vindos de `validarNota`. **Salvar** travado enquanto sobe a foto e grava.
- [ ] **Step 2:** Ordem: sobe a foto → `lancarNota`. Se a foto falhar, nada grava e a tela diz. Se `lancarNota` falhar, a tela mostra a frase e mantém o formulário preenchido.
- [ ] **Step 3:** `npm run check` verde.

---

### Task 7: Leitor de etiqueta e o link `?etiqueta=`

**Files:**
- Create: `src/screens/lerEtiqueta.jsx`
- Modify: `src/screens/estoque.jsx` (botão **Ler etiqueta** quando `posso('estoque.baixa_manual')`; a baixa aberta a partir de um insumo já escolhido), a shell que lê o endereço ao abrir (onde o app monta `ObraProvider`/`AppEngenheiro`), usando `trocarObra` de `ObraContext.jsx`

**Interfaces:**
- Consumes: `lerEtiqueta`, `destinoDaEtiqueta` (Task 1), `localizarEtiqueta` (Task 4), `registrarBaixa` (existente), `trocarObra`.

- [ ] **Step 1:** Câmera traseira (`getUserMedia({ video: { facingMode: 'environment' } })`), `BarcodeDetector` se existir, senão `jsqr` via `import()` lendo quadros de um `<canvas>`. Na **primeira** leitura válida: parar a câmera e decidir com `destinoDaEtiqueta`.
- [ ] **Step 2:** `baixa` → abre a baixa do insumo (saldo, quantidade, frente, data hoje), **Confirmar** travado enquanto grava. `outra_obra` → "Esta etiqueta é da obra <nome>." + **Trocar para <nome>** (troca e reabre a baixa daquele insumo depois de remontar). `desconhecida` → "Etiqueta não reconhecida." + **Ler de novo**.
- [ ] **Step 3:** Sem permissão de câmera / sem câmera: frase dizendo como liberar no navegador + **Escolher na lista**. Fechar a tela sempre desliga a câmera (`track.stop()`), inclusive ao trocar de obra.
- [ ] **Step 4:** Ao abrir o app com `?etiqueta=<id>`: depois do login e de as obras carregarem, mesma decisão; limpa o endereço com `history.replaceState`. O id **não** vai para o `localStorage`.
- [ ] **Step 5:** `npm run check` verde.

---

### Task 8: Conferência e página de testes

- [ ] **Step 1:** `npm run check` → zero avisos, todos os testes.
- [ ] **Step 2:** No navegador (`npm run dev` pelo preview), como Engenheiro: lançar nota, ver a entrada, imprimir etiquetas (prévia de impressão), ler uma etiqueta exibida noutra tela/print, dar saída; **trocar de obra com cada tela aberta**. Lido com celular que eu não tenho: dizer ao Israel o que ficou sem conferir.
- [ ] **Step 3:** `/code-review` (o lote toca `dados.js`, RLS e migration) e corrigir o que for real.
- [ ] **Step 4:** Itens na página **Testes do Nova Obra** (mesmo link): lançar nota (Engenheiro e Gerente), F5 mantém, Gerente não abre a foto, apagar nota, apagar nota com material já baixado, imprimir etiquetas, ler etiqueta desta obra, de outra obra, QR estranho, toque duplo, câmera negada, link pela câmera do celular. Cada um com conta, passos, esperado e como desfazer.
- [ ] **Step 5:** Linha no `docs/DIARIO.md` só quando os itens passarem. Commit e "sobe pro GitHub" só com o ok do Israel.
