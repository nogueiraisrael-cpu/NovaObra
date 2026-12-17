// Nota de entrada: o que a nota precisa ter e a soma das linhas do mesmo material.
import { validarNota, juntarLinhas } from '../src/lib/notasEntrada.js'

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

console.log(`${ok}/${tot} — notasEntrada`)
process.exit(ok === tot ? 0 : 1)
