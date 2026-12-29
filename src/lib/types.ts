import type { BordadoSpec } from "./bordado";

/** Categorías válidas — coinciden con el CHECK de la tabla en Supabase. */
export type Categoria = "buzo" | "remera" | "gorra" | "canguro" | "crop";
/* "crop" quedó por compatibilidad con lo que haya cargado de antes: los crops
   ahora son un tipo de remera y la categoría no se ofrece más. */

/**
 * Molde (o tipo) de la prenda: el subgrupo dentro de su categoría.
 *
 * La categoría sola no alcanza. Una remera oversize y una básica son las dos
 * `categoria = "remera"` pero tienen tablas de talles distintas; y dentro de
 * las gorras conviven vintage, baseball y trucker, que no son lo mismo a la
 * hora de ponerles precio.
 *
 * Es texto libre a propósito: los modelos aparecen y desaparecen más rápido de
 * lo que conviene tocar una lista cerrada en la base. El admin sugiere los
 * habituales por categoría (ver MOLDES_SUGERIDOS) para que no se llene de
 * variantes escritas distinto.
 */
export type Molde = string;

/** Un producto tal como vive en la tabla `products`. */
export interface Product {
  id: string;
  nombre: string;
  categoria: Categoria;
  /**
   * Familia: el nivel intermedio, solo en las categorías que lo usan. En
   * "Gorras y sombreros" vale "Gorras", "Pilusos" o "Sombreros"; en las
   * prendas queda vacío porque ahí la categoría ya alcanza.
   */
  familia: string;
  molde: Molde;
  /**
   * Tela de la prenda ("Heavyweight", "Estándar"). Solo en remeras y buzos;
   * en gorras queda vacía. Antes vivía metida dentro del nombre, así que no
   * se podía filtrar por ella ni saber que dos productos eran la misma
   * prenda en dos telas.
   */
  tela: string;
  precio: number;
  costo: number; // precio de costo (para calcular ganancia)
  descripcion: string;
  colores: string[];
  talles: string[];
  imagenes: string[];
  stock: number;
  activo: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * Datos que se cargan/editan desde el admin (sin los campos automáticos:
 * id, created_at, updated_at).
 */
export type ProductInput = Omit<Product, "id" | "created_at" | "updated_at">;

/** Stock de una variante (talle + color) de un producto. */
export interface ProductVariante {
  id: string;
  product_id: string;
  talle: string;
  color: string;
  stock: number;
}
/** Datos de variante que manda el formulario. */
export type VarianteInput = { talle: string; color: string; stock: number };

/**
 * Una corrección manual de stock. El stock se mueve solo con compras (suma),
 * ventas y pérdidas (restan); cuando el número igual no coincide con lo que
 * hay en el depósito, se corrige a mano y queda asentado acá con su motivo.
 */
export interface StockCorreccion {
  id: string;
  product_id: string;
  talle: string;
  color: string;
  stock_anterior: number;
  stock_nuevo: number;
  /** Positiva si aparecieron unidades, negativa si faltaban. */
  diferencia: number;
  motivo: string;
  usuario: string;
  created_at: string;
}

/**
 * Un movimiento del libro de stock (`stock_movimientos`). Lo escribe un
 * trigger de la base en cada cambio de stock de una variante, venga de donde
 * venga: el stock de una variante es la suma de sus movimientos.
 */
export interface StockMovimiento {
  id: string;
  product_id: string;
  producto: string;
  talle: string;
  color: string;
  /** Positivo entra, negativo sale. */
  cantidad: number;
  /** Lo que se quiso sacar y no había (el stock no baja de 0). */
  faltante: number;
  stock_anterior: number;
  stock_nuevo: number;
  tipo: string;
  ref_id: string | null;
  detalle: string;
  usuario: string;
  created_at: string;
}

/** Corrección que manda el formulario: el stock real contado de una variante. */
export type CorreccionInput = {
  talle: string;
  color: string;
  stock_nuevo: number;
};

/** Respuesta estándar de las server actions. */
export type ActionResult = { error?: string; ok?: boolean };

/* ----------------------------- Clientes ----------------------------- */

/** Cliente del master. */
export interface Cliente {
  id: string;
  nombre: string;
  apellido: string;
  telefono: string;
  email: string;
  domicilio: string;
  localidad: string;
  provincia: string;
  observaciones: string;
  created_at: string;
}
export type ClienteInput = Omit<Cliente, "id" | "created_at">;

/** Nombre completo legible de un cliente. */
export function nombreCompleto(c: {
  nombre: string;
  apellido?: string;
}): string {
  return [c.nombre, c.apellido].filter(Boolean).join(" ").trim();
}

/* ------------------------- Carrito y órdenes ------------------------- */

/** Un ítem dentro del carrito (en el navegador). */
export interface CartItem {
  /**
   * Clave única = productId + talle + color + bordado. El bordado entra en la
   * clave porque dos remeras iguales con bordados distintos son dos líneas
   * distintas del pedido: no se pueden sumar en una sola con cantidad 2.
   */
  key: string;
  productId: string;
  nombre: string;
  precio: number;
  imagen?: string;
  talle: string | null;
  color: string | null;
  cantidad: number;
  /** Stock máximo de la variante (para no superar lo disponible). */
  maxStock?: number;
  /** Lo que se armó en el previsualizador, si se armó algo. */
  bordado?: BordadoSpec | null;
}

/** Un ítem tal como se guarda en la orden o venta. */
export interface OrderItem {
  /** null cuando la venta manual no referencia un producto del sistema. */
  product_id: string | null;
  nombre: string;
  talle: string | null;
  color: string | null;
  cantidad: number;
  precio_unitario: number;
  /**
   * El bordado pedido para ESTE ítem. Queda anotado en la orden para que el
   * taller no tenga que ir a buscarlo a una conversación de WhatsApp. No lleva
   * precio propio: va incluido en el de la prenda, y si el diseño resulta
   * demasiado complejo eso se habla antes de bordarlo.
   */
  bordado?: BordadoSpec | null;
}

/** Estado de una orden de compra. */
export type OrderStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "cancelled"
  /** Transferencia que no se pagó a tiempo. */
  | "expired";

/** Una orden de compra en la tabla `orders`. */
export interface Order {
  id: string;
  created_at: string;
  status: OrderStatus | string;
  total: number;
  items: OrderItem[];
  comprador: { nombre?: string; email?: string; telefono?: string } | null;
  mp_preference_id: string | null;
  mp_payment_id: string | null;
  /* --- Pago por transferencia (supabase/pagos-transferencia.sql) --- */
  metodo_pago?: "mercadopago" | "transferencia" | string;
  referencia?: string | null;
  pago_monto?: number | null;
  pago_alias?: string | null;
  pago_cvu?: string | null;
  pago_vence?: string | null;
  /** Id del cobro en Talo. Null = transferencia manual a la cuenta propia. */
  pago_id?: string | null;
  pago_estado?: string | null;
  pagado_at?: string | null;
  notas?: string | null;
}

/* ---------------------- Sistema de gestión ---------------------- */

/** Proveedor. */
export interface Proveedor {
  id: string;
  nombre: string;
  telefono: string;
  email: string;
  cuit: string;
  notas: string;
  created_at: string;
}
export type ProveedorInput = Omit<Proveedor, "id" | "created_at">;

/** Tipo de un ítem de compra: solo "mercaderia" suma stock y cuesta el producto. */
export type TipoItemCompra = "mercaderia" | "insumo" | "activo_fijo";

/** Ítem de una compra a proveedor. */
export interface CompraItem {
  tipo: TipoItemCompra;
  /** Solo para "mercaderia": producto del catálogo que suma stock. */
  product_id: string | null;
  nombre: string;
  talle: string | null;
  color: string | null;
  cantidad: number;
  costo_unitario: number;
}

/** Una compra a un proveedor (la mercadería suma stock; insumos/activos no). */
export interface Compra {
  id: string;
  created_at: string;
  fecha: string;
  proveedor_id: string | null;
  total: number;
  items: CompraItem[];
  medio_pago: string;
  cuotas: number;
  monto_cuota: number;
  notas: string;
  /** Nombre del proveedor (se completa al leer con join). */
  proveedor_nombre?: string | null;
  /** Pagos hechos a esta compra (ver supabase/caja-socios.sql). */
  pagos?: CompraPago[];
}

/* ------------------------------ Socios y caja ----------------------------- */

export interface Socio {
  id: string;
  nombre: string;
  dni: string;
  activo: boolean;
}

/**
 * Una salida de plata hacia una compra (contado, una cuota, o la parte que
 * puso un socio). `socio_id` null = lo pagó SAINT, sale de la caja.
 */
export interface CompraPago {
  id: string;
  compra_id: string;
  fecha: string;
  monto: number;
  socio_id: string | null;
  medio_pago: string;
  notas: string;
}

/** Lo que manda el formulario: quién pone cuánto al cargar una compra. */
export interface ReparticionPago {
  /** null = SAINT */
  socio_id: string | null;
  monto: number;
}

export type CuentaCaja = "brubank" | "efectivo";

/** Movimiento manual de caja (aportes, devoluciones, gastos, ajustes…). */
export interface CajaMovimiento {
  id: string;
  fecha: string;
  cuenta: CuentaCaja;
  concepto: string;
  monto: number;
  socio_id: string | null;
  notas: string;
}

export interface CajaControl {
  id: string;
  fecha: string;
  saldo_real: number;
  saldo_sistema: number;
  notas: string;
}

/* ------------------------------- Cobros ------------------------------- */

/**
 * Estado de cobro de una venta. Lo calcula la base a partir de los cobros
 * registrados (ver `recalcular_cobro_venta` en supabase/cobros.sql).
 */
export type EstadoCobro = "pendiente" | "parcial" | "cobrado";

/** Una entrada de plata de una venta (seña, saldo, cuota…). */
export interface Cobro {
  id: string;
  venta_id: string;
  fecha: string;
  monto: number;
  medio_pago: string;
  cuotas: number;
  monto_cuota: number;
  notas: string;
  created_at: string;
}

/** Datos que manda el formulario al registrar un cobro. */
export type CobroInput = {
  fecha: string;
  monto: number;
  medio_pago: string;
  cuotas: number;
  notas: string;
};

/**
 * Una venta manual. Resta stock salvo que venga de una orden de producción
 * (`afecta_stock: false`), porque en ese caso la prenda ya salió del stock
 * cuando se creó la orden.
 */
export interface VentaManual {
  id: string;
  created_at: string;
  fecha: string;
  cliente: string;
  cliente_id: string | null;
  medio_pago: string;
  total: number;
  items: OrderItem[];
  notas: string;
  /** Rebaja acordada sobre el total al momento de cobrar. */
  descuento: number;
  /** Suma de los cobros registrados (la mantiene la base). */
  total_cobrado: number;
  estado_cobro: EstadoCobro;
  /** Se completa cuando la venta queda saldada. */
  fecha_cobro: string | null;
  /**
   * false cuando la venta nace de una orden de producción: esa prenda ya se
   * descontó del stock al crear la orden y no se debe descontar de nuevo.
   */
  afecta_stock: boolean;
  /** Cobros de esta venta (solo al pedir el detalle). */
  cobros?: Cobro[];
}

/** Lo que falta cobrar de una venta: total − descuento − cobrado. */
export function saldoVenta(v: {
  total: number;
  descuento: number;
  total_cobrado: number;
}): number {
  return Math.max(
    Number(v.total) - Number(v.descuento) - Number(v.total_cobrado),
    0,
  );
}

/** Fila unificada para el listado de ventas (online + manual). */
export interface VentaUnificada {
  id: string;
  fecha: string;
  canal: "online" | "manual";
  cliente: string;
  medio_pago: string;
  estado: string;
  total: number;
  items: OrderItem[];
  /* --- Cobro (las ventas web de Mercado Pago ya vienen cobradas) --- */
  estado_cobro: EstadoCobro;
  descuento: number;
  total_cobrado: number;
  saldo: number;
  fecha_cobro: string | null;
  cobros: Cobro[];
  /** N° de la orden de producción que la originó (para mostrar el vínculo). */
  orden_numero: number | null;
  /** La orden que la originó era un servicio de bordado. */
  orden_es_servicio: boolean;
  orden_id: string | null;
}

/* ---------------------- Producción de bordados ---------------------- */

/**
 * Estados del circuito completo de un pedido. Los dos últimos cierran el
 * ciclo con el módulo de ventas: `vendido` cuando la orden tiene una venta
 * asociada, `cobrado` cuando esa venta quedó saldada.
 */
export type EstadoProduccion =
  | "pendiente"
  | "en_produccion"
  | "fabricado"
  | "entregado"
  | "vendido"
  | "cobrado"
  /** Se rompió o salió mal: merma, no se vende ni se cobra. */
  | "perdido";

export type PrioridadProduccion = "alta" | "media" | "baja";

/** Matriz de bordado (reutilizable). */
export interface Matriz {
  id: string;
  nombre: string;
  archivo_path: string | null;
  imagen_path: string | null;
  costo: number;
  observaciones: string;
  fecha_creacion: string;
  created_at: string;
}
export type MatrizInput = {
  nombre: string;
  costo: number;
  observaciones: string;
  archivo_path: string | null;
  imagen_path: string | null;
};
/** Matriz con datos derivados para la biblioteca. */
export interface MatrizConUso extends Matriz {
  veces_usada: number;
  imagen_url: string | null; // URL firmada temporal
  archivo_url: string | null; // URL firmada temporal
}

/** Orden de producción de bordado. */
export interface OrdenProduccion {
  id: string;
  numero: number;
  pedido_referencia: string;
  cliente: string;
  cliente_id: string | null;
  fecha: string;
  product_id: string | null;
  prenda: string;
  tipo_prenda: string;
  talle: string;
  color: string;
  cantidad: number;
  /**
   * La orden es un servicio de bordado y no la producción de una prenda
   * propia. Es independiente del stock: un servicio puede hacerse sobre una
   * prenda del catálogo (descuenta) o sobre una que trae el cliente (no). Lo
   * que cambia es cómo se reporta el ingreso.
   */
  es_servicio: boolean;
  bordado_descripcion: string;
  bordado_ubicacion: string;
  bordado_tamano: string;
  bordado_colores: number;
  observaciones: string;
  imagen_ref_path: string | null;
  archivo_bordado_path: string | null;
  matriz_id: string | null;
  estado: EstadoProduccion;
  prioridad: PrioridadProduccion;
  fecha_estimada_entrega: string | null;
  fecha_inicio: string | null;
  fecha_fabricacion: string | null;
  /** Venta que cerró esta orden (null hasta que se carga como vendida). */
  venta_id: string | null;
  fecha_venta: string | null;
  fecha_cobro: string | null;
  costo_prenda: number;
  costo_matriz: number;
  costo_bordado: number;
  otros_costos: number;
  costo_total: number;
  posicion: number;
  created_at: string;
  updated_at: string;
  /**
   * Unidades que no se pudieron descontar porque no había stock al tomar el
   * pedido. Mientras sea > 0 la orden no puede pasar a producción.
   */
  stock_pendiente?: number;
  /* --- Merma (solo si la orden pasó a "perdido") --- */
  merma_motivo?: string | null;
  merma_nota?: string | null;
  /** Estado en el que estaba la orden cuando se perdió. */
  merma_etapa?: string | null;
  fecha_merma?: string | null;
  merma_estado?: EstadoMerma | null;
  merma_resolucion?: string | null;
  /** Orden nueva que se hizo para reemplazar a esta. */
  rehecha_orden_id?: string | null;
  /** En una orden rehecha: la orden perdida a la que reemplaza. */
  origen_merma_id?: string | null;
}

/** Seguimiento de una merma: abierta hasta que se rehace o se cierra. */
export type EstadoMerma = "abierta" | "rehecha" | "cerrada";

/** Orden de producción con datos derivados para las tarjetas/Kanban. */
export interface OrdenProduccionVista extends OrdenProduccion {
  imagen_ref_url: string | null; // URL firmada temporal
  product_nombre: string | null;
  product_imagen_url: string | null; // foto del producto (catálogo), pública
  matriz_nombre: string | null;
  /* --- Datos de la venta asociada, para las columnas Vendido/Cobrado --- */
  venta_total: number | null;
  venta_estado_cobro: EstadoCobro | null;
  venta_saldo: number | null;
}

/** Una fila del historial de estados. */
export interface ProduccionHistorialItem {
  id: string;
  estado_anterior: string | null;
  estado_nuevo: string | null;
  usuario: string;
  created_at: string;
}

/** Todo lo necesario para el detalle de una orden. */
export interface OrdenDetalle {
  orden: OrdenProduccionVista;
  imagen_ref_url: string | null;
  archivo_bordado_url: string | null;
  matriz: {
    nombre: string;
    costo: number;
    imagen_url: string | null;
    archivo_url: string | null;
  } | null;
  historial: ProduccionHistorialItem[];
}

/** Números para el tablero de resumen. */
export interface DashboardStats {
  /** Facturado en el mes (lo vendido, esté cobrado o no). */
  ventasMesTotal: number;
  ventasMesCantidad: number;
  /** Plata que efectivamente entró en el mes. */
  cobradoMesTotal: number;
  /** Saldo pendiente de cobro, de todas las ventas (no solo del mes). */
  pendienteCobroTotal: number;
  /** Cuántas ventas tienen saldo pendiente. */
  pendienteCobroCantidad: number;
  /* --- Compras del mes, separadas por para qué se compró --- */
  comprasMesTotal: number;
  /** Mercadería para revender: es el costo de lo que después se vende. */
  comprasMesMercaderia: number;
  /** Insumos (hilos, entretelas, bolsas): gasto del mes. */
  comprasMesInsumos: number;
  /** Maquinaria y herramientas: inversión, no gasto del mes. */
  comprasMesActivos: number;

  /* --- Compras de todos los tiempos (incluye la carga histórica) --- */
  comprasHistTotal: number;
  comprasHistMercaderia: number;
  comprasHistInsumos: number;
  comprasHistActivos: number;

  /**
   * Margen bruto del mes: lo vendido menos lo que costó esa mercadería
   * (`products.costo`, o el costo real de producción si la venta cerró una
   * orden de bordado). Todavía no descuenta los insumos.
   */
  margenBrutoMes: number;
  /**
   * Resultado del mes: margen bruto menos los insumos comprados en el mes.
   * Los activos fijos quedan afuera a propósito: una máquina no es un gasto
   * del mes en que se compró.
   */
  resultadoMes: number;

  productosActivos: number;
  stockBajo: {
    id: string;
    nombre: string;
    talle: string;
    color: string;
    stock: number;
  }[];
  /** Capital en mercadería: stock × costo. */
  stockValorizadoCosto: number;
  /** Valor del stock a precio de venta. */
  stockValorizadoVenta: number;
  /** Unidades totales en stock. */
  unidadesEnStock: number;
}

/**
 * Un trabajo terminado de la galería: la foto de un bordado real, entregado.
 *
 * Es la contracara del previsualizador. Aquel muestra una idea; esto muestra
 * la pieza, con su hilo y su relieve. Por eso vale tanto: es la única prueba
 * de cómo queda de verdad.
 */
export interface TrabajoGaleria {
  id: string;
  titulo: string;
  descripcion: string;
  /** Una o varias fotos; la primera es la portada. */
  imagenes: string[];
  /** Nombre de pila de quien lo encargó, si dio permiso. Puede ir vacío. */
  cliente: string;
  /** La prenda, escrita como se lee: "Buzo oversize negro". */
  prenda: string;
  /** La prenda del catálogo, si el trabajo se puede volver a pedir. */
  product_id: string | null;
  /** Los destacados son los que salen en la home. */
  destacado: boolean;
  /** Orden manual: más chico, más arriba. */
  orden: number;
  activo: boolean;
  created_at: string;
  updated_at: string;
}

/** Lo que carga el formulario del admin (sin los campos automáticos). */
export type TrabajoInput = Omit<
  TrabajoGaleria,
  "id" | "created_at" | "updated_at"
>;
