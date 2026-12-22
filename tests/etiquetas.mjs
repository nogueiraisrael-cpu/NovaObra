// Etiqueta QR: o link que vai no QR, a leitura dele e para onde a leitura leva.
import { linkDaEtiqueta, lerEtiqueta, destinoDaEtiqueta, folhasDeEtiquetas, enderecoSemEtiqueta, fraseDaCamera, etiquetaPendenteDaObra, etiquetaDoEndereco } from '../src/lib/etiquetas.js'

let ok = 0
let tot = 0
function conferir(descricao, real, esperado) {
  tot++
  if (JSON.stringify(real) === JSON.stringify(esperado)) ok++
  else console.log(`  ✗ ${descricao}\n     esperado: ${JSON.stringify(esperado)}\n     veio:     ${JSON.stringify(real)}`)
}

const U1 = '3f1c2a7e-8b4d-4e6a-9c1f-0a2b3c4d5e6f'
const U2 = '7a9d1e3b-2c5f-4a8b-8d0e-1f2a3b4c5d6e'
const U3 = 'c0ffee00-1234-4abc-9def-0123456789ab'

conferir('link ida e volta', lerEtiqueta(linkDaEtiqueta('https://x.app', U1)), U1)
conferir('uuid puro', lerEtiqueta(U1), U1)
conferir('uuid puro em maiúsculas', lerEtiqueta(U1.toUpperCase()), U1)
conferir('uuid com espaços em volta', lerEtiqueta(`  ${U1}\n`), U1)
conferir('link de qualquer host com ?etiqueta=', lerEtiqueta(`http://localhost:5173/?etiqueta=${U1}`), U1)
conferir('link com outros parâmetros', lerEtiqueta(`https://x.app/?a=1&etiqueta=${U1}#topo`), U1)
conferir('link sem o parâmetro', lerEtiqueta(`https://x.app/?material=${U1}`), null)
conferir('parâmetro que não é uuid', lerEtiqueta('https://x.app/?etiqueta=abc'), null)
conferir('texto qualquer', lerEtiqueta('CIMENTO 50KG'), null)
conferir('vazio', lerEtiqueta(''), null)
conferir('nulo', lerEtiqueta(null), null)

const base = { obraAtualId: 'o1', insumosDaObra: [{ id: U1 }] }
conferir('desta obra', destinoDaEtiqueta(U1, { ...base, obraDoInsumo: null }), { tipo: 'baixa' })
conferir('de outra obra que vejo', destinoDaEtiqueta(U2, { ...base, obraDoInsumo: { id: 'o2', nome: 'Serra' } }), { tipo: 'outra_obra', obra: { id: 'o2', nome: 'Serra' } })
conferir('que não vejo', destinoDaEtiqueta(U3, { ...base, obraDoInsumo: null }), { tipo: 'desconhecida' })
conferir('insumo da obra atual vence o aviso de outra obra', destinoDaEtiqueta(U1, { ...base, obraDoInsumo: { id: 'o1', nome: 'UBS' } }), { tipo: 'baixa' })
// A lista carregada pode estar velha (material novo lançado em outro aparelho): é desta obra, não de outra.
conferir('desta obra, mas fora da lista carregada', destinoDaEtiqueta(U2, { ...base, obraDoInsumo: { id: 'o1', nome: 'UBS' } }), { tipo: 'recarregar' })

const n = (k) => Array.from({ length: k }, (_, i) => i)
conferir('0 etiquetas: nenhuma folha', folhasDeEtiquetas([]), [])
conferir('21 cabem numa folha', folhasDeEtiquetas(n(21)).map((f) => f.length), [21])
conferir('22 viram duas folhas', folhasDeEtiquetas(n(22)).map((f) => f.length), [21, 1])
conferir('50 viram 21+21+8', folhasDeEtiquetas(n(50)).map((f) => f.length), [21, 21, 8])
conferir('a ordem se mantém', folhasDeEtiquetas(n(23))[1], [21, 22])

// O app aberto pelo link: o endereço perde só o ?etiqueta=, o resto fica.
conferir('tira o parâmetro sozinho', enderecoSemEtiqueta(`https://x.app/?etiqueta=${U1}`), 'https://x.app/')
conferir('tira e mantém os outros', enderecoSemEtiqueta(`https://x.app/?a=1&etiqueta=${U1}&b=2#topo`), 'https://x.app/?a=1&b=2#topo')
conferir('sem o parâmetro fica igual', enderecoSemEtiqueta('http://localhost:5173/obra?a=1'), 'http://localhost:5173/obra?a=1')
conferir('caminho preservado', enderecoSemEtiqueta(`http://localhost:5173/app/?etiqueta=${U1}`), 'http://localhost:5173/app/')

// Câmera que não abre: a frase diz o que fazer.
const temTexto = (s, pedaco) => typeof s === 'string' && s.includes(pedaco)
conferir('permissão negada diz como liberar', temTexto(fraseDaCamera({ name: 'NotAllowedError' }), 'cadeado'), true)
conferir('segurança do navegador = permissão', fraseDaCamera({ name: 'SecurityError' }), fraseDaCamera({ name: 'NotAllowedError' }))
conferir('sem câmera', temTexto(fraseDaCamera({ name: 'NotFoundError' }), 'Não achamos câmera'), true)
conferir('câmera traseira inexistente = sem câmera', fraseDaCamera({ name: 'OverconstrainedError' }), fraseDaCamera({ name: 'NotFoundError' }))
conferir('câmera ocupada', temTexto(fraseDaCamera({ name: 'NotReadableError' }), 'outro app'), true)
conferir('navegador sem suporte', temTexto(fraseDaCamera({ name: 'SemSuporte' }), 'https'), true)
conferir('leitor que não baixou fala da internet', temTexto(fraseDaCamera({ name: 'LeitorNaoBaixou' }), 'internet'), true)
conferir('leitor que não baixou não culpa a câmera', temTexto(fraseDaCamera({ name: 'LeitorNaoBaixou' }), 'câmera'), false)
conferir('erro qualquer tem frase', temTexto(fraseDaCamera(new Error('x')), 'câmera'), true)
conferir('sem erro nenhum tem frase', temTexto(fraseDaCamera(null), 'câmera'), true)

// Etiqueta à espera de abrir (link do app, ou "Trocar para" que remonta a tela): só vale na obra
// para onde ela foi mandada.
conferir('pendente desta obra', etiquetaPendenteDaObra({ texto: U1, obraId: 'o1' }, 'o1'), U1)
conferir('pendente de outra obra não abre', etiquetaPendenteDaObra({ texto: U1, obraId: 'o2' }, 'o1'), null)
conferir('nada pendente', etiquetaPendenteDaObra(undefined, 'o1'), null)
conferir('sem obra aberta', etiquetaPendenteDaObra({ texto: U1, obraId: 'o1' }, null), null)
conferir('pendente vazia ainda é uma etiqueta (não reconhecida)', etiquetaPendenteDaObra({ texto: '', obraId: 'o1' }, 'o1'), '')

// O que veio no endereço, válido ou não: o estragado também sai do endereço e ganha a frase.
conferir('endereço com etiqueta', etiquetaDoEndereco(`?a=1&etiqueta=${U1}`), U1)
conferir('endereço com etiqueta estragada', etiquetaDoEndereco('?etiqueta=abc'), 'abc')
conferir('endereço com etiqueta vazia', etiquetaDoEndereco('?etiqueta='), '')
conferir('endereço sem etiqueta', etiquetaDoEndereco('?a=1'), null)

console.log(`${ok}/${tot} — etiquetas`)
process.exit(ok === tot ? 0 : 1)
