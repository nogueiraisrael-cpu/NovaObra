// CAMADA DE DADOS — a única porta do banco. Nenhuma tela lê ou grava fora daqui,
// e só este arquivo chama supabase.from(...).
//
// MULTI-OBRA: a obra escolhida vive aqui dentro (definirObraAtual). Toda função
// de lançamento usa obraAtual() por dentro; as telas NUNCA passam obra_id.
// Assim nenhuma tela consegue esquecer o filtro.
//
// As regras abaixo conversam com o banco por cinco verbos (ler, inserir,
// atualizar, apagar, existe). Quem atende é o Supabase; nos testes, um banco em memória
// (tests/apoio/bancoMemoria.js) que os próprios testes encaixam aqui.
//
// O LOGIN é o Supabase Auth; no banco dos testes, as pessoas vêm dos dados de exemplo.
import { supabase } from './supabase.js'
import { hojeISO, somarDias, formatarDiaMes } from './datas.js'
import { montarEfetivo, podeMarcarPresenca, mensagemTrava, contaComoPresenca } from './efetivo.js'
import {
  aplicarFechamento, aplicarFechamentoAtrasado, validarPreenchimento, validarFrente, situacaoPadraoDoDia, diariosParaHerdar, lancamentosHerdados,
} from './frentes.js'
import { statusRdoHoje, cobraRdoDeOntem, validarObra, normalizarCodigo, motivoParaNaoApagarObra, OBRA_COM_LANCAMENTOS } from './obras.js'
import { ordenarDiarios, resumirDiario, planejarCorrecao, podeCorrigirNoHistorico, validarDiaEsquecido, textoJaTemDiario, equipamentosNoDia, frentesQueSaem } from './diarios.js'
import { montarQuadro } from './quadroEfetivo.js'
import { validarNovoPedido, validarMovimento, aplicarMovimento, novoPedido, lerQuantidade, podeExcluirPedido, acharNoCatalogo, limparNomeMaterial, decidirMaterialEscrito } from './materiais.js'
import {
  montarEstoque, saldoDe, validarBaixa, lerMinimo, validarMinimo, efeitoNoEstoque, saidaDoQueSobrou, bloqueioNoEstoque, ordenarHistorico,
} from './estoque.js'
import { validarNota, juntarLinhas } from './notasEntrada.js'
import {
  validarAtividade, proximaOrdem, trocaDeOrdem, idsParaArquivar, idsParaDesarquivar, calendarioDaObra, validarCalendario, lerProgresso,
  segundaDaSemana, ordemNoFim,
} from './planejamento.js'
import { validarRestricao, novoPrazo, podeMover } from './restricoes.js'
import { validarCausa, REGISTRO_VAZIO, mudancaDeColuna, efeitoDoAvanco, camposDaSubtarefa } from './curtoPrazo.js'
import { nomesDeEmpreiteiros, nomeDoEmpreiteiro, conferirParaGravar } from './medicoes.js'
import { STATUS_SEMANA, SITUACAO_EQUIPAMENTO_CONCLUIDO } from './listas.js'
import {
  validarEntrada, validarSenha, mensagemDoLogin, AVISO_BLOQUEADO,
} from './login.js'
import { fraseDoErroInterno } from './erros.js'
import { lerTudo } from './paginas.js'
import { ordenarUsuarios } from './painelAdmin.js'
import { PASTA_DE_FOTOS, VALIDADE_DO_ENDERECO, MODULO_PLANTAS, MODULO_NOTA, caminhoDaFoto, caminhoDaPlanta, caminhoEhDe, comoPdf, ehPdf, estaNoStorage, mensagemDoEnvio, mensagemDoEnvioDaNota } from './fotos.js'
import {
  ETAPAS_SUGERIDAS, validarPlanta, camposDaPlanta, validarEtapa, camposDaEtapa, proximaOrdemDeEtapa, trocaDeOrdemEtapa,
  avancoDe, normalizarLote, mensagemDoEnvioDaPlanta, conferirMarcacao, limparRotulo, pedeQuantidade, validarMarcacao,
} from './plantas.js'
import { conferirLinhasDoQuadro, ultimaMedicaoDoContrato, andamentoDaObra } from './quantitativo.js'
import { validarTipo, renomearEtapaNosTipos } from './sapataTipo.js'
import { SERVICOS_CALCULO } from './listas.js'
import { encolherFoto } from './imagem.js'
import { pode, podeAbrir, obrasVisiveis, veTodasAsObras, textosDeObras, fonteDosNomes } from './permissoes.js'

// Tabelas de lançamento: obra_id obrigatório. Toda tabela nova de módulo novo entra aqui.
export const TABELAS_DA_OBRA = [
  'rdos', 'rdo_efetivo', 'rdo_equipamentos', 'frentes_servico', 'rdo_frentes', 'rdo_frente_equipe', 'fotos',
  'pedidos_material', 'insumos', 'movimentos_estoque', 'atividades', 'restricoes', 'semana_atividades', 'subtarefas',
  'notas_entrada', 'medicoes', 'medicao_itens', 'plantas_visuais', 'planta_etapas', 'planta_marcacoes', 'planta_quantitativos',
]

// ---------------------------------------------------------------------------
// O banco de verdade (Supabase)
// ---------------------------------------------------------------------------

function filtrar(q, filtros) {
  for (const [c, v] of Object.entries(filtros)) {
    q = Array.isArray(v) ? q.in(c, v) : v === null ? q.is(c, null) : q.eq(c, v)
  }
  return q
}

// O Supabase não estoura exceção: devolve { data, error }. Aqui o error vira exceção,
// e executar() lá embaixo a transforma numa frase para a tela.
function resposta({ data, error }) {
  if (error) throw Object.assign(new Error(error.message), { doBanco: true, code: error.code, detalhe: error.details })
  return data
}

const exigirFiltro = (filtros) => {
  if (!Object.keys(filtros).length) throw new Error('Alteração sem filtro recusada (mexeria na tabela inteira).')
}

const bancoSupabase = {
  ler(tabela, filtros = {}) {
    return lerTudo(async (de, ate) => resposta(await filtrar(supabase.from(tabela).select('*'), filtros).order('id').range(de, ate)))
  },
  async inserir(tabela, linhas) {
    return resposta(await supabase.from(tabela).insert(linhas).select())
  },
  async atualizar(tabela, filtros, campos) {
    return resposta(await filtrar(supabase.from(tabela).update(campos), filtros).select())
  },
  async apagar(tabela, filtros) {
    return resposta(await filtrar(supabase.from(tabela).delete(), filtros).select())
  },
  // "Tem pelo menos um?" sem trazer a tabela inteira (apagar obra pergunta isso a 19 tabelas).
  async existe(tabela, filtros) {
    return resposta(await filtrar(supabase.from(tabela).select('id'), filtros).limit(1)).length > 0
  },
  // Contas: a função admin-usuarios (chave de serviço só no servidor). A frase de recusa vem dela.
  async admin(acao, dados) {
    const { data, error } = await supabase.functions.invoke('admin-usuarios', { body: { acao, ...dados } })
    if (!error) return data
    const corpo = await error.context?.json?.().catch(() => null)
    throw new Error(corpo?.erro ?? 'Não foi possível falar com o servidor. Verifique a internet e tente de novo.')
  },
}

const semBanco = {
  async ler() { throw new Error('Banco não configurado: falta o arquivo .env.local com a URL e a chave do Supabase.') },
}
semBanco.inserir = semBanco.atualizar = semBanco.apagar = semBanco.existe = semBanco.admin = semBanco.ler

let banco = supabase ? bancoSupabase : semBanco
let perfis = []
let obraAtualId = null
let usuario = null

// Só para os testes: encaixa um banco em memória (tests/apoio/bancoMemoria.js).
export function _usarBancoDeTeste(bancoDeTeste) {
  banco = bancoDeTeste
  perfis = bancoDeTeste.perfis
  obraAtualId = null
  usuario = null
}

// Só para o tests/check-schema.mjs: as colunas que as regras usaram no banco em memória.
export const _colunasUsadas = () => banco.colunasUsadas?.() ?? []

const ok = (data) => ({ data, erro: null })
const falha = (erro) => ({ data: null, erro })
const hoje = () => hojeISO()
const copia = (x) => structuredClone(x)
const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR')

// Erro do banco em frase de gente. A trava de duas obras e o "um RDO por dia" têm frase própria.
function traduzirErro(e) {
  if (/fetch|network|Load failed/i.test(e.message)) return 'Não foi possível falar com o banco. Verifique a internet e tente de novo.'
  if (!e.doBanco) return fraseDoErroInterno(e)
  if (e.code === '23505' && /uma_presenca_por_dia/.test(e.message)) return 'Esse funcionário já está presente hoje em outra obra.'
  if (/saldo_negativo/.test(e.message)) return 'O estoque ficaria negativo: alguém mexeu neste insumo ao mesmo tempo. Confira o saldo e tente de novo.'
  if (e.code === '23505' && /medicoes_um_numero/.test(e.message)) return 'Já existe medição com esse número. Use outro número.'
  if (e.code === '23505' && /planta_etapas_um_nome/.test(e.message)) return 'Já existe uma etapa com esse nome nesta obra.'
  if (e.code === '23505' && /planta_etapas_um_servico/.test(e.message)) return 'Outra etapa desta obra já usa esse cálculo.'
  if (e.code === '23505') return 'Isso já está gravado (registro repetido).'
  if (e.code === '23514') return 'O banco recusou um valor fora da lista permitida.'
  if (e.code === '23503' && /on table "obras"/.test(e.message)) return OBRA_COM_LANCAMENTOS
  if (e.code === '23503') return 'Este registro aponta para algo que não existe mais.'
  if (e.code === '42501') return 'Sem permissão para gravar aqui.'
  if (e.code === 'nao_gravou') return 'Não foi gravado: você não tem permissão aqui, ou este registro mudou. Recarregue a tela e confira.'
  return 'Não foi possível salvar. Verifique a internet e tente de novo.'
}

// Toda função pública passa por aqui: qualquer falha volta como { erro } com frase para a tela.
async function executar(fn) {
  try {
    return await fn()
  } catch (e) {
    console.error('[dados]', e)
    return falha(traduzirErro(e))
  }
}

const ler = (tabela, filtros) => banco.ler(tabela, filtros)
const um = async (tabela, filtros) => (await banco.ler(tabela, filtros))[0] ?? null
const existe = (tabela, filtros) => banco.existe(tabela, filtros)
// Alterar ou apagar sem filtro mexeria na tabela inteira: recusado aqui, para os dois bancos.
const atualizar = (tabela, filtros, campos) => { exigirFiltro(filtros); return banco.atualizar(tabela, filtros, campos) }
const apagar = (tabela, filtros) => { exigirFiltro(filtros); return banco.apagar(tabela, filtros) }

// Quando a regra do banco recusa uma alteração, ele não dá erro: só muda 0 linhas. Sem esta
// conferência a tela diria "salvo" sem ter salvo. Quem tem frase própria para o "não achei"
// (ex.: o pedido que mudou de coluna em outro aparelho) usa atualizar e confere o resultado.
const naoGravou = () => Object.assign(new Error('Nenhuma linha mudou'), { doBanco: true, code: 'nao_gravou' })
async function gravar(tabela, filtros, campos) {
  const linhas = await atualizar(tabela, filtros, campos)
  if (!linhas.length) throw naoGravou()
  return linhas
}
async function apagarDeVerdade(tabela, filtros) {
  const linhas = await apagar(tabela, filtros)
  if (!linhas.length) throw naoGravou()
  return linhas
}

async function inserirVarios(tabela, linhas) {
  if (!linhas.length) return []
  if (TABELAS_DA_OBRA.includes(tabela) && linhas.some((l) => !l.obra_id)) {
    throw new Error(`Lançamento em ${tabela} sem obra_id`)
  }
  return banco.inserir(tabela, linhas)
}
const inserir = async (tabela, linha) => (await inserirVarios(tabela, [linha]))[0]

// ---------------------------------------------------------------------------
// Obra atual
// ---------------------------------------------------------------------------

export function definirObraAtual(id) {
  obraAtualId = id
}

function obraAtual() {
  if (!obraAtualId) throw new Error('Nenhuma obra escolhida')
  return obraAtualId
}

async function nomesDasObras() {
  return new Map((await ler('obras')).map((o) => [o.id, o.nome]))
}

// ---------------------------------------------------------------------------
// Login: Supabase Auth. Com o banco em memória dos testes, as pessoas vêm dos
// dados de exemplo e qualquer senha serve.
// ---------------------------------------------------------------------------

const authReal = () => banco === bancoSupabase

// Depois de entrar (ou ao reabrir o app): o próprio perfil decide a porta. Bloqueado não
// fica com sessão aberta. Os nomes da equipe vêm junto (a regra do banco só entrega o que pode).
// Cada Sair (e cada nova entrada) muda a "vez". Uma conferência que começou antes e termina
// depois não pode trazer de volta quem acabou de sair.
let vezDaSessao = 0
// Quem caiu fora por bloqueio já não tem sessão: o aviso espera aqui até a tela de Entrar mostrar.
let avisoDaSaida = null

async function abrirSessao(id, vez = vezDaSessao) {
  const meu = await um('profiles', { id })
  if (vez !== vezDaSessao) return ok(null)
  if (!meu) {
    usuario = null
    await supabase.auth.signOut()
    return falha('Conta sem perfil. Fale com o administrador.')
  }
  if (meu.status === 'bloqueado') {
    usuario = null // o aviso é o de bloqueado, não o de "sessão acabou"
    avisoDaSaida = AVISO_BLOQUEADO
    await supabase.auth.signOut()
    return falha(AVISO_BLOQUEADO)
  }
  const nomes = await nomesDaEquipe(meu)
  if (vez !== vezDaSessao) return ok(null)
  usuario = meu
  perfis = nomes
  return ok(copia(meu))
}

// Nomes de quem lançou ("fechado por Eng. Ricardo"). O admin lê os perfis inteiros; o gerente,
// só id e nome (função nomes_da_equipe, migration -15); o cliente, só o dele.
async function nomesDaEquipe(meu) {
  const fonte = fonteDosNomes(meu)
  if (fonte === 'perfis') return ler('profiles')
  if (fonte === 'equipe') return resposta(await supabase.rpc('nomes_da_equipe'))
  return [meu]
}

// Ao abrir o app: a sessão fica guardada no aparelho (F5 não desloga).
export const sessaoAtual = () => executar(async () => {
  const vez = vezDaSessao
  if (!authReal()) return ok(usuario ? copia(usuario) : null)
  const { data } = await supabase.auth.getSession()
  if (!data.session) {
    const aviso = avisoDaSaida
    avisoDaSaida = null
    return aviso ? falha(aviso) : ok(null)
  }
  return abrirSessao(data.session.user.id, vez)
})

export const entrar = (email, senha) => executar(async () => {
  if (!authReal()) {
    const p = perfis.find((x) => x.email.toLowerCase() === (email ?? '').trim().toLowerCase())
    if (!p) return falha('E-mail ou senha incorretos.')
    if (p.status === 'bloqueado') return falha(AVISO_BLOQUEADO)
    usuario = p
    return ok(copia(p))
  }
  const invalido = validarEntrada({ email, senha })
  if (invalido) return falha(invalido)
  avisoDaSaida = null
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha })
  if (error) return falha(mensagemDoLogin(error))
  vezDaSessao++
  return abrirSessao(data.user.id)
})

// A própria senha (Perfil): quem recebeu uma senha provisória põe a dele.
export const trocarSenha = (senha) => executar(async () => {
  const invalido = validarSenha(senha)
  if (invalido) return falha(invalido)
  if (!authReal()) return ok(true)
  const { error } = await supabase.auth.updateUser({ password: senha })
  if (error) return falha(mensagemDoLogin(error, 'Não foi possível trocar a senha agora. Tente de novo em instantes.'))
  return ok(true)
})

// Ouve a sessão que acaba sozinha (expirou, saiu em outra aba). Devolve a função de parar de ouvir.
export function ouvirSessao({ aoAcabarASessao }) {
  if (!authReal()) return () => {}
  const { data } = supabase.auth.onAuthStateChange((evento) => {
    if (evento === 'SIGNED_OUT' && usuario) {
      usuario = null
      perfis = []
      obraAtualId = null
      aoAcabarASessao()
    }
  })
  return () => data.subscription.unsubscribe()
}

export const sair = () => executar(async () => {
  vezDaSessao++
  avisoDaSaida = null
  // Antes do signOut: o aviso de "sessão acabou" é só para quando ela acaba sozinha.
  usuario = null
  obraAtualId = null
  if (authReal()) {
    await supabase.auth.signOut()
    perfis = []
  }
  return ok(true)
})

const nomeDoPerfil = (id) => perfis.find((p) => p.id === id)?.nome ?? null

// ---------------------------------------------------------------------------
// Obras (cadastro e comparativos — as únicas leituras de várias obras juntas)
// ---------------------------------------------------------------------------

// As obras que quem está logado enxerga (quadro: o admin todas; os outros, as liberadas em membros).
// Toda lista de obras passa por aqui. A barreira de verdade é a regra do banco.
async function minhasObras(filtros) {
  const obras = await ler('obras', filtros)
  if (veTodasAsObras(usuario)) return obras
  return obrasVisiveis(obras, usuario, usuario ? await ler('membros', { profile_id: usuario.id }) : [])
}

export const listarObras = () => executar(async () => ok((await minhasObras()).sort(porNome)))

// COMPARATIVO ENTRE OBRAS: uma linha por obra, numa chamada só (nunca um laço na tela).
export const listarResumoObras = () => executar(async () => {
  const h = hoje()
  const ontem = somarDias(h, -1)
  const [obras, rdos, paradas] = await Promise.all([
    minhasObras(), ler('rdos', { data: [h, ontem] }), ler('frentes_servico', { situacao: 'Parada' }),
  ])
  const rdosHoje = rdos.filter((r) => r.data === h)
  const quebrados = rdosHoje.length ? await ler('rdo_equipamentos', { rdo_id: rdosHoje.map((r) => r.id), situacao: 'Quebrado' }) : []
  return ok(obras.map((o) => {
    const rdoHoje = rdosHoje.find((r) => r.obra_id === o.id)
    const rdoOntem = rdos.find((r) => r.obra_id === o.id && r.data === ontem)
    const daObra = paradas.filter((f) => f.obra_id === o.id)
    return {
      obra: o,
      rdo_hoje: statusRdoHoje(rdoHoje),
      frentes_paradas: daObra.length,
      // Para o quadro "frentes paradas" do comparativo abrir a lista e levar até a frente.
      paradas: daObra.map((f) => ({ id: f.id, nome: f.nome, situacao: f.situacao, parada_desde: f.parada_desde, motivo_parada: f.motivo_parada })),
      equipamentos_quebrados: rdoHoje ? quebrados.filter((x) => x.rdo_id === rdoHoje.id).length : 0,
      rdo_ontem_nao_fechado: cobraRdoDeOntem(o, rdoOntem, ontem),
    }
  }))
})

// COMPARATIVO ENTRE OBRAS: o efetivo lotado por função, de todas as obras, numa chamada só.
export const listarQuadroEfetivo = () => executar(async () => {
  const [funcionarios, obras] = await Promise.all([ler('funcionarios'), minhasObras()])
  return ok(montarQuadro(funcionarios, obras))
})

export const salvarObra = (dados) => executar(async () => {
  const obra = { ...dados, codigo: normalizarCodigo(dados.codigo) }
  const erro = validarObra(obra)
  if (erro) return falha(erro)
  const mesmoCodigo = await um('obras', { codigo: obra.codigo })
  if (mesmoCodigo && mesmoCodigo.id !== obra.id) return falha('Já existe obra com este código.')
  const campos = {
    nome: obra.nome, codigo: obra.codigo, tipo: obra.tipo, endereco: obra.endereco || null, cidade: obra.cidade,
    cliente: obra.cliente || null, numero_contrato: obra.numero_contrato || null, data_inicio: obra.data_inicio,
    data_meta_entrega: obra.data_meta_entrega || null, situacao: obra.situacao,
  }
  if (obra.id) return ok((await gravar('obras', { id: obra.id }, campos))[0])
  return ok(await inserir('obras', campos))
})

// Quadro (obra.apagar): só o Engenheiro, e só obra sem nada lançado. Aqui se pergunta antes para
// dizer O QUE a obra tem; a trava de verdade é o banco (nenhuma ligação com obras apaga em
// cascata, só a lista de acesso em membros, migration -24).
export const apagarObra = (id) => executar(async () => {
  if (!posso('obra.apagar')) return falha('Só o Engenheiro apaga obra.')
  const perguntas = [
    ...TABELAS_DA_OBRA.map((t) => [t, { obra_id: id }]),
    ['funcionarios', { obra_id: id }], ['equipamentos', { obra_id: id }], ['rdo_efetivo', { obra_destino_id: id }],
  ]
  const tem = await Promise.all(perguntas.map(([t, f]) => existe(t, f)))
  const motivo = motivoParaNaoApagarObra(perguntas.filter((_, i) => tem[i]).map(([t]) => t))
  if (motivo) return falha(motivo)
  await apagarDeVerdade('obras', { id })
  return ok(true)
})

// ---------------------------------------------------------------------------
// RDO de hoje da obra atual
// ---------------------------------------------------------------------------

const rdoDeHoje = (obraId) => um('rdos', { obra_id: obraId, data: hoje() })
// Todas as linhas de efetivo do dia, de TODAS as obras: a trava de duas obras precisa delas.
// O efetivo de hoje de TODAS as obras: a trava "presente em duas obras" lê as outras de propósito.
// O admin lê a tabela; o gerente, que não vê as outras obras, pela função efetivo_do_dia
// (migration -20), que entrega só quem está em qual obra.
const linhasDoDia = async (dia = hoje()) => (authReal() && !veTodasAsObras(usuario)
  ? resposta(await supabase.rpc('efetivo_do_dia', { dia }))
  : ler('rdo_efetivo', { data: dia }))
const equipamentosNaObra = (obraId) => ler('equipamentos', { situacao: 'Na obra', obra_id: obraId })

async function efetivoDaObraHoje(obraId) {
  const [lidos, linhas] = await Promise.all([ler('funcionarios'), linhasDoDia()])
  const funcionarios = lidos.sort(porNome)
  return { funcionarios, linhas, efetivo: montarEfetivo({ obraId, funcionarios, linhasDoDia: linhas }) }
}

export const obterRdoHoje = () => executar(async () => {
  const rdo = await rdoDeHoje(obraAtual())
  return ok(rdo ? { ...rdo, fechado_por_nome: nomeDoPerfil(rdo.fechado_por) } : null)
})

// Como todo diário nasce: aberto, clima Bom e praticável o dia todo (a tela mostra para corrigir).
const rdoNovo = (obraId, data) => ({
  obra_id: obraId, data, clima_manha: 'Bom', clima_tarde: 'Bom', praticavel_manha: true, praticavel_tarde: true,
  observacoes: '', status: 'Em andamento', criado_por: usuario?.id ?? null,
})

// Abre o RDO de hoje na primeira mexida e grava o efetivo e os equipamentos padrão.
// Recebe a obra de quem chamou: a obra lida no toque vale do começo ao fim da gravação,
// mesmo que o seletor mude no meio.
async function garantirRdoHoje(obraId) {
  const existente = await rdoDeHoje(obraId)
  if (existente) return existente
  let rdo
  try {
    rdo = await inserir('rdos', rdoNovo(obraId, hoje()))
  } catch (e) {
    // Dois toques ao mesmo tempo: o outro já abriu o RDO de hoje. Usa o dele.
    if (e.code === '23505') return rdoDeHoje(obraId)
    throw e
  }
  const [{ efetivo }, equipamentos] = await Promise.all([efetivoDaObraHoje(obraId), equipamentosNaObra(obraId)])
  await inserirVarios('rdo_efetivo', efetivo.map((item) => ({
    rdo_id: rdo.id, obra_id: obraId, data: rdo.data, funcionario_id: item.funcionario.id,
    situacao: item.situacao, obra_destino_id: item.obra_destino_id,
  })))
  await inserirVarios('rdo_equipamentos', equipamentos.map((e) => (
    { rdo_id: rdo.id, obra_id: obraId, equipamento_id: e.id, situacao: 'Operando', observacao: '' })))
  return rdo
}

export const salvarRdo = (campos) => executar(async () => {
  const rdo = await garantirRdoHoje(obraAtual())
  const permitidos = ['clima_manha', 'clima_tarde', 'praticavel_manha', 'praticavel_tarde', 'observacoes']
  const mudancas = Object.fromEntries(permitidos.filter((k) => k in campos).map((k) => [k, campos[k]]))
  if (!Object.keys(mudancas).length) return ok(rdo)
  return ok((await gravar('rdos', { id: rdo.id }, mudancas))[0])
})

// ---- Efetivo ----

export const listarEfetivoHoje = () => executar(async () => {
  const [{ efetivo }, nomes] = await Promise.all([efetivoDaObraHoje(obraAtual()), nomesDasObras()])
  return ok(efetivo.map((i) => ({ ...i, obra_destino_nome: i.obra_destino_id ? nomes.get(i.obra_destino_id) ?? 'outra obra' : null })))
})

// Tira a linha "Veio de outra obra" que o deslocamento tinha criado na obra de destino.
const desfazerChegada = (funcionarioId, obraDestinoId) =>
  apagar('rdo_efetivo', { funcionario_id: funcionarioId, data: hoje(), obra_id: obraDestinoId, situacao: 'Veio de outra obra' })

async function tirarDasEquipes(rdoId, funcionarioId) {
  const rfs = await ler('rdo_frentes', { rdo_id: rdoId })
  if (rfs.length) await apagar('rdo_frente_equipe', { rdo_frente_id: rfs.map((rf) => rf.id), funcionario_id: funcionarioId })
}

export const marcarEfetivo = (funcionarioId, situacao, obraDestinoId = null) => executar(async () => {
  const obraId = obraAtual()
  const [funcionarios, linhas, nomes] = await Promise.all([ler('funcionarios'), linhasDoDia(), nomesDasObras()])
  const func = funcionarios.find((f) => f.id === funcionarioId)
  if (!func) return falha('Funcionário não encontrado.')
  if (situacao === 'Deslocado' && (!obraDestinoId || obraDestinoId === obraId)) return falha('Escolha para qual obra ele foi.')
  if (contaComoPresenca(situacao)) {
    // A chegada que o próprio deslocamento daqui criou não conta: desmarcar o
    // Deslocado é justamente desfazê-la.
    const atual = linhas.find((l) => l.obra_id === obraId && l.funcionario_id === funcionarioId)
    const consideradas = atual?.situacao === 'Deslocado'
      ? linhas.filter((l) => !(l.funcionario_id === funcionarioId && l.obra_id === atual.obra_destino_id && l.situacao === 'Veio de outra obra'))
      : linhas
    const trava = podeMarcarPresenca(funcionarioId, obraId, consideradas)
    if (!trava.ok) return falha(mensagemTrava(func.nome, nomes.get(trava.obraId) ?? 'outra obra'))
  }
  const rdo = await garantirRdoHoje(obraId)
  const novos = { situacao, obra_destino_id: situacao === 'Deslocado' ? obraDestinoId : null }
  const existente = await um('rdo_efetivo', { rdo_id: rdo.id, funcionario_id: funcionarioId })
  let linha
  if (existente) {
    // Antes de voltar a Presente aqui, a chegada no destino sai (senão a trava do banco recusa).
    if (existente.situacao === 'Deslocado' && existente.obra_destino_id) await desfazerChegada(funcionarioId, existente.obra_destino_id)
    linha = (await gravar('rdo_efetivo', { id: existente.id }, novos))[0]
  } else {
    linha = await inserir('rdo_efetivo', { rdo_id: rdo.id, obra_id: obraId, data: rdo.data, funcionario_id: funcionarioId, ...novos })
  }
  // Se já tem RDO de hoje no destino, ele entra lá agora; senão, entra quando abrirem.
  if (situacao === 'Deslocado') {
    const rdoDestino = await rdoDeHoje(obraDestinoId)
    if (rdoDestino && !(await um('rdo_efetivo', { rdo_id: rdoDestino.id, funcionario_id: funcionarioId }))) {
      await inserir('rdo_efetivo', { rdo_id: rdoDestino.id, obra_id: obraDestinoId, data: rdoDestino.data, funcionario_id: funcionarioId, situacao: 'Veio de outra obra', obra_destino_id: null })
    }
  }
  // Ao sair da presença, sai também das equipes das frentes de hoje.
  if (!contaComoPresenca(situacao)) await tirarDasEquipes(rdo.id, funcionarioId)
  return ok(linha)
})

// Para "+ Trazer funcionário de outra obra": a única lista com gente de outras obras.
export const listarFuncionariosParaTrazer = () => executar(async () => {
  const obraId = obraAtual()
  const [{ funcionarios, linhas, efetivo }, nomes, minhas] = await Promise.all([efetivoDaObraHoje(obraId), nomesDasObras(), minhasObras()])
  const jaAqui = new Set(efetivo.map((i) => i.funcionario.id))
  // O gerente traz só de obras dele (ou quem está sem obra).
  const deObraMinha = new Set(minhas.map((o) => o.id))
  return ok(funcionarios
    .filter((f) => f.ativo && !jaAqui.has(f.id) && (!f.obra_id || deObraMinha.has(f.obra_id)))
    .map((f) => {
      const trava = podeMarcarPresenca(f.id, obraId, linhas)
      return {
        ...f,
        lotacao_nome: f.obra_id ? nomes.get(f.obra_id) ?? 'outra obra' : 'Sem obra',
        presente_em: trava.ok ? null : nomes.get(trava.obraId) ?? 'outra obra',
      }
    })
    .sort(porNome))
})

export const trazerFuncionario = (funcionarioId) => executar(async () => {
  const obraId = obraAtual()
  const [funcionarios, linhas, nomes] = await Promise.all([ler('funcionarios'), linhasDoDia(), nomesDasObras()])
  const func = funcionarios.find((f) => f.id === funcionarioId)
  if (!func) return falha('Funcionário não encontrado.')
  const trava = podeMarcarPresenca(funcionarioId, obraId, linhas)
  if (!trava.ok) return falha(mensagemTrava(func.nome, nomes.get(trava.obraId) ?? 'outra obra'))
  const rdo = await garantirRdoHoje(obraId)
  // Na obra dele, fica Deslocado para cá (se o RDO de lá já existe).
  const rdoOrigem = func.obra_id ? await rdoDeHoje(func.obra_id) : null
  if (rdoOrigem) {
    const l = await um('rdo_efetivo', { rdo_id: rdoOrigem.id, funcionario_id: funcionarioId })
    if (l) await gravar('rdo_efetivo', { id: l.id }, { situacao: 'Deslocado', obra_destino_id: obraId })
    else await inserir('rdo_efetivo', { rdo_id: rdoOrigem.id, obra_id: func.obra_id, data: rdoOrigem.data, funcionario_id: funcionarioId, situacao: 'Deslocado', obra_destino_id: obraId })
  }
  await inserir('rdo_efetivo', { rdo_id: rdo.id, obra_id: obraId, data: rdo.data, funcionario_id: funcionarioId, situacao: 'Veio de outra obra', obra_destino_id: null })
  return ok(true)
})

// "Mandar de volta" quem veio de outra obra: some daqui e volta a Presente na obra dele.
export const devolverFuncionario = (funcionarioId) => executar(async () => {
  const obraId = obraAtual()
  const rdo = await garantirRdoHoje(obraId)
  await desfazerChegada(funcionarioId, obraId)
  await tirarDasEquipes(rdo.id, funcionarioId)
  const origem = await um('rdo_efetivo', { funcionario_id: funcionarioId, data: hoje(), situacao: 'Deslocado', obra_destino_id: obraId })
  if (origem) await gravar('rdo_efetivo', { id: origem.id }, { situacao: 'Presente', obra_destino_id: null })
  return ok(true)
})

// Obras para onde dá para deslocar alguém (só nome: é escolha, não é dado da outra obra).
export const listarDestinosDeslocamento = () => executar(async () => {
  const obraId = obraAtual()
  const obras = await minhasObras({ situacao: 'Em andamento' })
  return ok(obras.filter((o) => o.id !== obraId).sort(porNome).map((o) => ({ id: o.id, nome: o.nome })))
})

// ---- Equipamentos do dia ----

export const listarEquipamentosHoje = () => executar(async () => {
  const obraId = obraAtual()
  const [equipamentos, rdo] = await Promise.all([equipamentosNaObra(obraId), rdoDeHoje(obraId)])
  const linhas = rdo ? await ler('rdo_equipamentos', { rdo_id: rdo.id }) : []
  return ok(equipamentos.sort(porNome).map((e) => {
    const linha = linhas.find((x) => x.equipamento_id === e.id)
    // Só o que chegou hoje pode sair como "lançado por engano": o que está aqui há dias sai pela tela Equipamentos.
    // Linha "Concluído" de quem ainda está na obra: uma gravação de duas etapas caiu no meio (concluir não
    // chegou ao depósito, ou a volta no mesmo dia não regravou a linha). A tela mostra o que o diário diz,
    // para o engenheiro decidir: concluir de novo, ou marcar a situação de verdade.
    return {
      equipamento: e, situacao: linha?.situacao ?? 'Operando', observacao: linha?.observacao ?? '',
      chegou_hoje: e.situacao_desde === hoje(),
      conclusao_pendente: linha?.situacao === SITUACAO_EQUIPAMENTO_CONCLUIDO,
    }
  }))
})

// Dono único da linha do equipamento no diário de hoje: uma por equipamento, criada ou regravada.
async function gravarEquipamentoNoDia(obraId, equipamentoId, mudancas) {
  const rdo = await garantirRdoHoje(obraId)
  const existente = await um('rdo_equipamentos', { rdo_id: rdo.id, equipamento_id: equipamentoId })
  if (existente) return (await gravar('rdo_equipamentos', { id: existente.id }, mudancas))[0]
  return inserir('rdo_equipamentos', { rdo_id: rdo.id, obra_id: obraId, equipamento_id: equipamentoId, observacao: '', ...mudancas })
}

export const marcarEquipamentoDia = (equipamentoId, situacao, observacao) => executar(async () => {
  const obraId = obraAtual()
  // "Concluído" tira o equipamento da obra: só por concluirEquipamento, que faz as duas gravações.
  if (situacao === SITUACAO_EQUIPAMENTO_CONCLUIDO) return falha('Para concluir o uso do equipamento, toque em Concluído e confirme.')
  // O banco só confere que o equipamento existe; quem confere que ele está NESTA obra é aqui.
  if (!(await um('equipamentos', { id: equipamentoId, situacao: 'Na obra', obra_id: obraId }))) return falha('Equipamento não está nesta obra.')
  const mudancas = { situacao }
  if (observacao !== undefined) mudancas.observacao = observacao
  if (situacao === 'Operando') mudancas.observacao = ''
  return ok(await gravarEquipamentoNoDia(obraId, equipamentoId, mudancas))
})

// ---------------------------------------------------------------------------
// Frentes de serviço (passo 2)
// ---------------------------------------------------------------------------

// A equipe de cada frente hoje (frente_id → { ids, herdada }). Frente lançada hoje: a equipe
// gravada. Sem lançamento hoje: a do último lançamento dela (`lancamentosHerdados`), só com quem
// está presente hoje; essa ainda não está gravada, e ganha linha ao mexer nela ou ao fechar o RDO.
async function equipesDeHoje(obraId, frentes, rdo, efetivo) {
  const rfs = rdo ? await ler('rdo_frentes', { rdo_id: rdo.id }) : []
  const anteriores = diariosParaHerdar(await ler('rdos', { obra_id: obraId }), hoje())
  const antigos = anteriores.length ? await ler('rdo_frentes', { rdo_id: anteriores.map((r) => r.id) }) : []
  const herdados = lancamentosHerdados(frentes, anteriores, antigos, rfs.map((rf) => rf.frente_id))
  const origens = [...rfs, ...herdados.values()].map((rf) => rf.id)
  const equipe = origens.length ? await ler('rdo_frente_equipe', { rdo_frente_id: origens }) : []
  const presentes = new Set(efetivo.filter((i) => contaComoPresenca(i.situacao)).map((i) => i.funcionario.id))
  const daLinha = (rf) => equipe.filter((q) => q.rdo_frente_id === rf.id).map((q) => q.funcionario_id)
  const porFrente = new Map(frentes.map((f) => [f.id, { ids: [], herdada: false }]))
  for (const rf of rfs) porFrente.set(rf.frente_id, { ids: daLinha(rf), herdada: false })
  // `herdada` só é verdade quando sobrou alguém: herdar ninguém é igual a não herdar.
  for (const [frenteId, rf] of herdados) {
    const ids = daLinha(rf).filter((id) => presentes.has(id))
    porFrente.set(frenteId, { ids, herdada: ids.length > 0 })
  }
  return { rfs, porFrente }
}

// Grava o lançamento de hoje de uma frente que ainda não tinha: a situação padrão e a equipe dada.
// Se a equipe não gravar, o lançamento é desfeito: frente lançada sem ninguém deixaria de herdar
// a equipe, e repetir o toque (ou o Fechar RDO) não a traria de volta.
async function lancarFrente(rdo, frente, equipe) {
  const situacao = situacaoPadraoDoDia(frente)
  return lancarFrenteNoDia(rdo, frente.id, { situacao, motivo_parada: situacao === 'Parada' ? frente.motivo_parada : null, descricao: '' }, equipe)
}

// O lançamento de uma frente num diário, com a equipe. Correção de dia passado entra aqui direto.
async function lancarFrenteNoDia(rdo, frenteId, { situacao, motivo_parada, descricao }, equipe) {
  const rf = await inserir('rdo_frentes', {
    rdo_id: rdo.id, obra_id: rdo.obra_id, frente_id: frenteId, situacao, motivo_parada, descricao,
  })
  try {
    await inserirVarios('rdo_frente_equipe', equipe.map((id) => ({ rdo_frente_id: rf.id, obra_id: rdo.obra_id, funcionario_id: id })))
  } catch (e) {
    await apagar('rdo_frentes', { id: rf.id, obra_id: rdo.obra_id }).catch(() => {})
    throw e
  }
  return rf
}

export const listarFrentes = () => executar(async () => {
  const obraId = obraAtual()
  const [frentes, rdo, { efetivo }] = await Promise.all([ler('frentes_servico', { obra_id: obraId }), rdoDeHoje(obraId), efetivoDaObraHoje(obraId)])
  const { rfs, porFrente } = await equipesDeHoje(obraId, frentes, rdo, efetivo)
  const pessoa = new Map(efetivo.map((i) => [i.funcionario.id, i.funcionario]))
  return ok(frentes.map((f) => {
    const rf = rfs.find((x) => x.frente_id === f.id)
    const { ids, herdada } = porFrente.get(f.id)
    return {
      ...f,
      preenchida_hoje: Boolean(rf),
      situacao_hoje: rf?.situacao ?? null,
      // Quem saiu do efetivo depois de lançado não tem mais nome aqui: fica de fora da lista.
      equipe: ids.filter((id) => pessoa.has(id)).map((id) => ({ id, nome: pessoa.get(id).nome, funcao: pessoa.get(id).funcao })).sort(porNome),
      equipe_herdada: herdada,
    }
  }))
})

// Tirar ou incluir uma pessoa direto no cartão da frente. Se a frente ainda não foi lançada hoje,
// este toque a lança: situação padrão e a equipe herdada, já com a mudança.
export const mudarEquipeDaFrente = (frenteId, funcionarioId, entra) => executar(async () => {
  const obraId = obraAtual()
  const [frentes, { efetivo }] = await Promise.all([ler('frentes_servico', { obra_id: obraId }), efetivoDaObraHoje(obraId)])
  const frente = frentes.find((f) => f.id === frenteId)
  if (!frente) return falha('Frente não encontrada nesta obra.')
  if (frente.situacao === 'Concluída') return falha('Esta frente já foi concluída.')
  if (entra && !efetivo.some((i) => i.funcionario.id === funcionarioId && contaComoPresenca(i.situacao))) {
    return falha('Só quem está presente hoje pode entrar na equipe.')
  }
  // Olha antes de abrir o RDO: se a pessoa já está (ou já não está) como pedido, nada é gravado.
  const antes = await equipesDeHoje(obraId, frentes, await rdoDeHoje(obraId), efetivo)
  if (antes.porFrente.get(frenteId).ids.includes(funcionarioId) === entra) return ok(true)
  const rdo = await garantirRdoHoje(obraId)
  const { rfs, porFrente } = await equipesDeHoje(obraId, frentes, rdo, efetivo)
  const atual = porFrente.get(frenteId).ids
  const rf = rfs.find((x) => x.frente_id === frenteId)
  if (!rf) {
    await lancarFrente(rdo, frente, entra ? [...new Set([...atual, funcionarioId])] : atual.filter((id) => id !== funcionarioId))
  } else if (!entra) {
    // Outro aparelho pode ter tirado a pessoa neste meio-tempo: aí não há o que apagar, e está certo.
    if (atual.includes(funcionarioId)) await apagarDeVerdade('rdo_frente_equipe', { rdo_frente_id: rf.id, funcionario_id: funcionarioId })
  } else if (!atual.includes(funcionarioId)) {
    await inserir('rdo_frente_equipe', { rdo_frente_id: rf.id, obra_id: obraId, funcionario_id: funcionarioId })
  }
  return ok(true)
})

export const salvarFrente = (dados) => executar(async () => {
  const erro = validarFrente(dados)
  if (erro) return falha(erro)
  return ok(await inserir('frentes_servico', {
    obra_id: obraAtual(), nome: dados.nome.trim(), etapa: dados.etapa, executor: dados.executor,
    empreiteiro: dados.executor === 'Terceirizado' ? dados.empreiteiro.trim() : null,
    situacao: 'Não iniciada', parada_desde: null, motivo_parada: null, data_inicio: null, data_conclusao: null,
  }))
})

// O que já foi preenchido hoje numa frente, e quem pode entrar na equipe.
export const obterPreenchimento = (frenteId) => executar(async () => {
  const obraId = obraAtual()
  const [frentes, rdo, { efetivo }] = await Promise.all([ler('frentes_servico', { obra_id: obraId }), rdoDeHoje(obraId), efetivoDaObraHoje(obraId)])
  const frente = frentes.find((f) => f.id === frenteId)
  if (!frente) return falha('Frente não encontrada nesta obra.')
  const { rfs, porFrente } = await equipesDeHoje(obraId, frentes, rdo, efetivo)
  const rf = rfs.find((x) => x.frente_id === frenteId)
  const fotos = rf ? await ler('fotos', { rdo_id: rdo.id }) : []
  const presentes = efetivo.filter((i) => contaComoPresenca(i.situacao)).map((i) => ({
    id: i.funcionario.id,
    nome: i.funcionario.nome,
    funcao: i.funcionario.funcao,
    tambem_em: frentes
      .filter((f) => f.id !== frenteId && porFrente.get(f.id).ids.includes(i.funcionario.id))
      .map((f) => f.nome),
  }))
  return ok({
    frente,
    situacao: rf?.situacao ?? situacaoPadraoDoDia(frente),
    motivo_parada: rf?.motivo_parada ?? frente.motivo_parada ?? null,
    descricao: rf?.descricao ?? '',
    // Sem lançamento hoje, já vem marcada a equipe do último diário.
    equipe: porFrente.get(frenteId).ids,
    equipe_herdada: porFrente.get(frenteId).herdada,
    fotos: rf ? await comEndereco(fotos.filter((ft) => ft.rdo_frente_id === rf.id), 'caminho', 'url') : [],
    presentes,
  })
})

export const salvarPreenchimento = (frenteId, { situacao, motivo_parada, descricao, equipe = [], fotos = [] }) => executar(async () => {
  const erro = validarPreenchimento({ situacao, motivo_parada })
  if (erro) return falha(erro)
  if (fotos.length > 5) return falha('No máximo 5 fotos por frente.')
  const obraId = obraAtual()
  if (!(await um('frentes_servico', { id: frenteId, obra_id: obraId }))) return falha('Frente não encontrada nesta obra.')
  // Equipe: só quem está presente hoje nesta obra. Confere antes de gravar qualquer coisa.
  const { efetivo } = await efetivoDaObraHoje(obraId)
  const presentes = new Set(efetivo.filter((i) => contaComoPresenca(i.situacao)).map((i) => i.funcionario.id))
  if (equipe.some((id) => !presentes.has(id))) return falha('Só quem está presente hoje pode entrar na equipe.')
  const rdo = await garantirRdoHoje(obraId)
  const campos = { situacao, motivo_parada: situacao === 'Parada' ? motivo_parada : null, descricao: descricao ?? '' }
  const existente = await um('rdo_frentes', { rdo_id: rdo.id, frente_id: frenteId })
  const rf = existente
    ? (await gravar('rdo_frentes', { id: existente.id }, campos))[0]
    : await inserir('rdo_frentes', { rdo_id: rdo.id, obra_id: obraId, frente_id: frenteId, ...campos })
  await apagar('rdo_frente_equipe', { rdo_frente_id: rf.id })
  await inserirVarios('rdo_frente_equipe', equipe.map((id) => ({ rdo_frente_id: rf.id, obra_id: obraId, funcionario_id: id })))
  const antes = await ler('fotos', { rdo_frente_id: rf.id })
  await apagar('fotos', { rdo_frente_id: rf.id })
  await inserirVarios('fotos', fotos.map((ft) => ({
    obra_id: obraId, rdo_id: rdo.id, rdo_frente_id: rf.id, caminho: ft.caminho, legenda: ft.legenda ?? '', visivel_cliente: true, enviada_por: usuario?.id ?? null,
  })))
  const ficaram = new Set(fotos.map((ft) => ft.caminho))
  await apagarArquivos(antes.map((ft) => ft.caminho).filter((c) => !ficaram.has(c)), obraId, 'diario')
  return ok(rf)
})

// ---------------------------------------------------------------------------
// Fechar o RDO (processo 1)
// ---------------------------------------------------------------------------

export const resumoFechamento = () => executar(async () => {
  const obraId = obraAtual()
  const [rdo, { efetivo }, daObra] = await Promise.all([rdoDeHoje(obraId), efetivoDaObraHoje(obraId), ler('frentes_servico', { obra_id: obraId })])
  const [{ rfs, porFrente }, fotos, equips] = await Promise.all([
    equipesDeHoje(obraId, daObra, rdo, efetivo),
    rdo ? ler('fotos', { rdo_id: rdo.id }) : [],
    rdo ? ler('rdo_equipamentos', { rdo_id: rdo.id, situacao: 'Quebrado' }) : [],
  ])
  return ok({
    ...resumirDiario({ efetivo, frentes: rfs, fotos }),
    equipamentos_quebrados: equips.length,
    // Frentes em que ninguém mexeu e que entram no diário, ao fechar, com a equipe do último diário.
    frentes_herdadas: [...porFrente.values()].filter((e) => e.herdada).length,
  })
})

// Grava em frentes_servico só o que o fechamento mudou.
async function gravarFrentesFechadas(antes, depois) {
  const deAntes = new Map(antes.map((f) => [f.id, f]))
  const campos = ['situacao', 'parada_desde', 'motivo_parada', 'data_inicio', 'data_conclusao']
  for (const f of depois) {
    const mudou = campos.filter((c) => f[c] !== deAntes.get(f.id)[c])
    if (mudou.length) await gravar('frentes_servico', { id: f.id, obra_id: f.obra_id }, Object.fromEntries(mudou.map((c) => [c, f[c]])))
  }
}

const fechamento = () => ({ status: 'Fechado', fechado_por: usuario?.id ?? null, fechado_em: new Date().toISOString() })

// O RDO só vira "Fechado" no último passo: se a internet cair no meio, ele continua
// aberto e fechar de novo refaz o que faltou.
export const fecharRdo = () => executar(async () => {
  const obraId = obraAtual()
  const rdo = await garantirRdoHoje(obraId)
  if (!rdo.clima_manha || !rdo.clima_tarde) return falha('Preencha o clima da manhã e da tarde antes de fechar.')
  const [daObra, { efetivo }] = await Promise.all([ler('frentes_servico', { obra_id: obraId }), efetivoDaObraHoje(obraId)])
  // A equipe que a frente herdou do último diário e ninguém mexeu vale sozinha: ganha linha agora.
  const { rfs, porFrente } = await equipesDeHoje(obraId, daObra, rdo, efetivo)
  for (const f of daObra) {
    const { ids, herdada } = porFrente.get(f.id)
    if (herdada) rfs.push(await lancarFrente(rdo, f, ids))
  }
  await gravarFrentesFechadas(daObra, aplicarFechamento(daObra, rfs, rdo.data))
  // Quem está no efetivo só pelo padrão (lotado depois que o RDO abriu, ou vindo
  // de outra obra) ganha linha agora: o diário fechado guarda o mesmo que a tela mostrou.
  await inserirVarios('rdo_efetivo', efetivo.filter((item) => !item.gravada).map((item) => ({
    rdo_id: rdo.id, obra_id: obraId, data: rdo.data, funcionario_id: item.funcionario.id,
    situacao: item.situacao, obra_destino_id: item.obra_destino_id,
  })))
  return ok((await gravar('rdos', { id: rdo.id }, fechamento()))[0])
})

// Fechar atrasado um dia que já passou e ficou "Não fechado" (aba Diários). O efetivo fica
// como foi lançado (o de hoje não serve para aquele dia). A situação das frentes só muda onde
// nenhum diário fechado mais novo já decidiu por elas. Como o de hoje, marca "Fechado" por último.
export const fecharDiaAnterior = (rdoId) => executar(async () => {
  if (!posso('diario.fechar')) return falha('Seu perfil não fecha diário.')
  const obraId = obraAtual()
  const rdo = await um('rdos', { id: rdoId, obra_id: obraId })
  if (!rdo) return falha('Diário não encontrado nesta obra.')
  if (!podeCorrigirNoHistorico(rdo, hoje())) return falha('O diário de hoje se fecha na aba Hoje.')
  if (rdo.status === 'Fechado') return ok(rdo)
  await aplicarDiaPassadoNasFrentes(obraId, rdo)
  return ok((await gravar('rdos', { id: rdo.id, obra_id: obraId }, fechamento()))[0])
})

// Leva para a lista de frentes da obra o que um dia que já passou diz delas (fechar atrasado, ou
// corrigir a situação num dia já fechado). Só o fechamento escreve a lista de frentes da obra e
// `gravarFrentesFechadas` grava só o que difere: aplicar o mesmo dia de novo não muda nada.
// As frentes da obra inteira, filtradas aqui: uma lista de ids de um ano de diários não
// cabe no endereço do pedido ao banco.
async function aplicarDiaPassadoNasFrentes(obraId, rdo) {
  const [daObraRfs, daObra, rdos] = await Promise.all([
    ler('rdo_frentes', { obra_id: obraId }), ler('frentes_servico', { obra_id: obraId }), ler('rdos', { obra_id: obraId, status: 'Fechado' }),
  ])
  const maisNovos = new Set(rdos.filter((r) => r.data > rdo.data).map((r) => r.id))
  const rfs = daObraRfs.filter((rf) => rf.rdo_id === rdo.id)
  const decididas = daObraRfs.filter((rf) => maisNovos.has(rf.rdo_id)).map((rf) => rf.frente_id)
  await gravarFrentesFechadas(daObra, aplicarFechamentoAtrasado(daObra, rfs, rdo.data, decididas))
}

// Lançar um dia que passou sem diário (aba Diários). Abre o diário daquele dia como o de hoje
// abriria: quem está lotado aqui (Presente, ou Deslocado se naquele dia já estava presente em
// outra obra), os equipamentos que já estavam na obra naquele dia, e as frentes em execução com a
// equipe do diário anterior a ele. Fica aberto ("Não fechado"): corrige e fecha pelo caminho de
// sempre. Se uma linha falhar, o diário é desfeito e repetir começa do zero.
export const lancarDiaEsquecido = (data) => executar(async () => {
  if (!posso('diario.criar')) return falha('Seu perfil não lança diário.')
  const obraId = obraAtual()
  const rdos = await ler('rdos', { obra_id: obraId })
  const erro = validarDiaEsquecido(data, hoje(), rdos.map((r) => r.data))
  if (erro) return falha(erro)
  let rdo
  try {
    rdo = await inserir('rdos', rdoNovo(obraId, data))
  } catch (e) {
    // Outro aparelho lançou o mesmo dia neste meio-tempo.
    if (e.code === '23505') return falha(textoJaTemDiario(data))
    throw e
  }
  try {
    const [funcionarios, linhas, equipamentos, frentes] = await Promise.all([
      ler('funcionarios'), linhasDoDia(data), equipamentosNaObra(obraId), ler('frentes_servico', { obra_id: obraId }),
    ])
    const efetivo = montarEfetivo({ obraId, funcionarios: funcionarios.sort(porNome), linhasDoDia: linhas })
    await inserirVarios('rdo_efetivo', efetivo.map((item) => ({
      rdo_id: rdo.id, obra_id: obraId, data, funcionario_id: item.funcionario.id,
      situacao: item.situacao, obra_destino_id: item.obra_destino_id,
    })))
    await inserirVarios('rdo_equipamentos', equipamentosNoDia(equipamentos, data).map((e) => (
      { rdo_id: rdo.id, obra_id: obraId, equipamento_id: e.id, situacao: 'Operando', observacao: '' })))
    const anteriores = diariosParaHerdar(rdos, data)
    const antigos = anteriores.length ? await ler('rdo_frentes', { rdo_id: anteriores.map((r) => r.id) }) : []
    const herdados = lancamentosHerdados(frentes, anteriores, antigos, [])
    const origens = [...herdados.values()].map((rf) => rf.id)
    const equipe = origens.length ? await ler('rdo_frente_equipe', { rdo_frente_id: origens }) : []
    const presentes = new Set(efetivo.filter((i) => contaComoPresenca(i.situacao)).map((i) => i.funcionario.id))
    for (const [frenteId, rf] of herdados) {
      const ids = equipe.filter((q) => q.rdo_frente_id === rf.id && presentes.has(q.funcionario_id)).map((q) => q.funcionario_id)
      if (ids.length) await lancarFrente(rdo, frentes.find((f) => f.id === frenteId), ids)
    }
  } catch (e) {
    // As linhas vão junto (on delete cascade). `apagar` solto de propósito: o Gerente não apaga diário
    // (quadro: diario.apagar só do Engenheiro; RLS da migration -20), o banco recusa calado e sobra o dia
    // meio montado, que aparece na lista como "Não fechado" e se corrige como qualquer outro.
    await apagar('rdos', { id: rdo.id, obra_id: obraId }).catch(() => {})
    throw e
  }
  return ok(rdo)
})

// ---------------------------------------------------------------------------
// Diários (histórico dos RDOs da obra atual, só leitura)
// ---------------------------------------------------------------------------

// `comFotos: false` (resumo impresso): conta as fotos, mas não pede o endereço de cada uma.
async function linhasDosRdos(ids, { comFotos = true } = {}) {
  if (!ids.length) return { efetivo: [], frentes: [], fotos: [] }
  const [efetivo, frentes, fotos] = await Promise.all([
    ler('rdo_efetivo', { rdo_id: ids }), ler('rdo_frentes', { rdo_id: ids }), ler('fotos', { rdo_id: ids }),
  ])
  return { efetivo, frentes, fotos: comFotos ? await comEndereco(fotos, 'caminho', 'url') : fotos }
}
const doRdo = (linhas, rdoId) => ({
  efetivo: linhas.efetivo.filter((l) => l.rdo_id === rdoId),
  frentes: linhas.frentes.filter((x) => x.rdo_id === rdoId),
  fotos: linhas.fotos.filter((ft) => ft.rdo_id === rdoId),
})

export const listarDiarios = () => executar(async () => {
  const rdos = ordenarDiarios(await ler('rdos', { obra_id: obraAtual() }))
  const linhas = await linhasDosRdos(rdos.map((r) => r.id))
  return ok(rdos.map((rdo) => {
    const dele = doRdo(linhas, rdo.id)
    return { ...rdo, ...resumirDiario(dele), miniaturas: dele.fotos.slice(0, 4) }
  }))
})

// Os dias inteiros, já com os nomes, para a leitura, a correção e a impressão.
// `rdos` já vêm filtrados pela obra de quem chamou.
async function montarDiarios(obraId, rdos, opcoes) {
  if (!rdos.length) return []
  const ids = rdos.map((r) => r.id)
  const [linhas, funcionarios, equipamentos, frentesDaObra, rdoEquip, nomes] = await Promise.all([
    linhasDosRdos(ids, opcoes), ler('funcionarios'), ler('equipamentos'), ler('frentes_servico', { obra_id: obraId }),
    ler('rdo_equipamentos', { rdo_id: ids }), nomesDasObras(),
  ])
  const equipe = linhas.frentes.length ? await ler('rdo_frente_equipe', { rdo_frente_id: linhas.frentes.map((rf) => rf.id) }) : []
  const nomeFunc = (id) => funcionarios.find((f) => f.id === id)
  return rdos.map((rdo) => {
    const dele = doRdo(linhas, rdo.id)
    const efetivo = dele.efetivo.map((l) => {
      const f = nomeFunc(l.funcionario_id)
      return {
        id: l.id, funcionario_id: l.funcionario_id, nome: f?.nome ?? 'Funcionário removido', funcao: f?.funcao ?? '', situacao: l.situacao,
        obra_destino_nome: l.obra_destino_id ? nomes.get(l.obra_destino_id) ?? 'outra obra' : null,
      }
    }).sort(porNome)
    const equipDoDia = rdoEquip.filter((x) => x.rdo_id === rdo.id).map((x) => {
      const e = equipamentos.find((y) => y.id === x.equipamento_id)
      return { id: x.id, nome: e?.nome ?? 'Equipamento removido', codigo: e?.codigo ?? null, situacao: x.situacao, observacao: x.observacao }
    }).sort(porNome)
    const frentes = dele.frentes.map((rf) => {
      const fs = frentesDaObra.find((y) => y.id === rf.frente_id)
      const daEquipe = equipe.filter((q) => q.rdo_frente_id === rf.id)
      return {
        id: rf.id, frente_id: rf.frente_id, nome: fs?.nome ?? 'Frente removida', etapa: fs?.etapa ?? '', executor: fs?.executor ?? '', empreiteiro: fs?.empreiteiro ?? null,
        situacao: rf.situacao, motivo_parada: rf.motivo_parada, descricao: rf.descricao,
        equipe: daEquipe.map((q) => nomeFunc(q.funcionario_id)?.nome).filter(Boolean),
        equipe_ids: daEquipe.map((q) => q.funcionario_id),
        fotos: dele.fotos.filter((ft) => ft.rdo_frente_id === rf.id),
      }
    }).sort(porNome)
    // Foto do dia que não está presa a nenhuma frente: aparece num bloco próprio.
    const idsFrentes = new Set(dele.frentes.map((rf) => rf.id))
    return {
      ...rdo, ...resumirDiario(dele),
      criado_por_nome: nomeDoPerfil(rdo.criado_por), fechado_por_nome: nomeDoPerfil(rdo.fechado_por),
      efetivo, equipamentos: equipDoDia, frentes,
      fotos_soltas: dele.fotos.filter((ft) => !idsFrentes.has(ft.rdo_frente_id)),
    }
  })
}

export const obterDiario = (rdoId) => executar(async () => {
  const obraId = obraAtual()
  const rdo = (await ler('rdos', { obra_id: obraId })).find((r) => r.id === rdoId)
  if (!rdo) return falha('Diário não encontrado nesta obra.')
  return ok((await montarDiarios(obraId, [rdo]))[0])
})

// Vários dias para o resumo impresso, sem as fotos. Id de outra obra é ignorado.
export const obterDiarios = (rdoIds) => executar(async () => {
  const obraId = obraAtual()
  const pedidos = new Set(rdoIds)
  const rdos = (await ler('rdos', { obra_id: obraId })).filter((r) => pedidos.has(r.id))
  if (!rdos.length) return falha('Escolha pelo menos um diário desta obra.')
  return ok(await montarDiarios(obraId, rdos, { comFotos: false }))
})

// O que pode entrar na correção de um dia que já passou: as frentes da obra que ainda não estão
// no dia, e os equipamentos desta obra ou do depósito que ainda não estão nele.
export const opcoesDaCorrecao = (rdoId) => executar(async () => {
  const obraId = obraAtual()
  const rdo = await um('rdos', { id: rdoId, obra_id: obraId })
  if (!rdo) return falha('Diário não encontrado nesta obra.')
  const [frentes, rfs, linhasEquip, possiveis, fotos] = await Promise.all([
    ler('frentes_servico', { obra_id: obraId }), ler('rdo_frentes', { rdo_id: rdo.id }), ler('rdo_equipamentos', { rdo_id: rdo.id }), equipamentosPossiveis(obraId),
    ler('fotos', { rdo_id: rdo.id }),
  ])
  const noDia = new Set(rfs.map((rf) => rf.frente_id))
  const equipNoDia = new Set(linhasEquip.map((l) => l.equipamento_id))
  return ok({
    frentes: frentes.filter((f) => !noDia.has(f.id)).sort(porNome).map((f) => ({ id: f.id, nome: f.nome, etapa: f.etapa })),
    equipamentos: possiveis.filter((e) => !equipNoDia.has(e.id)).sort(porNome).map((e) => ({ id: e.id, nome: e.nome, codigo: e.codigo })),
    // As linhas de rdo_frentes que a pessoa pode tirar do dia.
    frentes_que_saem: frentesQueSaem(rfs, fotos.map((ft) => ft.rdo_frente_id).filter(Boolean), podeTirarFrenteDoDia(rdo)),
  })
})

const equipamentosPossiveis = async (obraId) => {
  const [naObra, noDeposito] = await Promise.all([equipamentosNaObra(obraId), ler('equipamentos', { situacao: 'No depósito' })])
  return [...naObra, ...noDeposito]
}
// Tirar uma frente do dia apaga o lançamento: o quadro dá "Apagar diário" só ao Engenheiro, e só de dia não fechado.
const podeTirarFrenteDoDia = (rdo) => posso('diario.apagar') && rdo.status !== 'Fechado'

// Corrige um dia que já passou (fechado ou não): clima, ocorrências, efetivo (Presente/Falta/Atestado),
// as frentes do dia (texto, equipe, situação; incluir outra frente da obra; tirar uma lançada por engano)
// e os equipamentos do dia (situação, observação; incluir; tirar). O de hoje se corrige na aba Hoje.
// Dia já fechado: a situação das frentes vai também para a lista de frentes da obra, menos onde
// um diário fechado mais novo já decidiu (a mesma regra de fechar atrasado).
// Várias gravações, não atômicas: repetir a mesma correção completa o que faltou.
export const corrigirDiario = (rdoId, pedido) => executar(async () => {
  if (!posso('diario.editar')) return falha('Seu perfil não corrige diário.')
  const obraId = obraAtual()
  const rdo = await um('rdos', { id: rdoId, obra_id: obraId })
  if (!rdo) return falha('Diário não encontrado nesta obra.')
  if (!podeCorrigirNoHistorico(rdo, hoje())) return falha('O diário de hoje se corrige na aba Hoje.')
  const [linhas, rfs, linhasEquip, frentesDaObra, possiveis, fotos] = await Promise.all([
    ler('rdo_efetivo', { rdo_id: rdo.id }), ler('rdo_frentes', { rdo_id: rdo.id }), ler('rdo_equipamentos', { rdo_id: rdo.id }),
    ler('frentes_servico', { obra_id: obraId }), equipamentosPossiveis(obraId), ler('fotos', { rdo_id: rdo.id }),
  ])
  const equipe = rfs.length ? await ler('rdo_frente_equipe', { rdo_frente_id: rfs.map((rf) => rf.id) }) : []
  const equipeAtual = Object.fromEntries(rfs.map((rf) => [rf.id, equipe.filter((q) => q.rdo_frente_id === rf.id).map((q) => q.funcionario_id)]))
  const plano = planejarCorrecao({
    linhas, frentes: rfs, equipeAtual, pedido, linhasEquip,
    frentesDaObra: frentesDaObra.map((f) => f.id), equipamentosPossiveis: possiveis.map((e) => e.id),
    comFoto: fotos.map((ft) => ft.rdo_frente_id).filter(Boolean), podeTirarFrente: podeTirarFrenteDoDia(rdo),
  })
  if (plano.erro) return falha(plano.erro)
  // A trava de duas obras vale também para o dia que passou: confere antes de gravar qualquer coisa.
  if (plano.viraramPresenca.length) {
    const [doDia, funcionarios, nomes] = await Promise.all([linhasDoDia(rdo.data), ler('funcionarios'), nomesDasObras()])
    for (const id of plano.viraramPresenca) {
      const trava = podeMarcarPresenca(id, obraId, doDia)
      const nome = funcionarios.find((f) => f.id === id)?.nome ?? 'Funcionário'
      if (!trava.ok) return falha(mensagemTrava(nome, nomes.get(trava.obraId) ?? 'outra obra', `em ${formatarDiaMes(rdo.data)}`))
    }
  }
  await gravar('rdos', { id: rdo.id, obra_id: obraId }, plano.rdo)
  for (const l of plano.efetivo) await gravar('rdo_efetivo', { id: l.id, obra_id: obraId }, { situacao: l.situacao })
  for (const f of plano.frentes) {
    const campos = {
      ...(f.mudouDescricao ? { descricao: f.descricao } : {}),
      ...(f.mudouSituacao ? { situacao: f.situacao, motivo_parada: f.motivo_parada } : {}),
    }
    if (Object.keys(campos).length) await gravar('rdo_frentes', { id: f.id, obra_id: obraId }, campos)
    // Tira só quem saiu (e confere que saiu), põe só quem entrou: nunca duplica a equipe.
    if (f.sai.length) await apagarDeVerdade('rdo_frente_equipe', { rdo_frente_id: f.id, obra_id: obraId, funcionario_id: f.sai })
    await inserirVarios('rdo_frente_equipe', f.entra.map((id) => ({ rdo_frente_id: f.id, obra_id: obraId, funcionario_id: id })))
  }
  for (const n of plano.frentesNovas) await lancarFrenteNoDia(rdo, n.frente_id, n, n.equipe)
  // A equipe e o lançamento saem juntos (on delete cascade).
  for (const id of plano.frentesTiradas) await apagarDeVerdade('rdo_frentes', { id, obra_id: obraId })
  for (const e of plano.equipamentos) await gravar('rdo_equipamentos', { id: e.id, obra_id: obraId }, { situacao: e.situacao, observacao: e.observacao })
  await inserirVarios('rdo_equipamentos', plano.equipamentosNovos.map((e) => ({ rdo_id: rdo.id, obra_id: obraId, ...e })))
  for (const id of plano.equipamentosTirados) await apagarDeVerdade('rdo_equipamentos', { id, obra_id: obraId })
  // Por último: a lista de frentes só grava o que difere, então repetir a correção completa sem estrago.
  if (rdo.status === 'Fechado') await aplicarDiaPassadoNasFrentes(obraId, rdo)
  return ok(true)
})

// ---------------------------------------------------------------------------
// Pessoas e equipamentos (cadastros que circulam entre obras: obra_id é opcional)
// Cada tela mostra só o que está na obra atual + o que não está em obra nenhuma.
// ---------------------------------------------------------------------------

export const listarPessoas = () => executar(async () => {
  const obraId = obraAtual()
  const [daObra, semObra] = await Promise.all([ler('funcionarios', { obra_id: obraId }), ler('funcionarios', { obra_id: null })])
  return ok({ daObra: daObra.sort(porNome), semObra: semObra.sort(porNome) })
})

export const salvarFuncionario = (dados) => executar(async () => {
  if (!dados.nome?.trim()) return falha('Informe o nome.')
  if (!dados.funcao) return falha('Escolha a função.')
  const f = { nome: dados.nome.trim(), funcao: dados.funcao, obra_id: dados.obra_id || null, ativo: dados.ativo ?? true }
  if (dados.id) return ok((await gravar('funcionarios', { id: dados.id }, f))[0])
  return ok(await inserir('funcionarios', f))
})

export const listarEquipamentos = () => executar(async () => {
  const obraId = obraAtual()
  const [naObra, noDeposito] = await Promise.all([equipamentosNaObra(obraId), ler('equipamentos', { situacao: 'No depósito' })])
  return ok({ naObra: naObra.sort(porNome), noDeposito: noDeposito.sort(porNome) })
})

export const salvarEquipamento = ({ nome, codigo, nesta_obra }) => executar(async () => {
  if (!nome?.trim()) return falha('Informe o nome do equipamento.')
  // Código repetido é quase sempre o mesmo equipamento cadastrado duas vezes (clique duplo, ou
  // cadastrado pelo RDO e de novo pela tela Equipamentos).
  // Compara sem diferenciar maiúscula ("vb-01" = "VB-01"). A frase não diz o nome nem a obra do
  // outro: ele pode estar em outra obra, e esta tela não mostra dado de outra obra.
  const alvo = codigo?.trim().toLowerCase()
  if (alvo && (await ler('equipamentos')).some((x) => x.codigo?.trim().toLowerCase() === alvo)) {
    return falha(`Já existe um equipamento com o código ${codigo.trim()}.`)
  }
  return ok(await inserir('equipamentos', {
    nome: nome.trim(), codigo: codigo?.trim() || null,
    situacao: nesta_obra ? 'Na obra' : 'No depósito', obra_id: nesta_obra ? obraAtual() : null, situacao_desde: hoje(),
  }))
})

export const mandarEquipamentoParaObra = (equipamentoId) => executar(async () => {
  const obraId = obraAtual()
  // Só sai do depósito: o que está em outra obra (ou no conserto) não é puxado sem querer.
  const [e] = await atualizar('equipamentos', { id: equipamentoId, situacao: 'No depósito' },
    { situacao: 'Na obra', obra_id: obraId, situacao_desde: hoje(), oficina: null, previsao_retorno: null, defeito: null })
  if (e) return voltarConcluidoParaOperando(obraId, e)
  const atual = await um('equipamentos', { id: equipamentoId })
  if (!atual) return falha('Equipamento não encontrado.')
  if (atual.situacao === 'Na obra' && atual.obra_id === obraId) {
    // Voltou hoje (segundo toque, ou repetir depois de a linha do diário não ter sido regravada): completa.
    // Está aqui há mais tempo: não mexe no diário, para não apagar uma conclusão pendente.
    if (atual.situacao_desde === hoje()) return voltarConcluidoParaOperando(obraId, atual)
    return falha(`${atual.nome} já está nesta obra.`)
  }
  if (atual.situacao === 'Na obra') {
    return falha(`${atual.nome} está na obra ${(await nomesDasObras()).get(atual.obra_id) ?? 'outra obra'}. Mande para o depósito de lá primeiro.`)
  }
  return falha(`${atual.nome} não está no depósito (${atual.situacao.toLowerCase()}).`)
})

// Concluído hoje e de volta no mesmo dia: a linha do diário volta a Operando, para o diário dizer o que a tela mostra.
// "Não achei" é esperado (sem diário hoje, ou sem linha Concluído). O equipamento já voltou: se esta gravação
// falhar, a frase diz isso, e o RDO mostra a linha "Concluído" para ser acertada.
async function voltarConcluidoParaOperando(obraId, e) {
  try {
    const rdo = await rdoDeHoje(obraId)
    if (rdo) {
      await atualizar('rdo_equipamentos', { rdo_id: rdo.id, equipamento_id: e.id, situacao: SITUACAO_EQUIPAMENTO_CONCLUIDO },
        { situacao: 'Operando', observacao: '' })
    }
  } catch (erro) {
    console.error('[dados]', erro)
    return falha(`${e.nome} voltou para a obra, mas o diário de hoje ainda diz Concluído. No RDO, toque em Operando.`)
  }
  return ok(e)
}

// Dono único da ida para o depósito. Muda 0 linhas se o equipamento não está na obra (ou a regra recusou).
const levarAoDeposito = async (equipamentoId, obraId) => (await atualizar('equipamentos', { id: equipamentoId, obra_id: obraId },
  { situacao: 'No depósito', obra_id: null, situacao_desde: hoje() }))[0]

export const mandarEquipamentoParaDeposito = (equipamentoId) => executar(async () => {
  const e = await levarAoDeposito(equipamentoId, obraAtual())
  return e ? ok(e) : falha('Equipamento não está nesta obra.')
})

// "Concluído": o equipamento terminou o serviço nesta obra. O diário de hoje guarda a linha "Concluído" com a
// observação (o que foi feito, quando acabou) e o equipamento volta para o depósito.
// Grava a linha primeiro: se a internet cair no meio, ele continua na obra e repetir completa.
export const concluirEquipamento = (equipamentoId, observacao) => executar(async () => {
  const obraId = obraAtual()
  const atual = await um('equipamentos', { id: equipamentoId, situacao: 'Na obra', obra_id: obraId })
  if (!atual) return falha('Equipamento não está nesta obra.')
  await gravarEquipamentoNoDia(obraId, equipamentoId, { situacao: SITUACAO_EQUIPAMENTO_CONCLUIDO, observacao: (observacao ?? '').trim() })
  // A linha já diz Concluído: se a ida ao depósito falhar, a frase diz o que ficou, e o RDO mostra a conclusão pendente.
  const pendente = `${atual.nome} continua na obra: o diário já diz Concluído, mas a ida para o depósito não foi gravada. Toque em Concluído de novo.`
  let e
  try {
    e = await levarAoDeposito(equipamentoId, obraId)
  } catch (erro) {
    console.error('[dados]', erro)
    return falha(pendente)
  }
  return e ? ok(e) : falha(pendente)
})

// "Lançado por engano" no RDO de hoje: apaga a linha do dia e devolve o equipamento ao depósito.
// Só para o que chegou hoje: o que está na obra há dias tem dia de verdade, e sai pela tela Equipamentos.
// Apaga a linha primeiro: se a internet cair no meio, o equipamento continua na obra e repetir completa.
export const tirarEquipamentoDoRdo = (equipamentoId) => executar(async () => {
  const obraId = obraAtual()
  const atual = await um('equipamentos', { id: equipamentoId, situacao: 'Na obra', obra_id: obraId })
  if (!atual) return falha('Equipamento não está nesta obra.')
  if (atual.situacao_desde !== hoje()) return falha(`${atual.nome} está na obra desde antes de hoje. Para mandar ao depósito, use a tela Equipamentos.`)
  const rdo = await rdoDeHoje(obraId)
  // A linha pode não existir (chegou depois de o RDO abrir): "não achei" é esperado aqui.
  if (rdo) await apagar('rdo_equipamentos', { rdo_id: rdo.id, equipamento_id: equipamentoId })
  const e = await levarAoDeposito(equipamentoId, obraId)
  return e ? ok(e) : falha('Não foi gravado: o equipamento continua na obra. Tente de novo.')
})

// ---------------------------------------------------------------------------
// Materiais: o quadro de pedidos da obra atual. O catálogo é igual para todas as obras.
// ---------------------------------------------------------------------------

const comMaterial = (pedido, catalogo) => {
  const m = catalogo.find((x) => x.id === pedido.material_id)
  return {
    ...pedido,
    quantidade: Number(pedido.quantidade),
    material: m ? { nome: m.nome, unidade: m.unidade, categoria: m.categoria } : { nome: 'Material removido', unidade: '', categoria: null },
  }
}

// O quadro e o estoque vêm numa chamada só: o contador "Insumos críticos" fica no topo dos dois.
export const listarQuadroMateriais = () => executar(async () => {
  const obraId = obraAtual()
  const [pedidos, catalogo, frentes, insumos, movimentos] = await Promise.all([
    ler('pedidos_material', { obra_id: obraId }), ler('materiais'), ler('frentes_servico', { obra_id: obraId }),
    ler('insumos', { obra_id: obraId }), ler('movimentos_estoque', { obra_id: obraId }),
  ])
  return ok({
    // A foto da nota mostra preço (quadro, pedidos.ver_nota_fiscal). O arquivo está no Storage, numa
    // pasta que só o admin abre (migration -16); para os outros, nem o caminho sai daqui.
    pedidos: (posso('pedidos.ver_nota_fiscal') ? await comEndereco(pedidos, 'foto_nf', 'foto_nf_url') : pedidos.map((p) => ({ ...p, foto_nf: null })))
      .map((p) => comMaterial(p, catalogo)),
    catalogo: catalogo.filter((m) => m.ativo).sort(porNome),
    // Sugestões para o campo "frente" (o pedido aceita texto livre, ex.: "Banheiro suíte").
    frentes: frentes.filter((f) => f.situacao !== 'Concluída').sort(porNome).map((f) => f.nome),
    estoque: montarEstoque(insumos, movimentos, catalogo),
  })
})

// Material escrito à mão no pedido: se o catálogo já tem um com o mesmo nome (sem contar acento
// nem maiúscula), usa ele; senão entra no catálogo (quadro: a equipe cria material) e o próximo
// pedido já acha na lista. Se o pedido falhar depois, o material fica no catálogo, sem estrago:
// tentar de novo reaproveita. A trava do banco (nome único) só pega o nome idêntico: dois
// aparelhos gravando "Tubo PVC" e "tubo pvc" no mesmo instante criariam os dois.
// Devolve { material, criou } ou { erro }.
async function acharOuCriarMaterial(dados) {
  const achar = async () => acharNoCatalogo(await ler('materiais'), dados.material_nome)
  const decisao = decidirMaterialEscrito(await achar(), dados)
  if (!decisao.criar) return decisao.erro ? decisao : { material: decisao.usar, criou: false }
  try {
    const material = await inserir('materiais', {
      nome: limparNomeMaterial(dados.material_nome), unidade: dados.unidade.trim(), categoria: dados.categoria, ativo: true,
    })
    return { material, criou: true }
  } catch (e) {
    // Dois aparelhos criando o mesmo nome ao mesmo tempo: o banco recusa o segundo (nome único).
    if (e.code !== '23505') throw e
    const outra = decidirMaterialEscrito(await achar(), dados)
    if (outra.criar) throw e
    return outra.erro ? outra : { material: outra.usar, criou: false }
  }
}

// Devolve o pedido gravado e, quando o material foi escrito à mão, se ele entrou agora na lista.
export const salvarPedido = (dados) => executar(async () => {
  // A obra lida no toque vale até o fim, mesmo que o seletor mude enquanto o banco responde.
  const obraId = obraAtual()
  const erro = Object.values(validarNovoPedido(dados))[0]
  if (erro) return falha(erro)
  if (dados.manual && !posso('catalogo.criar')) return falha('Sem permissão para incluir material na lista.')
  const achado = dados.manual
    ? await acharOuCriarMaterial(dados)
    : { material: await um('materiais', { id: dados.material_id, ativo: true }), criou: false }
  if (achado.erro) return falha(achado.erro)
  if (!achado.material) return falha('Material não encontrado no catálogo.')
  const novo = await inserir('pedidos_material', {
    ...novoPedido({ ...dados, material_id: achado.material.id }, hoje()), obra_id: obraId, criado_por: usuario?.id ?? null,
  })
  return ok({ ...comMaterial(novo, [achado.material]), materialNovo: achado.criou })
})

// Mudar de coluna grava o pedido (status + histórico + o que a coluna pede) e, quando
// for o caso, mexe no estoque: chegar no almoxarifado dá entrada, entregar na frente dá
// saída do que sobrou do lote, e voltar desfaz. O estoque é conferido ANTES de o pedido
// mudar; a movimentação vem DEPOIS, numa segunda gravação. Se a internet cair entre as
// duas, o pedido fica na coluna nova sem a movimentação: voltar a coluna e avançar de
// novo completa (voltar sem movimentação lançada não mexe no estoque).
export const moverPedido = (pedidoId, novoStatus, extras = {}) => executar(async () => {
  const obraId = obraAtual()
  const pedido = await um('pedidos_material', { id: pedidoId, obra_id: obraId })
  if (!pedido) return falha('Pedido não encontrado nesta obra.')
  const erro = Object.values(validarMovimento(pedido, novoStatus, extras, hoje()))[0]
  if (erro) return falha(erro)
  // Quem não pode ver a nota fiscal não mexe nela: receber de novo não apaga a que o admin pôs.
  const { foto_nf, ...semNota } = extras
  const campos = aplicarMovimento(pedido, novoStatus, posso('pedidos.ver_nota_fiscal') ? { ...semNota, foto_nf } : semNota, hoje())
  const material = await um('materiais', { id: pedido.material_id })
  const estoque = await efeitoDoPedido(obraId, pedido, { ...pedido, ...campos })
  const bloqueio = estoque && bloqueioNoEstoque(estoque.efeito, estoque.saldo, material?.unidade ?? '')
  if (bloqueio) return falha(bloqueio)
  // O filtro pelo status lido protege do toque duplo e do outro aparelho: se o pedido já andou, nada muda.
  const [salvo] = await atualizar('pedidos_material', { id: pedidoId, obra_id: obraId, status: pedido.status }, campos)
  if (!salvo) return falha('Este pedido já tinha mudado de coluna (outro toque ou outro aparelho).')
  // Recebido de novo (depois de voltar a coluna): a nota antiga deu lugar à nova, ou a nenhuma.
  if ('foto_nf' in campos && pedido.foto_nf !== campos.foto_nf) await apagarArquivos([pedido.foto_nf], obraId, MODULO_NOTA)
  if (estoque) await aplicarNoEstoque(obraId, salvo, estoque)
  return ok(comMaterial(salvo, [material]))
})

// ---- Estoque (aba Materiais → Estoque). O saldo é a soma das movimentações. ----

async function saldoDoInsumo(obraId, insumoId) {
  return saldoDe(await ler('movimentos_estoque', { obra_id: obraId, insumo_id: insumoId }), insumoId)
}

// O que o movimento do pedido faz no estoque, com o insumo e o saldo de agora. Null = nada.
async function efeitoDoPedido(obraId, antes, depois) {
  let efeito = efeitoNoEstoque(antes, depois)
  if (!efeito) return null
  const insumo = await um('insumos', { obra_id: obraId, material_id: antes.material_id })
  // Desfazer só existe se a movimentação existe, e desfaz exatamente o que ela lançou.
  if (efeito.desfazer) {
    const lancado = insumo && await um('movimentos_estoque', { obra_id: obraId, pedido_id: antes.id, tipo: efeito.tipo })
    if (!lancado) return null
    efeito = { ...efeito, quantidade: Number(lancado.quantidade) }
  }
  const saldo = insumo ? await saldoDoInsumo(obraId, insumo.id) : 0
  efeito = saidaDoQueSobrou(efeito, saldo)
  return efeito && { efeito, insumo, saldo }
}

// O insumo do material nesta obra; nasce sem mínimo na primeira entrada.
async function garantirInsumo(obraId, materialId) {
  const existente = await um('insumos', { obra_id: obraId, material_id: materialId })
  if (existente) return existente
  try {
    return await inserir('insumos', { obra_id: obraId, material_id: materialId, saldo_minimo: 0 })
  } catch (e) {
    // Dois toques ao mesmo tempo: o outro já criou. Usa o dele.
    if (e.code === '23505') return um('insumos', { obra_id: obraId, material_id: materialId })
    throw e
  }
}

async function aplicarNoEstoque(obraId, pedido, { efeito, insumo }) {
  const { tipo, desfazer, quantidade } = efeito
  if (desfazer) return apagar('movimentos_estoque', { obra_id: obraId, pedido_id: pedido.id, tipo })
  const alvo = insumo ?? await garantirInsumo(obraId, pedido.material_id)
  const campos = { quantidade, data: hoje(), frente: pedido.frente }
  const existente = await um('movimentos_estoque', { obra_id: obraId, pedido_id: pedido.id, tipo })
  if (existente) return gravar('movimentos_estoque', { id: existente.id, obra_id: obraId }, campos)
  return inserir('movimentos_estoque', { ...campos, obra_id: obraId, insumo_id: alvo.id, tipo, origem: 'Pedido', pedido_id: pedido.id })
}

// Baixa manual. O saldo nunca fica negativo.
export const registrarBaixa = (dados) => executar(async () => {
  const obraId = obraAtual()
  const insumo = dados.insumo_id ? await um('insumos', { id: dados.insumo_id, obra_id: obraId }) : null
  if (dados.insumo_id && !insumo) return falha('Insumo não encontrado nesta obra.')
  const [linha] = insumo
    ? montarEstoque([insumo], await ler('movimentos_estoque', { obra_id: obraId, insumo_id: insumo.id }), await ler('materiais', { id: insumo.material_id }))
    : []
  const erro = Object.values(validarBaixa(dados, linha, hoje()))[0]
  if (erro) return falha(erro)
  return ok(await inserir('movimentos_estoque', {
    obra_id: obraId, insumo_id: insumo.id, tipo: 'Saída', quantidade: lerQuantidade(dados.quantidade),
    data: dados.data, frente: dados.frente.trim(), origem: 'Manual', pedido_id: null,
  }))
})

// Desfaz uma baixa manual lançada errado. Só baixa manual: o que veio de pedido se desfaz
// voltando o pedido de coluna, e apagar uma saída nunca deixa o saldo negativo.
export const desfazerBaixa = (movimentoId) => executar(async () => {
  const filtro = { id: movimentoId, obra_id: obraAtual(), tipo: 'Saída', origem: 'Manual' }
  const mov = await um('movimentos_estoque', filtro)
  if (!mov) return falha('Baixa não encontrada nesta obra.')
  await apagarDeVerdade('movimentos_estoque', filtro)
  return ok(true)
})

// Histórico de um insumo, do mais novo para o mais antigo.
export const obterHistoricoInsumo = (insumoId) => executar(async () => {
  const obraId = obraAtual()
  if (!(await um('insumos', { id: insumoId, obra_id: obraId }))) return falha('Insumo não encontrado nesta obra.')
  const movimentos = await ler('movimentos_estoque', { obra_id: obraId, insumo_id: insumoId })
  const notas = await notasDoHistorico(obraId, movimentos)
  return ok(ordenarHistorico(movimentos.map((m) => ({
    ...m, quantidade: Number(m.quantidade), ...(m.nota_id && notas.has(m.nota_id) ? { nota: notas.get(m.nota_id) } : {}),
  }))))
})

// A nota de cada entrada "Nota" do histórico: fornecedor e número para todos; o endereço da foto só
// para quem pode ver a foto (o Gerente nem pede o endereço assinado).
async function notasDoHistorico(obraId, movimentos) {
  const ids = [...new Set(movimentos.map((m) => m.nota_id).filter(Boolean))]
  let notas = []
  // Em pedaços: a lista de ids vai na URL do pedido.
  for (let i = 0; i < ids.length; i += 100) notas.push(...await ler('notas_entrada', { obra_id: obraId, id: ids.slice(i, i + 100) }))
  const veFoto = posso('estoque.ver_foto_nota')
  if (veFoto) notas = await comEndereco(notas, 'foto', 'foto_url')
  return new Map(notas.map((n) => [n.id, { fornecedor: n.fornecedor ?? null, numero: n.numero ?? null, ...(veFoto ? { foto_url: n.foto_url } : {}) }]))
}

// ---------------------------------------------------------------------------
// Entrada com nota: a foto (ou o PDF) da nota fiscal + os materiais que chegaram. Cada material
// vira uma Entrada com origem "Nota" ligada à nota; apagar a nota leva as entradas junto.
// ---------------------------------------------------------------------------

const LIMITE_DO_PDF = 10 * 1024 * 1024

// Sobe o arquivo da nota. Foto: encolhe e sobe como qualquer foto de nota. PDF: sobe como veio.
export const subirNota = (arquivo) => executar(async () => {
  if (/^image\//.test(arquivo?.type ?? '')) return uploadFoto(arquivo, MODULO_NOTA, mensagemDoEnvioDaNota)
  if (!ehPdf(arquivo)) return falha('Mande uma foto ou o PDF da nota.')
  if (arquivo.size > LIMITE_DO_PDF) return falha('O PDF passa de 10 MB. Mande uma foto da nota ou um PDF menor.')
  const obraId = obraAtual()
  const id = crypto.randomUUID()
  // No banco dos testes as obras não têm id de verdade (uuid) e nada sobe.
  const caminho = authReal() ? caminhoDaFoto(obraId, MODULO_NOTA, id, 'pdf') : `${obraId}/${MODULO_NOTA}/${id}.pdf`
  if (!authReal()) return ok({ caminho })
  const { error } = await supabase.storage.from(PASTA_DE_FOTOS).upload(caminho, comoPdf(arquivo), { contentType: 'application/pdf', upsert: false })
  if (error) return falha(mensagemDoEnvioDaNota(error))
  return ok({ caminho })
})

// Grava o cabeçalho e depois TODAS as linhas num pedido só (um INSERT: tudo ou nada). Se as linhas
// falharem, o cabeçalho é desfeito: a nota nunca fica sem as entradas. O mesmo material em duas
// linhas vira uma só. Cada envio de arquivo tem um caminho único, então nota com a mesma foto é a
// mesma nota salva de novo: se ela já está inteira, nada é gravado e volta `ja_estava_salva`.
export const lancarNota = (dados) => executar(async () => {
  if (!posso('estoque.entrada_nota')) return falha('Seu perfil não lança entrada com nota.')
  const obraId = obraAtual()
  const erro = Object.values(validarNota(dados, hoje()))[0]
  if (erro) return falha(erro)
  // O arquivo tem de ser desta obra: o banco também confere, mas a frase aqui é a que a pessoa entende.
  if (!caminhoEhDe(dados.foto, obraId, MODULO_NOTA)) return falha('A foto da nota não é desta obra. Tire de novo.')
  const salva = await notaJaSalva(obraId, dados.foto)
  if (salva) return ok({ ...salva, ja_estava_salva: true })
  // Material escrito à mão entra na lista ANTES da nota (como no pedido): se a nota falhar depois,
  // o material fica na lista e salvar de novo o reaproveita.
  const escritas = []
  if (dados.linhas.some((l) => l.manual) && !posso('catalogo.criar')) return falha('Sem permissão para incluir material na lista.')
  for (const l of dados.linhas) {
    if (!l.manual) { escritas.push(l); continue }
    const achado = await acharOuCriarMaterial(l)
    if (achado.erro) return falha(achado.erro)
    escritas.push({ material_id: achado.material.id, quantidade: l.quantidade })
  }
  const linhas = juntarLinhas(escritas)
  const materiais = await ler('materiais', { id: linhas.map((l) => l.material_id) })
  if (materiais.length !== linhas.length) return falha('Material não encontrado na lista.')
  const insumos = []
  for (const l of linhas) insumos.push(await garantirInsumo(obraId, l.material_id))
  const nota = await inserir('notas_entrada', {
    obra_id: obraId, data: dados.data, foto: dados.foto, fornecedor: dados.fornecedor?.trim() || null,
    numero: dados.numero?.trim() || null, criado_por: usuario?.id ?? null,
  })
  try {
    await inserirVarios('movimentos_estoque', linhas.map((l, i) => ({
      obra_id: obraId, insumo_id: insumos[i].id, tipo: 'Entrada', quantidade: l.quantidade, data: dados.data,
      frente: null, origem: 'Nota', pedido_id: null, nota_id: nota.id, criado_por: usuario?.id ?? null,
    })))
  } catch (e) {
    // Quem lançou pode desfazer o cabeçalho enquanto ele não tem linhas (regra do banco, migration -32).
    try { await apagarDeVerdade('notas_entrada', { id: nota.id, obra_id: obraId }) } catch (e2) { console.error('[dados] nota sem linhas não desfeita', e2) }
    throw e
  }
  return ok(nota)
})

// A internet pode cair DEPOIS de o banco gravar: a tela recebe erro, mas a nota está lá. Devolve a
// nota desta foto que já tem linhas. Cabeçalho sem linhas (o desfazer também falhou) é apagado, para a
// nota entrar de novo com o que está na tela: o Gerente não edita nota, mas apaga a vazia que lançou.
async function notaJaSalva(obraId, foto) {
  for (const nota of await ler('notas_entrada', { obra_id: obraId, foto })) {
    if (await existe('movimentos_estoque', { obra_id: obraId, nota_id: nota.id })) return nota
    await apagarDeVerdade('notas_entrada', { id: nota.id, obra_id: obraId })
  }
  return null
}

// Apaga a nota e, com ela, as entradas (cascade). Se o material já saiu da obra o banco recusa
// (saldo negativo) e a frase diz qual material.
export const apagarNota = (notaId) => executar(async () => {
  if (!posso('estoque.apagar_nota')) return falha('Seu perfil não apaga entrada com nota.')
  const obraId = obraAtual()
  const filtro = { id: notaId, obra_id: obraId }
  const nota = await um('notas_entrada', filtro)
  if (!nota) return falha('Nota não encontrada nesta obra.')
  // Outra nota com o mesmo arquivo ainda precisa dele.
  const arquivoEmUso = (await ler('notas_entrada', { obra_id: obraId, foto: nota.foto })).some((n) => n.id !== nota.id)
  try {
    await apagarDeVerdade('notas_entrada', filtro)
  } catch (e) {
    if (!/saldo_negativo/.test(e.message)) throw e
    const nome = await materialQueFicariaNegativo(obraId, nota)
    if (!nome) throw e
    return falha(`O estoque de ${nome} ficaria negativo: esse material já saiu da obra.`)
  }
  if (!arquivoEmUso) await apagarArquivos([nota.foto], obraId, MODULO_NOTA)
  return ok(true)
})

// O primeiro material da nota cujo saldo ficaria abaixo de zero sem as entradas dela.
async function materialQueFicariaNegativo(obraId, nota) {
  const daNota = await ler('movimentos_estoque', { obra_id: obraId, nota_id: nota.id })
  for (const insumoId of new Set(daNota.map((m) => m.insumo_id))) {
    const todos = await ler('movimentos_estoque', { obra_id: obraId, insumo_id: insumoId })
    if (saldoDe(todos.filter((m) => m.nota_id !== nota.id), insumoId) >= 0) continue
    const insumo = await um('insumos', { id: insumoId, obra_id: obraId })
    const material = insumo && await um('materiais', { id: insumo.material_id })
    return material?.nome ?? null
  }
  return null
}

// A etiqueta QR leva ao insumo, mas ele pode ser de outra obra que não a aberta. Aqui se descobre
// qual. EXCEÇÃO CONSCIENTE à regra multi-obra (como a trava de presença em duas obras): lê `insumos`
// só por id, sem filtrar por obra. A RLS limita às obras que a pessoa vê; a tela só troca de obra
// por um toque dela.
export const localizarEtiqueta = (insumoId) => executar(async () => {
  const insumo = await um('insumos', { id: insumoId })
  const obra = insumo && await um('obras', { id: insumo.obra_id })
  return ok({ obra: obra ? { id: obra.id, nome: obra.nome } : null })
})

export const salvarMinimo = (insumoId, texto) => executar(async () => {
  const obraId = obraAtual()
  const erro = validarMinimo(texto)
  if (erro) return falha(erro)
  const [salvo] = await atualizar('insumos', { id: insumoId, obra_id: obraId }, { saldo_minimo: lerMinimo(texto) })
  return salvo ? ok(salvo) : falha('Insumo não encontrado nesta obra.')
})

export const apagarPedido = (pedidoId) => executar(async () => {
  const filtro = { id: pedidoId, obra_id: obraAtual() }
  const pedido = await um('pedidos_material', filtro)
  if (!pedido) return falha('Pedido não encontrado nesta obra.')
  if (!podeExcluirPedido(pedido)) return falha('Só dá para excluir pedido em Solicitar. Para desfazer, volte ele de coluna.')
  await apagarDeVerdade('pedidos_material', filtro)
  await apagarArquivos([pedido.foto_nf], filtro.obra_id, MODULO_NOTA)
  return ok(true)
})

// ---------------------------------------------------------------------------
// Planejamento: a lista de atividades da obra atual. As quatro sub-abas leem esta
// mesma lista (montarEap e companhia, em planejamento.js, fazem o resto).
// ---------------------------------------------------------------------------

const atividadesDaObra = (obraId) => ler('atividades', { obra_id: obraId })

// Tudo do Planejamento da obra numa chamada só: atividades, calendário (dias de trabalho e
// feriados), restrições, a situação de cada atividade em cada semana e as subtarefas.
export const listarPlanejamento = () => executar(async () => {
  const obraId = obraAtual()
  const [atividades, obra, restricoes, semanas, subtarefas] = await Promise.all([
    atividadesDaObra(obraId), um('obras', { id: obraId }), ler('restricoes', { obra_id: obraId }),
    ler('semana_atividades', { obra_id: obraId }), ler('subtarefas', { obra_id: obraId }),
  ])
  return ok({ atividades, calendario: calendarioDaObra(obra), restricoes, semanas, subtarefas })
})

// Avanço real (0 a 100), só em atividade sem subatividade: o do grupo sai das filhas.
// Também acerta o Kanban (efeitoDoAvanco): 100% conclui na semana de hoje; sair de 100%
// reabre. São gravações separadas: se a internet cair no meio, lançar o mesmo avanço completa.
export const salvarProgresso = (id, texto) => executar(async () => {
  const obraId = obraAtual()
  const progresso = lerProgresso(texto)
  if (progresso === null) return falha('Informe um número de 0 a 100.')
  const lista = await atividadesDaObra(obraId)
  const atual = lista.find((x) => x.id === id)
  if (!atual) return falha('Atividade não encontrada nesta obra.')
  if (lista.some((x) => x.pai_id === id && !x.arquivada)) return falha('O avanço de um grupo vem das subatividades.')
  const [salva] = await gravar('atividades', { id, obra_id: obraId }, { progresso })
  const registros = await ler('semana_atividades', { obra_id: obraId, atividade_id: id })
  const efeito = efeitoDoAvanco(registros, progresso, atual.progresso, segundaDaSemana(hoje()))
  if (efeito.concluir) await gravarNaSemana(obraId, id, efeito.concluir.semana, efeito.concluir.campos)
  if (efeito.reabrir.length) await gravar('semana_atividades', { id: efeito.reabrir, obra_id: obraId }, { status: 'Em andamento', progresso_antes: null })
  return ok(salva)
})

export const salvarCalendario = ({ dias, feriados }) => executar(async () => {
  const erro = validarCalendario({ dias })
  if (erro) return falha(erro)
  const cal = calendarioDaObra({ dias_trabalho: [...new Set(dias)].sort(), feriados })
  const [obra] = await gravar('obras', { id: obraAtual() }, { dias_trabalho: cal.dias, feriados: cal.feriados })
  return ok(calendarioDaObra(obra))
})

// Cria ou edita. Mudar de "dentro de" leva a atividade para o fim das novas irmãs.
export const salvarAtividade = (dados) => executar(async () => {
  const obraId = obraAtual()
  const erro = Object.values(validarAtividade(dados))[0]
  if (erro) return falha(erro)
  const lista = await atividadesDaObra(obraId)
  const atual = dados.id ? lista.find((x) => x.id === dados.id) : null
  if (dados.id && !atual) return falha('Atividade não encontrada nesta obra.')
  const paiId = dados.pai_id || null
  if (paiId) {
    const mae = lista.find((x) => x.id === paiId)
    if (!mae || mae.arquivada) return falha('A atividade-mãe não existe nesta obra (ou está arquivada).')
    if (atual && idsParaArquivar(lista, atual.id).includes(paiId)) return falha('Uma atividade não pode ficar dentro dela mesma.')
  }
  const campos = { titulo: dados.titulo.trim(), data_inicio: dados.data_inicio, data_fim: dados.data_fim, pai_id: paiId }
  if (!atual || (atual.pai_id ?? null) !== paiId) campos.ordem = proximaOrdem(lista, paiId)
  if (atual) return ok((await gravar('atividades', { id: atual.id, obra_id: obraId }, campos))[0])
  return ok(await inserir('atividades', { ...campos, obra_id: obraId }))
})

// Importação de planilha (já conferida na tela; ver importacao.js). `linhas` = paraGravar(...).
// As atividades entram numa gravação só (tudo ou nada): os ids nascem aqui para a filha já
// saber quem é a mãe. "substituir" arquiva as ativas DEPOIS de criar as novas: se a internet
// cair entre as duas, ficam as duas listas, e é só arquivar as antigas na EAP.
export const IMPORTACAO_MAXIMO = 500
export const importarCronograma = (linhas, modo) => executar(async () => {
  const obraId = obraAtual()
  if (!['adicionar', 'substituir'].includes(modo)) return falha('Escolha entre adicionar e substituir.')
  if (!linhas?.length) return falha('A planilha não tem nenhuma atividade.')
  if (linhas.length > IMPORTACAO_MAXIMO) return falha(`A planilha tem ${linhas.length} atividades; o máximo é ${IMPORTACAO_MAXIMO} por vez.`)
  for (const l of linhas) {
    const erro = Object.values(validarAtividade(l))[0]
    if (erro) return falha(`${l.chave}: ${erro}`)
  }
  const ids = new Map(linhas.map((l) => [l.chave, crypto.randomUUID()]))
  if (linhas.some((l) => l.paiChave && !ids.has(l.paiChave))) return falha('A planilha tem item sem o item de cima.')
  const lista = await atividadesDaObra(obraId)
  const antigas = lista.filter((x) => !x.arquivada).map((x) => x.id)
  const depoisDe = proximaOrdem(lista, null) // as de topo entram depois das que já existem
  const novas = await inserirVarios('atividades', linhas.map((l) => ({
    id: ids.get(l.chave), obra_id: obraId, pai_id: l.paiChave ? ids.get(l.paiChave) : null,
    ordem: l.paiChave ? l.ordem : depoisDe + l.ordem, titulo: l.titulo.trim(),
    data_inicio: l.data_inicio, data_fim: l.data_fim, progresso: 0, arquivada: false,
  })))
  if (modo === 'substituir' && antigas.length) await gravar('atividades', { id: antigas, obra_id: obraId }, { arquivada: true })
  return ok({ criadas: novas.length, arquivadas: modo === 'substituir' ? antigas.length : 0 })
})

// Subir (-1) ou descer (+1) entre as irmãs. São duas gravações: se a internet cair
// no meio, as duas ficam com a mesma ordem, e tocar de novo desempata.
export const moverAtividade = (id, direcao) => executar(async () => {
  const obraId = obraAtual()
  const lista = await atividadesDaObra(obraId)
  if (!lista.some((x) => x.id === id)) return falha('Atividade não encontrada nesta obra.')
  const troca = trocaDeOrdem(lista, id, direcao)
  if (!troca) return falha(direcao < 0 ? 'Ela já é a primeira.' : 'Ela já é a última.')
  for (const t of troca) await gravar('atividades', { id: t.id, obra_id: obraId }, { ordem: t.ordem })
  return ok(troca)
})

// Arquivar leva as filhas; desarquivar traz as filhas e as mães arquivadas. Nada se apaga.
export const arquivarAtividade = (id, arquivar = true) => executar(async () => {
  const obraId = obraAtual()
  const lista = await atividadesDaObra(obraId)
  if (!lista.some((x) => x.id === id)) return falha('Atividade não encontrada nesta obra.')
  const ids = arquivar ? idsParaArquivar(lista, id) : idsParaDesarquivar(lista, id)
  return ok(await gravar('atividades', { id: ids, obra_id: obraId }, { arquivada: arquivar }))
})

// ---- Médio prazo: as restrições das atividades ----

// A restrição precisa ser de uma atividade ativa desta obra.
async function atividadeAtiva(obraId, id) {
  const at = id ? await um('atividades', { id, obra_id: obraId }) : null
  return at && !at.arquivada ? at : null
}

// Cria ou edita. O prazo no passado só é recusado ao criar (editar uma vencida pode).
export const salvarRestricao = (dados) => executar(async () => {
  const obraId = obraAtual()
  const erro = Object.values(validarRestricao(dados, hoje()))[0]
  if (erro) return falha(erro)
  if (!(await atividadeAtiva(obraId, dados.atividade_id))) return falha('A atividade não existe nesta obra (ou está arquivada).')
  const campos = {
    atividade_id: dados.atividade_id, descricao: dados.descricao.trim(), tipo: dados.tipo,
    prazo: dados.prazo, responsavel: dados.responsavel.trim(),
  }
  if (!dados.id) return ok(await inserir('restricoes', { ...campos, obra_id: obraId, resolvida: false, resolvida_em: null }))
  const [salva] = await atualizar('restricoes', { id: dados.id, obra_id: obraId }, campos)
  return salva ? ok(salva) : falha('Restrição não encontrada nesta obra.')
})

// Semana anterior (-1) ou próxima (+1): muda o prazo. O filtro pelo prazo lido protege do
// toque duplo: se outro toque já mudou, este não muda de novo.
export const moverRestricao = (id, direcao) => executar(async () => {
  const obraId = obraAtual()
  const r = await um('restricoes', { id, obra_id: obraId })
  if (!r) return falha('Restrição não encontrada nesta obra.')
  if (!podeMover(r, direcao, hoje())) return falha(r.resolvida ? 'Restrição resolvida não muda de semana.' : 'Ela já está na semana atual.')
  const [salva] = await atualizar('restricoes', { id, obra_id: obraId, prazo: r.prazo }, { prazo: novoPrazo(r.prazo, direcao, hoje()) })
  return salva ? ok(salva) : falha('Esta restrição já tinha mudado (outro toque ou outro aparelho).')
})

export const resolverRestricao = (id, resolvida = true) => executar(async () => {
  const [salva] = await atualizar('restricoes', { id, obra_id: obraAtual() }, { resolvida, resolvida_em: resolvida ? hoje() : null })
  return salva ? ok(salva) : falha('Restrição não encontrada nesta obra.')
})

// Só para restrição lançada por engano: a tela pede confirmação antes.
export const apagarRestricao = (id) => executar(async () => {
  const filtro = { id, obra_id: obraAtual() }
  if (!(await um('restricoes', filtro))) return falha('Restrição não encontrada nesta obra.')
  await apagarDeVerdade('restricoes', filtro)
  return ok(true)
})

// ---- Curto prazo: o Kanban da semana e as subtarefas ----

// O Kanban só mexe em atividade ativa, desta obra e sem subatividade (a do grupo sai das filhas).
async function atividadeDoKanban(obraId, id) {
  const lista = await atividadesDaObra(obraId)
  const at = lista.find((x) => x.id === id && !x.arquivada)
  if (!at) return { erro: 'Atividade não encontrada nesta obra.' }
  if (lista.some((x) => x.pai_id === id && !x.arquivada)) return { erro: 'Um grupo não entra no Kanban: mova as subatividades dele.' }
  return { at }
}

const semanaValida = (semana) => Boolean(semana) && segundaDaSemana(semana) === semana

// Grava a linha da atividade naquela semana (cria na primeira mexida).
async function gravarNaSemana(obraId, atividadeId, semana, campos) {
  const filtro = { obra_id: obraId, atividade_id: atividadeId, semana }
  const existente = await um('semana_atividades', filtro)
  if (existente) return (await gravar('semana_atividades', { id: existente.id, obra_id: obraId }, campos))[0]
  try {
    return await inserir('semana_atividades', { ...REGISTRO_VAZIO, ...filtro, ...campos })
  } catch (e) {
    // Dois toques ao mesmo tempo: o outro já criou a linha. Atualiza a dele.
    if (e.code !== '23505') throw e
    const outra = await um('semana_atividades', filtro)
    return (await gravar('semana_atividades', { id: outra.id, obra_id: obraId }, campos))[0]
  }
}

// Mudar de coluna. Ir para Concluído põe o avanço da atividade em 100% (o Longo prazo vê na
// hora) e guarda o avanço de antes; sair de Concluído devolve. São duas gravações: se a
// internet cair entre elas, mover de novo para a mesma coluna completa.
export const moverNaSemana = (atividadeId, semana, status) => executar(async () => {
  const obraId = obraAtual()
  if (!STATUS_SEMANA.includes(status)) return falha('Coluna inválida.')
  if (!semanaValida(semana)) return falha('Semana inválida.')
  const { at, erro } = await atividadeDoKanban(obraId, atividadeId)
  if (erro) return falha(erro)
  const antes = await um('semana_atividades', { obra_id: obraId, atividade_id: atividadeId, semana })
  const { campos, progresso } = mudancaDeColuna(antes, status, at.progresso)
  const salva = await gravarNaSemana(obraId, atividadeId, semana, campos)
  if (progresso !== null) await gravar('atividades', { id: atividadeId, obra_id: obraId }, { progresso })
  return ok(salva)
})

// "Não realizada" naquela semana, com a causa raiz. causa null = desmarcar.
export const marcarNaoRealizada = (atividadeId, semana, causa) => executar(async () => {
  const obraId = obraAtual()
  if (causa !== null) {
    const erro = validarCausa(causa)
    if (erro) return falha(erro)
  }
  if (!semanaValida(semana)) return falha('Semana inválida.')
  const { erro } = await atividadeDoKanban(obraId, atividadeId)
  if (erro) return falha(erro)
  const atual = await um('semana_atividades', { obra_id: obraId, atividade_id: atividadeId, semana })
  if (causa !== null && atual?.status === 'Concluído') return falha('Atividade concluída não pode ser marcada como não realizada.')
  return ok(await gravarNaSemana(obraId, atividadeId, semana, { nao_realizada: causa !== null, causa }))
})

export const criarSubtarefa = (atividadeId, titulo) => executar(async () => {
  const obraId = obraAtual()
  if (!titulo?.trim()) return falha('Escreva a subtarefa.')
  const { erro } = await atividadeDoKanban(obraId, atividadeId)
  if (erro) return falha(erro)
  const irmas = await ler('subtarefas', { obra_id: obraId, atividade_id: atividadeId })
  return ok(await inserir('subtarefas', {
    obra_id: obraId, atividade_id: atividadeId, titulo: titulo.trim(),
    ordem: ordemNoFim(irmas), feita: false, nao_realizada: false, causa: null,
  }))
})

export const marcarSubtarefa = (id, { feita, causa }) => executar(async () => {
  if (causa) {
    const erro = validarCausa(causa)
    if (erro) return falha(erro)
  }
  const [salva] = await atualizar('subtarefas', { id, obra_id: obraAtual() }, camposDaSubtarefa({ feita, causa }))
  return salva ? ok(salva) : falha('Subtarefa não encontrada nesta obra.')
})

export const apagarSubtarefa = (id) => executar(async () => {
  const filtro = { id, obra_id: obraAtual() }
  if (!(await um('subtarefas', filtro))) return falha('Subtarefa não encontrada nesta obra.')
  await apagarDeVerdade('subtarefas', filtro)
  return ok(true)
})

// ---------------------------------------------------------------------------
// Medições (v1.3): o que foi lido das planilhas de medição da obra atual. Nada é digitado
// aqui além do nº e das datas conferidos na tela. Só o Engenheiro vê (o Cliente não vê custo).
// ---------------------------------------------------------------------------

const porNumero = (a, b) => a.numero - b.numero

// A lista das medições da obra (sem os itens) e os empreiteiros que dá para escolher.
export const listarMedicoes = () => executar(async () => {
  const obraId = obraAtual()
  const [medicoes, frentes] = await Promise.all([ler('medicoes', { obra_id: obraId }), ler('frentes_servico', { obra_id: obraId })])
  return ok({
    contrato: medicoes.filter((m) => m.tipo === 'Contrato').sort(porNumero),
    empreiteiro: medicoes.filter((m) => m.tipo === 'Empreiteiro')
      .sort((a, b) => a.empreiteiro.localeCompare(b.empreiteiro, 'pt-BR') || porNumero(a, b)),
    empreiteiros: nomesDeEmpreiteiros(frentes, medicoes),
  })
})

// Uma medição com as linhas dela, na ordem da planilha.
export const obterMedicao = (id) => executar(async () => {
  const obraId = obraAtual()
  const medicao = await um('medicoes', { id, obra_id: obraId })
  if (!medicao) return falha('Medição não encontrada nesta obra.')
  const itens = (await ler('medicao_itens', { medicao_id: id, obra_id: obraId })).sort((a, b) => a.linha_planilha - b.linha_planilha)
  return ok({ ...medicao, itens })
})

// O painel: as medições do contrato (tipo 'Contrato') ou de um empreiteiro (sem nome = todos
// os empreiteiros) da obra atual, com as linhas de todas. As contas ficam em painelMedicao.js.
// As linhas vêm em lotes de 50 medições: a lista de ids vai no endereço do pedido.
export const obterPainelMedicoes = ({ tipo, empreiteiro = null }) => executar(async () => {
  const obraId = obraAtual()
  const filtro = { obra_id: obraId, tipo }
  if (tipo === 'Empreiteiro' && empreiteiro) filtro.empreiteiro = empreiteiro
  const medicoes = (await ler('medicoes', filtro)).sort(porNumero)
  const itens = []
  for (let i = 0; i < medicoes.length; i += 50) {
    itens.push(...await ler('medicao_itens', { obra_id: obraId, medicao_id: medicoes.slice(i, i + 50).map((m) => m.id) }))
  }
  return ok({ medicoes, itens })
})

// As medições do mesmo contrato (ou do mesmo empreiteiro) já gravadas nesta obra.
const medicoesIrmas = (obraId, { tipo, empreiteiro }) => ler('medicoes', { obra_id: obraId, tipo, empreiteiro: tipo === 'Contrato' ? null : empreiteiro })

// Grava medições (cabeçalho e linhas). São duas gravações: se as linhas falharem, a medição
// recém-criada é desfeita aqui, para não ficar uma medição sem linhas.
async function gravarMedicoes(obraId, medicoes) {
  const ids = medicoes.map(() => crypto.randomUUID())
  await inserirVarios('medicoes', medicoes.map((m, i) => ({ id: ids[i], obra_id: obraId, ...m.campos, importada_por: usuario?.id ?? null })))
  try {
    await inserirVarios('medicao_itens', medicoes.flatMap((m, i) => m.itens.map((it) => ({ ...it, medicao_id: ids[i], obra_id: obraId }))))
  } catch (e) {
    await apagar('medicoes', { id: ids, obra_id: obraId }).catch((x) => console.error('[dados] desfazer medição', x))
    throw e
  }
  return ids
}

// `medicoes` = [{ campos, itens }] já montadas por medicaoDoContrato / medicaoDaAba (medicoes.js).
// Todas do mesmo tipo e do mesmo empreiteiro.
export const importarMedicoes = (pacotes) => executar(async () => {
  const obraId = obraAtual()
  // O mesmo empreiteiro escrito com outra maiúscula vira o nome que já existe (nada duplica).
  const conhecidos = nomesDeEmpreiteiros(await ler('frentes_servico', { obra_id: obraId }), await ler('medicoes', { obra_id: obraId, tipo: 'Empreiteiro' }))
  const medicoes = pacotes.map((m) => (m.campos.tipo === 'Empreiteiro'
    ? { ...m, campos: { ...m.campos, empreiteiro: nomeDoEmpreiteiro(m.campos.empreiteiro, conhecidos) } }
    : m))
  const existentes = medicoes.length ? await medicoesIrmas(obraId, medicoes[0].campos) : []
  const erro = conferirParaGravar(medicoes, existentes)
  if (erro) return falha(erro)
  return ok({ ids: await gravarMedicoes(obraId, medicoes) })
})

// "Trocar planilha" do contrato: apaga as linhas da medição e grava as da planilha nova.
// Não é atômico: se a internet cair depois de apagar, a medição fica sem linhas; trocar de
// novo completa.
export const trocarPlanilhaMedicao = (id, { campos, itens }) => executar(async () => {
  const obraId = obraAtual()
  const atual = await um('medicoes', { id, obra_id: obraId })
  if (!atual) return falha('Medição não encontrada nesta obra.')
  const erro = conferirParaGravar([{ campos, itens }], await medicoesIrmas(obraId, atual), id)
  if (erro) return falha(erro)
  await apagar('medicao_itens', { medicao_id: id, obra_id: obraId })
  await inserirVarios('medicao_itens', itens.map((it) => ({ ...it, medicao_id: id, obra_id: obraId })))
  const { tipo: _tipo, empreiteiro: _empreiteiro, ...resto } = campos
  await gravar('medicoes', { id, obra_id: obraId }, { ...resto, importada_por: usuario?.id ?? null })
  return ok(true)
})

// Apaga a medição e as linhas dela (a tela pede confirmação antes). A planilha continua com você.
export const excluirMedicao = (id) => executar(async () => {
  const filtro = { id, obra_id: obraAtual() }
  if (!(await um('medicoes', filtro))) return falha('Medição não encontrada nesta obra.')
  // No Supabase, apagar a medição já leva as linhas (on delete cascade), numa gravação só. A
  // segunda serve ao banco em memória, que não tem cascata; no Supabase não acha nada.
  await apagarDeVerdade('medicoes', filtro)
  await apagar('medicao_itens', { medicao_id: id, obra_id: filtro.obra_id })
  return ok(true)
})

// ---------------------------------------------------------------------------
// Fotos (Storage, pasta privada "fotos"). A tela entrega o arquivo escolhido; aqui ele encolhe e
// sobe, e a tabela guarda só o caminho que volta. Falhou o envio: a tela avisa e salva o resto.
// ---------------------------------------------------------------------------

// `mensagem` troca a frase do envio que falhou (a da nota não tem "o resto você pode salvar").
export const uploadFoto = (arquivo, modulo, mensagem = mensagemDoEnvio) => executar(async () => {
  // A obra é a do toque: trocar de obra enquanto a foto encolhe não manda para a pasta da outra.
  const caminho = caminhoDaFoto(obraAtual(), modulo, crypto.randomUUID())
  let foto
  try { foto = await encolherFoto(arquivo) } catch (_) { return falha('Não foi possível ler essa foto. Tente outra.') }
  if (!authReal()) return ok({ caminho })
  const { error } = await supabase.storage.from(PASTA_DE_FOTOS).upload(caminho, foto, { contentType: 'image/jpeg', upsert: false })
  if (error) return falha(mensagem(error))
  return ok({ caminho })
})

// Põe em `destino` o endereço para mostrar a foto de `campo`: assinado (1 hora) para as do Storage,
// o próprio valor para as antigas. Sem endereço (arquivo sumiu), fica null e a tela não quebra.
async function comEndereco(linhas, campo, destino) {
  const doStorage = [...new Set(linhas.map((l) => l[campo]).filter(estaNoStorage))]
  let assinados = new Map()
  if (doStorage.length && authReal()) {
    const { data, error } = await supabase.storage.from(PASTA_DE_FOTOS).createSignedUrls(doStorage, VALIDADE_DO_ENDERECO)
    if (error) console.error('[dados] endereço das fotos não saiu', error)
    assinados = new Map((data ?? []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]))
  }
  return linhas.map((l) => ({ ...l, [destino]: estaNoStorage(l[campo]) ? assinados.get(l[campo]) ?? null : l[campo] ?? null }))
}

// Apaga do Storage os arquivos que saíram da tabela, só os desta obra e deste módulo. Se falhar,
// sobra só um arquivo solto (ocupa espaço, não aparece): não desfaz a gravação que já deu certo.
async function apagarArquivos(caminhos, obraId, modulo) {
  const doStorage = caminhos.filter((c) => caminhoEhDe(c, obraId, modulo))
  if (!doStorage.length) return
  if (!authReal()) return banco.apagarArquivos(doStorage)
  const { error } = await supabase.storage.from(PASTA_DE_FOTOS).remove(doStorage)
  if (error) console.error('[dados] arquivo de foto não apagado', error)
}

// ---------------------------------------------------------------------------
// Gestão à Vista (aba de mesmo nome; "pranchas.*" no quadro): a planta da obra atual com o avanço
// pintado por cima. A imagem mora no Storage em <obra_id>/plantas/ e NÃO passa por encolherFoto:
// chega aqui já preparada pela tela (plantaImagem.js, até 4000 px). As regras puras estão em
// plantas.js e plantaGeometria.js.
// ---------------------------------------------------------------------------

const comAutor = (linhas) => linhas.map((l) => ({ ...l, por: nomeDoPerfil(l.criado_por) }))
const plantaDaObra = (id, obraId) => um('plantas_visuais', { id, obra_id: obraId })

async function enderecoAssinado(caminho) {
  if (!authReal() || !estaNoStorage(caminho)) return null
  const { data, error } = await supabase.storage.from(PASTA_DE_FOTOS).createSignedUrl(caminho, VALIDADE_DO_ENDERECO)
  if (error) console.error('[dados] endereço da planta não saiu', error)
  return data?.signedUrl ?? null
}

// As plantas da obra (sem a camada de texto do PDF, que só o editor usa).
export const listarPlantas = () => executar(async () => {
  const plantas = await ler('plantas_visuais', { obra_id: obraAtual() })
  return ok(plantas.map(({ textos, ...p }) => ({ ...p, tem_textos: Boolean(textos?.length) }))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))))
})

// `preparada` = o que prepararPlanta (plantaImagem.js) devolveu: { blob, extensao, contentType,
// largura, altura, textos }. Sobe o arquivo e depois grava a linha; se a linha falhar, o arquivo
// é apagado (para o Gerente, que não apaga planta, sobra um arquivo solto, sem estrago).
export const subirPlanta = ({ nome, pavimento, preparada }) => executar(async () => {
  if (!posso('pranchas.criar')) return falha('Seu perfil não sobe planta.')
  const erros = validarPlanta({ nome })
  if (erros.nome) return falha(erros.nome)
  if (!preparada?.largura || !preparada?.altura) return falha('A planta não foi lida. Escolha o arquivo de novo.')
  const obraId = obraAtual()
  const id = crypto.randomUUID()
  // No banco dos testes as obras não têm id de verdade (uuid) e nada sobe.
  const caminho = authReal() ? caminhoDaPlanta(obraId, id, preparada.extensao) : `${obraId}/${MODULO_PLANTAS}/${id}.${preparada.extensao}`
  if (authReal()) {
    const { error } = await supabase.storage.from(PASTA_DE_FOTOS).upload(caminho, preparada.blob, { contentType: preparada.contentType, upsert: false })
    if (error) return falha(mensagemDoEnvioDaPlanta(error))
  }
  try {
    const linha = await inserir('plantas_visuais', {
      id, obra_id: obraId, ...camposDaPlanta({ nome, pavimento }), caminho_imagem: caminho,
      largura: preparada.largura, altura: preparada.altura, textos: preparada.textos ?? null, criado_por: usuario?.id ?? null,
    })
    return ok(linha)
  } catch (e) {
    await apagarArquivos([caminho], obraId, MODULO_PLANTAS)
    throw e
  }
})

// `conta_no_andamento`: desligado numa planta substituída por revisão (o executado da obra não soma em dobro).
export const editarPlanta = (id, { nome, pavimento, conta_no_andamento }) => executar(async () => {
  if (!posso('pranchas.editar')) return falha('Seu perfil não edita planta.')
  const erros = validarPlanta({ nome })
  if (erros.nome) return falha(erros.nome)
  const campos = camposDaPlanta({ nome, pavimento })
  if (conta_no_andamento !== undefined) campos.conta_no_andamento = Boolean(conta_no_andamento)
  const [linha] = await gravar('plantas_visuais', { id, obra_id: obraAtual() }, campos)
  return ok(linha)
})

// Quantas marcações vão junto se a planta for apagada (a tela avisa antes).
export const contarMarcacoesDaPlanta = (id) => executar(async () =>
  ok((await ler('planta_marcacoes', { planta_id: id, obra_id: obraAtual() })).length))

// Apaga a planta, as marcações dela (decisão do Israel em 16/11/2026, igual à medição) e o arquivo.
export const apagarPlanta = (id) => executar(async () => {
  if (!posso('pranchas.apagar')) return falha('Só o Engenheiro apaga planta.')
  const obraId = obraAtual()
  const planta = await plantaDaObra(id, obraId)
  if (!planta) return falha('Planta não encontrada nesta obra.')
  // No Supabase, apagar a planta já leva as marcações (on delete cascade). A segunda gravação
  // serve ao banco em memória, que não tem cascata; no Supabase não acha nada.
  await apagarDeVerdade('plantas_visuais', { id, obra_id: obraId })
  await apagar('planta_marcacoes', { planta_id: id, obra_id: obraId })
  await apagar('planta_quantitativos', { planta_id: id, obra_id: obraId })
  await apagarArquivos([planta.caminho_imagem], obraId, MODULO_PLANTAS)
  return ok(true)
})

// Tudo que o editor precisa: a planta (com endereço assinado por 1 hora), as etapas da obra, as
// marcações desta planta, com o nome de quem marcou, e o quadro de peças dela.
export const abrirPlanta = (id) => executar(async () => {
  const obraId = obraAtual()
  const planta = await plantaDaObra(id, obraId)
  if (!planta) return falha('Planta não encontrada nesta obra.')
  const [etapas, marcacoes, quantitativos, url] = await Promise.all([
    ler('planta_etapas', { obra_id: obraId }),
    ler('planta_marcacoes', { planta_id: id, obra_id: obraId }),
    ler('planta_quantitativos', { planta_id: id, obra_id: obraId }),
    enderecoAssinado(planta.caminho_imagem),
  ])
  return ok({ planta: { ...planta, url }, etapas, marcacoes: comAutor(marcacoes), quantitativos })
})

// Endereço novo da imagem (o do editor vence em 1 hora): a impressão pede um na hora.
export const enderecoDaPlanta = (id) => executar(async () => {
  const planta = await plantaDaObra(id, obraAtual())
  if (!planta) return falha('Planta não encontrada nesta obra.')
  return ok(await enderecoAssinado(planta.caminho_imagem))
})

// Etapas (iguais para todas as plantas da obra) ------------------------------------------------

export const listarEtapasDaPlanta = () => executar(async () => ok(await ler('planta_etapas', { obra_id: obraAtual() })))

// Primeira vez na obra: Escavado, Forma, Armado e Concretado (as que já existirem não repetem).
export const criarEtapasSugeridas = () => executar(async () => {
  if (!posso('pranchas.editar')) return falha('Seu perfil não configura etapas.')
  const obraId = obraAtual()
  const existentes = await ler('planta_etapas', { obra_id: obraId })
  const nomes = new Set(existentes.map((e) => e.nome))
  let ordem = proximaOrdemDeEtapa(existentes)
  const novas = ETAPAS_SUGERIDAS.filter((e) => !nomes.has(e.nome))
    .map((e) => ({ ...e, obra_id: obraId, ordem: ordem++, ativa: true, meta: null, criado_por: usuario?.id ?? null }))
  return ok(await inserirVarios('planta_etapas', novas))
})

// Cria ou muda uma etapa. Renomear muda também o nome nas marcações e no quadro de peças (a etapa é
// texto neles): primeiro eles, depois a etapa. Se cair no meio, aparecem com o nome novo como etapa
// antiga; salvar de novo completa. O item do contrato (`item_medicao`) só o Engenheiro liga: para quem
// não vê medição, o campo é ignorado.
export const salvarEtapa = (dados) => executar(async () => {
  if (!posso('pranchas.editar')) return falha('Seu perfil não configura etapas.')
  const obraId = obraAtual()
  const existentes = await ler('planta_etapas', { obra_id: obraId })
  const erros = validarEtapa(dados, existentes)
  const primeiro = Object.values(erros)[0]
  if (primeiro) return falha(primeiro)
  const campos = camposDaEtapa(dados)
  if (dados.item_medicao !== undefined && posso('medicoes.ver')) campos.item_medicao = String(dados.item_medicao ?? '').trim() || null
  // "Calcular como" (sapata por tipo): um serviço por obra; o banco também recusa (planta_etapas_um_servico).
  // Etapa em "un" não calcula (o campo some da tela): o cálculo guardado escondido travaria o serviço para as outras.
  // Etapa arquivada também solta o cálculo: arquivada, ela seguraria o serviço escondida.
  const naoCalcula = campos.unidade === 'un' || campos.ativa === false
  if (dados.calcular_como !== undefined || naoCalcula) {
    const servico = naoCalcula ? null : (dados.calcular_como || null)
    if (servico && !SERVICOS_CALCULO.includes(servico)) return falha('Escolha um cálculo da lista.')
    const outra = servico && existentes.find((e) => e.calcular_como === servico && e.id !== dados.id)
    if (outra) return falha(`Já existe uma etapa calculada como ${servico} nesta obra (${outra.nome}).`)
    campos.calcular_como = servico
  }
  if (!dados.id) {
    return ok(await inserir('planta_etapas', { ...campos, obra_id: obraId, ordem: proximaOrdemDeEtapa(existentes), criado_por: usuario?.id ?? null }))
  }
  const antes = existentes.find((e) => e.id === dados.id)
  if (!antes) return falha('Etapa não encontrada nesta obra.')
  if (antes.nome !== campos.nome) {
    await atualizar('planta_marcacoes', { obra_id: obraId, etapa: antes.nome }, { etapa: campos.nome })
    await atualizar('planta_quantitativos', { obra_id: obraId, etapa: antes.nome }, { etapa: campos.nome })
    // E o que os tipos de sapata lembram ter gravado ("peça|etapa"), com a versão subindo (gaveta aberta é avisada).
    for (const planta of await ler('plantas_visuais', { obra_id: obraId })) {
      const novo = renomearEtapaNosTipos(planta.tipos_de_peca, antes.nome, campos.nome)
      if (novo) await gravar('plantas_visuais', { id: planta.id, obra_id: obraId }, { tipos_de_peca: { ...novo, versao: versaoDosTipos(planta) + 1 } })
    }
  }
  const [linha] = await gravar('planta_etapas', { id: dados.id, obra_id: obraId }, campos)
  return ok(linha)
})

export const moverEtapa = (id, direcao) => executar(async () => {
  if (!posso('pranchas.editar')) return falha('Seu perfil não configura etapas.')
  const obraId = obraAtual()
  const troca = trocaDeOrdemEtapa(await ler('planta_etapas', { obra_id: obraId }), id, direcao)
  if (!troca) return ok(false)
  for (const t of troca) await gravar('planta_etapas', { id: t.id, obra_id: obraId }, { ordem: t.ordem })
  return ok(true)
})

// Quantas marcações usam o nome da etapa (a tela avisa antes de apagar).
export const contarMarcacoesDaEtapa = (nome) => executar(async () =>
  ok((await ler('planta_marcacoes', { obra_id: obraAtual(), etapa: nome })).length))

// Apagar a etapa não apaga marcação nenhuma: elas continuam na planta como etapa antiga.
export const apagarEtapa = (id) => executar(async () => {
  if (!posso('pranchas.editar')) return falha('Seu perfil não configura etapas.')
  await apagarDeVerdade('planta_etapas', { id, obra_id: obraAtual() })
  return ok(true)
})

// Quadro de peças (quantitativo) ---------------------------------------------------------------

// Grava células do quadro de peças de uma planta: quantidade vazia (null) apaga a célula, existente
// troca o valor, nova entra. Uma célula por vez: se cair no meio, parte fica gravada e salvar de novo
// completa (as que já entraram viram troca).
export const salvarQuantitativos = (plantaId, linhas) => executar(async () => {
  if (!posso('pranchas.editar')) return falha('Seu perfil não edita o quadro de peças.')
  const erro = conferirLinhasDoQuadro(linhas)
  if (erro) return falha(erro)
  const obraId = obraAtual()
  if (!(await plantaDaObra(plantaId, obraId))) return falha('Planta não encontrada nesta obra.')
  await gravarCelulas(obraId, plantaId, linhas)
  return ok(true)
})

async function gravarCelulas(obraId, plantaId, linhas) {
  const existentes = await ler('planta_quantitativos', { planta_id: plantaId, obra_id: obraId })
  for (const l of linhas) {
    const rotulo = limparRotulo(l.rotulo)
    const atual = existentes.find((q) => q.rotulo === rotulo && q.etapa === l.etapa)
    if (l.quantidade == null) {
      if (atual) await apagarDeVerdade('planta_quantitativos', { id: atual.id, obra_id: obraId })
    } else if (atual) {
      if (Number(atual.quantidade) !== l.quantidade) await gravar('planta_quantitativos', { id: atual.id, obra_id: obraId }, { quantidade: l.quantidade })
    } else {
      await inserir('planta_quantitativos', { obra_id: obraId, planta_id: plantaId, rotulo, etapa: l.etapa, quantidade: l.quantidade, criado_por: usuario?.id ?? null })
    }
  }
}

// Quem pode e se cada tipo está inteiro (aplicar e guardar conferem igual). Frase ou null.
function conferirTipos(tipos) {
  if (!posso('pranchas.editar')) return 'Seu perfil não edita o quadro de peças.'
  for (const tipo of tipos) {
    const erro = validarTipo(tipo, tipos)
    if (erro) return erro
  }
  return null
}

// Sapata por tipo: grava as células que o cálculo deu (`linhas`, de celulasDosTipos em sapataTipo.js) e
// SÓ DEPOIS os tipos (com `aplicadas` e `ultimo` novos). Nessa ordem, se cair no meio, os tipos guardados ainda
// são os de antes: aplicar de novo recalcula a partir deles e completa (peça que saiu e tipo apagado ainda são
// limpos). Na ordem inversa, essas limpezas se perderiam.
export const aplicarTiposDePeca = (plantaId, { tipos, kg_por_metro }, linhas, versaoLida) => executar(async () => {
  const erroTipos = conferirTipos(tipos)
  if (erroTipos) return falha(erroTipos)
  const erroLinhas = conferirLinhasDoQuadro(linhas)
  if (erroLinhas) return falha(erroLinhas)
  const obraId = obraAtual()
  const planta = await plantaDaObra(plantaId, obraId)
  if (!planta) return falha('Planta não encontrada nesta obra.')
  if (versaoMudou(planta, versaoLida)) return falha(TIPOS_MUDARAM)
  const versao = versaoDosTipos(planta) + 1
  await gravarCelulas(obraId, plantaId, linhas)
  // As células gravam uma a uma (segundos no celular): confere de novo logo antes de gravar os tipos.
  if (versaoMudou(await plantaDaObra(plantaId, obraId), versaoLida)) return falha(TIPOS_MUDARAM)
  await gravar('plantas_visuais', { id: plantaId, obra_id: obraId }, { tipos_de_peca: { tipos, kg_por_metro: kg_por_metro ?? {}, removidos: [], pendente: false, versao } })
  return ok({ versao })
})

// Duas pessoas com a gaveta de tipos aberta: cada gravação sobe `versao` (dentro de tipos_de_peca); quem grava em
// cima de uma versão que não é a que leu é recusado, senão apagaria os tipos do outro. `versaoLida` ausente = não
// confere (chamada sem tela, como nos testes antigos).
export const TIPOS_MUDARAM = 'Outra pessoa mudou os tipos desta planta enquanto você editava. Abra os tipos de novo para ver a versão dela.'
const versaoDosTipos = (planta) => Number(planta.tipos_de_peca?.versao ?? 0)
const versaoMudou = (planta, versaoLida) => versaoLida !== undefined && versaoDosTipos(planta) !== versaoLida

// "Salvar tipo" / "Apagar" / peso por metro: guarda os tipos na planta na hora, sem mexer no quadro (isso é o
// "Aplicar no quadro"). `removidos` = tipos apagados desde o último aplicar: ficam guardados para o aplicar
// limpar as células deles. `pendente` = há mudança que ainda não foi para o quadro.
export const guardarTiposDePeca = (plantaId, { tipos, kg_por_metro, removidos }, versaoLida) => executar(async () => {
  const erroTipos = conferirTipos(tipos)
  if (erroTipos) return falha(erroTipos)
  const obraId = obraAtual()
  const planta = await plantaDaObra(plantaId, obraId)
  if (!planta) return falha('Planta não encontrada nesta obra.')
  if (versaoMudou(planta, versaoLida)) return falha(TIPOS_MUDARAM)
  const versao = versaoDosTipos(planta) + 1
  await gravar('plantas_visuais', { id: plantaId, obra_id: obraId },
    { tipos_de_peca: { tipos, kg_por_metro: kg_por_metro ?? {}, removidos: removidos ?? [], pendente: true, versao } })
  return ok({ versao })
})

// Tira uma peça do quadro (apaga as células dela). As marcações da peça continuam na planta.
export const tirarPecaDoQuadro = (plantaId, rotulo) => executar(async () => {
  if (!posso('pranchas.editar')) return falha('Seu perfil não edita o quadro de peças.')
  const obraId = obraAtual()
  if (!(await plantaDaObra(plantaId, obraId))) return falha('Planta não encontrada nesta obra.')
  await apagar('planta_quantitativos', { planta_id: plantaId, obra_id: obraId, rotulo })
  return ok(true)
})

// Os itens da última medição do contrato da obra, para ligar uma etapa (só o Engenheiro). Sem medição: [].
async function itensDaUltimaMedicao(obraId) {
  const medicao = ultimaMedicaoDoContrato(await ler('medicoes', { obra_id: obraId, tipo: 'Contrato' }))
  if (!medicao) return { medicao: null, itens: [] }
  const itens = (await ler('medicao_itens', { obra_id: obraId, medicao_id: medicao.id })).sort((a, b) => a.linha_planilha - b.linha_planilha)
  return { medicao, itens }
}

export const listarItensDoContrato = () => executar(async () => {
  if (!posso('medicoes.ver')) return falha('Só o Engenheiro liga etapa a item do contrato.')
  const { itens } = await itensDaUltimaMedicao(obraAtual())
  return ok(itens.filter((i) => i.unidade).map((i) => ({ item: i.item, descricao: i.descricao, unidade: i.unidade })))
})

// O andamento da obra contra a medição do contrato (só o Engenheiro: a medição é só dele).
export const obterAndamentoDaObra = () => executar(async () => {
  if (!posso('medicoes.ver')) return falha('Só o Engenheiro vê o andamento contra a medição.')
  const obraId = obraAtual()
  const [etapas, plantas, marcacoes, quantitativos, { medicao, itens }] = await Promise.all([
    ler('planta_etapas', { obra_id: obraId }), ler('plantas_visuais', { obra_id: obraId }),
    ler('planta_marcacoes', { obra_id: obraId }), ler('planta_quantitativos', { obra_id: obraId }), itensDaUltimaMedicao(obraId),
  ])
  return ok({
    medicao: medicao ? { numero: medicao.numero, data_medicao: medicao.data_medicao } : null,
    linhas: andamentoDaObra({ etapas, plantas, marcacoes, quantitativos, itens }),
  })
})

// A peça tem valor desta etapa no quadro da planta? (Aí a marcação em etapa medida dispensa quantidade.)
const temNoQuadro = (obraId, plantaId, rotulo, etapa) =>
  (rotulo ? existe('planta_quantitativos', { obra_id: obraId, planta_id: plantaId, rotulo, etapa }) : Promise.resolve(false))

// Quantidade de etapa medida: digitada, ou do quadro de peças; senão, frase.
async function conferirQuantidade(obraId, plantaId, campos) {
  if (campos.quantidade != null) return null
  const etapa = await um('planta_etapas', { obra_id: obraId, nome: campos.etapa })
  if (!etapa || etapa.unidade === 'un') return null
  return validarMarcacao(campos, etapa, await temNoQuadro(obraId, plantaId, campos.rotulo, campos.etapa))
}

// Marcações -----------------------------------------------------------------------------------

const CAMPOS_DA_MARCACAO = ['tipo', 'pontos', 'etapa', 'cor', 'data', 'rotulo', 'quantidade', 'rotacao', 'espessura', 'lote', 'nota', 'lote_cor', 'substitui']
const soCamposDaMarcacao = (campos) => Object.fromEntries(CAMPOS_DA_MARCACAO.filter((c) => campos[c] !== undefined).map((c) => [c, campos[c]]))

// Grava um desenho novo na planta. `campos` já vem em pixels da imagem (plantaGeometria.js).
export const criarMarcacao = (plantaId, dadosDaTela) => executar(async () => {
  if (!posso('pranchas.pintar')) return falha('Seu perfil não marca na planta.')
  const obraId = obraAtual()
  // O nome da peça passa pela mesma regra em qualquer caminho (maiúsculas), não só na tela.
  const campos = dadosDaTela.rotulo === undefined ? dadosDaTela : { ...dadosDaTela, rotulo: limparRotulo(dadosDaTela.rotulo) }
  const erro = conferirMarcacao(campos)
  if (erro) return falha(erro)
  if (!(await plantaDaObra(plantaId, obraId))) return falha('Planta não encontrada nesta obra.')
  const semQuantidade = await conferirQuantidade(obraId, plantaId, campos)
  if (semQuantidade) return falha(semQuantidade)
  const linha = await inserir('planta_marcacoes', {
    ...soCamposDaMarcacao({ ...campos, substitui: null }), obra_id: obraId, planta_id: plantaId, criado_por: usuario?.id ?? null,
  })
  return ok(comAutor([linha])[0])
})

// Avança a peça de etapa: nasce uma marcação nova que aponta a anterior (o histórico fica).
// `extras` = extrasDaMarcacao(...) (plantas.js): etapa, cor, data, quantidade, lote, nota.
export const avancarMarcacao = (id, extras) => executar(async () => {
  if (!posso('pranchas.pintar')) return falha('Seu perfil não marca na planta.')
  const obraId = obraAtual()
  const anterior = await um('planta_marcacoes', { id, obra_id: obraId })
  if (!anterior) return falha('Marcação não encontrada nesta obra.')
  if (await existe('planta_marcacoes', { substitui: id, obra_id: obraId })) {
    return falha('Esta peça já avançou de etapa (talvez em outro aparelho). Recarregue a planta.')
  }
  const { erro, campos } = avancoDe(anterior, extras)
  if (erro) return falha(erro)
  const problema = conferirMarcacao(campos) ?? await conferirQuantidade(obraId, anterior.planta_id, campos)
  if (problema) return falha(problema)
  // A planta é a da anterior (a mesma peça), nunca a que vier nos campos.
  const linha = await inserir('planta_marcacoes', {
    ...soCamposDaMarcacao(campos), obra_id: obraId, planta_id: anterior.planta_id, criado_por: usuario?.id ?? null,
  })
  return ok(comAutor([linha])[0])
})

// Rótulo, quantidade, placa e nota de uma marcação já feita. Peça que guarda quantidade (etapa
// medida, ou que já tinha número) não fica sem ela: senão passaria a contar como 1.
export const editarMarcacao = (id, { rotulo, quantidade, lote, nota, lote_cor }) => executar(async () => {
  if (!posso('pranchas.editar')) return falha('Seu perfil não edita marcação.')
  const obraId = obraAtual()
  const atual = await um('planta_marcacoes', { id, obra_id: obraId })
  if (!atual) return falha('Marcação não encontrada nesta obra.')
  const campos = {}
  if (rotulo !== undefined) campos.rotulo = limparRotulo(rotulo)
  if (quantidade !== undefined) {
    const etapa = await um('planta_etapas', { obra_id: obraId, nome: atual.etapa })
    // Peça com valor no quadro de peças pode ficar sem quantidade digitada: o valor vem do quadro.
    const rotuloFinal = campos.rotulo !== undefined ? campos.rotulo : atual.rotulo
    if (quantidade === null && pedeQuantidade(etapa, atual) && !(await temNoQuadro(obraId, atual.planta_id, rotuloFinal, atual.etapa))) {
      return falha('Esta peça é medida: preencha a quantidade.')
    }
    campos.quantidade = quantidade
  }
  if (lote !== undefined) campos.lote = normalizarLote(lote)
  if (nota !== undefined) campos.nota = normalizarLote(nota)
  if (lote_cor !== undefined) campos.lote_cor = lote_cor
  const [linha] = await gravar('planta_marcacoes', { id, obra_id: obraId }, campos)
  return ok(comAutor([linha])[0])
})

// Apagar (🧽) a marcação: se ela era o avanço de outra, a anterior volta a aparecer na planta.
// Se for um passo do meio (A ← B ← C, com a etapa de C escondida no 👁), C passa a apontar A antes
// de B sair: a vida da peça não se parte em duas. São duas gravações: se cair no meio, C já aponta
// A e B continua lá; apagar B de novo completa. (O "não achei" do primeiro passo é esperado: quase
// sempre ninguém aponta a marcação apagada.)
export const apagarMarcacao = (id) => executar(async () => {
  if (!posso('pranchas.pintar')) return falha('Seu perfil não apaga marcação.')
  const obraId = obraAtual()
  const alvo = await um('planta_marcacoes', { id, obra_id: obraId })
  if (!alvo) return falha('Marcação não encontrada nesta obra.')
  await atualizar('planta_marcacoes', { substitui: id, obra_id: obraId }, { substitui: alvo.substitui ?? null })
  await apagarDeVerdade('planta_marcacoes', { id, obra_id: obraId })
  return ok(true)
})

// O que quem está logado pode fazer (src/lib/permissoes.js). As telas perguntam aqui.
export const posso = (acao, dono = null) => pode(acao, usuario, dono)
export const possoAbrir = (tela) => podeAbrir(tela, usuario)
export const textosDasObras = () => textosDeObras(usuario)

// ---------------------------------------------------------------------------
// Usuários (só o admin): tudo passa pela função admin-usuarios, que confere no servidor quem pede.
// ---------------------------------------------------------------------------

const admin = (acao, dados = {}) => banco.admin(acao, dados, usuario)

export const listarUsuarios = () => executar(async () => {
  const { usuarios } = await admin('listar')
  if (authReal()) perfis = usuarios
  return ok(ordenarUsuarios(usuarios))
})

// Devolve { id, senha }: a senha provisória só existe nesta resposta.
export const criarUsuario = (dados) => executar(async () => ok(await admin('criar', dados)))
export const redefinirSenha = (id) => executar(async () => ok(await admin('redefinir_senha', { id })))
export const mudarPerfil = (id, role) => executar(async () => ok(await admin('perfil', { id, role })))
export const mudarObras = (id, obras) => executar(async () => ok(await admin('obras', { id, obras })))
export const bloquearUsuario = (id) => executar(async () => ok(await admin('bloquear', { id })))
export const desbloquearUsuario = (id) => executar(async () => ok(await admin('desbloquear', { id })))
export const excluirUsuario = (id, confirmacao) => executar(async () => ok(await admin('excluir', { id, confirmacao })))
