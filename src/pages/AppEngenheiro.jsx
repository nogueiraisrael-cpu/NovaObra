// Shell da equipe (Engenheiro e Gerente): menu (barra inferior no celular, lateral no computador),
// seletor de obra fixo no topo e o roteamento por estado.
import { useEffect, useState } from 'react'
import { useObra } from '../lib/ObraContext.jsx'
import { posso, possoAbrir, textosDasObras } from '../lib/dados.js'
import { NOME_PERFIL } from '../lib/listas.js'
import { enderecoSemEtiqueta, etiquetaDoEndereco } from '../lib/etiquetas.js'
import { Icon, MenuConta, SeletorObra, Vazio } from '../components/index.jsx'
import Obras from '../screens/obras.jsx'
import Obra from '../screens/obra.jsx'
import Ocorrencias from '../screens/ocorrencias.jsx'
import Equipamentos from '../screens/equipamentos.jsx'
import Pessoas from '../screens/pessoas.jsx'
import Presenca from '../screens/presenca.jsx'
import EfetivoGeral from '../screens/efetivoGeral.jsx'
import Perfil from '../screens/perfil.jsx'
import PainelAdmin from '../screens/painelAdmin.jsx'

const MENU = [
  { id: 'obras', rotulo: 'Obras', curto: 'Obras', telas: ['obras', 'obra'] },
  { id: 'ocorrencias', rotulo: 'Ocorrências', curto: 'Ocorrênc.', icone: 'ocorr', telas: ['ocorrencias'] },
  { id: 'equipamentos', rotulo: 'Equipamentos', curto: 'Equipam.', icone: 'equip', telas: ['equipamentos'] },
  { id: 'pessoas', rotulo: 'Pessoas', curto: 'Pessoas', telas: ['pessoas', 'presenca', 'efetivo'] },
  { id: 'perfil', rotulo: 'Perfil', curto: 'Perfil', telas: ['perfil', 'painel'] },
]

// Telas que só fazem sentido dentro de uma obra escolhida.
const PRECISAM_DE_OBRA = ['obra', 'ocorrencias', 'equipamentos', 'pessoas', 'presenca']

export default function AppEngenheiro({ perfil, aoSair }) {
  const { obraId, restaurada, trocarObra } = useObra()
  // Aberto pelo link da etiqueta (câmera do celular, `?etiqueta=`): já com login e obras
  // carregadas, vai para o Estoque da obra aberta, que decide igual ao leitor do app.
  // Voltou numa obra guardada → abre direto nela. Primeira vez → o comparativo.
  const [route, setRoute] = useState(() => {
    const texto = etiquetaDoEndereco(window.location.search)
    if (texto !== null && obraId && posso('estoque.baixa_manual')) return { screen: 'obra', params: { aba: 'Materiais', etiqueta: { texto, obraId } } }
    return { screen: restaurada && obraId ? 'obra' : 'obras', params: {} }
  })
  const goto = (screen, params = {}) => { setRoute({ screen, params }); window.scrollTo(0, 0) }
  // O que veio no link, válido ou não, sai do endereço (F5 não repete) e nunca é guardado no aparelho.
  useEffect(() => {
    if (etiquetaDoEndereco(window.location.search) !== null) window.history.replaceState(window.history.state, '', enderecoSemEtiqueta(window.location.href))
  }, [])

  // Trocar de obra: a camada de dados já aponta para a nova, os parâmetros da
  // tela (passo, aba) zeram, e o `key={obraId}` abaixo remonta tudo do zero.
  function aoTrocarObra(id) {
    trocarObra(id)
    setRoute((r) => ({ screen: r.screen, params: {} }))
    window.scrollTo(0, 0)
  }
  // `params` leva direto a um ponto da obra (ex.: { passo: 2, frente } para uma frente parada).
  function abrirObra(id, params) {
    if (id !== obraId) trocarObra(id)
    goto('obra', params)
  }

  // O menu e as telas seguem o "Ver" do quadro. Tela sem permissão volta para Obras.
  const menu = MENU.filter((m) => possoAbrir(m.id))
  const tela = possoAbrir(route.screen) ? route.screen : 'obras'

  let corpo
  if (!obraId && PRECISAM_DE_OBRA.includes(tela)) {
    corpo = <Vazio icone="obras" {...(posso('obra.criar')
      ? { titulo: 'Nenhuma obra cadastrada', texto: 'Toque em + Nova obra para começar.' }
      : { titulo: 'Nenhuma obra liberada para você', texto: 'Peça ao Engenheiro administrador para liberar as suas obras.' })}
      acao={<button className="btn btn-primary" onClick={() => goto('obras')}>Ir para Obras</button>} />
  } else {
    switch (tela) {
      case 'obra': corpo = <Obra goto={goto} params={route.params} />; break
      case 'ocorrencias': corpo = <Ocorrencias />; break
      case 'equipamentos': corpo = <Equipamentos />; break
      case 'pessoas': corpo = <Pessoas goto={goto} />; break
      case 'presenca': corpo = <Presenca goto={goto} />; break
      case 'efetivo': corpo = <EfetivoGeral goto={goto} />; break
      case 'perfil': corpo = <Perfil perfil={perfil} aoSair={aoSair} />; break
      case 'painel': corpo = <PainelAdmin perfil={perfil} />; break
      default: corpo = <Obras goto={goto} abrirObra={abrirObra} />
    }
  }

  const ativo = MENU.find((m) => m.telas.includes(tela))?.id
  const icone = (m) => <Icon nome={m.icone ?? m.id} />

  return (
    <div className="app">
      <aside className="side">
        <div className="brand">
          <div className="brand-mark"><Icon nome="obras" /></div>
          <b>Nova Obra</b>
        </div>
        <nav>
          {menu.map((m) => (
            <button key={m.id} className={ativo === m.id ? 'on' : ''} onClick={() => goto(m.id)}>{icone(m)}{m.rotulo}</button>
          ))}
        </nav>
        <div className="who">{perfil.nome}<small>{NOME_PERFIL[perfil.role]} · {textosDasObras().acesso}</small></div>
      </aside>

      <main className="main">
        <div className="wrap">
          <SeletorObra aoTrocar={aoTrocarObra} aoComparar={() => goto('obras')}
            conta={<MenuConta nome={perfil.nome} papel={NOME_PERFIL[perfil.role]} aoSair={aoSair}
              aoAbrirPainel={possoAbrir('painel') ? () => goto('painel') : null} />} />
          <div key={obraId ?? 'sem-obra'}>{corpo}</div>
        </div>
      </main>

      <nav className="bottom">
        {menu.map((m) => (
          <button key={m.id} className={ativo === m.id ? 'on' : ''} onClick={() => goto(m.id)}>
            {icone(m)}<span className="long">{m.rotulo}</span><span className="short">{m.curto}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
