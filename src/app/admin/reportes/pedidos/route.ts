import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { libroABuffer, reportePedidos } from "@/lib/reportes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * POST /admin/reportes/pedidos — planilla de pedidos en Excel.
 *
 * Recibe un formulario con `ids` (las órdenes elegidas en Producción,
 * separadas por coma) y `titulo` (para el encabezado de la planilla). Es POST
 * porque con muchas órdenes la lista no entra en una URL. El precio y el
 * resto de los datos se leen de la base, no de lo que manda el navegador.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const form = await request.formData();
  const ids = String(form.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => UUID.test(s));
  const titulo = String(form.get("titulo") ?? "").slice(0, 200);

  if (!ids.length) {
    return NextResponse.json({ error: "No hay pedidos" }, { status: 400 });
  }

  const { libro, archivo } = await reportePedidos({ ids, titulo });

  const hoy = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });

  return new NextResponse(new Uint8Array(await libroABuffer(libro)), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="SAINT_${archivo || "pedidos"}_${hoy}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
