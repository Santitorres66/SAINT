-- ============================================================
--  SAINT · Libro de movimientos de stock
--  Pegar TODO esto en: Supabase → SQL Editor → New query → Run
--  (Ejecutar DESPUÉS de stock-upsert-variantes.sql y stock-correcciones.sql,
--   y ANTES de publicar la versión de la web que lo usa)
-- ============================================================
--
--  Hasta ahora el stock era solo un número: cuando no coincidía con el
--  depósito no había forma de saber qué lo había movido. La conciliación del
--  2026-12-28 tuvo que reconstruirlo a mano y encontró dos agujeros:
--
--  * Descontar nunca baja de 0. Si salía una prenda con la variante en 0, esa
--    salida no quedaba en ningún lado, y cuando después entraba la compra el
--    stock quedaba inflado.
--  * Cambios que no dejan rastro: stock inicial de la ficha, variantes
--    borradas, pérdidas, órdenes borradas.
--
--  Ahora cada cambio de stock de una variante, venga de donde venga (una
--  función, la ficha del producto o un UPDATE a mano), queda en
--  stock_movimientos. Lo escribe un trigger, así que no hay forma de mover el
--  stock sin que quede registrado. Las funciones de stock le pasan el
--  contexto (qué fue, a qué compra/venta/orden corresponde, quién).
--
--  Se puede correr más de una vez.

-- 1) EL LIBRO ------------------------------------------------------------
create table if not exists public.stock_movimientos (
  id             uuid primary key default gen_random_uuid(),
  -- Sin FK a propósito: el registro tiene que sobrevivir aunque se borre el
  -- producto (justamente ahí es cuando más importa saber qué pasó).
  product_id     uuid not null,
  producto       text not null default '',
  talle          text not null default '',
  color          text not null default '',
  -- Lo que cambió el stock: positivo entra, negativo sale.
  cantidad       int  not null,
  -- Lo que se quiso sacar y no había (el stock no baja de 0). Distinto de 0
  -- quiere decir que el sistema y el depósito ya no coinciden.
  faltante       int  not null default 0,
  stock_anterior int  not null,
  stock_nuevo    int  not null,
  -- compra | venta | orden_produccion | orden_web | perdida | correccion |
  -- ficha (cambio directo: ficha del producto o SQL) | apertura
  tipo           text not null default 'ficha',
  -- Id de la compra, venta, orden de producción u orden web que lo causó.
  ref_id         uuid,
  detalle        text not null default '',
  usuario        text not null default '',
  created_at     timestamptz not null default now()
);

create index if not exists idx_stock_mov_variante
  on public.stock_movimientos (product_id, talle, color, created_at desc);
create index if not exists idx_stock_mov_ref
  on public.stock_movimientos (ref_id);

-- 2) SEGURIDAD (RLS) -----------------------------------------------------
-- Solo el admin lo lee. Nadie lo escribe a mano: lo escribe el trigger.
alter table public.stock_movimientos enable row level security;
drop policy if exists "admin lee movimientos" on public.stock_movimientos;
create policy "admin lee movimientos" on public.stock_movimientos
  for select to authenticated using (true);

-- 3) CONTEXTO DEL MOVIMIENTO ---------------------------------------------
-- Las funciones de stock lo fijan antes de tocar la variante y el trigger lo
-- lee. Vale solo para la transacción en curso (cada llamada desde la web es
-- una transacción), así que no se "pega" al movimiento siguiente.
create or replace function public.stock_contexto(
  p_tipo text, p_ref uuid, p_detalle text, p_usuario text, p_faltante int)
returns void language plpgsql as $$
begin
  perform set_config('saint.mov_tipo',     coalesce(p_tipo, ''), true);
  perform set_config('saint.mov_ref',      coalesce(p_ref::text, ''), true);
  perform set_config('saint.mov_detalle',  coalesce(p_detalle, ''), true);
  perform set_config('saint.mov_usuario',  coalesce(p_usuario, ''), true);
  perform set_config('saint.mov_faltante', coalesce(p_faltante, 0)::text, true);
end;
$$;

-- 4) EL TRIGGER ----------------------------------------------------------
create or replace function public.trg_stock_movimiento()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_tipo  text := coalesce(nullif(current_setting('saint.mov_tipo', true), ''), 'ficha');
  v_ref   uuid := nullif(current_setting('saint.mov_ref', true), '')::uuid;
  v_det   text := coalesce(current_setting('saint.mov_detalle', true), '');
  v_usr   text := coalesce(nullif(current_setting('saint.mov_usuario', true), ''),
                           auth.jwt() ->> 'email', '');
  v_falt  int  := coalesce(nullif(current_setting('saint.mov_faltante', true), '')::int, 0);
  v_nom   text;
begin
  if tg_op = 'INSERT' then
    if new.stock <> 0 or v_falt <> 0 then
      select nombre into v_nom from products where id = new.product_id;
      insert into stock_movimientos (product_id, producto, talle, color, cantidad,
        faltante, stock_anterior, stock_nuevo, tipo, ref_id, detalle, usuario)
      values (new.product_id, coalesce(v_nom, ''), new.talle, new.color, new.stock,
        v_falt, 0, new.stock, v_tipo, v_ref, v_det, v_usr);
    end if;
    return null;
  end if;

  if tg_op = 'DELETE' then
    if old.stock <> 0 then
      select nombre into v_nom from products where id = old.product_id;
      insert into stock_movimientos (product_id, producto, talle, color, cantidad,
        faltante, stock_anterior, stock_nuevo, tipo, ref_id, detalle, usuario)
      values (old.product_id, coalesce(v_nom, ''), old.talle, old.color, -old.stock,
        0, old.stock, 0, v_tipo, v_ref,
        coalesce(nullif(v_det, ''), 'Se borró la variante'), v_usr);
    end if;
    return null;
  end if;

  -- UPDATE. Si la fila cambió de producto/talle/color (unificar productos),
  -- es una salida de la variante vieja y una entrada en la nueva.
  if (old.product_id, old.talle, old.color) is distinct from
     (new.product_id, new.talle, new.color) then
    if old.stock <> 0 then
      select nombre into v_nom from products where id = old.product_id;
      insert into stock_movimientos (product_id, producto, talle, color, cantidad,
        faltante, stock_anterior, stock_nuevo, tipo, ref_id, detalle, usuario)
      values (old.product_id, coalesce(v_nom, ''), old.talle, old.color, -old.stock,
        0, old.stock, 0, v_tipo, v_ref, 'Movido a otra variante', v_usr);
    end if;
    if new.stock <> 0 then
      select nombre into v_nom from products where id = new.product_id;
      insert into stock_movimientos (product_id, producto, talle, color, cantidad,
        faltante, stock_anterior, stock_nuevo, tipo, ref_id, detalle, usuario)
      values (new.product_id, coalesce(v_nom, ''), new.talle, new.color, new.stock,
        0, 0, new.stock, v_tipo, v_ref, 'Movido desde otra variante', v_usr);
    end if;
    return null;
  end if;

  if new.stock <> old.stock or v_falt <> 0 then
    select nombre into v_nom from products where id = new.product_id;
    insert into stock_movimientos (product_id, producto, talle, color, cantidad,
      faltante, stock_anterior, stock_nuevo, tipo, ref_id, detalle, usuario)
    values (new.product_id, coalesce(v_nom, ''), new.talle, new.color,
      new.stock - old.stock, v_falt, old.stock, new.stock, v_tipo, v_ref, v_det, v_usr);
  end if;
  return null;
end;
$$;

drop trigger if exists trg_stock_movimiento on public.product_variantes;
create trigger trg_stock_movimiento
  after insert or update or delete on public.product_variantes
  for each row execute function public.trg_stock_movimiento();

-- 5) FUNCIONES DE STOCK CON CONTEXTO --------------------------------------
-- Se reemplazan las de 4 parámetros por otras con el contexto opcional. Las
-- viejas se borran primero: si quedaran las dos, una llamada con 4 datos no
-- sabría cuál usar. Las llamadas viejas siguen funcionando igual.
drop function if exists public.sumar_stock_variante(uuid, text, text, int);
drop function if exists public.descontar_stock_variante(uuid, text, text, int);

-- Suma stock a una variante. Si no existe, la crea.
create or replace function public.sumar_stock_variante(
  p_product_id uuid, p_talle text, p_color text, p_cantidad int,
  p_tipo text default null, p_ref uuid default null,
  p_detalle text default null, p_usuario text default null)
returns void language plpgsql as $$
declare
  v_talle text := coalesce(p_talle, '');
  v_color text := coalesce(p_color, '');
begin
  perform public.stock_contexto(p_tipo, p_ref, p_detalle, p_usuario, 0);

  insert into public.product_variantes (product_id, talle, color, stock)
  values (p_product_id, v_talle, v_color, greatest(p_cantidad, 0))
  on conflict (product_id, talle, color)
  do update set stock = public.product_variantes.stock + greatest(p_cantidad, 0);

  -- Si el talle o el color no figuraban en el producto, se agregan para que
  -- la variante se pueda elegir en los formularios.
  update public.products
  set talles  = case when v_talle <> '' and not (v_talle = any(talles))
                     then talles || v_talle else talles end,
      colores = case when v_color <> '' and not (v_color = any(colores))
                     then colores || v_color else colores end
  where id = p_product_id;
end;
$$;

-- Descuenta stock de una variante, sin bajar de cero. Lo que no se pudo
-- descontar queda registrado como faltante en el movimiento, y también se
-- devuelve, para que quien llama pueda avisar.
create or replace function public.descontar_stock_variante(
  p_product_id uuid, p_talle text, p_color text, p_cantidad int,
  p_tipo text default null, p_ref uuid default null,
  p_detalle text default null, p_usuario text default null)
returns int language plpgsql as $$
declare
  v_talle  text := coalesce(p_talle, '');
  v_color  text := coalesce(p_color, '');
  v_actual int;
  v_falt   int;
begin
  select stock into v_actual from public.product_variantes
   where product_id = p_product_id and talle = v_talle and color = v_color
   for update;
  v_falt := greatest(greatest(p_cantidad, 0) - coalesce(v_actual, 0), 0);

  perform public.stock_contexto(p_tipo, p_ref, p_detalle, p_usuario, v_falt);

  insert into public.product_variantes (product_id, talle, color, stock)
  values (p_product_id, v_talle, v_color, 0)
  on conflict (product_id, talle, color)
  do update set stock = greatest(public.product_variantes.stock - greatest(p_cantidad, 0), 0);

  return v_falt;
end;
$$;

-- La corrección manual queda en el libro como "correccion", con su motivo.
create or replace function public.corregir_stock_variante(
  p_product_id uuid,
  p_talle      text,
  p_color      text,
  p_stock_nuevo int,
  p_motivo     text,
  p_usuario    text default '')
returns int language plpgsql as $$
declare
  v_talle    text := coalesce(p_talle, '');
  v_color    text := coalesce(p_color, '');
  v_anterior int;
begin
  if p_motivo is null or btrim(p_motivo) = '' then
    raise exception 'El motivo de la corrección es obligatorio.';
  end if;
  if p_stock_nuevo is null or p_stock_nuevo < 0 then
    raise exception 'El stock corregido no puede ser negativo.';
  end if;

  perform public.stock_contexto('correccion', null, btrim(p_motivo), p_usuario, 0);

  select stock into v_anterior
    from public.product_variantes
   where product_id = p_product_id
     and talle = v_talle
     and color = v_color
   for update;

  if v_anterior is null then
    insert into public.product_variantes (product_id, talle, color, stock)
    values (p_product_id, v_talle, v_color, p_stock_nuevo);
    v_anterior := 0;
  else
    update public.product_variantes
       set stock = p_stock_nuevo
     where product_id = p_product_id
       and talle = v_talle
       and color = v_color;
  end if;

  if p_stock_nuevo <> v_anterior then
    insert into public.stock_correcciones (
      product_id, talle, color,
      stock_anterior, stock_nuevo, diferencia,
      motivo, usuario)
    values (
      p_product_id, v_talle, v_color,
      v_anterior, p_stock_nuevo, p_stock_nuevo - v_anterior,
      btrim(p_motivo), coalesce(p_usuario, ''));
  end if;

  return p_stock_nuevo - v_anterior;
end;
$$;

-- 6) APERTURA -------------------------------------------------------------
-- El libro arranca con el stock de hoy de cada variante: desde acá, el stock
-- de una variante es siempre la suma de sus movimientos. Solo la primera vez.
insert into public.stock_movimientos
  (product_id, producto, talle, color, cantidad, stock_anterior, stock_nuevo,
   tipo, detalle)
select v.product_id, p.nombre, v.talle, v.color, v.stock, 0, v.stock,
       'apertura', 'Stock al empezar el registro de movimientos'
  from public.product_variantes v
  join public.products p on p.id = v.product_id
 where v.stock <> 0
   and not exists (select 1 from public.stock_movimientos where tipo = 'apertura');

-- 7) PEDIDOS DE WHATSAPP YA CARGADOS -------------------------------------
-- Entraban sin descontar la prenda y sin marcarla como pendiente: al
-- venderlos la prenda nunca salía del stock, y al borrarlos se devolvía una
-- que nunca había salido. Los que siguen abiertos quedan con la prenda
-- pendiente, igual que los nuevos.
update public.ordenes_produccion
   set stock_pendiente = cantidad
 where pedido_referencia like 'WEB-%'
   and product_id is not null
   and venta_id is null
   and estado in ('pendiente', 'en_produccion', 'fabricado', 'entregado')
   and coalesce(stock_pendiente, 0) = 0;

-- ¡Listo! Para controlar que todo cierra (tiene que dar 0 filas):
--
--   select v.product_id, v.talle, v.color, v.stock, coalesce(sum(m.cantidad), 0) libro
--     from product_variantes v
--     left join stock_movimientos m
--       on m.product_id = v.product_id and m.talle = v.talle and m.color = v.color
--    group by 1, 2, 3, 4
--   having v.stock <> coalesce(sum(m.cantidad), 0);
--
-- Y para ver lo que se quiso sacar sin que hubiera:
--
--   select created_at, producto, talle, color, tipo, faltante, detalle
--     from stock_movimientos where faltante > 0 order by created_at desc;
