-- Entrada com nota (decidido pelo Israel em 17/12/2026: docs/superpowers/specs/2026-12-17-etiqueta-qr-entrada-avulsa-design.md).
-- O material comprado sem pedido entra no estoque com a foto da nota fiscal (ou cupom) como comprovante.
--
-- notas_entrada: o cabeçalho (obra, data, caminho da foto no Storage, fornecedor e nº opcionais). Sem campo
--   de valor: o preço fica só na foto, que só o Engenheiro abre.
-- movimentos_estoque.nota_id: cada linha da nota é uma Entrada com origem 'Nota' (texto IDÊNTICO ao de
--   src/lib/listas.js, ORIGENS_MOVIMENTO). Apagar a nota leva as linhas; a trava da migration -07 roda em
--   cada linha apagada e recusa se algum saldo ficar negativo.
--
-- Quem pode (quadro, estoque.entrada_nota / ver_foto_nota / apagar_nota, 17/12/2026):
--   ler e lançar nota: a equipe (Engenheiro e Gerente) nas obras que vê. A linha 'Nota' o Gerente lança pela
--     regra "equipe_cria" de movimentos_estoque que já existe; mudar ou apagar linha que não é de pedido
--     continua só do Engenheiro (migrations -18 e -20).
--   editar e apagar nota: o Engenheiro. A exceção é o "desfazer" do Gerente: quem lançou apaga a própria nota
--     enquanto ela não tem nenhuma linha (gravou o cabeçalho e as linhas falharam).
--   a foto: mandar, a equipe (pasta <obra>/nota-fiscal/); abrir e apagar, só o Engenheiro (privado.pode_foto,
--     que não muda).

create table public.notas_entrada (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references public.obras (id),
  data date not null,
  foto text not null check (length(trim(foto)) > 0),
  fornecedor text,
  numero text,
  criado_por uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notas_entrada_id_obra unique (id, obra_id)
);
create index notas_entrada_obra_data_idx on public.notas_entrada (obra_id, data);

alter table public.notas_entrada enable row level security;
grant select, insert, update, delete on public.notas_entrada to authenticated, service_role;
revoke all on public.notas_entrada from anon;

-- O carimbo das outras tabelas (migration -14): quem lançou é quem está logado, e ninguém troca depois.
create trigger notas_entrada_carimbo before insert or update on public.notas_entrada
  for each row execute function privado.carimbar();

-- ── As linhas da nota em movimentos_estoque ──────────────────────────────────────────────────
alter table public.movimentos_estoque add column nota_id uuid;
-- A linha é da mesma obra da nota; apagar a nota leva as linhas dela.
alter table public.movimentos_estoque add constraint movimentos_estoque_nota_fkey
  foreign key (nota_id, obra_id) references public.notas_entrada (id, obra_id) on delete cascade;
create index movimentos_estoque_nota_idx on public.movimentos_estoque (nota_id, obra_id);

alter table public.movimentos_estoque drop constraint movimentos_estoque_origem_check;
alter table public.movimentos_estoque add constraint movimentos_estoque_origem_check
  check (origem in ('Pedido', 'Manual', 'Nota'));
-- Linha 'Nota' sempre aponta a nota, e só ela aponta; nota só dá Entrada.
alter table public.movimentos_estoque add constraint movimentos_nota_tem_nota
  check ((origem = 'Nota') = (nota_id is not null));
alter table public.movimentos_estoque add constraint movimentos_nota_so_entrada
  check (origem <> 'Nota' or tipo = 'Entrada');

-- ── Regras de notas_entrada (depois da coluna nota_id, que a regra de apagar consulta) ───────────
create policy "equipe_le" on public.notas_entrada for select to authenticated
  using ((select privado.sou_equipe()) and privado.vejo_obra(obra_id));
create policy "equipe_cria" on public.notas_entrada for insert to authenticated
  with check ((select privado.sou_equipe()) and privado.vejo_obra(obra_id));
create policy "admin_edita" on public.notas_entrada for update to authenticated
  using ((select privado.sou_admin())) with check ((select privado.sou_admin()));
create policy "admin_apaga_ou_quem_lancou_vazia" on public.notas_entrada for delete to authenticated
  using ((select privado.sou_admin())
         or ((select privado.sou_equipe()) and privado.vejo_obra(obra_id)
             and criado_por = (select auth.uid())
             and not exists (select 1 from public.movimentos_estoque m where m.nota_id = notas_entrada.id)));

-- ── Storage: o Gerente manda a foto da nota, mas não abre nem apaga ───────────────────────────
-- privado.pode_foto (migration -27) continua valendo para abrir e apagar (nota fiscal, só o Engenheiro).
-- Mandar passa a ser pode_foto OU a pasta nota-fiscal para a equipe, nas mesmas checagens de formato
-- (<obra_id>/nota-fiscal/<uuid>.jpg, obra que a pessoa vê).
create function privado.pode_mandar_foto(nome text) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  partes text[] := string_to_array(nome, '/');
  uuid_re constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
begin
  if privado.pode_foto(nome) then return true; end if;
  if coalesce(array_length(partes, 1), 0) <> 3 or partes[1] !~ ('^' || uuid_re || '$')
     or partes[2] <> 'nota-fiscal' or partes[3] !~ ('^' || uuid_re || '\.jpg$') then
    return false;
  end if;
  return privado.sou_equipe() and privado.vejo_obra(partes[1]::uuid);
end
$$;
revoke execute on function privado.pode_mandar_foto(text) from public, anon;
grant execute on function privado.pode_mandar_foto(text) to authenticated, service_role;

drop policy "fotos_mandar" on storage.objects;
create policy "fotos_mandar" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and privado.pode_mandar_foto(name));
