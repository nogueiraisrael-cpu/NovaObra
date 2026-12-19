// Regras da entrada com nota (foto da NF + materiais que chegaram). Puras.
import { lerQuantidade, validarMaterialEscrito, normalizarNomeMaterial } from './materiais.js'

// Soma em centésimos: 0,1 + 0,2 não pode virar 0,30000000000000004 (igual a `saldoDe`).
const arredondar = (n) => Math.round(n * 100) / 100

// Uma linha é um material da lista ({ material_id, quantidade }) ou um escrito à mão, que entra na
// lista ao gravar ({ manual: true, material_nome, unidade, categoria, quantidade }).

// { campo: frase } para cada campo com problema ({} = pode gravar).
export function validarNota({ foto, data, linhas }, hoje) {
  const erros = {}
  if (!foto) erros.foto = 'Tire a foto da nota.'
  if (!data) erros.data = 'Informe a data da nota.'
  else if (data > hoje) erros.data = 'A data da nota não pode ser depois de hoje.'
  if (!linhas?.length) erros.linhas = 'Inclua pelo menos um material.'
  else {
    const escrito = linhas.filter((l) => l.manual).map((l) => Object.values(validarMaterialEscrito(l))[0]).find(Boolean)
    if (linhas.some((l) => !l.manual && !l.material_id)) erros.linhas = 'Escolha o material de cada linha.'
    else if (escrito) erros.linhas = escrito
    else if (linhas.some((l) => lerQuantidade(l.quantidade) === null)) erros.linhas = 'Todo material precisa de quantidade maior que zero.'
  }
  return erros
}

// O mesmo material em duas linhas vira uma só, na ordem em que apareceu. Linha sem material
// ou sem quantidade válida fica de fora (a validação é que avisa).
export function juntarLinhas(linhas) {
  const soma = new Map()
  for (const l of linhas) {
    const q = lerQuantidade(l.quantidade)
    if (!l.material_id || q === null) continue
    soma.set(l.material_id, arredondar((soma.get(l.material_id) ?? 0) + q))
  }
  return [...soma].map(([material_id, quantidade]) => ({ material_id, quantidade }))
}

// O mesmo material aparece em mais de uma linha? (Ao gravar, juntarLinhas soma; a tela só avisa.)
export function temMaterialRepetido(linhas) {
  const chaves = linhas
    .map((l) => (l.manual ? `novo:${normalizarNomeMaterial(l.material_nome)}` : l.material_id ? `id:${l.material_id}` : null))
    .filter((c) => c && c !== 'novo:')
  return new Set(chaves).size < chaves.length
}

// Como a entrada aparece no histórico do insumo: "Nota · Depósito Natal nº 4821" (o que houver).
export function rotuloDaNota(nota) {
  const fornecedor = nota?.fornecedor ? ` · ${nota.fornecedor}` : ''
  const numero = nota?.numero ? ` nº ${nota.numero}` : ''
  return `Nota${fornecedor}${numero}`
}

// Movimento que veio de uma nota (é por ela que se apaga, não pelo movimento).
export const ehEntradaDeNota = (m) => m.origem === 'Nota' && Boolean(m.nota_id)
