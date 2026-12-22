// Leitor da etiqueta QR do material (Estoque → Ler etiqueta): câmera traseira dentro do app.
// Usa o leitor do próprio navegador (BarcodeDetector, Android) quando existe; senão a biblioteca
// jsqr, baixada só aqui, lendo quadros num <canvas> (iPhone). Na primeira leitura a câmera
// desliga e o texto lido sobe para quem abriu; para onde ele leva quem decide é a lib.
// Sair desta tela (fechar, trocar de aba ou de obra) sempre desliga a câmera.
import { useEffect, useRef, useState } from 'react'
import { fraseDaCamera } from '../lib/etiquetas.js'

// Há aparelho que diz ler QR e falha em todo quadro: depois de tantas falhas seguidas, vai de jsqr.
const FALHAS_ATE_TROCAR = 5

// O leitor do navegador, se ele souber ler QR; senão o jsqr.
async function criarLeitor(video) {
  if ('BarcodeDetector' in window) {
    try {
      const formatos = await window.BarcodeDetector.getSupportedFormats()
      if (formatos.includes('qr_code')) {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] })
        return async () => (await detector.detect(video))[0]?.rawValue ?? null
      }
    } catch (_) { /* cai no jsqr */ }
  }
  return leitorJsqr(video)
}

// Lê num canvas encolhido (mais rápido).
async function leitorJsqr(video) {
  const { default: jsQR } = await import('jsqr').catch(() => { throw Object.assign(new Error('jsqr'), { name: 'LeitorNaoBaixou' }) })
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  return async () => {
    if (!video.videoWidth) return null
    const escala = Math.min(1, 640 / video.videoWidth)
    canvas.width = Math.round(video.videoWidth * escala)
    canvas.height = Math.round(video.videoHeight * escala)
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data ?? null
  }
}

// `temSaldo`: há material com saldo para escolher na lista (igual ao botão Baixa de estoque).
export function LeitorEtiqueta({ aoLer, fechar, escolherNaLista, temSaldo }) {
  const video = useRef(null)
  const [erro, setErro] = useState(null)

  useEffect(() => {
    let vivo = true
    let fluxo = null
    let timer = null
    const desligar = () => {
      clearTimeout(timer)
      fluxo?.getTracks().forEach((t) => t.stop())
      fluxo = null
    }
    const falhou = (e) => {
      desligar()
      if (vivo) setErro(fraseDaCamera(e))
    }

    async function abrir() {
      if (!navigator.mediaDevices?.getUserMedia) { setErro(fraseDaCamera({ name: 'SemSuporte' })); return }
      try {
        const f = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        // Fechou a tela enquanto o navegador pedia a permissão: desliga na hora.
        if (!vivo) { f.getTracks().forEach((t) => t.stop()); return }
        fluxo = f
        const v = video.current
        v.srcObject = f
        await v.play()
        let ler = await criarLeitor(v)
        let falhas = 0
        const passo = async () => {
          if (!vivo || !fluxo) return
          let texto = null
          try {
            texto = await ler()
            falhas = 0
          } catch (_) {
            // Quadro ruim: tenta o próximo.
            falhas++
            if (falhas === FALHAS_ATE_TROCAR) {
              try { ler = await leitorJsqr(v) } catch (e) { falhou(e); return }
            }
          }
          if (!vivo || !fluxo) return
          if (texto) { desligar(); aoLer(texto); return }
          timer = setTimeout(passo, 200)
        }
        passo()
      } catch (e) {
        falhou(e)
      }
    }

    abrir()
    return () => { vivo = false; desligar() }
  }, [])

  return (
    <>
      <div className="eyebrow">Estoque</div>
      <h2>Ler etiqueta</h2>
      {erro
        ? (
          <div className="banner warn" style={{ marginTop: 12 }}>
            {erro}
            <div className="sheet-actions" style={{ marginTop: 10, gridTemplateColumns: '1fr' }}>
              <button className="btn btn-primary" disabled={!temSaldo} onClick={escolherNaLista}>Escolher na lista</button>
            </div>
          </div>
        )
        : (
          <>
            <video ref={video} className="leitor-video" muted playsInline aria-label="Imagem da câmera" />
            <div className="hint">Aponte a câmera para o QR da etiqueta do material.</div>
          </>
        )}
      <div className="sheet-actions" style={{ gridTemplateColumns: '1fr' }}>
        <button className="btn btn-ghost" onClick={fechar}>Cancelar</button>
      </div>
    </>
  )
}

// Depois da leitura, quando ela não leva direto à baixa desta obra.
// `estado`: { procurando } | { erro } | { tipo: 'outra_obra', obra } | { tipo: 'desconhecida' }.
export function ResultadoEtiqueta({ estado, trocarObra, lerDeNovo, fechar }) {
  const [trocando, setTrocando] = useState(false)
  // Trocar pode precisar buscar a lista de obras antes: o botão fica desligado enquanto isso.
  async function trocar() {
    setTrocando(true)
    try { await trocarObra(estado.obra.id) } finally { setTrocando(false) }
  }
  let corpo
  if (estado.procurando) corpo = <div className="note">Procurando o material…</div>
  else if (estado.erro) corpo = <div className="banner warn">Não deu para conferir a etiqueta: {estado.erro}</div>
  else if (estado.tipo === 'outra_obra') corpo = <div className="banner warn">Esta etiqueta é da obra {estado.obra.nome}.</div>
  else corpo = <div className="banner warn">Etiqueta não reconhecida.</div>

  return (
    <>
      <div className="eyebrow">Estoque</div>
      <h2>Ler etiqueta</h2>
      <div style={{ marginTop: 12 }}>{corpo}</div>
      <div className="sheet-actions">
        <button className="btn btn-ghost" onClick={fechar}>Fechar</button>
        {estado.tipo === 'outra_obra'
          ? <button className="btn btn-primary" disabled={trocando} onClick={trocar}>{trocando ? 'Trocando…' : `Trocar para ${estado.obra.nome}`}</button>
          : <button className="btn btn-primary" disabled={estado.procurando} onClick={lerDeNovo}>Ler de novo</button>}
      </div>
    </>
  )
}
