-- TESTE DE PERMISSÕES NO BANCO (AGENTS.md, "Teste de permissões automático").
-- Rodar depois de QUALQUER mudança de RLS, grant ou gatilho de perfil, pelo agente (execute_sql).
-- Tudo acontece dentro de um bloco que termina em erro de propósito: NADA fica gravado.
-- A resposta é a última linha do erro: "RESULTADO: N de N" e a lista do que falhou.
--
-- Pessoas de teste: o Engenheiro é o primeiro admin_master do banco; o resto nasce aqui.
-- Gerente liberado só na UBS; Cliente liberado só na Serra; uma conta pendente; um gerente bloqueado.
do $$
declare
  adm uuid; ger uuid := gen_random_uuid(); cli uuid := gen_random_uuid();
  pen uuid := gen_random_uuid(); blq uuid := gen_random_uuid();
  ubs uuid; serra uuid; n int; falhas text := ''; total int := 0; certos int := 0;
  pedido_ubs uuid; pedido_novo uuid; dia date; efetivo_do_dia_todo int;
  pl_ubs uuid := gen_random_uuid(); pl_serra uuid := gen_random_uuid(); mk_ubs uuid := gen_random_uuid(); mk_serra uuid := gen_random_uuid();
  mk_ger uuid; bate boolean; q_ger uuid;
  ins_ubs uuid; ins_serra uuid; nota_adm uuid := gen_random_uuid(); nota_vazia_adm uuid := gen_random_uuid();
  nota_serra uuid := gen_random_uuid(); nota_ger uuid; nota_vazia_ger uuid; arq_nota text; arq_pdf text;
begin
  select id into adm from public.profiles where role = 'admin_master' and status = 'ativo' order by created_at limit 1;
  select id into ubs from public.obras where codigo = 'UBS-NE';
  select id into serra from public.obras where codigo = 'SERRA4';
  if adm is null or ubs is null or serra is null then raise exception 'faltam o admin ou as obras de exemplo'; end if;

  insert into auth.users (id, email, raw_user_meta_data, aud, role, instance_id) values
    (ger, 'ger@teste.test', '{"nome":"Gerente T"}', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
    (cli, 'cli@teste.test', '{"nome":"Cliente T"}', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
    (pen, 'pen@teste.test', '{"nome":"Pendente T"}', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
    (blq, 'blq@teste.test', '{"nome":"Bloqueado T"}', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
  update public.profiles set role = 'gerente', status = 'ativo' where id = ger;
  update public.profiles set role = 'cliente', status = 'ativo' where id = cli;
  update public.profiles set role = 'gerente', status = 'bloqueado' where id = blq;
  insert into public.membros (obra_id, profile_id) values (ubs, ger), (serra, cli), (ubs, blq);
  select id into pedido_ubs from public.pedidos_material where obra_id = ubs and status <> 'Solicitar' limit 1;

  -- Gestão à Vista: uma planta em cada obra, com uma marcação em cada (feitas pelo Engenheiro).
  insert into public.plantas_visuais (id, obra_id, nome, caminho_imagem, largura, altura, criado_por) values
    (pl_ubs, ubs, 'Planta T UBS', ubs || '/plantas/' || pl_ubs || '.png', 100, 100, adm),
    (pl_serra, serra, 'Planta T Serra', serra || '/plantas/' || pl_serra || '.png', 100, 100, adm);
  insert into public.planta_marcacoes (id, obra_id, planta_id, etapa, cor, tipo, pontos, data, criado_por) values
    (mk_ubs, ubs, pl_ubs, 'Escavado T', '#F2B23E', 'ret', '{"x":1,"y":1,"w":9,"h":9}', '2026-11-16', adm),
    (mk_serra, serra, pl_serra, 'Escavado T', '#F2B23E', 'ret', '{"x":1,"y":1,"w":9,"h":9}', '2026-11-16', adm);
  insert into public.planta_quantitativos (obra_id, planta_id, rotulo, etapa, quantidade) values
    (ubs, pl_ubs, 'S1', 'Escavado T', 0.72), (serra, pl_serra, 'S1', 'Escavado T', 0.72);

  -- Entrada com nota (migration -32): na UBS uma nota com linha e uma vazia; na Serra uma com linha
  -- (todas lançadas pelo Engenheiro).
  select id into ins_ubs from public.insumos where obra_id = ubs limit 1;
  select id into ins_serra from public.insumos where obra_id = serra limit 1;
  if ins_ubs is null or ins_serra is null then raise exception 'faltam insumos de exemplo nas duas obras'; end if;
  insert into public.notas_entrada (id, obra_id, data, foto, fornecedor, criado_por) values
    (nota_adm, ubs, '2030-01-07', ubs || '/nota-fiscal/' || nota_adm || '.jpg', 'Fornecedor T', adm),
    (nota_vazia_adm, ubs, '2030-01-07', ubs || '/nota-fiscal/' || nota_vazia_adm || '.jpg', 'Fornecedor T', adm),
    (nota_serra, serra, '2030-01-07', serra || '/nota-fiscal/' || nota_serra || '.jpg', 'Fornecedor T', adm);
  insert into public.movimentos_estoque (obra_id, insumo_id, tipo, quantidade, data, origem, nota_id) values
    (ubs, ins_ubs, 'Entrada', 1, '2030-01-07', 'Nota', nota_adm),
    (serra, ins_serra, 'Entrada', 1, '2030-01-07', 'Nota', nota_serra);
  -- Apagar direto em storage.objects o próprio Supabase recusa (storage.protect_delete); liberado só
  -- dentro deste teste, para que quem decida seja a regra "fotos_apagar".
  perform set_config('storage.allow_delete_query', 'true', true);

  -- Um dia com efetivo lançado: o teste não depende de ter diário hoje.
  select max(data) into dia from public.rdo_efetivo where obra_id = serra;
  select count(*) into efetivo_do_dia_todo from public.rdo_efetivo where data = dia;

  create temp table _r (caso text, ok boolean) on commit drop;
  grant all on _r to anon, authenticated;

  -- ── Quem não fez login ──
  set local role anon;
  begin perform 1 from public.obras limit 1; insert into _r values ('anon não lê obras', false);
  exception when insufficient_privilege then insert into _r values ('anon não lê obras', true); end;
  begin perform 1 from public.rdos limit 1; insert into _r values ('anon não lê diários', false);
  exception when insufficient_privilege then insert into _r values ('anon não lê diários', true); end;
  reset role;

  -- ── Pendente ──
  perform set_config('request.jwt.claims', json_build_object('sub', pen, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.obras; insert into _r values ('pendente não vê obra', n = 0);
  select count(*) into n from public.rdos; insert into _r values ('pendente não vê diário', n = 0);
  select count(*) into n from public.funcionarios; insert into _r values ('pendente não vê funcionário', n = 0);
  select count(*) into n from public.plantas_visuais; insert into _r values ('pendente não vê planta', n = 0);
  select count(*) into n from public.notas_entrada; insert into _r values ('pendente não vê nota de entrada', n = 0);
  insert into _r values ('pendente não manda foto de nota', not privado.pode_mandar_foto(ubs || '/nota-fiscal/' || gen_random_uuid() || '.jpg'));
  begin insert into public.materiais (nome, unidade, categoria) values ('X teste', 'un', 'Material grosso'); insert into _r values ('pendente não grava', false);
  exception when insufficient_privilege then insert into _r values ('pendente não grava', true); end;
  reset role;

  -- ── Bloqueado (gerente liberado na UBS) ──
  perform set_config('request.jwt.claims', json_build_object('sub', blq, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.rdos; insert into _r values ('bloqueado não vê diário', n = 0);
  select count(*) into n from public.pedidos_material; insert into _r values ('bloqueado não vê pedido', n = 0);
  select count(*) into n from public.notas_entrada; insert into _r values ('bloqueado não vê nota de entrada', n = 0);
  insert into _r values ('bloqueado não manda foto de nota', not privado.pode_mandar_foto(ubs || '/nota-fiscal/' || gen_random_uuid() || '.jpg'));
  reset role;

  -- ── Cliente (liberado na Serra) ──
  perform set_config('request.jwt.claims', json_build_object('sub', cli, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.obras; insert into _r values ('cliente vê só a obra dele', n = 1);
  select count(*) into n from public.rdos; insert into _r values ('cliente ainda não vê diário (v1.1)', n = 0);
  select count(*) into n from public.medicoes; insert into _r values ('cliente nunca vê medição', n = 0);
  select count(*) into n from public.efetivo_do_dia(dia); insert into _r values ('cliente não vê o efetivo do dia', n = 0);
  select count(*) into n from public.fotos; insert into _r values ('cliente ainda não vê foto (v1.1)', n = 0);
  select count(*) into n from public.plantas_visuais; insert into _r values ('cliente ainda não vê planta (v1.1)', n = 0);
  select count(*) into n from public.planta_quantitativos; insert into _r values ('cliente ainda não vê quadro de peças (v1.1)', n = 0);
  select count(*) into n from public.planta_marcacoes; insert into _r values ('cliente ainda não vê marcação (v1.1)', n = 0);
  select count(*) into n from public.notas_entrada; insert into _r values ('cliente não vê nota de entrada', n = 0);
  begin
    insert into public.notas_entrada (obra_id, data, foto) values (serra, '2030-01-07', serra || '/nota-fiscal/' || gen_random_uuid() || '.jpg');
    insert into _r values ('cliente não lança nota nem na obra dele', false);
  exception when insufficient_privilege then insert into _r values ('cliente não lança nota nem na obra dele', true); end;
  insert into _r values ('cliente não manda foto de nota', not privado.pode_mandar_foto(serra || '/nota-fiscal/' || gen_random_uuid() || '.jpg'));
  reset role;

  -- ── Gerente (liberado só na UBS) ──
  perform set_config('request.jwt.claims', json_build_object('sub', ger, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.obras; insert into _r values ('gerente vê só a UBS', n = 1);
  select count(*) into n from public.rdos where obra_id = serra; insert into _r values ('gerente não vê diário da Serra', n = 0);
  select count(*) into n from public.rdos where obra_id = ubs; insert into _r values ('gerente vê diário da UBS', n > 0);
  select count(*) into n from public.pedidos_material where obra_id = serra; insert into _r values ('gerente não vê pedido da Serra', n = 0);
  select count(*) into n from public.medicoes; insert into _r values ('gerente não vê medição', n = 0);
  select count(*) into n from public.medicao_itens; insert into _r values ('gerente não vê linha de medição', n = 0);
  select count(*) into n from public.funcionarios; insert into _r values ('gerente vê os funcionários (nome e função)', n > 0);
  select count(*) into n from public.profiles; insert into _r values ('gerente lê só o próprio perfil', n = 1);
  begin
    insert into public.pedidos_material (obra_id, material_id, quantidade, frente, prioridade, status, historico)
      select serra, material_id, 1, frente, prioridade, 'Solicitar', '[]'::jsonb from public.pedidos_material limit 1;
    insert into _r values ('gerente não cria pedido na Serra', false);
  exception when insufficient_privilege then insert into _r values ('gerente não cria pedido na Serra', true); end;
  insert into public.pedidos_material (obra_id, material_id, quantidade, frente, prioridade, status, historico)
    select ubs, material_id, 1, frente, prioridade, 'Solicitar', '[]'::jsonb from public.pedidos_material where obra_id = ubs limit 1
    returning id into pedido_novo;
  insert into _r values ('gerente cria pedido na UBS', pedido_novo is not null);
  insert into _r select 'pedido do gerente nasce com ele como quem criou', criado_por = ger from public.pedidos_material where id = pedido_novo;
  begin
    update public.pedidos_material set obra_id = serra where id = pedido_novo;
    insert into _r values ('gerente não muda pedido para a Serra', false);
  exception when insufficient_privilege then insert into _r values ('gerente não muda pedido para a Serra', true); end;
  delete from public.pedidos_material where id = pedido_ubs; get diagnostics n = row_count;
  insert into _r values ('gerente não apaga pedido que passou de Solicitar', n = 0);
  delete from public.pedidos_material where id = pedido_novo; get diagnostics n = row_count;
  insert into _r values ('gerente apaga pedido em Solicitar', n = 1);
  delete from public.rdos where obra_id = ubs; get diagnostics n = row_count;
  insert into _r values ('gerente não apaga diário', n = 0);
  delete from public.movimentos_estoque where obra_id = ubs and origem = 'Manual'; get diagnostics n = row_count;
  insert into _r values ('gerente não apaga baixa manual', n = 0);
  update public.materiais set nome = nome where true; get diagnostics n = row_count;
  insert into _r values ('gerente não muda o catálogo', n = 0);
  update public.obras set nome = nome where id = ubs; get diagnostics n = row_count;
  insert into _r values ('gerente não edita a obra', n = 0);
  delete from public.obras where id = ubs; get diagnostics n = row_count;
  insert into _r values ('gerente não apaga a obra', n = 0);
  begin
    insert into public.membros (obra_id, profile_id) values (serra, ger);
    insert into _r values ('gerente não se libera em outra obra', false);
  exception when insufficient_privilege then insert into _r values ('gerente não se libera em outra obra', true); end;
  begin
    update public.profiles set role = 'admin_master' where id = ger;
    insert into _r values ('gerente não vira admin', false);
  exception when insufficient_privilege then insert into _r values ('gerente não vira admin', true); end;
  begin
    update public.movimentos_estoque set origem = 'Pedido' where obra_id = ubs and origem = 'Manual';
    get diagnostics n = row_count;
    insert into _r values ('gerente não transforma baixa manual em de pedido', n = 0);
  exception when others then insert into _r values ('gerente não transforma baixa manual em de pedido', true); end;
  update public.funcionarios set nome = nome where obra_id = serra; get diagnostics n = row_count;
  insert into _r values ('gerente não muda funcionário lotado na Serra', n = 0);
  update public.funcionarios set nome = nome where obra_id = ubs; get diagnostics n = row_count;
  insert into _r values ('gerente muda funcionário lotado na UBS', n > 0);
  update public.equipamentos set nome = nome where obra_id = serra; get diagnostics n = row_count;
  insert into _r values ('gerente não mexe em equipamento da Serra', n = 0);
  select count(*) into n from public.efetivo_do_dia(dia);
  insert into _r values ('gerente enxerga quem está presente em qualquer obra (trava)', n = efetivo_do_dia_todo and n > 0);
  select count(*) into n from public.rdo_efetivo where obra_id = serra; insert into _r values ('mas não lê o efetivo da Serra direto', n = 0);
  insert into _r values ('gerente abre foto do diário da UBS', privado.pode_foto(ubs || '/diario/' || gen_random_uuid() || '.jpg'));
  insert into _r values ('gerente não abre nota fiscal', not privado.pode_foto(ubs || '/nota-fiscal/' || gen_random_uuid() || '.jpg'));
  insert into _r values ('gerente não abre foto da Serra', not privado.pode_foto(serra || '/diario/' || gen_random_uuid() || '.jpg'));

  -- Entrada com nota (migration -32): o Gerente lança; não edita nem apaga (só desfaz a vazia que ele lançou)
  select count(*) into n from public.notas_entrada where id in (nota_adm, nota_vazia_adm); insert into _r values ('gerente vê as notas de entrada da UBS', n = 2);
  select count(*) into n from public.notas_entrada where obra_id = serra; insert into _r values ('gerente não vê nota de entrada da Serra', n = 0);
  insert into public.notas_entrada (obra_id, data, foto, criado_por) values (ubs, '2030-01-07', ubs || '/nota-fiscal/' || gen_random_uuid() || '.jpg', adm)
    returning id into nota_ger;
  insert into _r select 'gerente lança nota na UBS, e o banco grava ele como quem lançou', criado_por = ger from public.notas_entrada where id = nota_ger;
  insert into public.movimentos_estoque (obra_id, insumo_id, tipo, quantidade, data, origem, nota_id) values (ubs, ins_ubs, 'Entrada', 2, '2030-01-07', 'Nota', nota_ger);
  get diagnostics n = row_count; insert into _r values ('gerente lança a linha da nota (Entrada · Nota) na UBS', n = 1);
  begin
    insert into public.notas_entrada (obra_id, data, foto) values (serra, '2030-01-07', serra || '/nota-fiscal/' || gen_random_uuid() || '.jpg');
    insert into _r values ('gerente não lança nota na Serra', false);
  exception when insufficient_privilege then insert into _r values ('gerente não lança nota na Serra', true); end;
  begin
    insert into public.movimentos_estoque (obra_id, insumo_id, tipo, quantidade, data, origem, nota_id) values (serra, ins_serra, 'Entrada', 1, '2030-01-07', 'Nota', nota_serra);
    insert into _r values ('gerente não lança linha em nota da Serra', false);
  exception when insufficient_privilege then insert into _r values ('gerente não lança linha em nota da Serra', true); end;
  update public.notas_entrada set fornecedor = 'Mudado T' where id = nota_ger; get diagnostics n = row_count;
  insert into _r values ('gerente não edita nota (nem a dele)', n = 0);
  delete from public.notas_entrada where id = nota_ger; get diagnostics n = row_count;
  insert into _r values ('gerente não apaga nota com linha (nem a dele)', n = 0);
  delete from public.notas_entrada where id = nota_vazia_adm; get diagnostics n = row_count;
  insert into _r values ('gerente não apaga nota vazia de outro', n = 0);
  insert into public.notas_entrada (obra_id, data, foto) values (ubs, '2030-01-07', ubs || '/nota-fiscal/' || gen_random_uuid() || '.jpg')
    returning id into nota_vazia_ger;
  delete from public.notas_entrada where id = nota_vazia_ger; get diagnostics n = row_count;
  insert into _r values ('gerente desfaz a nota vazia que ele lançou (linhas falharam)', n = 1);
  delete from public.movimentos_estoque where nota_id in (nota_ger, nota_adm); get diagnostics n = row_count;
  insert into _r values ('gerente não apaga linha de nota', n = 0);
  begin
    update public.movimentos_estoque set origem = 'Pedido', nota_id = null where nota_id in (nota_ger, nota_adm);
    get diagnostics n = row_count;
    insert into _r values ('gerente não transforma linha de nota em de pedido', n = 0);
  exception when insufficient_privilege or check_violation then insert into _r values ('gerente não transforma linha de nota em de pedido', true); end;
  -- A foto da nota no Storage: o Gerente MANDA, mas não abre nem apaga (a nota mostra preço).
  arq_nota := ubs || '/nota-fiscal/' || gen_random_uuid() || '.jpg';
  begin
    insert into storage.objects (bucket_id, name) values ('fotos', arq_nota);
    insert into _r values ('gerente manda a foto da nota da UBS', true);
  exception when others then insert into _r values ('gerente manda a foto da nota da UBS (' || sqlerrm || ')', false); end;
  select count(*) into n from storage.objects where name = arq_nota; insert into _r values ('gerente não lê a foto da nota que mandou', n = 0);
  delete from storage.objects where name = arq_nota; get diagnostics n = row_count;
  insert into _r values ('gerente não apaga a foto da nota', n = 0);
  insert into _r values ('gerente não abre a foto da nota (nem pelo endereço assinado)', not privado.pode_foto(arq_nota));
  begin
    insert into storage.objects (bucket_id, name) values ('fotos', serra || '/nota-fiscal/' || gen_random_uuid() || '.jpg');
    insert into _r values ('gerente não manda foto de nota na Serra', false);
  exception when insufficient_privilege then insert into _r values ('gerente não manda foto de nota na Serra', true); end;
  insert into _r values ('gerente não manda nota com nome livre', not privado.pode_mandar_foto(ubs || '/nota-fiscal/x.jpg'));
  insert into _r values ('gerente não manda nota em PNG', not privado.pode_mandar_foto(ubs || '/nota-fiscal/' || gen_random_uuid() || '.png'));
  insert into _r values ('gerente não manda em pasta que não existe', not privado.pode_mandar_foto(ubs || '/outra/' || gen_random_uuid() || '.jpg'));
  insert into _r values ('gerente continua mandando foto do diário', privado.pode_mandar_foto(ubs || '/diario/' || gen_random_uuid() || '.jpg'));
  -- Nota em PDF (18/12/2026): só em nota-fiscal; o Gerente manda, não abre nem apaga.
  arq_pdf := ubs || '/nota-fiscal/' || gen_random_uuid() || '.pdf';
  begin
    insert into storage.objects (bucket_id, name) values ('fotos', arq_pdf);
    insert into _r values ('gerente manda a nota em PDF da UBS', true);
  exception when others then insert into _r values ('gerente manda a nota em PDF da UBS (' || sqlerrm || ')', false); end;
  select count(*) into n from storage.objects where name = arq_pdf; insert into _r values ('gerente não lê a nota em PDF que mandou', n = 0);
  delete from storage.objects where name = arq_pdf; get diagnostics n = row_count;
  insert into _r values ('gerente não apaga a nota em PDF', n = 0);
  insert into _r values ('gerente não abre a nota em PDF', not privado.pode_foto(arq_pdf));
  begin
    insert into storage.objects (bucket_id, name) values ('fotos', ubs || '/diario/' || gen_random_uuid() || '.pdf');
    insert into _r values ('gerente não manda PDF no diário', false);
  exception when insufficient_privilege then insert into _r values ('gerente não manda PDF no diário', true); end;
  begin
    insert into storage.objects (bucket_id, name) values ('fotos', ubs || '/plantas/' || gen_random_uuid() || '.pdf');
    insert into _r values ('gerente não manda PDF como planta', false);
  exception when insufficient_privilege then insert into _r values ('gerente não manda PDF como planta', true); end;
  begin
    insert into storage.objects (bucket_id, name) values ('fotos', serra || '/nota-fiscal/' || gen_random_uuid() || '.pdf');
    insert into _r values ('gerente não manda nota em PDF na Serra', false);
  exception when insufficient_privilege then insert into _r values ('gerente não manda nota em PDF na Serra', true); end;
  insert into _r values ('gerente não manda PDF com nome livre', not privado.pode_mandar_foto(ubs || '/nota-fiscal/x.pdf'));
  -- A foto da nota precisa estar na pasta da própria obra (CHECK da migration -33), em .jpg ou .pdf.
  begin
    insert into public.notas_entrada (obra_id, data, foto) values (ubs, '2030-01-07', serra || '/nota-fiscal/' || gen_random_uuid() || '.jpg');
    insert into _r values ('nota da UBS não aponta a pasta da Serra', false);
  exception when check_violation then insert into _r values ('nota da UBS não aponta a pasta da Serra', true); end;
  begin
    insert into public.notas_entrada (obra_id, data, foto) values (ubs, '2030-01-07', ubs || '/diario/' || gen_random_uuid() || '.jpg');
    insert into _r values ('nota não aponta a pasta do diário', false);
  exception when check_violation then insert into _r values ('nota não aponta a pasta do diário', true); end;
  begin
    insert into public.notas_entrada (obra_id, data, foto) values (ubs, '2030-01-07', ubs || '/nota-fiscal/' || gen_random_uuid() || '.pdf');
    insert into _r values ('nota com PDF da própria obra é aceita', true);
  exception when others then insert into _r values ('nota com PDF da própria obra é aceita (' || sqlerrm || ')', false); end;

  -- Gestão à Vista
  select count(*) into n from public.plantas_visuais where obra_id = serra; insert into _r values ('gerente não vê planta da Serra', n = 0);
  select count(*) into n from public.plantas_visuais where id = pl_ubs; insert into _r values ('gerente vê planta da UBS', n = 1);
  select count(*) into n from public.planta_marcacoes where obra_id = serra; insert into _r values ('gerente não vê marcação da Serra', n = 0);
  insert into public.planta_marcacoes (obra_id, planta_id, etapa, cor, tipo, pontos, data, substitui, criado_por)
    values (ubs, pl_ubs, 'Forma T', '#9B6BD6', 'ret', '{"x":1,"y":1,"w":9,"h":9}', '2026-11-16', mk_ubs, ger) returning id into mk_ger;
  insert into _r values ('gerente avança marcação na UBS (linha nova)', mk_ger is not null);
  begin
    insert into public.planta_marcacoes (obra_id, planta_id, etapa, cor, tipo, pontos, data, criado_por)
      values (serra, pl_serra, 'X', '#000000', 'ret', '{}', '2026-11-16', ger);
    insert into _r values ('gerente não marca na planta da Serra', false);
  exception when insufficient_privilege then insert into _r values ('gerente não marca na planta da Serra', true); end;
  -- O carimbo (migration -29) ignora o autor que vier do navegador e grava quem está logado.
  declare mk_falso uuid; begin
    insert into public.planta_marcacoes (obra_id, planta_id, etapa, cor, tipo, pontos, data, criado_por)
      values (ubs, pl_ubs, 'X', '#000000', 'ret', '{}', '2026-11-16', adm) returning id into mk_falso;
    insert into _r select 'gerente não marca no nome de outro (o banco grava ele)', criado_por = ger from public.planta_marcacoes where id = mk_falso;
    delete from public.planta_marcacoes where id = mk_falso;
  end;
  select criado_por = ger into bate from public.planta_marcacoes where id = mk_ger;
  insert into _r values ('o avanço do gerente nasce com ele como quem marcou', bate);
  begin
    insert into public.planta_marcacoes (obra_id, planta_id, etapa, cor, tipo, pontos, data, criado_por)
      values (ubs, pl_serra, 'X', '#000000', 'ret', '{}', '2026-11-16', ger);
    insert into _r values ('marcação da UBS não aponta planta da Serra', false);
  exception when foreign_key_violation then insert into _r values ('marcação da UBS não aponta planta da Serra', true); end;
  update public.planta_marcacoes set criado_por = ger where id = mk_ubs;
  select criado_por = adm into bate from public.planta_marcacoes where id = mk_ubs;
  insert into _r values ('ninguém troca o autor da marcação', bate);
  delete from public.plantas_visuais where id = pl_ubs; get diagnostics n = row_count;
  insert into _r values ('gerente não apaga planta', n = 0);
  delete from public.planta_marcacoes where id = mk_serra; get diagnostics n = row_count;
  insert into _r values ('gerente não apaga marcação da Serra', n = 0);
  delete from public.planta_marcacoes where id = mk_ger; get diagnostics n = row_count;
  insert into _r values ('gerente apaga (desfaz) marcação na UBS', n = 1);
  insert into _r values ('gerente abre planta PNG da UBS', privado.pode_foto(ubs || '/plantas/' || gen_random_uuid() || '.png'));
  insert into _r values ('gerente não abre planta da Serra', not privado.pode_foto(serra || '/plantas/' || gen_random_uuid() || '.png'));
  insert into _r values ('PNG fora da pasta plantas é recusado', not privado.pode_foto(ubs || '/diario/' || gen_random_uuid() || '.png'));
  select count(*) into n from public.planta_quantitativos where obra_id = serra; insert into _r values ('gerente não vê quadro de peças da Serra', n = 0);
  insert into public.planta_quantitativos (obra_id, planta_id, rotulo, etapa, quantidade) values (ubs, pl_ubs, 'S2', 'Escavado T', 0.9) returning id into q_ger;
  update public.planta_quantitativos set quantidade = 1.1 where id = q_ger; get diagnostics n = row_count;
  insert into _r values ('gerente cria e edita o quadro de peças da UBS', n = 1);
  begin
    insert into public.planta_quantitativos (obra_id, planta_id, rotulo, etapa, quantidade) values (serra, pl_serra, 'S9', 'X', 1);
    insert into _r values ('gerente não grava no quadro da Serra', false);
  exception when insufficient_privilege then insert into _r values ('gerente não grava no quadro da Serra', true); end;
  begin
    insert into public.planta_quantitativos (obra_id, planta_id, rotulo, etapa, quantidade) values (ubs, pl_serra, 'S9', 'X', 1);
    insert into _r values ('quadro da UBS não aponta planta da Serra', false);
  exception when foreign_key_violation then insert into _r values ('quadro da UBS não aponta planta da Serra', true); end;
  delete from public.planta_quantitativos where obra_id = serra; get diagnostics n = row_count;
  insert into _r values ('gerente não apaga quadro da Serra', n = 0);
  delete from public.planta_quantitativos where id = q_ger; get diagnostics n = row_count;
  insert into _r values ('gerente apaga célula do quadro da UBS', n = 1);
  reset role;

  -- ── Engenheiro (admin) ──
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.obras; insert into _r values ('engenheiro vê as duas obras', n >= 2);
  select count(*) into n from public.medicoes; insert into _r values ('engenheiro vê medições', n > 0);
  select count(*) into n from public.profiles; insert into _r values ('engenheiro vê todos os perfis', n >= 5);
  update public.obras set nome = nome where id = ubs; get diagnostics n = row_count;
  insert into _r values ('engenheiro edita a obra', n = 1);
  begin
    delete from public.obras where id = ubs;
    insert into _r values ('nem o engenheiro apaga obra com lançamentos', false);
  exception when foreign_key_violation then insert into _r values ('nem o engenheiro apaga obra com lançamentos', true); end;
  declare vazia uuid; begin
    insert into public.obras (nome, codigo, tipo, cidade, data_inicio, situacao)
      values ('Obra vazia T', 'VAZIA-T', 'Licitação', 'Natal', '2026-01-10', 'Em andamento') returning id into vazia;
    insert into public.membros (obra_id, profile_id) values (vazia, ger);
    delete from public.obras where id = vazia; get diagnostics n = row_count;
    insert into _r values ('engenheiro apaga obra vazia', n = 1);
    select count(*) into n from public.membros where obra_id = vazia;
    insert into _r values ('a lista de acesso da obra apagada vai junto', n = 0);
  end;
  delete from public.rdos where status = 'Fechado'; get diagnostics n = row_count;
  insert into _r values ('nem o engenheiro apaga diário fechado', n = 0);
  begin
    update public.profiles set status = 'bloqueado' where id = ger;
    insert into _r values ('nem o engenheiro muda situação pelo navegador', false);
  exception when insufficient_privilege then insert into _r values ('nem o engenheiro muda situação pelo navegador', true); end;
  insert into _r values ('engenheiro abre nota fiscal', privado.pode_foto(ubs || '/nota-fiscal/' || gen_random_uuid() || '.jpg'));
  insert into _r values ('engenheiro abre nota fiscal em PDF', privado.pode_foto(ubs || '/nota-fiscal/' || gen_random_uuid() || '.pdf'));
  select count(*) into n from storage.objects where name = arq_pdf; insert into _r values ('engenheiro lê a nota em PDF que o gerente mandou', n = 1);
  delete from storage.objects where name = arq_pdf; get diagnostics n = row_count;
  insert into _r values ('engenheiro apaga a nota em PDF', n = 1);
  insert into _r values ('engenheiro não abre PDF no diário', not privado.pode_foto(ubs || '/diario/' || gen_random_uuid() || '.pdf'));
  insert into _r values ('engenheiro não abre PDF como planta', not privado.pode_foto(ubs || '/plantas/' || gen_random_uuid() || '.pdf'));
  select count(*) into n from storage.objects where name = arq_nota; insert into _r values ('engenheiro lê a foto da nota que o gerente mandou', n = 1);
  delete from storage.objects where name = arq_nota; get diagnostics n = row_count;
  insert into _r values ('engenheiro apaga a foto da nota', n = 1);
  select count(*) into n from public.notas_entrada where id in (nota_adm, nota_serra, nota_ger); insert into _r values ('engenheiro vê as notas das duas obras', n = 3);
  update public.notas_entrada set fornecedor = 'Mudado T' where id = nota_ger; get diagnostics n = row_count;
  insert into _r values ('engenheiro edita nota', n = 1);
  delete from public.notas_entrada where id = nota_ger; get diagnostics n = row_count;
  insert into _r values ('engenheiro apaga nota com linha', n = 1);
  select count(*) into n from public.movimentos_estoque where nota_id = nota_ger; insert into _r values ('as linhas da nota apagada vão junto', n = 0);
  select count(*) into n from public.plantas_visuais where id in (pl_ubs, pl_serra); insert into _r values ('engenheiro vê as plantas das duas obras', n = 2);
  delete from public.plantas_visuais where id = pl_ubs; get diagnostics n = row_count;
  insert into _r values ('engenheiro apaga planta', n = 1);
  select count(*) into n from public.planta_marcacoes where planta_id = pl_ubs; insert into _r values ('as marcações da planta apagada vão junto', n = 0);
  select count(*) into n from public.planta_quantitativos where planta_id = pl_ubs; insert into _r values ('o quadro de peças da planta apagada vai junto', n = 0);
  reset role;

  select count(*), count(*) filter (where ok) into total, certos from _r;
  select coalesce(string_agg('  ✗ ' || caso, E'\n'), '') into falhas from _r where not ok;
  raise exception E'RESULTADO: % de % (tudo desfeito)\n%', certos, total, falhas;
end
$$;
