// Entrada com nota (camada de dados, banco em memória): lançar, juntar linhas, desfazer quando falha,
// apagar, histórico com a nota, o Gerente sem a foto, a etiqueta e o envio do PDF.
import * as dados from '../src/lib/dados.js'
import { criarBancoMemoria } from './apoio/bancoMemoria.js'
import { hojeISO } from '../src/lib/datas.js'

let ok = 0
let tot = 0
function conferir(descricao, real, esperado) {
  tot++
  if (JSON.stringify(real) === JSON.stringify(esperado)) ok++
  else console.log(`  ✗ ${descricao}\n     esperado: ${JSON.stringify(esperado)}\n     veio:     ${JSON.stringify(real)}`)
}
const HOJE = hojeISO()
const SERRA = 'obra-serra'
const UBS = 'obra-ubs'
const foto = (obra) => `${obra}/nota-fiscal/${crypto.randomUUID()}.jpg`
const saldoDe = async (nome) => (await dados.listarQuadroMateriais()).data.estoque.find((l) => l.nome.startsWith(nome))?.saldo
const nota = (obra, linhas, extra = {}) => ({ foto: foto(obra), data: HOJE, fornecedor: ' Depósito Natal ', numero: '4821', linhas, ...extra })

const memoria = criarBancoMemoria()
dados._usarBancoDeTeste(memoria)
await dados.entrar('eng@novaobra.test', 'x')
dados.definirObraAtual(SERRA)

// ── Lançar ──────────────────────────────────────────────────────────────────────────────────
const antesBrita = await saldoDe('Brita')
const antesAreia = await saldoDe('Areia')
const r = await dados.lancarNota(nota(SERRA, [{ material_id: 'mat-brita', quantidade: '2' }, { material_id: 'mat-areia', quantidade: '3,5' }]))
conferir('nota com 2 materiais é gravada', [r.erro, r.data?.obra_id, r.data?.fornecedor, r.data?.numero], [null, SERRA, 'Depósito Natal', '4821'])
const movs = (await memoria.ler('movimentos_estoque', { nota_id: r.data.id }))
conferir('2 entradas com origem Nota', movs.map((m) => [m.tipo, m.origem, m.obra_id, m.quantidade]).sort(), [['Entrada', 'Nota', SERRA, 2], ['Entrada', 'Nota', SERRA, 3.5]].sort())
conferir('o saldo da brita sobe', await saldoDe('Brita'), antesBrita + 2)
conferir('a areia ganha insumo e saldo', await saldoDe('Areia'), (antesAreia ?? 0) + 3.5)

const dupla = await dados.lancarNota(nota(SERRA, [{ material_id: 'mat-brita', quantidade: '1' }, { material_id: 'mat-brita', quantidade: '1,5' }]))
conferir('o mesmo material 2x vira 1 linha', (await memoria.ler('movimentos_estoque', { nota_id: dupla.data.id })).map((m) => m.quantidade), [2.5])

// ── Material escrito à mão ("+ material novo"): entra na lista e depois a nota ─────────────────
const catalogoAntes = (await memoria.ler('materiais', {})).length
const novo = { manual: true, material_nome: ' Tubo  PVC 100 mm ', unidade: 'barra', categoria: 'Instalações', quantidade: '4' }
const comNovo = await dados.lancarNota(nota(SERRA, [{ material_id: 'mat-brita', quantidade: '1' }, novo]))
conferir('nota com material novo é gravada', comNovo.erro, null)
conferir('o material novo entra na lista', (await memoria.ler('materiais', {})).length, catalogoAntes + 1)
conferir('e ganha saldo no estoque da obra', await saldoDe('Tubo PVC 100 mm'), 4)
const deNovoNovo = await dados.lancarNota(nota(SERRA, [{ ...novo, material_nome: 'TUBO PVC 100 MM' }]))
conferir('escrever o mesmo nome de novo usa o da lista', [deNovoNovo.erro, (await memoria.ler('materiais', {})).length, await saldoDe('Tubo PVC 100 mm')], [null, catalogoAntes + 1, 8])
const outraUn = await dados.lancarNota(nota(SERRA, [{ ...novo, unidade: 'm' }]))
conferir('mesmo nome com outra unidade é recusado', outraUn.erro, '"Tubo PVC 100 mm" já está na lista, medido em barra. Escolha da lista e confira a quantidade.')
const notasAntesNovo = (await memoria.ler('notas_entrada', {})).length
conferir('material novo sem unidade é recusado antes de gravar', (await dados.lancarNota(nota(SERRA, [{ ...novo, material_nome: 'Outro', unidade: '' }]))).erro, 'Informe a unidade (ex.: saco, m³, un).')
conferir('e nada é gravado (nem nota, nem material)', [(await memoria.ler('notas_entrada', {})).length, (await memoria.ler('materiais', {})).length], [notasAntesNovo, catalogoAntes + 1])

// ── Recusas ─────────────────────────────────────────────────────────────────────────────────
const notasAntes = (await memoria.ler('notas_entrada', {})).length
const semFoto = await dados.lancarNota(nota(SERRA, [{ material_id: 'mat-brita', quantidade: '1' }], { foto: '' }))
conferir('nota sem foto é recusada com frase', semFoto.erro, 'Tire a foto da nota.')
conferir('e nada é gravado', (await memoria.ler('notas_entrada', {})).length, notasAntes)
conferir('data no futuro é recusada', (await dados.lancarNota(nota(SERRA, [{ material_id: 'mat-brita', quantidade: '1' }], { data: '2099-01-01' }))).erro, 'A data da nota não pode ser depois de hoje.')
conferir('foto de outra obra é recusada', (await dados.lancarNota(nota(SERRA, [{ material_id: 'mat-brita', quantidade: '1' }], { foto: foto(UBS) }))).erro, 'A foto da nota não é desta obra. Tire de novo.')
conferir('material que não existe é recusado', (await dados.lancarNota(nota(SERRA, [{ material_id: 'mat-fantasma', quantidade: '1' }]))).erro, 'Material não encontrado na lista.')
conferir('nenhuma nota ficou pela metade', (await memoria.ler('notas_entrada', {})).length, notasAntes)

// ── Linhas falham: o cabeçalho some ────────────────────────────────────────────────────────
const inserirOriginal = memoria.inserir
memoria.inserir = async (tabela, linhas) => {
  if (tabela === 'movimentos_estoque') throw Object.assign(new Error('falha forçada'), { doBanco: true, code: 'XX000' })
  return inserirOriginal.call(memoria, tabela, linhas)
}
const falhou = await dados.lancarNota(nota(SERRA, [{ material_id: 'mat-brita', quantidade: '1' }]))
memoria.inserir = inserirOriginal
conferir('linhas que falham devolvem frase', falhou.erro, 'Não foi possível salvar. Verifique a internet e tente de novo.')
conferir('e o cabeçalho some', (await memoria.ler('notas_entrada', {})).length, notasAntes)

// ── Histórico traz a nota; o Engenheiro vê o endereço da foto ──────────────────────────────
const hist = (await dados.obterHistoricoInsumo('ins-brita')).data
const daNota = hist.find((m) => m.nota_id === r.data.id)
conferir('o histórico diz de qual nota veio a entrada', [daNota.origem, daNota.nota.fornecedor, daNota.nota.numero], ['Nota', 'Depósito Natal', '4821'])
conferir('o Engenheiro recebe o campo da foto (no teste não há Storage, então o endereço é nulo)', 'foto_url' in daNota.nota, true)
conferir('movimento que não é de nota não leva nota', hist.filter((m) => m.origem !== 'Nota').every((m) => !('nota' in m)), true)

// ── Apagar ─────────────────────────────────────────────────────────────────────────────────
conferir('apagar a nota tira as entradas', [(await dados.apagarNota(dupla.data.id)).erro, (await memoria.ler('movimentos_estoque', { nota_id: dupla.data.id })).length], [null, 0])
await dados.registrarBaixa({ insumo_id: 'ins-brita', quantidade: String((await saldoDe('Brita'))), frente: 'Fundação', data: HOJE })
conferir('nota cujo material já saiu não se apaga, e a frase diz qual', (await dados.apagarNota(r.data.id)).erro, 'O estoque de Brita 1 ficaria negativo: esse material já saiu da obra.')
conferir('a nota continua lá', (await memoria.ler('notas_entrada', { id: r.data.id })).length, 1)
conferir('nota inexistente', (await dados.apagarNota('nao-existe')).erro, 'Nota não encontrada nesta obra.')

// ── Gerente: lança na obra dele, não vê a foto ─────────────────────────────────────────────
const conta = (await dados.entrar('fulano@novaobra.test', 'x')).data
await dados.entrar('eng@novaobra.test', 'x')
await dados.mudarPerfil(conta.id, 'gerente')
await dados.mudarObras(conta.id, [UBS])
await dados.entrar('fulano@novaobra.test', 'x')
dados.definirObraAtual(UBS)
const g = await dados.lancarNota(nota(UBS, [{ material_id: 'mat-cimento', quantidade: '10' }]))
conferir('Gerente lança nota na obra dele', [g.erro, g.data?.obra_id], [null, UBS])
const histG = (await dados.obterHistoricoInsumo('ins-ubs-cimento')).data.find((m) => m.nota_id === g.data.id)
conferir('o histórico do Gerente traz fornecedor e número', [histG.nota.fornecedor, histG.nota.numero], ['Depósito Natal', '4821'])
conferir('mas sem foto_url', 'foto_url' in histG.nota, false)

// ── Cliente não lança ──────────────────────────────────────────────────────────────────────
await dados.entrar('helena@novaobra.test', 'x')
dados.definirObraAtual(SERRA)
conferir('Cliente não lança nota', (await dados.lancarNota(nota(SERRA, [{ material_id: 'mat-brita', quantidade: '1' }]))).erro, 'Seu perfil não lança entrada com nota.')

// ── Etiqueta: o insumo e a obra dele, qualquer que seja a obra aberta ──────────────────────
await dados.entrar('eng@novaobra.test', 'x')
dados.definirObraAtual(UBS)
const loc = await dados.localizarEtiqueta('ins-brita')
conferir('insumo da Serra com a UBS aberta devolve a Serra', [loc.erro, loc.data?.obra?.id], [null, SERRA])
conferir('insumo que não existe devolve obra nula', (await dados.localizarEtiqueta('ins-fantasma')).data, { obra: null })

// ── Envio do arquivo da nota ───────────────────────────────────────────────────────────────
dados.definirObraAtual(SERRA)
const pdf = await dados.subirNota(new File(['%PDF-1.4'], 'nota.pdf', { type: 'application/pdf' }))
conferir('PDF sobe com caminho .pdf da obra', /^obra-serra\/nota-fiscal\/[0-9a-f-]{36}\.pdf$/.test(pdf.data?.caminho ?? ''), true)
const grande = new File(['x'], 'grande.pdf', { type: 'application/pdf' })
Object.defineProperty(grande, 'size', { value: 10 * 1024 * 1024 + 1 })
conferir('PDF acima de 10 MB é recusado com frase', (await dados.subirNota(grande)).erro, 'O PDF passa de 10 MB. Mande uma foto da nota ou um PDF menor.')
conferir('outro tipo de arquivo é recusado', (await dados.subirNota(new File(['x'], 'a.txt', { type: 'text/plain' }))).erro, 'Mande uma foto ou o PDF da nota.')
const semTipo = await dados.subirNota(new File(['%PDF-1.4'], 'DANFE.pdf', { type: '' }))
conferir('PDF sem tipo (Android) sobe pelo nome .pdf', /^obra-serra\/nota-fiscal\/[0-9a-f-]{36}\.pdf$/.test(semTipo.data?.caminho ?? ''), true)
conferir('arquivo sem tipo e sem .pdf é recusado', (await dados.subirNota(new File(['x'], 'nota', { type: '' }))).erro, 'Mande uma foto ou o PDF da nota.')
conferir('o caminho do PDF vale para lançar a nota', (await dados.lancarNota(nota(SERRA, [{ material_id: 'mat-brita', quantidade: '1' }], { foto: pdf.data.caminho }))).erro, null)

console.log(`${ok}/${tot} — entrada com nota (dados)`)
process.exit(ok === tot ? 0 : 1)
