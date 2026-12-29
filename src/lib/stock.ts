import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Todo movimiento de stock de la web pasa por acá.
 *
 * El stock vive en `product_variantes` y cada cambio queda en el libro
 * `stock_movimientos` (lo escribe un trigger de la base, ver
 * supabase/stock-movimientos.sql). Lo que se manda desde acá es el contexto:
 * qué fue, a qué compra/venta/orden corresponde y quién lo hizo, para que el
 * libro diga algo más que "cambió el número".
 */

/** Qué movió el stock. Es lo que figura en la columna `tipo` del libro. */
export type TipoMovimiento =
  | "compra"
  | "venta"
  | "orden_produccion"
  | "orden_web"
  | "perdida";

export type ContextoStock = {
  tipo: TipoMovimiento;
  /** Id de la compra, venta u orden que lo causó. */
  ref?: string | null;
  detalle?: string;
  usuario?: string;
};

/** Lo mínimo de un ítem para mover stock: qué variante y cuánto. */
export type LineaStock = {
  product_id?: string | null;
  talle?: string | null;
  color?: string | null;
  cantidad: number;
};

/**
 * Llama a la función de stock con el contexto. Si la base todavía tiene la
 * versión sin contexto (no se corrió stock-movimientos.sql), PostgREST no la
 * encuentra con esos parámetros (PGRST202): se reintenta con los 4 de
 * siempre, así el stock se sigue moviendo aunque sin registro.
 */
async function llamar(
  supabase: SupabaseClient,
  funcion: "sumar_stock_variante" | "descontar_stock_variante",
  params: ReturnType<typeof parametros>,
) {
  const res = await supabase.rpc(funcion, params);
  if (res.error?.code !== "PGRST202") return res;
  const { p_product_id, p_talle, p_color, p_cantidad } = params;
  return supabase.rpc(funcion, { p_product_id, p_talle, p_color, p_cantidad });
}

function parametros(
  linea: { product_id: string; talle?: string | null; color?: string | null },
  cantidad: number,
  ctx: ContextoStock,
) {
  return {
    p_product_id: linea.product_id,
    p_talle: linea.talle ?? "",
    p_color: linea.color ?? "",
    p_cantidad: cantidad,
    p_tipo: ctx.tipo,
    p_ref: ctx.ref ?? null,
    p_detalle: ctx.detalle ?? "",
    p_usuario: ctx.usuario ?? "",
  };
}

/** Suma stock a una variante (la crea si falta). */
export async function sumarStock(
  supabase: SupabaseClient,
  linea: LineaStock,
  ctx: ContextoStock,
) {
  if (!linea.product_id || linea.cantidad <= 0) return;
  const { error } = await llamar(
    supabase,
    "sumar_stock_variante",
    parametros({ ...linea, product_id: linea.product_id }, linea.cantidad, ctx),
  );
  if (error) throw new Error(`No se pudo sumar stock: ${error.message}`);
}

/**
 * Descuenta stock de una variante, sin bajar de 0. Devuelve cuánto NO se
 * pudo descontar porque no había: eso queda en el libro como faltante.
 */
export async function descontarStock(
  supabase: SupabaseClient,
  linea: LineaStock,
  ctx: ContextoStock,
): Promise<number> {
  if (!linea.product_id || linea.cantidad <= 0) return 0;
  const { data, error } = await llamar(
    supabase,
    "descontar_stock_variante",
    parametros({ ...linea, product_id: linea.product_id }, linea.cantidad, ctx),
  );
  if (error) throw new Error(`No se pudo descontar stock: ${error.message}`);
  return typeof data === "number" ? data : 0;
}

/** Stock actual de una variante (talle + color). Si no existe, es 0. */
export async function stockVariante(
  supabase: SupabaseClient,
  productId: string,
  talle: string | null,
  color: string | null,
): Promise<number> {
  const { data } = await supabase
    .from("product_variantes")
    .select("stock")
    .eq("product_id", productId)
    .eq("talle", talle || "")
    .eq("color", color || "")
    .maybeSingle();
  return data?.stock ?? 0;
}

/**
 * Aplica SOLO la diferencia entre dos versiones de los ítems de una compra o
 * una venta.
 *
 * Antes, editar era "devolver todo lo viejo y aplicar todo lo nuevo". Como
 * descontar no baja de 0, si de esa compra ya se había vendido algo, la
 * devolución quedaba corta y la re-suma inflaba el stock (así se infló la
 * compra del 25/09/2026). Con la diferencia, editar una compra sin cambiar
 * cantidades no mueve nada.
 *
 * `signo`: +1 si los ítems suman stock (compras), -1 si lo restan (ventas).
 * Para dar de alta, `antes` va vacío; para borrar, `despues` va vacío.
 */
export async function aplicarDiferencia(
  supabase: SupabaseClient,
  antes: LineaStock[],
  despues: LineaStock[],
  signo: 1 | -1,
  ctx: ContextoStock,
): Promise<number> {
  const clave = (l: LineaStock) =>
    JSON.stringify([l.product_id, l.talle ?? "", l.color ?? ""]);
  const deltas = new Map<string, { linea: LineaStock; delta: number }>();
  const acumular = (l: LineaStock, factor: number) => {
    if (!l.product_id || !l.cantidad) return;
    const k = clave(l);
    const actual = deltas.get(k) ?? { linea: l, delta: 0 };
    actual.delta += factor * l.cantidad * signo;
    deltas.set(k, actual);
  };
  antes.forEach((l) => acumular(l, -1));
  despues.forEach((l) => acumular(l, 1));

  let faltante = 0;
  for (const { linea, delta } of deltas.values()) {
    if (delta > 0) await sumarStock(supabase, { ...linea, cantidad: delta }, ctx);
    else if (delta < 0)
      faltante += await descontarStock(
        supabase,
        { ...linea, cantidad: -delta },
        ctx,
      );
  }
  return faltante;
}

/**
 * Descuenta lo que le falta a una orden de producción que todavía no tomó su
 * prenda del stock (tomada sin stock, o pedido de WhatsApp).
 *
 * Con `forzar`, descuenta todo lo pendiente aunque no alcance: es para cuando
 * la prenda ya salió en la realidad (se vendió). Lo que no había queda en el
 * libro como faltante, en vez de perderse. Sin `forzar`, toma solo lo que
 * hay. Devuelve cuántas unidades siguen pendientes en la orden.
 */
export async function asignarStockPendiente(
  supabase: SupabaseClient,
  orden: {
    id: string;
    numero?: number | null;
    product_id: string | null;
    talle: string | null;
    color: string | null;
    stock_pendiente?: number | null;
  },
  usuario: string,
  forzar = false,
): Promise<number> {
  const pendiente = orden.stock_pendiente ?? 0;
  if (pendiente <= 0 || !orden.product_id) return 0;

  const asignar = forzar
    ? pendiente
    : Math.min(
        await stockVariante(supabase, orden.product_id, orden.talle, orden.color),
        pendiente,
      );
  if (asignar <= 0) return pendiente;

  await descontarStock(
    supabase,
    { ...orden, cantidad: asignar },
    {
      tipo: "orden_produccion",
      ref: orden.id,
      detalle: orden.numero
        ? `Orden #${String(orden.numero).padStart(5, "0")} (prenda pendiente)`
        : "Prenda pendiente de la orden",
      usuario,
    },
  );
  await supabase
    .from("ordenes_produccion")
    .update({ stock_pendiente: pendiente - asignar })
    .eq("id", orden.id);
  return pendiente - asignar;
}
