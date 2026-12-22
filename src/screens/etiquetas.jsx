// Folha de etiquetas QR do estoque da obra (A4, 3 × 7). Abre por cima da tela, deixa escolher
// os materiais e imprime. A biblioteca do QR só é baixada quando a folha abre.
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { folhasDeEtiquetas, linkDaEtiqueta } from '../lib/etiquetas.js'

// Quantos pixels de tela o navegador dá a 1 mm (no CSS, 1 polegada = 96 px = 25,4 mm).
const PX_POR_MM = 96 / 25.4

// Nível M (corrige até ~15% de dano): aguenta etiqueta suja de obra sem encher o QR de quadradinhos.
async function desenharQr(texto) {
  const { default: qrcode } = await import('qrcode-generator')
  const qr = qrcode(0, 'M')
  qr.addData(texto)
  qr.make()
  return qr.createSvgTag({ scalable: true, margin: 0 })
}

function Etiqueta({ linha, obraNome, site, aoPronta, aoFalhar }) {
  const [svg, setSvg] = useState(null)
  useEffect(() => {
    let vivo = true
    desenharQr(linkDaEtiqueta(site, linha.id)).then((s) => { if (vivo) setSvg(s) }).catch((e) => {
      console.error('[etiquetas] QR não desenhado', e)
      if (vivo) aoFalhar(true)
    })
    return () => { vivo = false }
  }, [linha.id, site, aoFalhar])
  useEffect(() => {
    if (!svg) return undefined
    aoPronta(linha.id, true)
    return () => aoPronta(linha.id, false)
  }, [svg, linha.id, aoPronta])
  return (
    <div className="etq">
      <div className="etq-qr" role="img" aria-label={`QR de ${linha.nome}`} dangerouslySetInnerHTML={{ __html: svg ?? '' }} />
      <div className="etq-texto">
        <b>{linha.nome}</b>
        <span>{linha.unidade}</span>
        <small>{obraNome}</small>
      </div>
    </div>
  )
}

export function FolhaEtiquetas({ linhas, obraNome, aoFechar }) {
  const [marcadas, setMarcadas] = useState(() => new Set(linhas.map((l) => l.id)))
  const site = window.location.origin
  const [prontas, setProntas] = useState(() => new Set()) // etiquetas cujo QR já foi desenhado
  const [falhou, setFalhou] = useState(false) // a biblioteca do QR não baixou
  const [zoom, setZoom] = useState(1)
  const fechar = useRef(aoFechar)
  useEffect(() => { fechar.current = aoFechar })
  const aoPronta = useMemo(() => (id, sim) => setProntas((p) => { const n = new Set(p); if (sim) n.add(id); else n.delete(id); return n }), [])
  const escolhidas = useMemo(() => linhas.filter((l) => marcadas.has(l.id)), [linhas, marcadas])
  const folhas = useMemo(() => folhasDeEtiquetas(escolhidas), [escolhidas])

  // Esconde o app inteiro atrás da folha (também na impressão): só ela sai no papel.
  useEffect(() => {
    document.body.classList.add('etq-aberta')
    const aoTeclar = (e) => { if (e.key === 'Escape') fechar.current() }
    window.addEventListener('keydown', aoTeclar)
    return () => { document.body.classList.remove('etq-aberta'); window.removeEventListener('keydown', aoTeclar) }
  }, [])

  // A folha tem tamanho de papel (mm); na tela ela encolhe inteira para caber, a impressão não muda.
  useEffect(() => {
    const ajustar = () => setZoom(Math.min(1, (window.innerWidth - 32) / (186 * PX_POR_MM)))
    ajustar()
    window.addEventListener('resize', ajustar)
    return () => window.removeEventListener('resize', ajustar)
  }, [])
  const prontoParaImprimir = escolhidas.length > 0 && escolhidas.every((l) => prontas.has(l.id))

  const alternar = (id) => setMarcadas((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const todas = marcadas.size === linhas.length

  return createPortal(
    <div className="etq-tela" role="dialog" aria-modal="true" aria-label="Etiquetas QR">
      <div className="etq-controles nao-imprimir">
        <div className="eyebrow">Estoque</div>
        <h2>Imprimir etiquetas</h2>
        <div className="hint">Uma etiqueta por material desta obra. Cole na prateleira ou na embalagem e leia com o botão Ler etiqueta.</div>
        <button className="link-insumo" style={{ marginTop: 10 }} onClick={() => setMarcadas(todas ? new Set() : new Set(linhas.map((l) => l.id)))}>
          {todas ? 'Desmarcar todos' : 'Marcar todos'}
        </button>
        <div className="etq-lista">
          {linhas.map((l) => (
            <label key={l.id} className="etq-item">
              <input type="checkbox" checked={marcadas.has(l.id)} onChange={() => alternar(l.id)} style={{ width: 22, height: 22 }} />
              <span>{l.nome} <span className="t-muted">({l.unidade})</span></span>
            </label>
          ))}
        </div>
        {falhou && escolhidas.length > 0 && !prontoParaImprimir && (
          <div className="banner bad" style={{ marginTop: 12 }}>Não deu para desenhar as etiquetas. Confira a internet, feche e toque em Imprimir etiquetas de novo.</div>
        )}
        <div className="sheet-actions">
          <button className="btn btn-ghost" onClick={aoFechar}>Fechar</button>
          <button className="btn btn-primary" disabled={!prontoParaImprimir} onClick={() => window.print()}>
            Imprimir {escolhidas.length} {escolhidas.length === 1 ? 'etiqueta' : 'etiquetas'}
          </button>
        </div>
      </div>
      <div className="etq-folhas" style={{ zoom }}>
        {!escolhidas.length && <div className="note nao-imprimir">Marque ao menos um material.</div>}
        {folhas.map((folha, i) => (
          <div className="etq-folha" key={i}>
            {folha.map((l) => <Etiqueta key={l.id} linha={l} obraNome={obraNome} site={site} aoPronta={aoPronta} aoFalhar={setFalhou} />)}
          </div>
        ))}
      </div>
    </div>,
    document.body,
  )
}

