// Fotos no Storage (migration 20261103-16): onde cada foto mora e como reconhecer as antigas.
// Na tabela fica só o CAMINHO dentro da pasta privada "fotos"; o endereço para mostrar é
// assinado na hora, vale 1 hora, e nunca é gravado.

export const PASTA_DE_FOTOS = 'fotos'
export const MODULO_NOTA = 'nota-fiscal'
export const MODULOS_DE_FOTO = ['diario', MODULO_NOTA]
export const VALIDADE_DO_ENDERECO = 3600 // segundos
// Foto de celular tem uns 4 MB: encolhida, fica perto de 200 KB (plano grátis do Supabase).
export const LADO_MAIOR = 1200
export const QUALIDADE = 0.8

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// <obra_id>/<modulo>/<id>.jpg — o banco confere obra e módulo por este caminho.
// A nota fiscal também aceita PDF (<id>.pdf, 18/12/2026): é o único módulo com outra extensão.
export function caminhoDaFoto(obraId, modulo, id, extensao = 'jpg') {
  if (!UUID.test(obraId ?? '')) throw new Error('Foto sem obra válida.')
  if (!MODULOS_DE_FOTO.includes(modulo)) throw new Error(`Módulo de foto desconhecido: ${modulo}`)
  const aceitas = modulo === MODULO_NOTA ? ['jpg', 'pdf'] : ['jpg']
  if (!aceitas.includes(extensao)) throw new Error(`Formato de foto desconhecido: ${extensao}`)
  return `${obraId}/${modulo}/${id}.${extensao}`
}

// A planta da Gestão à Vista mora na mesma pasta, em <obra_id>/plantas/<id>.png|.jpg. Ela NÃO passa
// pelo encolhimento das fotos (1200 px vira borrão na planta): sobe com até 4000 px (plantaImagem.js).
export const MODULO_PLANTAS = 'plantas'
export function caminhoDaPlanta(obraId, id, extensao) {
  if (!UUID.test(obraId ?? '')) throw new Error('Planta sem obra válida.')
  if (!['png', 'jpg'].includes(extensao)) throw new Error(`Formato de planta desconhecido: ${extensao}`)
  return `${obraId}/${MODULO_PLANTAS}/${id}.${extensao}`
}

// As fotos antigas (e as de exemplo) moram dentro da própria tabela, num endereço "data:".
// Essas aparecem como estão; só as do Storage precisam de endereço assinado.
export const estaNoStorage = (caminho) => Boolean(caminho) && !/^(data:|blob:|https?:)/.test(caminho)

// O caminho é de um arquivo desta obra e deste módulo? Só esses o app apaga: um caminho trocado
// na tabela (as tabelas de lançamento ainda estão abertas até a fase 5) não apaga foto de outro lugar.
export function caminhoEhDe(caminho, obraId, modulo) {
  if (!estaNoStorage(caminho)) return false
  const partes = caminho.split('/')
  const extensoes = modulo === MODULO_PLANTAS ? 'jpg|png' : modulo === MODULO_NOTA ? 'jpg|pdf' : 'jpg'
  const arquivo = new RegExp(`^[0-9a-f-]{36}\\.(${extensoes})$`)
  return partes.length === 3 && partes[0] === obraId && partes[1] === modulo && arquivo.test(partes[2])
}

// Erro do Storage em frase de gente. Falhou o envio: o resto do que a pessoa digitou não se perde.
export function mensagemDoEnvio(erro) {
  const texto = `${erro?.statusCode ?? ''} ${erro?.message ?? ''}`
  if (/fetch|network|load failed/i.test(texto)) return 'A foto não subiu: sem internet. O resto você pode salvar; tire a foto de novo depois.'
  if (/403|row-level security|unauthorized|not allowed/i.test(texto)) return 'A foto não subiu: você não tem permissão para mandar foto aqui.'
  if (/413|too large|exceeded/i.test(texto)) return 'A foto não subiu: ficou grande demais. Tente outra.'
  return 'A foto não subiu. O resto você pode salvar; tente a foto de novo depois.'
}

// O mesmo para o arquivo da nota (foto ou PDF). Aqui não há "resto para salvar": sem o arquivo,
// a nota não grava.
export function mensagemDoEnvioDaNota(erro) {
  const texto = `${erro?.statusCode ?? ''} ${erro?.message ?? ''}`
  if (/fetch|network|load failed/i.test(texto)) return 'O arquivo da nota não subiu: sem internet. Nada foi gravado; mande de novo quando a internet voltar.'
  if (/403|row-level security|unauthorized|not allowed/i.test(texto)) return 'O arquivo da nota não subiu: você não tem permissão para mandar nota aqui.'
  if (/413|too large|exceeded/i.test(texto)) return 'O arquivo da nota não subiu: ficou grande demais. Mande uma foto da nota ou um PDF menor.'
  return 'O arquivo da nota não subiu. Nada foi gravado; mande de novo.'
}

// O PDF pronto para subir, com o tipo certo. O Storage ignora o `contentType` do pedido quando recebe
// um arquivo: vale o tipo do arquivo, e PDF sem tipo (Android) iria como "octet-stream", que a pasta recusa.
export const comoPdf = (arquivo) => new Blob([arquivo], { type: 'application/pdf' })

// O arquivo escolhido é PDF? Alguns seletores de arquivo do Android entregam o PDF sem tipo:
// aí vale a extensão do nome.
export function ehPdf(arquivo) {
  if (!arquivo) return false
  if (arquivo.type === 'application/pdf') return true
  return !arquivo.type && /\.pdf$/i.test(arquivo.name ?? '')
}
