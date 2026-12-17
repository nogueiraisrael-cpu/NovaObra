// Regras da entrada com nota (foto da NF + materiais que chegaram). Puras.
import { lerQuantidade } from './materiais.js'

// Soma em centésimos: 0,1 + 0,2 não pode virar 0,30000000000000004 (igual a `saldoDe`).
const arredondar = (n) => Math.round(n * 100) / 100

// { campo: frase } para cada campo com problema ({} = pode gravar).
export function validarNota({ foto, data, linhas }, hoje) {
  const erros = {}
  if (!foto) erros.foto = 'Tire a foto da nota.'
  if (!data) erros.data = 'Informe a data da nota.'
  else if (data > hoje) erros.data = 'A data da nota não pode ser depois de hoje.'
  if (!linhas?.length) erros.linhas = 'Inclua pelo menos um material.'
  else if (linhas.some((l) => !l.material_id || lerQuantidade(l.quantidade) === null)) {
    erros.linhas = 'Todo material precisa de quantidade maior que zero.'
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
