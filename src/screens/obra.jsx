// Dentro da obra escolhida: abas Hoje · Diários · Fotos · Comentários · Gestão à Vista · Medições · Materiais · Planejamento.
import { useObra } from '../lib/ObraContext.jsx'
import { possoAbrir } from '../lib/dados.js'
import { hojeISO, formatarDataLonga } from '../lib/datas.js'
import { Cabecalho, Vazio } from '../components/index.jsx'
import RdoHoje from './rdoHoje.jsx'
import Diarios from './diarios.jsx'
import Fotos from './fotos.jsx'
import Comentarios from './comentarios.jsx'
import GestaoVista from './gestaoVista.jsx'
import Medicoes from './medicoes.jsx'
import Materiais from './materiais.jsx'
import Planejamento from './planejamento.jsx'

const ABAS = ['Hoje', 'Diários', 'Fotos', 'Comentários', 'Gestão à Vista', 'Medições', 'Materiais', 'Planejamento']

export default function Obra({ goto, params }) {
  const { obra } = useObra()
  // Só as abas que o perfil pode ver (o gerente não tem Medições). Aba sem permissão volta para Hoje.
  const abas = ABAS.filter((a) => possoAbrir(a))
  const aba = abas.includes(params.aba) ? params.aba : abas[0]
  const irPara = (novos) => goto('obra', { ...params, ...novos })

  let corpo
  switch (aba) {
    case 'Diários': corpo = <Diarios irParaHoje={() => goto('obra', { aba: 'Hoje' })} />; break
    case 'Fotos': corpo = <Fotos />; break
    case 'Comentários': corpo = <Comentarios />; break
    case 'Gestão à Vista': corpo = <GestaoVista />; break
    case 'Medições': corpo = <Medicoes />; break
    // `etiqueta`: { insumoId, obraId } à espera de abrir a baixa (link do QR, ou depois de trocar de obra).
    case 'Materiais': corpo = <Materiais etiqueta={params.etiqueta} mandarEtiqueta={(etiqueta) => goto('obra', { aba: 'Materiais', etiqueta })} />; break
    case 'Planejamento': corpo = <Planejamento />; break
    default: corpo = obra.situacao === 'Concluída'
      ? <div style={{ marginTop: 16 }}><Vazio icone="obras" titulo="Obra concluída"
        texto="Para lançar diário, reabra a obra em Editar obra, na tela Obras."
        acao={<button className="btn btn-ghost" onClick={() => goto('obras')}>Ir para Obras</button>} /></div>
      : <RdoHoje passo={params.passo ?? 1} frente={params.frente} irParaPasso={(passo) => irPara({ passo, frente: undefined })} aoFechar={() => goto('obras')} />
  }

  return (
    <>
      <Cabecalho voltar={{ rotulo: 'Todas as obras', onClick: () => goto('obras') }}
        eyebrow={formatarDataLonga(hojeISO())} titulo={obra.nome}
        sub={`${obra.codigo} · ${obra.tipo} · ${obra.cidade}${obra.situacao !== 'Em andamento' ? ` · ${obra.situacao}` : ''}`} />
      <div className="obra-tabs" role="tablist">
        {abas.map((a) => (
          <button key={a} role="tab" aria-selected={aba === a} className={aba === a ? 'on' : ''} onClick={() => goto('obra', { aba: a })}>{a}</button>
        ))}
      </div>
      {corpo}
    </>
  )
}
