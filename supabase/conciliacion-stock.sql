-- ============================================================
--  SAINT · Conciliación de stock por variante
--  Pegar en: Supabase → SQL Editor → New query → Run
-- ============================================================
--
--  Es una CONSULTA: no modifica nada. Se puede correr las veces que haga falta.
--
--  No hay un libro de movimientos de stock, así que se reconstruye: para cada
--  variante (producto + talle + color) se parte del último conteo (la última
--  corrección manual) o de cero si nunca se contó, y se le suman las compras
--  y se le restan las órdenes de producción creadas después. Eso es el
--  "teórico"; "dif" es lo que hay hoy menos el teórico.
--
--    dif > 0  → hay más stock del que explican los movimientos
--    dif < 0  → falta stock
--
--  Qué no ve: el stock inicial cargado en la ficha del producto (no deja
--  registro), las pérdidas cargadas con "Registrar pérdida" y las órdenes
--  borradas (devuelven la prenda y desaparecen). Las ventas que no vienen de
--  producción y las órdenes web pagadas hoy suman 0; si empiezan a usarse,
--  hay que agregarlas acá.

with mov as (
  select (it->>'product_id')::uuid pid, coalesce(it->>'talle','') t,
         coalesce(it->>'color','') c, (it->>'cantidad')::int q,
         co.created_at ts, 'compra' tipo
    from public.compras co
    cross join lateral jsonb_array_elements(co.items) it
   where coalesce(it->>'tipo','mercaderia') = 'mercaderia'
     and it->>'product_id' is not null
  union all
  -- Las órdenes de WhatsApp (WEB-xxxx) y las web pagadas no descuentan al
  -- crearse la orden, así que no se cuentan como salida.
  select product_id, coalesce(talle,''), coalesce(color,''),
         -(cantidad - coalesce(stock_pendiente,0)), created_at, 'op'
    from public.ordenes_produccion
   where product_id is not null
     and coalesce(pedido_referencia,'') not like 'WEB-%'
     and coalesce(pedido_referencia,'') not like 'Venta web%'
),
ult as (
  select distinct on (product_id, talle, color)
         product_id pid, talle t, color c, stock_nuevo base, created_at ts
    from public.stock_correcciones
   order by product_id, talle, color, created_at desc
),
keys as (
  select pid, t, c from mov
  union select product_id, talle, color from public.product_variantes
  union select pid, t, c from ult
),
r as (
  select k.pid, p.nombre, k.t, k.c, u.base, u.ts::date ult_conteo,
         coalesce((select sum(q) from mov m where m.pid=k.pid and m.t=k.t and m.c=k.c
                    and m.tipo='compra' and (u.ts is null or m.ts > u.ts)), 0) compras,
         coalesce((select sum(q) from mov m where m.pid=k.pid and m.t=k.t and m.c=k.c
                    and m.tipo='op' and (u.ts is null or m.ts > u.ts)), 0) salidas,
         coalesce(v.stock, 0) hoy
    from keys k
    join public.products p on p.id = k.pid
    left join ult u on u.pid=k.pid and u.t=k.t and u.c=k.c
    left join public.product_variantes v
           on v.product_id=k.pid and v.talle=k.t and v.color=k.c
)
select nombre as producto, t as talle, c as color,
       base as ultimo_conteo, ult_conteo as fecha_conteo,
       compras, salidas,
       coalesce(base,0) + compras + salidas as teorico,
       hoy,
       hoy - (coalesce(base,0) + compras + salidas) as dif
  from r
 where hoy - (coalesce(base,0) + compras + salidas) <> 0
 order by abs(hoy - (coalesce(base,0) + compras + salidas)) desc, nombre, talle, color;
