// Dados de exemplo SÓ PARA OS TESTES (saíram do app em 03/11/2026: o app usa só o banco).
// Mesmos nomes de tabela e coluna do banco; o supabase-seed.sql planta os mesmos exemplos.
//
// DUAS obras, de propósito e bem diferentes (o-segundo): a Serra tem RDO de hoje
// em andamento, 8 funcionários e equipamentos; a UBS não tem RDO de hoje, tem
// outra equipe e NENHUM equipamento. Se aparecer equipamento na UBS, vazou dado.
// Nos materiais, a UBS tem só 2 pedidos (aço e bloco); a Serra, 10. No estoque, a Serra tem
// 2 insumos críticos; a UBS, só o cimento e nenhum crítico.
// No planejamento, a Serra tem a EAP inteira (5 grupos, uma arquivada); a UBS, só a fundação.
// Nas medições, a UBS tem 3 do contrato e 1 de empreiteiro; a Serra, nenhuma do contrato e 7 de empreiteiro.
//
// As datas são relativas a hoje, para o exemplo continuar fazendo sentido amanhã.
// O supabase-seed.sql foi gerado a partir daqui (01/11/2026): os ids viram uuid fixos.
import { hojeISO, somarDias } from '../../src/lib/datas.js'
import { segundaDaSemana } from '../../src/lib/planejamento.js'

// As pessoas de exemplo já têm id no formato do banco (uuid): é o que vai em
// criado_por / fechado_por / enviada_por. O login de verdade chega no passo 10.
export const P = {
  israel: '00000000-0000-4000-8000-00000000a001',
  ricardo: '00000000-0000-4000-8000-00000000a002',
  fulano: '00000000-0000-4000-8000-00000000f001',
  helena: '00000000-0000-4000-8000-00000000c001',
}

export function criarMock(hoje = hojeISO()) {
  const d = (n) => somarDias(hoje, n)

  const profiles = [
    { id: P.israel, nome: 'Eng. Israel', email: 'eng@novaobra.test', role: 'admin_master', status: 'ativo' },
    { id: P.ricardo, nome: 'Eng. Ricardo', email: 'ricardo@novaobra.test', role: 'admin_master', status: 'ativo' },
    { id: P.fulano, nome: 'Fulano Silva', email: 'fulano@novaobra.test', role: null, status: 'pendente' },
    { id: P.helena, nome: 'Dra. Helena Duarte', email: 'helena@novaobra.test', role: 'cliente', status: 'ativo' },
  ]

  const obras = [
    {
      id: 'obra-serra', nome: 'Casa Alto da Serra 4', codigo: 'SERRA4', tipo: 'Alto padrão',
      endereco: 'Rua das Acácias, 410 — Alto da Serra', cidade: 'Natal',
      cliente: 'Dra. Helena Duarte', numero_contrato: null,
      data_inicio: d(-150), data_meta_entrega: d(120), situacao: 'Em andamento',
      // Calendário do Planejamento: segunda a sexta, com os feriados nacionais do fim do ano.
      dias_trabalho: [1, 2, 3, 4, 5], feriados: ['2026-11-20', '2026-12-25'],
    },
    {
      id: 'obra-ubs', nome: 'UBS Nova Esperança', codigo: 'UBS-NE', tipo: 'Licitação',
      endereco: 'Av. Tenente Medeiros, s/n — Nova Esperança', cidade: 'Parnamirim',
      cliente: 'Prefeitura de Parnamirim', numero_contrato: 'CT 042/2026',
      data_inicio: d(-75), data_meta_entrega: d(210), situacao: 'Em andamento',
      // A licitação trabalha também no sábado.
      dias_trabalho: [1, 2, 3, 4, 5, 6], feriados: [],
    },
  ]

  const membros = [
    { id: 'm1', obra_id: 'obra-serra', profile_id: P.helena },
  ]

  const f = (id, nome, funcao, obra_id) => ({ id, nome, funcao, obra_id, ativo: true })
  const funcionarios = [
    f('f-joao', 'João', 'Pedreiro', 'obra-serra'),
    f('f-marcos', 'Marcos', 'Pedreiro', 'obra-serra'),
    f('f-tiago', 'Tiago', 'Servente', 'obra-serra'),
    f('f-paulo', 'Paulo', 'Servente', 'obra-serra'),
    f('f-rafael', 'Rafael', 'Carpinteiro', 'obra-serra'),
    f('f-luis', 'Luís', 'Armador', 'obra-serra'),
    f('f-edson', 'Edson', 'Encanador', 'obra-serra'),
    f('f-bruno', 'Bruno', 'Eletricista', 'obra-serra'),
    f('f-severino', 'Severino', 'Mestre', 'obra-ubs'),
    f('f-francisco', 'Francisco', 'Pedreiro', 'obra-ubs'),
    f('f-antonio', 'Antônio', 'Servente', 'obra-ubs'),
    f('f-damiao', 'Damião', 'Armador', 'obra-ubs'),
    f('f-cicero', 'Cícero', 'Carpinteiro', 'obra-ubs'),
    f('f-geraldo', 'Geraldo', 'Pintor', null),
  ]

  const equipamentos = [
    { id: 'e-betoneira', nome: 'Betoneira 400 L', codigo: 'BT-01', situacao: 'Na obra', obra_id: 'obra-serra', situacao_desde: d(-30) },
    { id: 'e-andaime', nome: 'Andaime tubular 12 m', codigo: 'AD-03', situacao: 'Na obra', obra_id: 'obra-serra', situacao_desde: d(-12) },
    { id: 'e-fachadeiro', nome: 'Andaime fachadeiro 30 m', codigo: 'AF-30', situacao: 'No depósito', obra_id: null, situacao_desde: d(-11) },
    { id: 'e-vibrador', nome: 'Vibrador de imersão', codigo: 'VB-02', situacao: 'No conserto', obra_id: null, situacao_desde: d(-19), oficina: 'Oficina Tec Máquinas', previsao_retorno: d(-6), defeito: 'Motor queimado' },
  ]

  const fr = (id, obra_id, nome, etapa, executor, empreiteiro, situacao, extra = {}) =>
    ({ id, obra_id, nome, etapa, executor, empreiteiro, situacao, parada_desde: null, motivo_parada: null, data_inicio: null, data_conclusao: null, ...extra })
  const frentes_servico = [
    fr('fs-sapatas', 'obra-serra', 'Fundação — sapatas', 'Estrutura / Concretagem', 'Equipe própria', null, 'Concluída', { data_inicio: d(-140), data_conclusao: d(-26) }),
    fr('fs-reboco', 'obra-serra', 'Reboco fachada norte', 'Reboco de fachada', 'Terceirizado', 'Reboco Forte', 'Parada', { parada_desde: d(-6), motivo_parada: 'Falta de material', data_inicio: d(-20) }),
    fr('fs-revest', 'obra-serra', 'Revestimento banheiros', 'Revestimento cerâmico', 'Terceirizado', 'Cerâmica Silva', 'Em execução', { data_inicio: d(-8) }),
    fr('fs-hidro', 'obra-serra', 'Tubulação água fria e esgoto', 'Instalações hidrossanitárias', 'Equipe própria', null, 'Em execução', { data_inicio: d(-15) }),
    fr('fs-imper', 'obra-serra', 'Impermeabilização laje cobertura', 'Impermeabilização', 'Terceirizado', 'Imperme RN', 'Parada', { parada_desde: d(-2), motivo_parada: 'Chuva', data_inicio: d(-5) }),
    fr('fs-pintura', 'obra-serra', 'Pintura interna', 'Pintura', 'Equipe própria', null, 'Não iniciada'),
    fr('fs-ubs-sapatas', 'obra-ubs', 'Fundação — sapatas', 'Fundação', 'Equipe própria', null, 'Em execução', { data_inicio: d(-40) }),
    fr('fs-ubs-alv', 'obra-ubs', 'Alvenaria térreo — bloco A', 'Alvenaria', 'Equipe própria', null, 'Parada', { parada_desde: d(-4), motivo_parada: 'Falta de mão de obra', data_inicio: d(-18) }),
    fr('fs-ubs-agua', 'obra-ubs', 'Tubulação água fria', 'Instalações hidrossanitárias', 'Terceirizado', 'Hidro Natal', 'Parada', { parada_desde: d(-9), motivo_parada: 'Aguardando projeto', data_inicio: d(-12) }),
  ]

  const agora = new Date()
  const ontemFechado = new Date(agora.getTime() - 86400000)
  ontemFechado.setHours(17, 42, 0, 0)
  const rdo = (id, obra_id, data, status, extra = {}) => ({
    id, obra_id, data, clima_manha: 'Bom', clima_tarde: 'Bom', praticavel_manha: true, praticavel_tarde: true,
    observacoes: '', status, criado_por: P.israel, fechado_por: null, fechado_em: null, ...extra,
  })
  const rdos = [
    rdo('rdo-serra-ontem', 'obra-serra', d(-1), 'Fechado', { fechado_por: P.ricardo, fechado_em: ontemFechado.toISOString() }),
    rdo('rdo-serra-hoje', 'obra-serra', hoje, 'Em andamento', { clima_tarde: 'Nublado' }),
    // UBS: o de ontem ficou aberto (aviso "RDO de ontem não fechado") e o de hoje não existe.
    rdo('rdo-ubs-ontem', 'obra-ubs', d(-1), 'Em andamento', { criado_por: P.ricardo }),
  ]

  const ef = (id, funcionario_id, situacao, obra_destino_id = null) =>
    ({ id, rdo_id: 'rdo-serra-hoje', obra_id: 'obra-serra', data: hoje, funcionario_id, situacao, obra_destino_id })
  const rdo_efetivo = [
    ef('ef1', 'f-joao', 'Presente'),
    ef('ef2', 'f-marcos', 'Presente'),
    ef('ef3', 'f-tiago', 'Presente'),
    ef('ef4', 'f-paulo', 'Falta'),
    ef('ef5', 'f-rafael', 'Presente'),
    ef('ef6', 'f-luis', 'Presente'),
    // Edson foi para a UBS só hoje. O RDO da UBS ainda não existe:
    // quando abrir, ele aparece lá como "Veio de outra obra".
    ef('ef7', 'f-edson', 'Deslocado', 'obra-ubs'),
    ef('ef8', 'f-bruno', 'Presente'),
  ]

  const rdo_equipamentos = [
    { id: 're1', rdo_id: 'rdo-serra-hoje', obra_id: 'obra-serra', equipamento_id: 'e-betoneira', situacao: 'Operando', observacao: '' },
    { id: 're2', rdo_id: 'rdo-serra-hoje', obra_id: 'obra-serra', equipamento_id: 'e-andaime', situacao: 'Parado', observacao: 'Aguardando a fachada' },
  ]

  const rdo_frentes = [
    { id: 'rf1', rdo_id: 'rdo-serra-hoje', obra_id: 'obra-serra', frente_id: 'fs-revest', situacao: 'Em execução', motivo_parada: null, descricao: 'Assentamento do porcelanato do banheiro social' },
  ]
  const rdo_frente_equipe = [
    { id: 'rq1', rdo_frente_id: 'rf1', obra_id: 'obra-serra', funcionario_id: 'f-joao' },
    { id: 'rq2', rdo_frente_id: 'rf1', obra_id: 'obra-serra', funcionario_id: 'f-marcos' },
    { id: 'rq3', rdo_frente_id: 'rf1', obra_id: 'obra-serra', funcionario_id: 'f-tiago' },
  ]

  // ---- Dias passados, para a aba Diários ----
  // Serra: 4 dias fechados (o de ontem e mais 3). UBS: só o de ontem, aberto.
  // Coerentes com as frentes de hoje: reboco parado desde d(-6), impermeabilização desde d(-2).
  const fotos = []
  const as = (iso, h, min) => { const [a, m, dia] = iso.split('-').map(Number); return new Date(a, m - 1, dia, h, min).toISOString() }
  rdos.push(
    rdo('rdo-serra-4', 'obra-serra', d(-4), 'Fechado', { fechado_por: P.israel, fechado_em: as(d(-4), 17, 15) }),
    rdo('rdo-serra-3', 'obra-serra', d(-3), 'Fechado', {
      clima_tarde: 'Nublado', observacoes: 'Caminhão de areia chegou às 10h, descarregado no fundo do lote.',
      fechado_por: P.ricardo, fechado_em: as(d(-3), 17, 50),
    }),
    rdo('rdo-serra-2', 'obra-serra', d(-2), 'Fechado', {
      clima_manha: 'Nublado', clima_tarde: 'Chuva forte', praticavel_tarde: false,
      observacoes: 'Chuva forte às 14h. Equipe recolhida e impermeabilização suspensa.',
      fechado_por: P.israel, fechado_em: as(d(-2), 16, 40),
    }),
  )
  const ontemSerra = rdos.find((r) => r.id === 'rdo-serra-ontem')
  Object.assign(ontemSerra, { clima_manha: 'Chuva leve', clima_tarde: 'Nublado', observacoes: 'Laje da cobertura ainda molhada; impermeabilização segue parada.' })

  const efetivoDoDia = (rdoId, obraId, data, ids, excecoes = {}) => ids.forEach((fid) =>
    rdo_efetivo.push({ id: `ef-${rdoId}-${fid}`, rdo_id: rdoId, obra_id: obraId, data, funcionario_id: fid, situacao: excecoes[fid] ?? 'Presente', obra_destino_id: null }))
  const daSerra = ['f-joao', 'f-marcos', 'f-tiago', 'f-paulo', 'f-rafael', 'f-luis', 'f-edson', 'f-bruno']
  efetivoDoDia('rdo-serra-4', 'obra-serra', d(-4), daSerra, { 'f-paulo': 'Falta' })
  efetivoDoDia('rdo-serra-3', 'obra-serra', d(-3), daSerra, { 'f-bruno': 'Atestado' })
  efetivoDoDia('rdo-serra-2', 'obra-serra', d(-2), daSerra, { 'f-tiago': 'Falta' })
  efetivoDoDia('rdo-serra-ontem', 'obra-serra', d(-1), daSerra)
  efetivoDoDia('rdo-ubs-ontem', 'obra-ubs', d(-1), ['f-severino', 'f-francisco', 'f-antonio', 'f-damiao', 'f-cicero'], { 'f-cicero': 'Falta' })

  const equipDoDia = (rdoId, extra = {}) => ['e-betoneira', 'e-andaime'].forEach((eid) =>
    rdo_equipamentos.push({ id: `re-${rdoId}-${eid}`, rdo_id: rdoId, obra_id: 'obra-serra', equipamento_id: eid, situacao: 'Operando', observacao: '', ...extra[eid] }))
  equipDoDia('rdo-serra-4')
  equipDoDia('rdo-serra-3', { 'e-betoneira': { situacao: 'Parado', observacao: 'Sem areia até as 10h' } })
  equipDoDia('rdo-serra-2', { 'e-andaime': { situacao: 'Parado', observacao: 'Chuva' } })
  equipDoDia('rdo-serra-ontem', { 'e-andaime': { situacao: 'Parado', observacao: 'Aguardando a fachada' } })

  // Foto de exemplo: um desenho, nunca foto real de obra.
  const fotoExemplo = (cor) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="${cor}"/>` +
    '<path d="M0 300 130 150l90 80 70-60 110 100v30z" fill="rgba(0,0,0,.28)"/><circle cx="320" cy="70" r="28" fill="rgba(255,255,255,.35)"/>' +
    '<text x="20" y="44" font-family="sans-serif" font-size="22" font-weight="700" fill="#fff">FOTO DE EXEMPLO</text></svg>')
  const frenteDoDia = (rdoId, obraId, frenteId, situacao, descricao, equipe = [], legendas = [], motivo = null) => {
    const id = `rf-${rdoId}-${frenteId}`
    rdo_frentes.push({ id, rdo_id: rdoId, obra_id: obraId, frente_id: frenteId, situacao, motivo_parada: motivo, descricao })
    equipe.forEach((fid) => rdo_frente_equipe.push({ id: `rq-${id}-${fid}`, rdo_frente_id: id, obra_id: obraId, funcionario_id: fid }))
    legendas.forEach(([legenda, cor], i) => fotos.push({
      id: `ft-${id}-${i}`, obra_id: obraId, rdo_id: rdoId, rdo_frente_id: id, caminho: fotoExemplo(cor), legenda, visivel_cliente: true, enviada_por: P.israel,
    }))
  }
  frenteDoDia('rdo-serra-4', 'obra-serra', 'fs-revest', 'Em execução', 'Assentamento do piso do banheiro da suíte', ['f-joao', 'f-marcos', 'f-tiago'], [['Piso da suíte', '#3D6B78'], ['Recortes do ralo', '#56707A']])
  frenteDoDia('rdo-serra-4', 'obra-serra', 'fs-hidro', 'Em execução', 'Ramal de esgoto da cozinha', ['f-edson'], [['Ramal da cozinha', '#5B6E4A']])
  frenteDoDia('rdo-serra-4', 'obra-serra', 'fs-imper', 'Em execução', 'Primeira demão da manta líquida', ['f-rafael', 'f-luis'])
  frenteDoDia('rdo-serra-4', 'obra-serra', 'fs-reboco', 'Parada', 'Aguardando entrega de argamassa', [], [], 'Falta de material')
  frenteDoDia('rdo-serra-3', 'obra-serra', 'fs-revest', 'Em execução', 'Parede do box da suíte', ['f-joao', 'f-marcos', 'f-tiago'], [['Box da suíte', '#3D6B78']])
  frenteDoDia('rdo-serra-3', 'obra-serra', 'fs-imper', 'Em execução', 'Segunda demão e reforço nos ralos', ['f-rafael', 'f-luis'], [['Ralos da laje', '#6B5B4A'], ['Laje — vista geral', '#4A5A63']])
  frenteDoDia('rdo-serra-3', 'obra-serra', 'fs-reboco', 'Parada', 'Argamassa prometida para a semana que vem', [], [], 'Falta de material')
  frenteDoDia('rdo-serra-2', 'obra-serra', 'fs-revest', 'Em execução', 'Rejunte do banheiro da suíte', ['f-joao', 'f-marcos'], [['Rejunte', '#3D6B78']])
  frenteDoDia('rdo-serra-2', 'obra-serra', 'fs-imper', 'Parada', 'Chuva forte a partir das 14h', [], [['Laje molhada', '#4A5A63']], 'Chuva')
  frenteDoDia('rdo-serra-2', 'obra-serra', 'fs-reboco', 'Parada', '', [], [], 'Falta de material')
  frenteDoDia('rdo-serra-ontem', 'obra-serra', 'fs-revest', 'Em execução', 'Início do banheiro social', ['f-joao', 'f-marcos', 'f-tiago'], [['Banheiro social', '#3D6B78']])
  frenteDoDia('rdo-serra-ontem', 'obra-serra', 'fs-hidro', 'Em execução', 'Teste de estanqueidade da água fria', ['f-edson', 'f-paulo'])
  frenteDoDia('rdo-serra-ontem', 'obra-serra', 'fs-imper', 'Parada', 'Laje ainda molhada', [], [], 'Chuva')
  frenteDoDia('rdo-serra-ontem', 'obra-serra', 'fs-reboco', 'Parada', '', [], [], 'Falta de material')
  frenteDoDia('rdo-ubs-ontem', 'obra-ubs', 'fs-ubs-sapatas', 'Em execução', 'Armação das sapatas S7 a S10', ['f-damiao', 'f-francisco'], [['Sapatas S7 a S10', '#6B5B4A']])

  // ---- Materiais: catálogo (igual para todas as obras) e o quadro de pedidos ----
  // Serra: 10 pedidos em todas as colunas, 2 críticos, 1 atrasado, 2 entregues e 1 recebido com problema.
  // UBS: só 2, de outros materiais. Pedido da Serra na UBS é vazamento.
  const mat = (id, nome, unidade, categoria) => ({ id, nome, unidade, categoria, ativo: true })
  const materiais = [
    mat('mat-cimento', 'Cimento CP-II 50 kg', 'saco', 'Material grosso'),
    mat('mat-argamassa', 'Argamassa de reboco', 'saco', 'Material grosso'),
    mat('mat-areia', 'Areia média', 'm³', 'Material grosso'),
    mat('mat-brita', 'Brita 1', 'm³', 'Material grosso'),
    mat('mat-aco', 'Aço CA-50 10 mm', 'barra', 'Material grosso'),
    mat('mat-bloco', 'Bloco cerâmico 9×19×19', 'un', 'Material grosso'),
    mat('mat-porcelanato', 'Porcelanato 60×60', 'm²', 'Acabamento'),
    mat('mat-rejunte', 'Rejunte flexível', 'kg', 'Acabamento'),
    mat('mat-massa', 'Massa corrida', 'lata', 'Acabamento'),
    mat('mat-tinta', 'Tinta acrílica fosca 18 L', 'lata', 'Acabamento'),
    mat('mat-manta', 'Manta líquida', 'balde', 'Acabamento'),
    mat('mat-tubo', 'Tubo PVC esgoto 100 mm', 'barra', 'Instalações'),
    mat('mat-fio', 'Cabo flexível 2,5 mm²', 'rolo', 'Instalações'),
  ]
  const hist = (...passos) => passos.map(([status, dia]) => ({ status, data: d(dia) }))
  const ped = (id, obra_id, material_id, quantidade, frente, prioridade, status, historico, extra = {}) => ({
    id, obra_id, material_id, quantidade, frente, prioridade, status, fornecedor: null, previsao_entrega: null,
    qtd_bate_nf: null, qtd_recebida: null, estado_ok: null, avarias: null, foto_nf: null, historico, criado_por: P.israel, ...extra,
  })
  const recebido = (fornecedor, previsao, qtd_recebida, qtd_bate_nf = true, estado_ok = true, avarias = null) =>
    ({ fornecedor, previsao_entrega: d(previsao), qtd_recebida, qtd_bate_nf, estado_ok, avarias })
  const pedidos_material = [
    ped('ped-tubo', 'obra-serra', 'mat-tubo', 12, 'Tubulação água fria e esgoto', 'Normal', 'Solicitar', hist(['Solicitar', -1])),
    ped('ped-massa', 'obra-serra', 'mat-massa', 10, 'Pintura interna', 'Normal', 'Solicitar', hist(['Solicitar', -5])),
    ped('ped-manta', 'obra-serra', 'mat-manta', 4, 'Impermeabilização laje cobertura', 'Crítico', 'Em cotação',
      hist(['Solicitar', -3], ['Em cotação', -2])),
    ped('ped-fio', 'obra-serra', 'mat-fio', 5, 'Elétrica — circuitos da suíte', 'Normal', 'Em cotação',
      hist(['Solicitar', -9], ['Em cotação', -6])),
    // O atrasado: previsão vencida há 3 dias e ainda em Comprado. É por ele que o reboco está parado.
    ped('ped-argamassa', 'obra-serra', 'mat-argamassa', 120, 'Reboco fachada norte', 'Crítico', 'Comprado',
      hist(['Solicitar', -14], ['Em cotação', -12], ['Comprado', -10]), { fornecedor: 'Depósito Boa Vista', previsao_entrega: d(-3) }),
    ped('ped-areia', 'obra-serra', 'mat-areia', 6, 'Reboco fachada norte', 'Normal', 'Comprado',
      hist(['Solicitar', -6], ['Em cotação', -5], ['Comprado', -2]), { fornecedor: 'Areal Rio Novo', previsao_entrega: d(3) }),
    ped('ped-porcelanato', 'obra-serra', 'mat-porcelanato', 45, 'Revestimento banheiros', 'Normal', 'No almoxarifado',
      hist(['Solicitar', -20], ['Em cotação', -18], ['Comprado', -15], ['No almoxarifado', -9]), recebido('Revestir Acabamentos', -9, 45)),
    ped('ped-brita', 'obra-serra', 'mat-brita', 4, 'Fundação — sapatas', 'Normal', 'No almoxarifado',
      hist(['Solicitar', -8], ['Em cotação', -7], ['Comprado', -5], ['No almoxarifado', -2]),
      recebido('Areal Rio Novo', -2, 3.5, false, true, 'Vieram 3,5 m³; a nota diz 4 m³.')),
    ped('ped-rejunte', 'obra-serra', 'mat-rejunte', 20, 'Revestimento banheiros', 'Normal', 'Entregue',
      hist(['Solicitar', -16], ['Em cotação', -15], ['Comprado', -13], ['No almoxarifado', -11], ['Entregue', -4]), recebido('Revestir Acabamentos', -11, 20)),
    ped('ped-tinta', 'obra-serra', 'mat-tinta', 6, 'Pintura interna', 'Normal', 'Entregue',
      hist(['Solicitar', -12], ['Em cotação', -11], ['Comprado', -9], ['No almoxarifado', -6], ['Entregue', -3]), recebido('Tintas Boa Cor', -6, 6)),
    ped('ped-ubs-aco', 'obra-ubs', 'mat-aco', 80, 'Fundação — sapatas', 'Normal', 'Comprado',
      hist(['Solicitar', -7], ['Em cotação', -6], ['Comprado', -4]), { fornecedor: 'Ferro Forte Distribuidora', previsao_entrega: d(5) }),
    ped('ped-ubs-bloco', 'obra-ubs', 'mat-bloco', 2000, 'Alvenaria térreo — bloco A', 'Normal', 'Solicitar', hist(['Solicitar', -2])),
  ]

  // ---- Estoque: insumos de cada obra e as movimentações (o saldo é a soma delas) ----
  // Serra: as entradas e saídas dos pedidos recebidos e entregues, mais duas baixas manuais.
  //   Brita (1,5 de mínimo 2) e Rejunte (0 de mínimo 5) ficam CRÍTICOS; a Tinta não tem mínimo.
  // UBS: só o cimento, com saldo inicial lançado à mão, sem nenhum crítico.
  const ins = (id, obra_id, material_id, saldo_minimo) => ({ id, obra_id, material_id, saldo_minimo })
  const insumos = [
    ins('ins-porcelanato', 'obra-serra', 'mat-porcelanato', 10),
    ins('ins-brita', 'obra-serra', 'mat-brita', 2),
    ins('ins-rejunte', 'obra-serra', 'mat-rejunte', 5),
    ins('ins-tinta', 'obra-serra', 'mat-tinta', 0),
    ins('ins-ubs-cimento', 'obra-ubs', 'mat-cimento', 20),
  ]
  const mv = (id, obra_id, insumo_id, tipo, quantidade, dia, frente, origem, pedido_id = null) =>
    ({ id, obra_id, insumo_id, tipo, quantidade, data: d(dia), frente, origem, pedido_id })
  const movimentos_estoque = [
    mv('mv-porcelanato-e', 'obra-serra', 'ins-porcelanato', 'Entrada', 45, -9, 'Revestimento banheiros', 'Pedido', 'ped-porcelanato'),
    mv('mv-porcelanato-s', 'obra-serra', 'ins-porcelanato', 'Saída', 30, -4, 'Revestimento banheiros', 'Manual'),
    mv('mv-brita-e', 'obra-serra', 'ins-brita', 'Entrada', 3.5, -2, 'Fundação — sapatas', 'Pedido', 'ped-brita'),
    mv('mv-brita-s', 'obra-serra', 'ins-brita', 'Saída', 2, -1, 'Fundação — sapatas', 'Manual'),
    mv('mv-rejunte-e', 'obra-serra', 'ins-rejunte', 'Entrada', 20, -11, 'Revestimento banheiros', 'Pedido', 'ped-rejunte'),
    mv('mv-rejunte-s', 'obra-serra', 'ins-rejunte', 'Saída', 20, -4, 'Revestimento banheiros', 'Pedido', 'ped-rejunte'),
    mv('mv-tinta-e', 'obra-serra', 'ins-tinta', 'Entrada', 6, -6, 'Pintura interna', 'Pedido', 'ped-tinta'),
    mv('mv-tinta-s', 'obra-serra', 'ins-tinta', 'Saída', 6, -3, 'Pintura interna', 'Pedido', 'ped-tinta'),
    mv('mv-ubs-cimento-e', 'obra-ubs', 'ins-ubs-cimento', 'Entrada', 40, -20, 'Saldo inicial', 'Manual'),
    mv('mv-ubs-cimento-s', 'obra-ubs', 'ins-ubs-cimento', 'Saída', 15, -6, 'Fundação — sapatas', 'Manual'),
  ]

  // ---- Notas de entrada (foto da nota fiscal + materiais que chegaram) ----
  // Só a UBS tem uma, sem linhas de estoque: não mexe nos saldos que os outros testes conferem.
  const notas_entrada = [
    { id: 'nota-ubs-1', obra_id: 'obra-ubs', data: d(-5), foto: 'obra-ubs/nota-fiscal/00000000-0000-4000-8000-00000000b001.jpg', fornecedor: 'Depósito Parnamirim', numero: '3310', criado_por: P.ricardo },
  ]

  // ---- Planejamento: a EAP de cada obra (a mãe vem antes das filhas: o seed insere nesta ordem) ----
  // Serra: 5 grupos, 10 atividades e uma arquivada (a churrasqueira, que o cliente desistiu).
  // UBS: só a fundação, com duas atividades.
  // Avanço real só nas atividades sem filhas: Reboco interno e Sapatas da UBS ficam ATRASADAS;
  // Reboco fachada está em dia; Esgoto e Eletrodutos terminaram atrasados, nesta semana.
  const at = (id, obra_id, pai_id, ordem, titulo, ini, fim, progresso = 0, arquivada = false) =>
    ({ id, obra_id, pai_id, ordem, titulo, data_inicio: d(ini), data_fim: d(fim), progresso, arquivada })
  const atividades = [
    at('at-dem', 'obra-serra', null, 0, 'Demolição', -40, -30),
    at('at-dem-rev', 'obra-serra', 'at-dem', 0, 'Retirada de revestimentos antigos', -40, -33, 100),
    at('at-dem-ent', 'obra-serra', 'at-dem', 1, 'Remoção de entulho', -34, -30, 100),
    at('at-dem-chur', 'obra-serra', 'at-dem', 2, 'Demolição da churrasqueira', -36, -35, 0, true),
    at('at-hid', 'obra-serra', null, 1, 'Hidráulica', -28, -6),
    at('at-hid-af', 'obra-serra', 'at-hid', 0, 'Tubulação de água fria', -28, -14, 100),
    at('at-hid-esg', 'obra-serra', 'at-hid', 1, 'Esgoto dos banheiros', -20, -6, 100),
    at('at-ele', 'obra-serra', null, 2, 'Elétrica', -21, 10),
    at('at-ele-dut', 'obra-serra', 'at-ele', 0, 'Eletrodutos e caixas', -21, -7, 100),
    at('at-ele-fio', 'obra-serra', 'at-ele', 1, 'Fiação e quadro', -3, 10, 20),
    at('at-reb', 'obra-serra', null, 3, 'Reboco', -10, 15),
    at('at-reb-int', 'obra-serra', 'at-reb', 0, 'Reboco interno', -10, 8, 40),
    at('at-reb-fach', 'obra-serra', 'at-reb', 1, 'Reboco fachada norte', -5, 15, 30),
    at('at-aca', 'obra-serra', null, 4, 'Acabamento', 5, 40),
    at('at-aca-rev', 'obra-serra', 'at-aca', 0, 'Revestimento cerâmico', 5, 25),
    at('at-aca-rev-ban', 'obra-serra', 'at-aca-rev', 0, 'Banheiros', 5, 16),
    at('at-aca-rev-coz', 'obra-serra', 'at-aca-rev', 1, 'Cozinha', 14, 25),
    at('at-aca-pin', 'obra-serra', 'at-aca', 1, 'Pintura interna', 20, 40),
    at('at-ubs-fun', 'obra-ubs', null, 0, 'Fundação', -10, 15),
    at('at-ubs-sap', 'obra-ubs', 'at-ubs-fun', 0, 'Sapatas', -10, 5, 50),
    at('at-ubs-vb', 'obra-ubs', 'at-ubs-fun', 1, 'Vigas baldrame', 3, 15),
  ]

  // ---- Planejamento — Médio prazo: as restrições das atividades ----
  // Serra: 8 restrições espalhadas pelas próximas semanas, de 7 tipos; a do andaime está VENCIDA
  // e a do traço do reboco já foi resolvida. UBS: só o laudo de sondagem.
  const rs = (id, obra_id, atividade_id, descricao, tipo, prazo, responsavel, resolvidaEm = null) => ({
    id, obra_id, atividade_id, descricao, tipo, prazo: d(prazo), responsavel,
    resolvida: resolvidaEm !== null, resolvida_em: resolvidaEm === null ? null : d(resolvidaEm),
  })
  const restricoes = [
    rs('rs-andaime', 'obra-serra', 'at-reb-fach', 'Trazer o andaime fachadeiro do depósito', 'Equipamento', -2, 'Eng. Ricardo'),
    rs('rs-linha-vida', 'obra-serra', 'at-reb-fach', 'Instalar linha de vida na fachada', 'Segurança', 1, 'Téc. segurança Ana'),
    rs('rs-porcelanato', 'obra-serra', 'at-aca-rev-ban', 'Porcelanato dos banheiros ainda não chegou', 'Material', 3, 'Eng. Israel'),
    rs('rs-caminhao', 'obra-serra', 'at-aca-rev-ban', 'Combinar a descarga do caminhão pela rua lateral', 'Logística', 4, 'Eng. Israel'),
    rs('rs-paginacao', 'obra-serra', 'at-aca-rev-coz', 'Cliente aprovar a paginação da cozinha', 'Projeto', 9, 'Dra. Helena'),
    rs('rs-pintor', 'obra-serra', 'at-aca-pin', 'Contratar mais um pintor', 'Mão de obra', 15, 'Eng. Ricardo'),
    rs('rs-disjuntores', 'obra-serra', 'at-ele-fio', 'Disjuntores do quadro em falta no fornecedor', 'Material', 22, 'Eng. Israel'),
    rs('rs-traco', 'obra-serra', 'at-reb-int', 'Definir o traço do reboco com a argamassa nova', 'Método', -8, 'Eng. Israel', -9),
    rs('rs-ubs-sondagem', 'obra-ubs', 'at-ubs-vb', 'Laudo de sondagem atrasado', 'Projeto', 2, 'Prefeitura'),
  ]

  // ---- Planejamento — Curto prazo: como cada atividade ficou em cada semana (a semana é a
  // segunda-feira) e o checklist de subtarefas. As concluídas do passado dão histórico ao PPC.
  // O Esgoto ficou "não realizado" por falta de material na semana passada e, junto com os
  // Eletrodutos, terminou atrasado NESTA semana: o PPC da semana atual já nasce em 2 de 6.
  // (A semana passada é seg(-7), nunca seg(-6): num domingo, -6 cairia nesta mesma semana.)
  const seg = (dia) => segundaDaSemana(d(dia))
  const sa = (id, obra_id, atividade_id, semana, status, causa = null) =>
    ({ id, obra_id, atividade_id, semana, status, nao_realizada: causa !== null, causa, progresso_antes: null })
  const semana_atividades = [
    sa('sa-dem-rev', 'obra-serra', 'at-dem-rev', seg(-33), 'Concluído'),
    sa('sa-dem-ent', 'obra-serra', 'at-dem-ent', seg(-30), 'Concluído'),
    sa('sa-hid-af', 'obra-serra', 'at-hid-af', seg(-14), 'Concluído'),
    sa('sa-ele-dut', 'obra-serra', 'at-ele-dut', seg(0), 'Concluído'),
    sa('sa-hid-esg', 'obra-serra', 'at-hid-esg', seg(-7), 'Em andamento', 'Material'),
    sa('sa-hid-esg-fim', 'obra-serra', 'at-hid-esg', seg(0), 'Concluído'),
    sa('sa-reb-int', 'obra-serra', 'at-reb-int', seg(0), 'Em andamento'),
    sa('sa-reb-fach', 'obra-serra', 'at-reb-fach', seg(0), 'Em andamento'),
    sa('sa-ubs-sap', 'obra-ubs', 'at-ubs-sap', seg(0), 'Em andamento'),
  ]
  const st = (id, obra_id, atividade_id, ordem, titulo, feita = false, causa = null) =>
    ({ id, obra_id, atividade_id, ordem, titulo, feita, nao_realizada: causa !== null, causa })
  const subtarefas = [
    st('st-reb-int-1', 'obra-serra', 'at-reb-int', 0, 'Taliscas e mestras', true),
    st('st-reb-int-2', 'obra-serra', 'at-reb-int', 1, 'Chapisco das paredes', true),
    st('st-reb-int-3', 'obra-serra', 'at-reb-int', 2, 'Reboco da sala'),
    st('st-reb-int-4', 'obra-serra', 'at-reb-int', 3, 'Reboco dos quartos'),
    st('st-reb-fach-1', 'obra-serra', 'at-reb-fach', 0, 'Montar o andaime fachadeiro', false, 'Equipamento'),
    st('st-reb-fach-2', 'obra-serra', 'at-reb-fach', 1, 'Chapisco da fachada'),
    st('st-ubs-sap-1', 'obra-ubs', 'at-ubs-sap', 0, 'Escavação', true),
    st('st-ubs-sap-2', 'obra-ubs', 'at-ubs-sap', 1, 'Armadura das sapatas'),
  ]

  // ---- Medições (v1.3): o que teria vindo das planilhas ----
  // UBS (licitação): 3 medições do contrato, R$ 2.418.300,00 adequado em 8 etapas, e o
  // "2.1.3 Concreto em sapatas" medido ACIMA do adequado (91,20 de 86,40 m³). Mais 1 medição
  // do empreiteiro Hidro Natal. Serra (alto padrão): NENHUMA medição de contrato (a lista vazia
  // aparece lá) e 7 de empreiteiro: Reboco Forte 2, Imperme RN 1, Gesso Natal 2 (preço global) e
  // Drywall RN 2 (por escopo, 3 itens).
  // Serviço do contrato: [item, descrição, unid, qtd prevista, qtd adequada, preço, acumulado em cada medição].
  const servicosUbs = [
    ['1.0', 'SERVIÇOS PRELIMINARES'],
    ['1.1', 'Mobilização e instalação do canteiro', 'VB', 1, 1, 46000, [1, 1, 1]],
    ['1.2', 'Locação da obra', 'M2', 1000, 1000, 50, [600, 1000, 1000]],
    ['2.0', 'FUNDAÇÃO'],
    ['2.1', 'SAPATAS'],
    ['2.1.1', 'Escavação manual de valas', 'M3', 400, 400, 60, [400, 400, 400]],
    ['2.1.2', 'Armadura CA-50', 'KG', 8000, 8000, 13, [3000, 8000, 8000]],
    ['2.1.3', 'Concreto fck 25 MPa em sapatas', 'M3', 80, 86.4, 750, [0, 60, 91.2]],
    ['2.2', 'VIGAS BALDRAME'],
    ['2.2.1', 'Forma e concreto de vigas baldrame', 'M3', 274, 274, 800, [0, 80, 192.25]],
    ['3.0', 'ESTRUTURA'],
    ['3.1', 'Pilares em concreto armado', 'M3', 200, 200, 1400, [0, 40, 140]],
    ['3.2', 'Laje pré-moldada', 'M2', 1200, 1200, 300, [0, 0, 200]],
    ['4.0', 'ALVENARIA'],
    ['4.1', 'Alvenaria de bloco cerâmico', 'M2', 2800, 3100, 100, [0, 0, 465]],
    ['5.0', 'INSTALAÇÕES HIDROSSANITÁRIAS'],
    ['5.1', 'Tubulação de água fria', 'M', 1900, 1900, 60, [0, 100, 380]],
    ['5.2', 'Tubulação de esgoto', 'M', 1500, 1500, 76, [0, 0, 0]],
    ['6.0', 'IMPERMEABILIZAÇÃO'],
    ['6.1', 'Manta asfáltica', 'M2', 1000, 1000, 74, [0, 0, 0]],
    ['7.0', 'REVESTIMENTOS'],
    ['7.1', 'Reboco interno e externo', 'M2', 6000, 6000, 40, [0, 0, 0]],
    ['7.2', 'Revestimento cerâmico', 'M2', 2000, 2000, 90, [0, 0, 0]],
    ['8.0', 'PINTURA'],
    ['8.1', 'Pintura látex acrílica', 'M2', 9532, 9532, 25, [0, 0, 0]],
  ]
  const reais = (n) => Math.round(n * 100) / 100
  const qtd = (n) => Math.round(n * 10000) / 10000
  const medicoes = []
  const medicao_itens = []
  const med = (id, obra_id, tipo, empreiteiro, numero, data_medicao, extra) => medicoes.push({
    id, obra_id, tipo, empreiteiro, numero, data_medicao, periodo_inicio: null, periodo_fim: null,
    caminho_planilha: null, desconto: null, valor_a_pagar: null, observacao: null, avisos: [], importada_por: P.israel, ...extra,
  })
  ;[[-70, -48], [-47, -25], [-24, -2]].forEach(([ini, fim], k) => {
    const id = `med-ubs-${k + 1}`
    let etapa = null
    let sub = null
    servicosUbs.forEach(([item, descricao, unidade, prevista, adequada, preco, acum], linha) => {
      if (!unidade) {
        if (item.endsWith('.0')) { etapa = [item, descricao]; sub = null } else sub = [item, descricao]
        return
      }
      const antes = k ? acum[k - 1] : 0
      medicao_itens.push({
        id: `mi-ubs-${k + 1}-${item}`, obra_id: 'obra-ubs', medicao_id: id, linha_planilha: 12 + linha, item,
        etapa_codigo: etapa[0], etapa_nome: etapa[1],
        subetapa_codigo: sub && item.startsWith(`${sub[0]}.`) ? sub[0] : null, subetapa_nome: sub && item.startsWith(`${sub[0]}.`) ? sub[1] : null,
        descricao, unidade, preco_unitario: preco, qtd_prevista: prevista, qtd_contratada: adequada,
        qtd_periodo: qtd(acum[k] - antes), qtd_acumulada: acum[k],
        valor_previsto: reais(prevista * preco), valor_contratado: reais(adequada * preco),
        valor_periodo: reais((acum[k] - antes) * preco), valor_acumulado: reais(acum[k] * preco),
      })
    })
    const periodo = medicao_itens.filter((i) => i.medicao_id === id).reduce((s, i) => s + i.valor_periodo, 0)
    med(id, 'obra-ubs', 'Contrato', null, k + 1, d(fim), {
      periodo_inicio: d(ini), periodo_fim: d(fim), arquivo_nome: `BM ${k + 1}ª medição UBS.xlsm`, aba_origem: 'BM', valor_periodo: reais(periodo),
    })
  })
  // Empreiteiro: [id, obra, empreiteiro, nº, dias atrás, aba, [item, descrição, unid, preço, previsto, no período, acumulado]].
  const medicoesEmpreiteiro = [
    ['med-ubs-hidro-1', 'obra-ubs', 'Hidro Natal', 1, -20, '01ª med', [['1', 'Instalação de tubulação de água fria', 'm', 12, 1900, 380, 380]]],
    ['med-serra-reboco-1', 'obra-serra', 'Reboco Forte', 1, -30, '01ª med', [['1', 'Reboco de fachada', 'm²', 28, 450, 120, 120], ['2', 'Chapisco', 'm²', 6, 450, 450, 450]]],
    ['med-serra-reboco-2', 'obra-serra', 'Reboco Forte', 2, -15, '02ª med', [['1', 'Reboco de fachada', 'm²', 28, 450, 80, 200]]],
    ['med-serra-imperme-1', 'obra-serra', 'Imperme RN', 1, -10, '01ª med', [['1', 'Manta asfáltica na laje de cobertura', 'm²', 45, 180, 60, 60]]],
    // Gesso por preço global (uma linha "vb" de R$ 30.000): 40% na 1ª, mais 25% na 2ª → 65% medido.
    ['med-serra-gesso-1', 'obra-serra', 'Gesso Natal', 1, -40, '01ª med', [['1', 'Forro e sanca de gesso (preço global)', 'vb', 30000, 1, 0.4, 0.4]]],
    ['med-serra-gesso-2', 'obra-serra', 'Gesso Natal', 2, -12, '02ª med', [['1', 'Forro e sanca de gesso (preço global)', 'vb', 30000, 1, 0.25, 0.65]]],
    // Drywall por escopo (R$ 30.000 em 3 itens). Acumulado da 2ª = 1ª + período da 2ª, item por item.
    ['med-serra-drywall-1', 'obra-serra', 'Drywall RN', 1, -25, '01ª med', [
      ['1', 'Placas de drywall', 'm²', 80, 200, 80, 80], ['2', 'Tratamento de juntas', 'm²', 40, 200, 40, 40], ['3', 'Tabica', 'm', 120, 50, 0, 0],
    ]],
    ['med-serra-drywall-2', 'obra-serra', 'Drywall RN', 2, -5, '02ª med', [
      ['1', 'Placas de drywall', 'm²', 80, 200, 70, 150], ['2', 'Tratamento de juntas', 'm²', 40, 200, 60, 100], ['3', 'Tabica', 'm', 120, 50, 20, 20],
    ]],
  ]
  for (const [id, obra_id, empreiteiro, numero, dia, aba, linhas] of medicoesEmpreiteiro) {
    linhas.forEach(([item, descricao, unidade, preco, prevista, periodo, acumulado], i) => medicao_itens.push({
      id: `mi-${id.slice(4)}-${item}`, obra_id, medicao_id: id, linha_planilha: 12 + i, item,
      etapa_codigo: null, etapa_nome: null, subetapa_codigo: null, subetapa_nome: null, descricao, unidade,
      preco_unitario: preco, qtd_prevista: prevista, qtd_contratada: prevista, qtd_periodo: periodo, qtd_acumulada: acumulado,
      valor_previsto: reais(prevista * preco), valor_contratado: reais(prevista * preco),
      valor_periodo: reais(periodo * preco), valor_acumulado: reais(acumulado * preco),
    }))
    const total = reais(linhas.reduce((s, l) => s + l[3] * l[5], 0))
    med(id, obra_id, 'Empreiteiro', empreiteiro, numero, d(dia), {
      arquivo_nome: `Medições ${empreiteiro}.xlsx`, aba_origem: aba, valor_periodo: total, desconto: 0, valor_a_pagar: total,
    })
  }

  // Gestão à Vista: a Serra tem a planta da fundação (4 etapas, sapatas avançando e duas viagens
  // do MESMO caminhão hoje, em notas diferentes) e a do térreo, vazia; a UBS tem uma planta só,
  // com uma etapa e uma marcação. Se aparecer sapata na UBS, vazou dado.
  const plantas_visuais = [
    { id: 'pl-serra-fund', obra_id: 'obra-serra', nome: 'Fundação', pavimento: 'Fundação', caminho_imagem: 'obra-serra/plantas/pl-serra-fund.png', conta_no_andamento: true, tipos_de_peca: { tipos: [], kg_por_metro: {} },
      largura: 4000, altura: 2800, textos: [{ s: 'S1', x: 150, y: 150 }, { s: 'S2', x: 450, y: 150 }, { s: 'Cota 1,20', x: 470, y: 180 }],
      criado_por: P.israel, created_at: `${d(-10)}T08:00:00Z` },
    { id: 'pl-serra-terreo', obra_id: 'obra-serra', nome: 'Forma do térreo', pavimento: 'Térreo', caminho_imagem: 'obra-serra/plantas/pl-serra-terreo.jpg', conta_no_andamento: true, tipos_de_peca: { tipos: [], kg_por_metro: {} },
      largura: 3000, altura: 4000, textos: null, criado_por: P.israel, created_at: `${d(-5)}T08:00:00Z` },
    { id: 'pl-ubs-fund', obra_id: 'obra-ubs', nome: 'Fundação UBS', pavimento: 'Fundação', caminho_imagem: 'obra-ubs/plantas/pl-ubs-fund.png', conta_no_andamento: true, tipos_de_peca: { tipos: [], kg_por_metro: {} },
      largura: 2000, altura: 1500, textos: null, criado_por: P.ricardo, created_at: `${d(-3)}T08:00:00Z` },
  ]
  const planta_etapas = [
    { id: 'pe-serra-esc', obra_id: 'obra-serra', nome: 'Escavado', cor: '#F2B23E', ordem: 0, ativa: true, meta: 20, unidade: 'un', item_medicao: null, criado_por: P.israel },
    { id: 'pe-serra-forma', obra_id: 'obra-serra', nome: 'Forma', cor: '#9B6BD6', ordem: 1, ativa: true, meta: null, unidade: 'un', criado_por: P.israel },
    { id: 'pe-serra-arm', obra_id: 'obra-serra', nome: 'Armado', cor: '#3D7DD8', ordem: 2, ativa: true, meta: null, unidade: 'un', criado_por: P.israel },
    { id: 'pe-serra-conc', obra_id: 'obra-serra', nome: 'Concretado', cor: '#3DC28C', ordem: 3, ativa: true, meta: 30, unidade: 'm³', item_medicao: '2.4', calcular_como: 'Concreto', criado_por: P.israel },
    { id: 'pe-ubs-esc', obra_id: 'obra-ubs', nome: 'Estaca', cor: '#E2574C', ordem: 0, ativa: true, meta: null, unidade: 'un', criado_por: P.ricardo },
  ]
  // Quadro de peças: só a Serra (S1 e S2 no Concretado). A UBS não tem quadro de propósito.
  const planta_quantitativos = [
    { id: 'pq-s1-conc', obra_id: 'obra-serra', planta_id: 'pl-serra-fund', rotulo: 'S1', etapa: 'Concretado', quantidade: 1.5, criado_por: P.israel },
    { id: 'pq-s2-conc', obra_id: 'obra-serra', planta_id: 'pl-serra-fund', rotulo: 'S2', etapa: 'Concretado', quantidade: 2, criado_por: P.israel },
    { id: 'pq-s10-conc', obra_id: 'obra-serra', planta_id: 'pl-serra-fund', rotulo: 'S10', etapa: 'Concretado', quantidade: 1.25, criado_por: P.israel },
  ]
  const marca = (id, planta_id, obra_id, etapa, cor, data, rotulo, extra = {}) => ({
    id, obra_id, planta_id, etapa, cor, tipo: 'ret', pontos: { x: 100, y: 100, w: 100, h: 100 }, data, rotulo,
    quantidade: null, rotacao: 0, espessura: 1, lote: null, nota: null, lote_cor: null, substitui: null,
    criado_por: P.israel, created_at: `${data}T1${id.length % 10}:00:00Z`, ...extra,
  })
  const planta_marcacoes = [
    marca('pm-s1-esc', 'pl-serra-fund', 'obra-serra', 'Escavado', '#F2B23E', d(-3), 'S1'),
    marca('pm-s1-forma', 'pl-serra-fund', 'obra-serra', 'Forma', '#9B6BD6', d(-2), 'S1', { substitui: 'pm-s1-esc' }),
    marca('pm-s1-conc', 'pl-serra-fund', 'obra-serra', 'Concretado', '#3DC28C', d(0), 'S1',
      { substitui: 'pm-s1-forma', quantidade: 1.5, lote: 'BT1111', nota: '501', created_at: `${d(0)}T09:00:00Z` }),
    marca('pm-s2-esc', 'pl-serra-fund', 'obra-serra', 'Escavado', '#F2B23E', d(-3), 'S2', { pontos: { x: 400, y: 100, w: 100, h: 100 } }),
    marca('pm-s2-conc', 'pl-serra-fund', 'obra-serra', 'Concretado', '#3DC28C', d(0), 'S2',
      { substitui: 'pm-s2-esc', quantidade: 2, lote: 'BT1111', nota: '502', pontos: { x: 400, y: 100, w: 100, h: 100 }, created_at: `${d(0)}T11:00:00Z` }),
    marca('pm-s10-esc', 'pl-serra-fund', 'obra-serra', 'Escavado', '#F2B23E', d(0), 'S10', { pontos: { x: 700, y: 100, w: 100, h: 100 } }),
    marca('pm-ubs-e1', 'pl-ubs-fund', 'obra-ubs', 'Estaca', '#E2574C', d(-1), 'E1', { criado_por: P.ricardo }),
  ]

  return {
    plantas_visuais, planta_etapas, planta_marcacoes, planta_quantitativos,
    profiles, obras, membros, funcionarios, equipamentos, frentes_servico,
    rdos, rdo_efetivo, rdo_equipamentos, rdo_frentes, rdo_frente_equipe, fotos,
    materiais, pedidos_material, insumos, movimentos_estoque, notas_entrada, atividades, restricoes, semana_atividades, subtarefas,
    medicoes, medicao_itens,
  }
}
