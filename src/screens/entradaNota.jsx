// Entrada com nota (Materiais → Estoque): o material que chegou com nota fiscal, sem pedido.
// Foto ou PDF da nota (obrigatório), data, fornecedor e nº (opcionais) e os materiais com a
// quantidade. Ao salvar: o arquivo sobe primeiro; só depois grava a nota e as entradas.
import { useEffect, useRef, useState } from 'react'
import { lancarNota, posso, subirNota } from '../lib/dados.js'
import { validarNota, temMaterialRepetido } from '../lib/notasEntrada.js'
import { ehPdf } from '../lib/fotos.js'
import { filtrarQuantidade, materialDoPedido, pedidoComCatalogo } from '../lib/materiais.js'
import { CATEGORIAS_MATERIAL } from '../lib/listas.js'
import { ErroCampo, Icon } from '../components/index.jsx'

// Só a chave de cada linha na lista (React): não guarda dado de obra nenhuma.
let proximaChave = 0
const linhaVazia = () => ({ chave: ++proximaChave, manual: false, material_id: '', material_nome: '', unidade: '', categoria: '', quantidade: '' })

// O que vai para o banco: material da lista vira { material_id, quantidade }; escrito à mão com o
// nome de um da lista vira esse da lista (pedidoComCatalogo); escrito novo vai com nome, unidade e categoria.
function paraGravar(linha, catalogo) {
  const { chave: _chave, ...l } = pedidoComCatalogo(linha, catalogo)
  return l.manual
    ? { manual: true, material_nome: l.material_nome, unidade: l.unidade, categoria: l.categoria, quantidade: l.quantidade }
    : { material_id: l.material_id, quantidade: l.quantidade }
}

function LinhaMaterial({ linha, catalogo, unidades, mudar, tirar, travado }) {
  const id = `en-${linha.chave}`
  const gravar = pedidoComCatalogo(linha, catalogo)
  const material = materialDoPedido(gravar, catalogo)
  const jaExiste = linha.manual && !gravar.manual ? material : null
  return (
    <div className="nota-linha">
      {linha.manual ? (
        <>
          <label className="label" htmlFor={`${id}-nome`}>Material novo</label>
          <input id={`${id}-nome`} className="field" autoComplete="off" maxLength={80} placeholder="Ex.: Tubo PVC 100 mm" disabled={travado}
            value={linha.material_nome} onChange={(e) => mudar({ material_nome: e.target.value })} />
          {jaExiste ? (
            <div className="hint">Já está na lista: {jaExiste.nome} ({jaExiste.unidade}). A nota usa esse.</div>
          ) : (
            <>
              <label className="label" htmlFor={`${id}-un`}>Unidade</label>
              <input id={`${id}-un`} className="field" list="en-unidades" autoComplete="off" maxLength={20} placeholder="Ex.: saco, m³, un" disabled={travado}
                value={linha.unidade} onChange={(e) => mudar({ unidade: e.target.value })} />
              <datalist id="en-unidades">{unidades.map((x) => <option key={x} value={x} />)}</datalist>
              <div className="label" id={`${id}-cat`}>Categoria</div>
              <div className="seg three" role="group" aria-labelledby={`${id}-cat`}>
                {CATEGORIAS_MATERIAL.map((x) => (
                  <button key={x} className={linha.categoria === x ? 'info' : ''} disabled={travado} onClick={() => mudar({ categoria: x })}>{x}</button>
                ))}
              </div>
              <div className="hint">O material entra na lista e fica para as próximas notas e pedidos.</div>
            </>
          )}
          <button className="link-insumo" disabled={travado} onClick={() => mudar({ manual: false })}>Escolher da lista</button>
        </>
      ) : (
        <>
          <label className="label" htmlFor={`${id}-mat`}>Material</label>
          <select id={`${id}-mat`} className="field" value={linha.material_id} disabled={travado} onChange={(e) => mudar({ material_id: e.target.value })}>
            <option value="">Escolha…</option>
            {CATEGORIAS_MATERIAL.map((c) => (
              <optgroup key={c} label={c}>
                {catalogo.filter((m) => m.categoria === c).map((m) => <option key={m.id} value={m.id}>{m.nome} ({m.unidade})</option>)}
              </optgroup>
            ))}
          </select>
          {posso('catalogo.criar') && <button className="link-insumo" disabled={travado} onClick={() => mudar({ manual: true })}>+ material novo</button>}
        </>
      )}
      <label className="label" htmlFor={`${id}-qtd`}>Quantidade{material?.unidade ? ` (${material.unidade})` : ''}</label>
      <div className="minimo-linha">
        <input id={`${id}-qtd`} className="field" inputMode="decimal" autoComplete="off" placeholder="Ex.: 50" disabled={travado}
          value={linha.quantidade} onChange={(e) => mudar({ quantidade: filtrarQuantidade(e.target.value) })} />
        {tirar && <button className="btn btn-ghost" disabled={travado} onClick={tirar} aria-label="Tirar esta linha">Tirar</button>}
      </div>
    </div>
  )
}

export function FormEntradaNota({ catalogo, hoje, fechar, salvo }) {
  const [f, setF] = useState({ data: hoje, fornecedor: '', numero: '' })
  const [linhas, setLinhas] = useState(() => [linhaVazia()])
  const [arquivo, setArquivo] = useState(null)
  const [previa, setPrevia] = useState(null)
  const [tentou, setTentou] = useState(false)
  const [gravando, setGravando] = useState(null) // null | 'subindo' | 'gravando'
  const [erroGeral, setErroGeral] = useState(null)
  // O arquivo que já subiu: se a nota falhar depois, salvar de novo não manda o mesmo arquivo outra vez.
  const subido = useRef(null) // { arquivo, caminho }
  // Trava contra o toque duplo: o segundo toque chega antes de o botão aparecer desligado.
  const trava = useRef(false)
  useEffect(() => () => { if (previa) URL.revokeObjectURL(previa) }, [previa])

  const gravar = linhas.map((l) => paraGravar(l, catalogo))
  const erros = validarNota({ foto: arquivo ? 'escolhido' : null, data: f.data, linhas: gravar }, hoje)
  const mostrar = (campo) => tentou && erros[campo]
  const unidades = [...new Set(catalogo.map((m) => m.unidade))].sort()
  const travado = Boolean(gravando)
  const pdf = ehPdf(arquivo)

  function escolher(e) {
    const novo = e.target.files[0]
    e.target.value = ''
    if (!novo) return
    setArquivo(novo)
    setPrevia(ehPdf(novo) ? null : URL.createObjectURL(novo))
    setErroGeral(null)
  }
  function tirarArquivo() {
    setArquivo(null)
    setPrevia(null)
  }
  const mudarLinha = (chave, campos) => setLinhas((atual) => atual.map((l) => (l.chave === chave ? { ...l, ...campos } : l)))

  async function enviar() {
    if (trava.current) return
    setTentou(true)
    setErroGeral(null)
    if (Object.keys(erros).length) return
    trava.current = true
    try {
      await subirEGravar()
    } finally {
      trava.current = false
      setGravando(null)
    }
  }

  async function subirEGravar() {
    setGravando('subindo')
    let caminho = subido.current?.arquivo === arquivo ? subido.current.caminho : null
    if (!caminho) {
      const envio = await subirNota(arquivo)
      if (envio.erro) return setErroGeral(envio.erro)
      caminho = envio.data.caminho
      subido.current = { arquivo, caminho }
    }
    setGravando('gravando')
    const { data, erro } = await lancarNota({ ...f, foto: caminho, linhas: gravar })
    if (erro) return setErroGeral(`A nota não foi salva: ${erro}`)
    salvo(data)
  }

  return (
    <>
      <div className="eyebrow">Entrada com nota</div>
      <h2>Material que chegou com nota</h2>

      <div className="label">Foto ou PDF da nota</div>
      <div className="photo-row">
        <label className="btn btn-ghost" style={{ cursor: travado ? 'default' : 'pointer' }}>
          <Icon nome="camera" />Tirar foto
          <input type="file" accept="image/*" capture="environment" hidden disabled={travado} onChange={escolher} />
        </label>
        <label className="btn btn-ghost" style={{ cursor: travado ? 'default' : 'pointer' }}>
          <Icon nome="galeria" />Foto ou PDF
          <input type="file" accept="image/*,application/pdf" hidden disabled={travado} onChange={escolher} />
        </label>
      </div>
      {arquivo && (pdf ? (
        <div className="linha-dia">
          <span>PDF: {arquivo.name}</span>
          {!travado && <button className="link-insumo" onClick={tirarArquivo}>Tirar</button>}
        </div>
      ) : (
        <div className="thumbs">
          <div className={`thumb${gravando === 'subindo' ? ' subindo' : ''}`}>
            <img src={previa} alt="Foto da nota fiscal" />
            {!travado && <button aria-label="Tirar a foto da nota" onClick={tirarArquivo}>×</button>}
          </div>
        </div>
      ))}
      <ErroCampo erro={mostrar('foto')} />

      <label className="label" htmlFor="en-data">Data da nota</label>
      <input id="en-data" type="date" className="field" max={hoje} value={f.data} disabled={travado}
        onChange={(e) => setF({ ...f, data: e.target.value })} />
      <ErroCampo erro={mostrar('data')} />

      <label className="label" htmlFor="en-forn">Fornecedor (opcional)</label>
      <input id="en-forn" className="field" autoComplete="off" maxLength={120} placeholder="Ex.: Depósito Boa Vista" disabled={travado}
        value={f.fornecedor} onChange={(e) => setF({ ...f, fornecedor: e.target.value })} />
      <label className="label" htmlFor="en-num">Nº da nota (opcional)</label>
      <input id="en-num" className="field" autoComplete="off" maxLength={40} placeholder="Ex.: 4821" disabled={travado}
        value={f.numero} onChange={(e) => setF({ ...f, numero: e.target.value })} />

      {linhas.map((l) => (
        <LinhaMaterial key={l.chave} linha={l} catalogo={catalogo} unidades={unidades} travado={travado}
          mudar={(campos) => mudarLinha(l.chave, campos)}
          tirar={linhas.length > 1 ? () => setLinhas((atual) => atual.filter((x) => x.chave !== l.chave)) : null} />
      ))}
      <ErroCampo erro={mostrar('linhas')} />
      {temMaterialRepetido(gravar) && <div className="hint">O mesmo material está em mais de uma linha: entra uma vez só, com a soma.</div>}
      <button className="link-insumo" disabled={travado} onClick={() => setLinhas((atual) => [...atual, linhaVazia()])}>+ linha</button>

      {erroGeral && <div className="banner bad" style={{ marginTop: 12 }}>{erroGeral}</div>}
      <div className="sheet-actions">
        <button className="btn btn-ghost" disabled={travado} onClick={fechar}>Cancelar</button>
        <button className="btn btn-primary" disabled={travado} onClick={enviar}>
          {gravando === 'subindo' ? 'Subindo a nota…' : gravando === 'gravando' ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </>
  )
}
