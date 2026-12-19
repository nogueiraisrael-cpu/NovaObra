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

// Para onde a leitura leva: baixa nesta obra, aviso de que é de outra obra que a pessoa vê,
// ou "não conheço" (insumo que não existe ou que a regra do banco esconde).
export function destinoDaEtiqueta(insumoId, { insumosDaObra, obraDoInsumo }) {
  if (insumosDaObra.some((i) => i.id === insumoId)) return { tipo: 'baixa' }
  if (obraDoInsumo) return { tipo: 'outra_obra', obra: obraDoInsumo }
  return { tipo: 'desconhecida' }
}

// A folha A4 leva 3 colunas × 7 linhas. Quebra a lista em folhas desse tamanho.
export const ETIQUETAS_POR_FOLHA = 21

export function folhasDeEtiquetas(itens, porFolha = ETIQUETAS_POR_FOLHA) {
  const folhas = []
  for (let i = 0; i < itens.length; i += porFolha) folhas.push(itens.slice(i, i + porFolha))
  return folhas
}
