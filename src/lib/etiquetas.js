// Etiqueta QR do material (um QR por insumo, ou seja, por material em cada obra). Puras.
//
// O QR leva um link do app com `?etiqueta=<insumo_id>`. A segurança não vem do link: quem
// escaneia só enxerga o insumo se a RLS deixar. Por isso o site pode ser qualquer um (local,
// prévia ou produção) e a leitura aceita o link de qualquer host.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const linkDaEtiqueta = (site, insumoId) => `${site}/?etiqueta=${insumoId}`

// O insumo_id de um link do app ou de um uuid puro; null para qualquer outra coisa.
export function lerEtiqueta(texto) {
  const t = String(texto ?? '').trim()
  if (UUID.test(t)) return t.toLowerCase()
  const achou = /[?&]etiqueta=([^&#\s]*)/.exec(t)
  return achou && UUID.test(achou[1]) ? achou[1].toLowerCase() : null
}

// Para onde a leitura leva: baixa nesta obra; "recarregar" (é desta obra, mas a lista carregada
// está velha: material lançado em outro aparelho, ou agora há pouco); aviso de que é de outra
// obra que a pessoa vê; ou "não conheço" (não existe ou a regra do banco esconde).
export function destinoDaEtiqueta(insumoId, { obraAtualId, insumosDaObra, obraDoInsumo }) {
  if (insumosDaObra.some((i) => i.id === insumoId)) return { tipo: 'baixa' }
  if (obraDoInsumo && obraDoInsumo.id === obraAtualId) return { tipo: 'recarregar' }
  if (obraDoInsumo) return { tipo: 'outra_obra', obra: obraDoInsumo }
  return { tipo: 'desconhecida' }
}

// Etiqueta à espera de abrir quando o Estoque monta (veio do link, ou do "Trocar para <obra>",
// que remonta a tela inteira): `{ texto, obraId }`. Só abre na obra para onde foi mandada.
export const etiquetaPendenteDaObra = (pendente, obraId) =>
  (pendente && obraId && pendente.obraId === obraId ? pendente.texto : null)

// O que veio em `?etiqueta=`, sem conferir se é válido (quem confere é `lerEtiqueta`): link
// estragado também precisa sair do endereço e dizer "não reconhecida". null = sem o parâmetro.
export const etiquetaDoEndereco = (search) => new URLSearchParams(search).get('etiqueta')

// O app aberto pela câmera do celular (link da etiqueta): depois de ler, o endereço perde só o
// `?etiqueta=` (F5 não repete a leitura); outros parâmetros e o `#` ficam.
export function enderecoSemEtiqueta(href) {
  const url = new URL(href)
  url.searchParams.delete('etiqueta')
  return url.toString()
}

// A câmera não abriu: o que dizer. `SemSuporte` é o nome que a tela dá quando o navegador nem
// oferece câmera (endereço sem https, navegador antigo); `LeitorNaoBaixou`, quando a câmera abriu
// mas a biblioteca que lê o QR não chegou.
const FRASE_CAMERA = {
  NotAllowedError: 'A câmera está bloqueada para este site. Toque no cadeado ao lado do endereço, libere a Câmera e toque em Ler etiqueta de novo.',
  NotFoundError: 'Não achamos câmera neste aparelho.',
  NotReadableError: 'A câmera está em uso por outro app. Feche o outro app e tente de novo.',
  SemSuporte: 'Este navegador não abre a câmera aqui. Abra o app pelo endereço com https, no Chrome ou no Safari.',
  LeitorNaoBaixou: 'Não deu para baixar o leitor de etiqueta. Confira a internet, feche e toque em Ler etiqueta de novo.',
}
FRASE_CAMERA.SecurityError = FRASE_CAMERA.NotAllowedError
FRASE_CAMERA.OverconstrainedError = FRASE_CAMERA.NotFoundError

export const fraseDaCamera = (erro) => FRASE_CAMERA[erro?.name] ?? 'Não deu para abrir a câmera. Feche e tente de novo.'

// A folha A4 leva 3 colunas × 7 linhas. Quebra a lista em folhas desse tamanho.
export const ETIQUETAS_POR_FOLHA = 21

export function folhasDeEtiquetas(itens, porFolha = ETIQUETAS_POR_FOLHA) {
  const folhas = []
  for (let i = 0; i < itens.length; i += porFolha) folhas.push(itens.slice(i, i + porFolha))
  return folhas
}
