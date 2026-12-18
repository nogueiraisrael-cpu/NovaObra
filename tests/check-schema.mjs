// CHECK-SCHEMA: código x colunas do banco real (tests/_schema-snapshot.json).
//
// Pega o erro mais silencioso da camada de dados: o código pede ou grava uma
// coluna que o banco não tem, e a tela só mostra vazio ou "não foi possível salvar".
//
// Como confere: roda TODAS as funções de src/lib/dados.js no banco em memória,
// que anota cada coluna usada em filtro (das leituras e das alterações) e em
// gravação (insert/update); depois compara com o retrato do banco. Não confere a
// coluna que o código só LÊ do resultado (ex.: rdo.fechado_em): essa aparece na tela.
// Se uma função do percurso devolver erro, a régua reprova: erro calado pularia
// as colunas dela sem ninguém ver.
// Confere ainda que os dados de exemplo (mockData) só têm colunas que existem,
// e que nenhum arquivo além de dados.js chama supabase.from(...).
//
// Depois de QUALQUER migration, regenere o _schema-snapshot.json (o agente tira
// do banco com uma consulta em information_schema.columns). Retrato velho passa
// verde mentindo.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as dados from '../src/lib/dados.js'
import { criarMock } from './apoio/mockData.js'
import { reiniciarMock } from './apoio/bancoMemoria.js'
import { hojeISO, somarDias } from '../src/lib/datas.js'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const schema = JSON.parse(fs.readFileSync(path.join(aqui, '_schema-snapshot.json'), 'utf8'))
const problemas = []

// A camada de dados, com um vigia: toda função que devolver { erro } vira problema.
const d = new Proxy(dados, {
  get(alvo, nome) {
    const f = alvo[nome]
    if (typeof f !== 'function' || nome.startsWith('_')) return f
    return async (...args) => {
      const r = await f(...args)
      if (r?.erro) problemas.push(`[PERCURSO] ${nome} falhou: ${r.erro}`)
      return r
    }
  },
})

// 1) Percorre a camada de dados inteira, como um dia de uso.
reiniciarMock(d)
await d.entrar('eng@novaobra.test', 'x')
await d.listarObras()
await d.listarResumoObras()
await d.listarQuadroEfetivo()
const nova = await d.salvarObra({ nome: 'Obra de conferência', codigo: 'conf', tipo: 'Licitação', cidade: 'Natal', data_inicio: '2026-01-10', situacao: 'Em andamento' })
await d.salvarObra({ ...nova.data, nome: 'Obra de conferência 2' })
const descartavel = await d.salvarObra({ nome: 'Obra para apagar', codigo: 'apagar', tipo: 'Licitação', cidade: 'Natal', data_inicio: '2026-01-10', situacao: 'Em andamento' })
await d.apagarObra(descartavel.data.id)
for (const obra of ['obra-ubs', 'obra-serra']) {
  d.definirObraAtual(obra)
  await d.obterRdoHoje()
  await d.salvarRdo({ clima_manha: 'Nublado', observacoes: 'conferência' })
  await d.listarEfetivoHoje()
  await d.listarEquipamentosHoje()
  await d.listarFrentes()
  await d.listarDestinosDeslocamento()
  await d.listarFuncionariosParaTrazer()
  await d.listarPessoas()
  await d.listarEquipamentos()
  await d.listarDiarios()
}
await d.marcarEfetivo('f-paulo', 'Presente')
await d.marcarEfetivo('f-bruno', 'Deslocado', 'obra-ubs')
await d.marcarEfetivo('f-bruno', 'Presente')
await d.trazerFuncionario('f-geraldo')
await d.devolverFuncionario('f-geraldo')
await d.marcarEquipamentoDia('e-betoneira', 'Quebrado', 'Correia')
await d.mandarEquipamentoParaObra('e-fachadeiro')
await d.mandarEquipamentoParaDeposito('e-fachadeiro')
await d.salvarEquipamento({ nome: 'Serra circular', codigo: 'SC-1', nesta_obra: true })
const frente = await d.salvarFrente({ nome: 'Conferência', etapa: 'Alvenaria', executor: 'Terceirizado', empreiteiro: 'Fulano' })
await d.obterPreenchimento(frente.data.id)
await d.salvarPreenchimento('fs-revest', { situacao: 'Parada', motivo_parada: 'Chuva', descricao: 'x', equipe: ['f-joao'], fotos: [{ caminho: 'data:,', legenda: 'l' }] })
await d.mudarEquipeDaFrente('fs-hidro', 'f-joao', true)
await d.mudarEquipeDaFrente('fs-hidro', 'f-joao', false)
await d.resumoFechamento()
await d.fecharRdo()
const dias = (await d.listarDiarios()).data
await d.obterDiario(dias[0].id)
await d.listarQuadroMateriais()
const pedido = await d.salvarPedido({ material_id: 'mat-areia', quantidade: '2,5', frente: 'Conferência', prioridade: 'Crítico' })
await d.moverPedido(pedido.data.id, 'Em cotação')
await d.moverPedido(pedido.data.id, 'Comprado', { fornecedor: 'Areal', previsao_entrega: somarDias(hojeISO(), 3) })
await d.moverPedido(pedido.data.id, 'No almoxarifado', { qtd_bate_nf: false, qtd_recebida: '2', estado_ok: false, avarias: 'Saco rasgado', foto_nf: 'data:,' })
await d.moverPedido(pedido.data.id, 'Comprado')
await d.moverPedido(pedido.data.id, 'No almoxarifado', { qtd_bate_nf: true, estado_ok: true })
await d.moverPedido(pedido.data.id, 'Entregue', { frente: 'Conferência' })
await d.moverPedido(pedido.data.id, 'No almoxarifado')
await d.moverPedido(pedido.data.id, 'Entregue', { frente: 'Conferência' })
const { estoque } = (await d.listarQuadroMateriais()).data
const insumo = estoque.find((l) => l.saldo > 0)
const baixa = await d.registrarBaixa({ insumo_id: insumo.id, quantidade: '1', frente: 'Conferência', data: hojeISO() })
await d.obterHistoricoInsumo(insumo.id)
await d.desfazerBaixa(baixa.data.id)
const notaConf = await d.lancarNota({ foto: 'obra-serra/nota-fiscal/00000000-0000-4000-8000-0000000000aa.pdf', data: hojeISO(), fornecedor: 'Conferência', numero: '1', linhas: [{ material_id: insumo.material_id, quantidade: '2' }] })
await d.obterHistoricoInsumo(insumo.id)
await d.localizarEtiqueta(insumo.id)
await d.subirNota(new File(['%PDF-1.4'], 'nota.pdf', { type: 'application/pdf' }))
await d.apagarNota(notaConf.data.id)
await d.salvarMinimo(insumo.id, '3')
// Só pedido em Solicitar se apaga: o de cima já foi entregue.
// Material escrito à mão: grava no catálogo (nome, unidade, categoria, ativo).
await d.salvarPedido({ manual: true, material_nome: 'Conferência', unidade: 'un', categoria: 'Acabamento', quantidade: '1', frente: 'Conferência', prioridade: 'Normal' })
const desistido = await d.salvarPedido({ material_id: 'mat-areia', quantidade: '1', frente: 'Conferência', prioridade: 'Normal' })
await d.apagarPedido(desistido.data.id)
await d.listarPlanejamento()
await d.salvarProgresso('at-reb-int', '55')
const rs = await d.salvarRestricao({ atividade_id: 'at-aca-pin', descricao: 'Conferência', tipo: 'Logística', prazo: hojeISO(), responsavel: 'Eu' })
await d.salvarRestricao({ ...rs.data, descricao: 'Conferência 2' })
await d.moverRestricao(rs.data.id, 1)
await d.moverRestricao(rs.data.id, -1)
await d.resolverRestricao(rs.data.id)
await d.resolverRestricao(rs.data.id, false)
await d.apagarRestricao(rs.data.id)
const { segundaDaSemana } = await import('../src/lib/planejamento.js')
await d.marcarNaoRealizada('at-reb-fach', segundaDaSemana(hojeISO()), 'Clima')
await d.moverNaSemana('at-reb-fach', segundaDaSemana(hojeISO()), 'Concluído')
await d.moverNaSemana('at-reb-fach', segundaDaSemana(hojeISO()), 'A fazer')
await d.marcarNaoRealizada('at-reb-fach', segundaDaSemana(hojeISO()), null)
const st = await d.criarSubtarefa('at-reb-fach', 'Conferência')
await d.marcarSubtarefa(st.data.id, { feita: true })
await d.marcarSubtarefa(st.data.id, { causa: 'Projeto' })
await d.marcarSubtarefa(st.data.id, { causa: null })
await d.apagarSubtarefa(st.data.id)
await d.importarCronograma([{ chave: '1', paiChave: null, ordem: 0, titulo: 'Conferência', data_inicio: hojeISO(), data_fim: hojeISO() }, { chave: '1.1', paiChave: '1', ordem: 0, titulo: 'Conferência 2', data_inicio: hojeISO(), data_fim: hojeISO() }], 'adicionar')
await d.salvarCalendario({ dias: [1, 2, 3, 4, 5, 6], feriados: ['2026-11-20'] })
const ativ = await d.salvarAtividade({ titulo: 'Conferência', data_inicio: hojeISO(), data_fim: hojeISO(), pai_id: 'at-aca' })
await d.salvarAtividade({ ...ativ.data, titulo: 'Conferência 2', pai_id: '' })
await d.moverAtividade(ativ.data.id, -1)
await d.arquivarAtividade(ativ.data.id)
await d.arquivarAtividade(ativ.data.id, false)
d.definirObraAtual('obra-ubs')
await d.listarMedicoes()
await d.obterPainelMedicoes({ tipo: 'Contrato' })
await d.obterPainelMedicoes({ tipo: 'Empreiteiro', empreiteiro: 'Hidro Natal' })
const med = (await d.obterMedicao('med-ubs-1')).data
const camposMed = { tipo: 'Contrato', empreiteiro: null, numero: 9, data_medicao: hojeISO(), periodo_inicio: null, periodo_fim: null, arquivo_nome: 'conf.xlsx', aba_origem: 'BM', valor_periodo: 0, desconto: null, valor_a_pagar: null, observacao: null, avisos: [] }
const itensMed = med.itens.map(({ id: _i, medicao_id: _m, obra_id: _o, created_at: _c, ...resto }) => resto)
const medNova = await d.importarMedicoes([{ campos: camposMed, itens: itensMed }])
await d.trocarPlanilhaMedicao(medNova.data.ids[0], { campos: { ...camposMed, numero: 10 }, itens: itensMed })
await d.excluirMedicao(medNova.data.ids[0])
// Gestão à Vista (obra-serra é a atual aqui)
await d.listarPlantas()
const plantaConf = await d.subirPlanta({ nome: 'Conferência', pavimento: 'Térreo', preparada: { blob: null, extensao: 'png', contentType: 'image/png', largura: 100, altura: 80, textos: [{ s: 'P1', x: 5, y: 5 }] } })
await d.editarPlanta(plantaConf.data.id, { nome: 'Conferência 2', pavimento: '1º Pavimento' })
await d.abrirPlanta(plantaConf.data.id)
await d.enderecoDaPlanta(plantaConf.data.id)
await d.listarEtapasDaPlanta()
await d.criarEtapasSugeridas()
const etapaConf = await d.salvarEtapa({ nome: 'Conferida', cor: '#123456', unidade: 'm³', meta: '10' })
await d.salvarEtapa({ ...etapaConf.data, nome: 'Conferida 2' })
await d.moverEtapa(etapaConf.data.id, 'subir')
await d.contarMarcacoesDaEtapa('Conferida 2')
const marcaConf = await d.criarMarcacao(plantaConf.data.id, { tipo: 'pincel', pontos: { pts: [[1, 1], [9, 9]] }, etapa: 'Escavado', cor: '#F2B23E', data: hojeISO(), rotulo: 'P1', quantidade: null, espessura: 2, rotacao: 0, lote: null, nota: null, lote_cor: null })
const avancoConf = await d.avancarMarcacao(marcaConf.data.id, { etapa: 'Conferida 2', cor: '#123456', data: hojeISO(), quantidade: 1, lote: 'BT1', nota: '1', lote_cor: '#FF0000' })
await d.editarMarcacao(avancoConf.data.id, { rotulo: 'P2', quantidade: 2, lote: 'BT2', nota: '2', lote_cor: null })
await d.apagarMarcacao(avancoConf.data.id)
await d.salvarQuantitativos(plantaConf.data.id, [{ rotulo: 'P1', etapa: 'Conferida 2', quantidade: 1.5 }])
await d.salvarQuantitativos(plantaConf.data.id, [{ rotulo: 'P1', etapa: 'Conferida 2', quantidade: 2 }])
await d.salvarQuantitativos(plantaConf.data.id, [{ rotulo: 'P1', etapa: 'Conferida 2', quantidade: null }])
await d.tirarPecaDoQuadro(plantaConf.data.id, 'P1')
await d.editarPlanta(plantaConf.data.id, { nome: 'Conferência 3', pavimento: null, conta_no_andamento: false })
await d.salvarEtapa({ ...etapaConf.data, nome: 'Conferida 2', item_medicao: '2.1' })
await d.salvarEtapa({ ...etapaConf.data, nome: 'Conferida 2', calcular_como: 'Lastro' })
await d.aplicarTiposDePeca(plantaConf.data.id, { tipos: [{ nome: 'Tipo C', pecas: ['C1'], medidas: { A: 1, B: 1, h0: 0.1, H: 0.3, a: 0.3, b: 0.3, e: 0.05, folga: 0.3, prof: 1 }, aco: [], aplicadas: ['C1'], ultimo: {} }], kg_por_metro: {} }, [{ rotulo: 'C1', etapa: 'Conferida 2', quantidade: 0.05 }])
await d.listarItensDoContrato()
await d.obterAndamentoDaObra()
await d.apagarEtapa(etapaConf.data.id)
await d.contarMarcacoesDaPlanta(plantaConf.data.id)
await d.apagarPlanta(plantaConf.data.id)
const func = await d.salvarFuncionario({ nome: 'Novo', funcao: 'Servente', obra_id: 'obra-serra' })
await d.salvarFuncionario({ ...func.data, ativo: false })

const usadas = dados._colunasUsadas()
if (usadas.length < 40) problemas.push(`[CONFERÊNCIA] só ${usadas.length} colunas anotadas: o percurso acima não rodou a camada de dados`)
for (const tc of usadas) {
  const [tabela, coluna] = tc.split('.')
  if (!schema[tabela]) problemas.push(`[TABELA] o código usa a tabela ${tabela}, que não existe no banco`)
  else if (!schema[tabela].includes(coluna)) problemas.push(`[COLUNA] o código usa ${tabela}.${coluna}, que não existe no banco`)
}

// 2) Os dados de exemplo têm só colunas que existem (o supabase-seed.sql sai deles).
const mock = criarMock()
for (const [tabela, linhas] of Object.entries(mock)) {
  if (!schema[tabela]) continue // tabela do mock que o banco não tem
  for (const c of new Set(linhas.flatMap((l) => Object.keys(l)))) {
    if (!schema[tabela].includes(c)) problemas.push(`[MOCK] mockData.${tabela} tem a coluna ${c}, que não existe no banco`)
  }
}

// 3) Só a camada de dados fala com o Supabase.
function arquivos(pasta) {
  return fs.readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(pasta, e.name)
    return e.isDirectory() ? arquivos(p) : /\.(jsx?|mjs)$/.test(e.name) ? [p] : []
  })
}
for (const arq of arquivos(path.join(aqui, '..', 'src'))) {
  if (path.basename(arq) === 'dados.js') continue
  if (/supabase\s*\.\s*(from|rpc|storage)\b/.test(fs.readFileSync(arq, 'utf8'))) {
    problemas.push(`[PORTA] ${path.relative(path.join(aqui, '..'), arq)} fala com o Supabase direto; só src/lib/dados.js pode`)
  }
}

if (problemas.length) {
  console.log('✗ check-schema:')
  for (const p of [...new Set(problemas)]) console.log('  ' + p)
  process.exit(1)
}
console.log(`✓ check-schema: ${usadas.length} colunas usadas pelo código existem no banco`)
