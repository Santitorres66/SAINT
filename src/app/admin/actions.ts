"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type {
  ProductInput,
  ActionResult,
  VarianteInput,
  CorreccionInput,
} from "@/lib/types";
import { descontarStock } from "@/lib/stock";

/**
 * Server Actions del panel admin: crear, editar, borrar y activar/desactivar.
 * Todas escriben con el cliente de servidor (que lleva la sesión del admin),
 * así RLS permite la operación solo si hay un usuario autenticado.
 *
 * Tras cada cambio revalidamos las rutas públicas para que la web se
 * actualice automáticamente.
 */

/** Revalida la web pública (home, tienda y el detalle del producto tocado). */
function revalidarPublico(id?: string) {
  revalidatePath("/");
  revalidatePath("/tienda");
  if (id) revalidatePath(`/producto/${id}`);
  revalidatePath("/admin");
  revalidatePath("/admin/productos");
}

/** Verifica que haya un admin logueado antes de escribir. */
async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

/** Normaliza y valida los datos del formulario. Devuelve error legible o null. */
function validar(input: ProductInput): string | null {
  if (!input.nombre?.trim()) return "El nombre del producto es obligatorio.";
  if (!input.categoria) return "Elegí una categoría.";
  if (Number.isNaN(input.precio) || input.precio < 0)
    return "El precio tiene que ser un número válido (0 o mayor).";
  if (Number.isNaN(input.stock) || input.stock < 0)
    return "El stock tiene que ser un número válido (0 o mayor).";
  return null;
}

/**
 * Busca un producto que sea el MISMO artículo que el que se está guardando.
 *
 * En este sistema un producto es modelo + color y lleva adentro todos sus
 * talles. Si el mismo modelo y color quedan cargados dos veces —uno con el
 * talle L y otro con el M—, cada formulario de compra o venta ve solo la
 * mitad de los talles, porque está mirando uno de los dos registros. Es un
 * problema silencioso: nada falla, simplemente faltan talles.
 *
 * Alcanza con que compartan UN color: ahí ya hay un modelo+color repetido.
 *
 * La tela desempata: la misma remera en Heavyweight y en Estándar son dos
 * productos legítimos, no un duplicado.
 */
async function buscarDuplicado(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  input: ProductInput,
  idPropio?: string,
): Promise<string | null> {
  const nombre = input.nombre.trim();
  const colores = (input.colores ?? []).filter(Boolean);

  let q = supabase
    .from("products")
    .select("id, nombre, colores, tela")
    .ilike("nombre", nombre);
  if (idPropio) q = q.neq("id", idPropio);
  const { data } = await q;

  const telaPropia = (input.tela ?? "").trim().toLowerCase();

  for (const otro of (data as {
    id: string;
    colores: string[] | null;
    tela: string | null;
  }[]) ?? []) {
    if ((otro.tela ?? "").trim().toLowerCase() !== telaPropia) continue;
    const suyos = (otro.colores ?? []).filter(Boolean);
    // Sin colores cargados, el nombre solo ya identifica al artículo.
    if (!colores.length && !suyos.length) return "";
    const comunes = colores.filter((c) => suyos.includes(c));
    if (comunes.length) return comunes.join(", ");
  }
  return null;
}

/** El mensaje que explica qué hacer en vez de crear el duplicado. */
function errorDuplicado(nombre: string, colores: string): string {
  const cual = colores ? `«${nombre}» en ${colores}` : `«${nombre}»`;
  return (
    `Ya existe ${cual}. Editá ese producto y agregale los talles que falten, ` +
    `en vez de cargar uno nuevo: si quedan dos, cada compra y cada venta va a ` +
    `ver solo la mitad de los talles.`
  );
}

/** Crea un producto nuevo. */
export async function createProduct(
  input: ProductInput,
  variantes: VarianteInput[] = [],
): Promise<ActionResult> {
  const problema = validar(input);
  if (problema) return { error: problema };

  const { supabase, user } = await requireUser();
  if (!user) return { error: "Tu sesión expiró. Volvé a iniciar sesión." };

  const repetido = await buscarDuplicado(supabase, input);
  if (repetido !== null)
    return { error: errorDuplicado(input.nombre.trim(), repetido) };

  const total = variantes.reduce((a, v) => a + (v.stock || 0), 0);

  const { data: prod, error } = await supabase
    .from("products")
    .insert({
      nombre: input.nombre.trim(),
      categoria: input.categoria,
      familia: input.familia ?? "",
      tela: input.tela ?? "",
      molde: input.molde ?? "",
      precio: input.precio,
      costo: input.costo ?? 0,
      descripcion: input.descripcion?.trim() ?? "",
      colores: input.colores ?? [],
      talles: input.talles ?? [],
      imagenes: input.imagenes ?? [],
      stock: total,
      activo: input.activo,
    })
    .select("id")
    .single();

  if (error || !prod) return { error: `No se pudo guardar: ${error?.message}` };

  if (variantes.length) {
    const { error: vErr } = await supabase.from("product_variantes").insert(
      variantes.map((v) => ({
        product_id: prod.id,
        talle: v.talle,
        color: v.color,
        stock: v.stock,
      })),
    );
    if (vErr)
      return { error: `Producto creado, pero falló el stock: ${vErr.message}` };
  }

  revalidarPublico();
  redirect("/admin/productos");
}

/**
 * Edita un producto existente.
 *
 * Ojo con el stock: acá NO se pisa. El stock de una variante que ya existe se
 * mueve solo por compras (suma), ventas y pérdidas (restan), o por una
 * corrección explícita — que llega en `correcciones` y exige `motivo`.
 * Guardar el formulario para cambiar el precio o una foto no puede alterar
 * las cantidades del depósito.
 */
export async function updateProduct(
  id: string,
  input: ProductInput,
  variantes: VarianteInput[] = [],
  correcciones: CorreccionInput[] = [],
  motivo = "",
): Promise<ActionResult> {
  const problema = validar(input);
  if (problema) return { error: problema };

  if (correcciones.length && !motivo.trim())
    return {
      error:
        "Para corregir el stock hay que indicar el motivo (por qué no coincidía).",
    };

  const { supabase, user } = await requireUser();
  if (!user) return { error: "Tu sesión expiró. Volvé a iniciar sesión." };

  /* Al editar el aviso solo corre si cambió la identidad del producto (su
     nombre o sus colores): renombrar uno hasta chocar con otro deja el mismo
     duplicado que crearlo de cero. Si no la tocaste, no se chequea nada, y es
     importante que así sea: para unificar dos duplicados a mano hay que poder
     abrir uno de ellos y agregarle los talles del otro: avisar ahí sería
     trabarte justo en el arreglo. */
  const { data: previo } = await supabase
    .from("products")
    .select("nombre, colores, tela")
    .eq("id", id)
    .maybeSingle();

  const mismoNombre =
    (previo?.nombre ?? "").trim().toLowerCase() ===
    input.nombre.trim().toLowerCase();
  const mismosColores =
    JSON.stringify((previo?.colores ?? []).filter(Boolean)) ===
    JSON.stringify((input.colores ?? []).filter(Boolean));
  const mismaTela =
    (previo?.tela ?? "").trim().toLowerCase() ===
    (input.tela ?? "").trim().toLowerCase();

  if (!previo || !mismoNombre || !mismosColores || !mismaTela) {
    const repetido = await buscarDuplicado(supabase, input, id);
    if (repetido !== null)
      return { error: errorDuplicado(input.nombre.trim(), repetido) };
  }

  /* --- Qué combinaciones existen y cuáles se quitan --- */
  const { data: actuales } = await supabase
    .from("product_variantes")
    .select("id, talle, color, stock")
    .eq("product_id", id);
  const filas =
    (actuales as { id: string; talle: string; color: string; stock: number }[]) ??
    [];

  const clave = (t: string, c: string) => `${t}|||${c}`;
  const deseadas = new Set(variantes.map((v) => clave(v.talle, v.color)));
  const existentes = new Map(filas.map((v) => [clave(v.talle, v.color), v.id]));

  // Combinaciones que se quitaron del producto (ya no se ofrece ese talle/color)
  const quitadas = filas.filter((v) => !deseadas.has(clave(v.talle, v.color)));

  // Una combinación con stock no se puede quitar: esas prendas desaparecerían
  // sin explicación. Se puede si en este mismo guardado se corrige a 0.
  const corregido = new Map(
    correcciones.map((c) => [clave(c.talle, c.color), c.stock_nuevo]),
  );
  const conStock = quitadas.filter(
    (v) => (corregido.get(clave(v.talle, v.color)) ?? v.stock) > 0,
  );
  if (conStock.length)
    return {
      error: `No se puede quitar ${conStock
        .map(
          (v) =>
            `${[v.talle, v.color].filter(Boolean).join(" ") || "la variante general"} (tiene ${v.stock})`,
        )
        .join(", ")}: todavía hay stock. Corregilo a 0 con su motivo y después quitalo.`,
    };

  // `stock` no se toca: lo recalcula solo el trigger de product_variantes.
  const { error } = await supabase
    .from("products")
    .update({
      nombre: input.nombre.trim(),
      categoria: input.categoria,
      familia: input.familia ?? "",
      tela: input.tela ?? "",
      molde: input.molde ?? "",
      precio: input.precio,
      costo: input.costo ?? 0,
      descripcion: input.descripcion?.trim() ?? "",
      colores: input.colores ?? [],
      talles: input.talles ?? [],
      imagenes: input.imagenes ?? [],
      activo: input.activo,
    })
    .eq("id", id);

  if (error) return { error: `No se pudo guardar: ${error.message}` };

  /* --- Correcciones manuales, con su motivo (antes de quitar variantes, así
     la que se corrige a 0 y se quita queda registrada en el libro) --- */
  for (const c of correcciones) {
    const { error: cErr } = await supabase.rpc("corregir_stock_variante", {
      p_product_id: id,
      p_talle: c.talle,
      p_color: c.color,
      p_stock_nuevo: c.stock_nuevo,
      p_motivo: motivo.trim(),
      p_usuario: user.email ?? "",
    });
    if (cErr)
      return { error: `No se pudo corregir el stock: ${cErr.message}` };
  }

  if (quitadas.length)
    await supabase
      .from("product_variantes")
      .delete()
      .in(
        "id",
        quitadas.map((v) => v.id),
      );

  // Combinaciones nuevas: se crean con el stock que se cargó en el formulario
  // (es carga inicial de esa variante, no una corrección; queda en el libro
  // de movimientos como "ficha").
  const aCrear = variantes.filter((v) => !existentes.has(clave(v.talle, v.color)));
  if (aCrear.length)
    await supabase.from("product_variantes").insert(
      aCrear.map((v) => ({
        product_id: id,
        talle: v.talle,
        color: v.color,
        stock: v.stock,
      })),
    );

  revalidarPublico(id);
  redirect("/admin/productos");
}

/** Elimina un producto. */
export async function deleteProduct(id: string): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  if (!user) return { error: "Tu sesión expiró. Volvé a iniciar sesión." };

  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) return { error: `No se pudo eliminar: ${error.message}` };

  revalidarPublico(id);
  return { ok: true };
}

/**
 * Registra una PÉRDIDA (rotura, robo, defecto): descuenta stock de una
 * variante puntual, sin que sea una venta.
 */
export async function registrarPerdida(
  productId: string,
  talle: string,
  color: string,
  cantidad: number,
): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  if (!user) return { error: "Tu sesión expiró. Volvé a iniciar sesión." };
  if (!cantidad || cantidad <= 0)
    return { error: "Indicá una cantidad válida." };

  try {
    await descontarStock(
      supabase,
      { product_id: productId, talle, color, cantidad },
      {
        tipo: "perdida",
        detalle: "Pérdida (rotura, robo o defecto)",
        usuario: user.email ?? "",
      },
    );
  } catch (e) {
    return { error: `No se pudo registrar: ${(e as Error).message}` };
  }

  revalidarPublico(productId);
  return { ok: true };
}

/** Activa o desactiva un producto (mostrar/ocultar en la web). */
/**
 * Cambia el precio de varios productos de una sola vez.
 *
 * Los productos de un mismo tipo suelen compartir precio (todos los buzos
 * oversize valen lo mismo, cambie el color que cambie). Actualizarlos de a uno
 * desde el formulario era el camino largo para una lista, y el riesgo real era
 * dejar la mitad del grupo con el precio viejo.
 *
 * Solo toca `precio`: el costo se carga con la compra, no se estima acá.
 */
export async function actualizarPrecios(
  ids: string[],
  precio: number,
): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  if (!user) return { error: "Tu sesión expiró. Volvé a iniciar sesión." };

  if (!ids.length) return { error: "No hay productos para actualizar." };
  if (!Number.isFinite(precio) || precio < 0)
    return { error: "El precio tiene que ser un número de 0 para arriba." };

  const { error } = await supabase
    .from("products")
    .update({ precio })
    .in("id", ids);
  if (error) return { error: `No se pudo actualizar: ${error.message}` };

  // Cambió el precio de varias fichas a la vez: se revalida cada una.
  ids.forEach((id) => revalidarPublico(id));
  return { ok: true };
}

export async function toggleActivo(
  id: string,
  activo: boolean,
): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  if (!user) return { error: "Tu sesión expiró. Volvé a iniciar sesión." };

  const { error } = await supabase
    .from("products")
    .update({ activo })
    .eq("id", id);
  if (error) return { error: `No se pudo actualizar: ${error.message}` };

  revalidarPublico(id);
  return { ok: true };
}
