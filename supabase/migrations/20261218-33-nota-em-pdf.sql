-- Nota em PDF (decidido pelo Israel em 18/12/2026: docs/superpowers/specs/2026-12-17-etiqueta-qr-entrada-avulsa-design.md).
-- A nota fiscal chega em PDF (DANFE por e-mail), não só em foto. O PDF é guardado como veio, em
-- <obra_id>/nota-fiscal/<id>.pdf, até 10 MB (o limite da pasta, migration -27).
--
-- A lista de tipos da pasta é global (vale para diario e plantas também): quem restringe o PDF à nota
-- é a regra do caminho. Fora de nota-fiscal, .pdf continua recusado. Abrir e apagar continuam só do
-- Engenheiro; o Gerente manda.
--
-- Também (achado da revisão da -32): a foto da nota tem que estar na pasta nota-fiscal da PRÓPRIA obra.

update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'application/pdf']
 where id = 'fotos';

-- Igual à da migration -27, só que a nota fiscal aceita .jpg ou .pdf.
create or replace function privado.pode_foto(nome text) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  partes text[] := string_to_array(nome, '/');
  perfil text := privado.meu_perfil();
  uuid_re constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
begin
  if perfil is null or perfil not in ('admin_master', 'gerente') then return false; end if;
  if coalesce(array_length(partes, 1), 0) <> 3 or partes[1] !~ ('^' || uuid_re || '$') then
    return false;
  end if;
  -- A planta pode ser PNG; a nota fiscal, PDF; as fotos do diário continuam sendo <uuid>.jpg.
  if partes[2] = 'plantas' then
    if partes[3] !~ ('^' || uuid_re || '\.(jpg|png)$') then return false; end if;
  elsif partes[2] = 'nota-fiscal' then
    if partes[3] !~ ('^' || uuid_re || '\.(jpg|pdf)$') then return false; end if;
  elsif partes[3] !~ ('^' || uuid_re || '\.jpg$') then
    return false;
  end if;
  if not privado.vejo_obra(partes[1]::uuid) then return false; end if;
  if partes[2] in ('diario', 'plantas') then return true; end if;
  if partes[2] = 'nota-fiscal' then return perfil = 'admin_master'; end if;
  return false;
end
$$;

-- Mandar: pode_foto, ou a pasta nota-fiscal (.jpg ou .pdf) para a equipe na obra que ela vê.
create or replace function privado.pode_mandar_foto(nome text) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  partes text[] := string_to_array(nome, '/');
  uuid_re constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
begin
  if privado.pode_foto(nome) then return true; end if;
  if coalesce(array_length(partes, 1), 0) <> 3 or partes[1] !~ ('^' || uuid_re || '$')
     or partes[2] <> 'nota-fiscal' or partes[3] !~ ('^' || uuid_re || '\.(jpg|pdf)$') then
    return false;
  end if;
  return privado.sou_equipe() and privado.vejo_obra(partes[1]::uuid);
end
$$;

-- A foto da nota mora na pasta nota-fiscal da mesma obra da nota (jpg ou pdf; nenhuma linha existente viola).
alter table public.notas_entrada add constraint notas_entrada_foto_da_obra
  check (foto like obra_id::text || '/nota-fiscal/%');
