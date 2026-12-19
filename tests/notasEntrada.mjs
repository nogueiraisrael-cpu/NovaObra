// Nota de entrada: o que a nota precisa ter e a soma das linhas do mesmo material.
import { validarNota, juntarLinhas, temMaterialRepetido, rotuloDaNota, ehEntradaDeNota } from '../src/lib/notasEntrada.js'

let ok = 0
let tot = 0
function conferir(descricao, real, esperado) {
  tot++
  if (JSON.stringify(real) === JSON.stringify(esperado)) ok++
  else console.log(`  ✗ ${descricao}\n     esperado: ${JSON.stringify(esperado)}\n     veio:     ${JSON.stringify(real)}`)
}

const HOJE = '2026-12-17'
const L1 = { material_id: 'm1', quantidade: '2' }

conferir('nota certa', validarNota({ foto: 'f', data: HOJE, linhas: [L1] }, HOJE), {})
conferir('quantidade com vírgula', validarNota({ foto: 'f', data: HOJE, linhas: [{ material_id: 'm1', quantidade: '2,5' }] }, HOJE), {})
conferir('nota sem foto', Object.keys(validarNota({ foto: null, data: HOJE, linhas: [L1] }, HOJE)), ['foto'])
conferir('nota sem linhas', Object.keys(validarNota({ foto: 'f', data: HOJE, linhas: [] }, HOJE)), ['linhas'])
conferir('quantidade zero', Object.keys(validarNota({ foto: 'f', data: HOJE, linhas: [{ material_id: 'm1', quantidade: '0' }] }, HOJE)), ['linhas'])
conferir('linha sem material', Object.keys(validarNota({ foto: 'f', data: HOJE, linhas: [{ material_id: '', quantidade: '1' }] }, HOJE)), ['linhas'])
conferir('data no futuro', Object.keys(validarNota({ foto: 'f', data: '2099-01-01', linhas: [L1] }, HOJE)), ['data'])
conferir('sem data', Object.keys(validarNota({ foto: 'f', data: '', linhas: [L1] }, HOJE)), ['data'])
conferir('tudo errado', Object.keys(validarNota({ foto: null, data: '', linhas: [] }, HOJE)), ['foto', 'data', 'linhas'])

conferir('mesmo material junta', juntarLinhas([{ material_id: 'm1', quantidade: '2' }, { material_id: 'm1', quantidade: 3 }]), [{ material_id: 'm1', quantidade: 5 }])
conferir('vírgula e ordem preservada', juntarLinhas([{ material_id: 'm2', quantidade: '1,5' }, { material_id: 'm1', quantidade: '1' }, { material_id: 'm2', quantidade: '0,2' }]),
  [{ material_id: 'm2', quantidade: 1.7 }, { material_id: 'm1', quantidade: 1 }])
conferir('0,1 + 0,2 dá 0,3 certinho', juntarLinhas([{ material_id: 'm1', quantidade: '0,1' }, { material_id: 'm1', quantidade: '0,2' }]), [{ material_id: 'm1', quantidade: 0.3 }])
conferir('linha vazia ou sem material fica de fora', juntarLinhas([{ material_id: '', quantidade: '1' }, { material_id: 'm1', quantidade: '0' }]), [])

// Material escrito à mão ("+ material novo"): nome, unidade e categoria, as mesmas frases do pedido.
const NOVO = { manual: true, material_nome: 'Tubo PVC 100 mm', unidade: 'barra', categoria: 'Instalações', quantidade: '4' }
conferir('linha com material novo completo passa', validarNota({ foto: 'f', data: HOJE, linhas: [L1, NOVO] }, HOJE), {})
conferir('material novo sem nome', validarNota({ foto: 'f', data: HOJE, linhas: [{ ...NOVO, material_nome: '  ' }] }, HOJE).linhas, 'Escreva o nome do material.')
conferir('material novo sem unidade', validarNota({ foto: 'f', data: HOJE, linhas: [{ ...NOVO, unidade: '' }] }, HOJE).linhas, 'Informe a unidade (ex.: saco, m³, un).')
conferir('material novo sem categoria', validarNota({ foto: 'f', data: HOJE, linhas: [{ ...NOVO, categoria: '' }] }, HOJE).linhas, 'Escolha a categoria.')
conferir('material novo sem quantidade', validarNota({ foto: 'f', data: HOJE, linhas: [{ ...NOVO, quantidade: '' }] }, HOJE).linhas, 'Todo material precisa de quantidade maior que zero.')
conferir('linha sem material diz para escolher', validarNota({ foto: 'f', data: HOJE, linhas: [{ material_id: '', quantidade: '1' }] }, HOJE).linhas, 'Escolha o material de cada linha.')

conferir('mesmo material da lista 2x é repetido', temMaterialRepetido([L1, { material_id: 'm1', quantidade: '1' }]), true)
conferir('materiais diferentes não', temMaterialRepetido([L1, { material_id: 'm2', quantidade: '1' }]), false)
conferir('linhas ainda sem material não contam', temMaterialRepetido([{ material_id: '' }, { material_id: '' }]), false)
conferir('o mesmo material novo escrito 2x (maiúscula e espaço) é repetido', temMaterialRepetido([NOVO, { ...NOVO, material_nome: ' tubo pvc  100 MM' }]), true)

conferir('rótulo com fornecedor e número', rotuloDaNota({ fornecedor: 'Depósito Natal', numero: '4821' }), 'Nota · Depósito Natal nº 4821')
conferir('rótulo só com número', rotuloDaNota({ fornecedor: null, numero: '4821' }), 'Nota nº 4821')
conferir('rótulo só com fornecedor', rotuloDaNota({ fornecedor: 'Depósito Natal', numero: null }), 'Nota · Depósito Natal')
conferir('rótulo sem nada (ou nota que não veio)', [rotuloDaNota({}), rotuloDaNota(undefined)], ['Nota', 'Nota'])

conferir('entrada de nota', ehEntradaDeNota({ tipo: 'Entrada', origem: 'Nota', nota_id: 'n1' }), true)
conferir('entrada de pedido não é de nota', ehEntradaDeNota({ tipo: 'Entrada', origem: 'Pedido', nota_id: null }), false)
conferir('origem Nota sem nota_id não é', ehEntradaDeNota({ tipo: 'Entrada', origem: 'Nota', nota_id: null }), false)

console.log(`${ok}/${tot} — notasEntrada`)
process.exit(ok === tot ? 0 : 1)
