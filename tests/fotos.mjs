// Fotos no Storage: o caminho que o banco confere e as frases de envio que falhou.
import { caminhoDaFoto, caminhoDaPlanta, caminhoEhDe, comoPdf, ehPdf, estaNoStorage, mensagemDoEnvio, mensagemDoEnvioDaNota } from '../src/lib/fotos.js'

let ok = 0
let tot = 0
function conferir(descricao, real, esperado) {
  tot++
  if (JSON.stringify(real) === JSON.stringify(esperado)) ok++
  else console.log(`  ✗ ${descricao}\n     esperado: ${JSON.stringify(esperado)}\n     veio:     ${JSON.stringify(real)}`)
}
const estoura = (f) => { try { f(); return false } catch { return true } }

const obra = '3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
conferir('caminho do diário', caminhoDaFoto(obra, 'diario', 'abc'), `${obra}/diario/abc.jpg`)
conferir('caminho da nota fiscal', caminhoDaFoto(obra, 'nota-fiscal', 'x'), `${obra}/nota-fiscal/x.jpg`)
conferir('obra que não é uuid é recusada', estoura(() => caminhoDaFoto('obra-serra', 'diario', 'x')), true)
conferir('módulo inventado é recusado', estoura(() => caminhoDaFoto(obra, 'outro', 'x')), true)

conferir('caminho do Storage', estaNoStorage(`${obra}/diario/abc.jpg`), true)
conferir('foto antiga dentro da tabela não é do Storage', estaNoStorage('data:image/jpeg;base64,AAA'), false)
conferir('prévia local não é do Storage', estaNoStorage('blob:http://localhost/1'), false)
conferir('vazio não é do Storage', estaNoStorage(null), false)

const outra = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const arquivo = '0d9c8b7a-6f5e-4d3c-8b2a-1f0e9d8c7b6a.jpg'
conferir('apaga arquivo da mesma obra e módulo', caminhoEhDe(`${obra}/diario/${arquivo}`, obra, 'diario'), true)
conferir('não apaga arquivo de outra obra', caminhoEhDe(`${outra}/diario/${arquivo}`, obra, 'diario'), false)
conferir('não apaga a nota fiscal pelo diário', caminhoEhDe(`${obra}/nota-fiscal/${arquivo}`, obra, 'diario'), false)
conferir('não apaga caminho com pasta a mais', caminhoEhDe(`${obra}/diario/x/${arquivo}`, obra, 'diario'), false)
conferir('não apaga foto antiga dentro da tabela', caminhoEhDe('data:image/jpeg;base64,AA', obra, 'diario'), false)

const planta = '0d9c8b7a-6f5e-4d3c-8b2a-1f0e9d8c7b6a'
conferir('caminho da planta em PNG', caminhoDaPlanta(obra, planta, 'png'), `${obra}/plantas/${planta}.png`)
conferir('planta em formato inventado é recusada', estoura(() => caminhoDaPlanta(obra, planta, 'gif')), true)
conferir('apaga a planta PNG da mesma obra', caminhoEhDe(`${obra}/plantas/${planta}.png`, obra, 'plantas'), true)
conferir('não apaga planta de outra obra', caminhoEhDe(`${outra}/plantas/${planta}.png`, obra, 'plantas'), false)
conferir('foto do diário continua só .jpg', caminhoEhDe(`${obra}/diario/${planta}.png`, obra, 'diario'), false)

// Nota fiscal: foto (.jpg) ou PDF (.pdf), sempre em <obra>/nota-fiscal/.
conferir('caminho do PDF da nota', caminhoDaFoto(obra, 'nota-fiscal', planta, 'pdf'), `${obra}/nota-fiscal/${planta}.pdf`)
conferir('extensão inventada é recusada', estoura(() => caminhoDaFoto(obra, 'nota-fiscal', planta, 'gif')), true)
conferir('PDF só na nota fiscal', estoura(() => caminhoDaFoto(obra, 'diario', planta, 'pdf')), true)
conferir('apaga o PDF da nota da mesma obra', caminhoEhDe(`${obra}/nota-fiscal/${planta}.pdf`, obra, 'nota-fiscal'), true)
conferir('apaga a foto da nota da mesma obra', caminhoEhDe(`${obra}/nota-fiscal/${planta}.jpg`, obra, 'nota-fiscal'), true)
conferir('não apaga PDF da nota de outra obra', caminhoEhDe(`${outra}/nota-fiscal/${planta}.pdf`, obra, 'nota-fiscal'), false)
conferir('não apaga PDF na pasta do diário', caminhoEhDe(`${obra}/diario/${planta}.pdf`, obra, 'diario'), false)
conferir('PDF da nota está no Storage', estaNoStorage(`${obra}/nota-fiscal/${planta}.pdf`), true)

conferir('sem internet', mensagemDoEnvio({ message: 'Failed to fetch' }), 'A foto não subiu: sem internet. O resto você pode salvar; tire a foto de novo depois.')
conferir('sem permissão', mensagemDoEnvio({ statusCode: '403', message: 'new row violates row-level security policy' }), 'A foto não subiu: você não tem permissão para mandar foto aqui.')
conferir('grande demais', mensagemDoEnvio({ statusCode: '413', message: 'Payload too large' }), 'A foto não subiu: ficou grande demais. Tente outra.')
conferir('erro desconhecido não vaza inglês', mensagemDoEnvio({ message: 'weird' }), 'A foto não subiu. O resto você pode salvar; tente a foto de novo depois.')

conferir('nota: sem internet', mensagemDoEnvioDaNota({ message: 'Failed to fetch' }), 'O arquivo da nota não subiu: sem internet. Nada foi gravado; mande de novo quando a internet voltar.')
conferir('nota: sem permissão', mensagemDoEnvioDaNota({ statusCode: '403', message: 'new row violates row-level security policy' }), 'O arquivo da nota não subiu: você não tem permissão para mandar nota aqui.')
conferir('nota: grande demais', mensagemDoEnvioDaNota({ statusCode: '413', message: 'Payload too large' }), 'O arquivo da nota não subiu: ficou grande demais. Mande uma foto da nota ou um PDF menor.')
conferir('nota: erro desconhecido não vaza inglês', mensagemDoEnvioDaNota({ message: 'weird' }), 'O arquivo da nota não subiu. Nada foi gravado; mande de novo.')

conferir('PDF pelo tipo', ehPdf({ type: 'application/pdf', name: 'nota' }), true)
conferir('PDF sem tipo (alguns Android) pelo nome', ehPdf({ type: '', name: 'DANFE 123.PDF' }), true)
conferir('sem tipo e sem .pdf não é PDF', ehPdf({ type: '', name: 'nota.txt' }), false)
conferir('tipo de outra coisa com nome .pdf não é PDF', ehPdf({ type: 'text/plain', name: 'nota.pdf' }), false)
conferir('sem arquivo não é PDF', ehPdf(null), false)

// O Storage ignora o contentType quando recebe um arquivo: vale o tipo do próprio arquivo.
const semTipo = new File(['%PDF-1.4'], 'DANFE.pdf', { type: '' })
conferir('PDF sem tipo sobe como application/pdf', comoPdf(semTipo).type, 'application/pdf')
conferir('e com o mesmo conteúdo', await comoPdf(semTipo).text(), '%PDF-1.4')

console.log(`${ok}/${tot} — fotos`)
if (ok !== tot) process.exit(1)
