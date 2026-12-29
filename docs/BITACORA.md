# SAINT · Bitácora del proyecto

Registro de **todo lo que se fue haciendo** en la tienda y el panel, con el
porqué de cada decisión. La idea es que cualquiera (o Claude, en una sesión
nueva) pueda leer esto y tener el contexto completo sin tener que adivinar.

> **Regla:** cada cambio que se publica suma una entrada arriba de todo en
> [Historial](#historial), y si cambia algo del estado actual se actualiza
> la sección [Estado actual](#estado-actual).

---

## Estado actual

**Web:** https://saint-coral.vercel.app — repo `Santitorres66/SAINT` (rama
`main`, cada push deploya solo en Vercel). Stack: Next.js (App Router) +
TypeScript + Tailwind + Supabase.

**Cómo se vende hoy**

- La tienda web cobra por **transferencia** en modo **manual** (alias
  `saint.prendas`, centavos únicos por pedido, se confirma desde Ventas).
  Talo (CVU por pedido + confirmación automática) está programado pero
  **faltan las credenciales `TALO_*` en Vercel**. Detalle en
  [`PAGO-POR-TRANSFERENCIA.md`](./PAGO-POR-TRANSFERENCIA.md).
- Mercado Pago está apagado (el código sigue, por si vuelve).
- Pedidos con bordado también entran por WhatsApp (`/api/pedido` crea las
  órdenes de producción en Pendiente).

**Módulos del panel (`/admin`)**

| Módulo | Qué hace |
|---|---|
| Tablero | KPIs, facturado vs cobrado por mes, gastos por mes, rentabilidad, qué se vendió por rubro, stock bajo por variante, filtros por período y cliente, reportes Excel |
| Productos | Jerarquía categoría → familia → tipo (molde), tela, stock por talle+color, corrección de stock con motivo, precio por grupo, chequeo de duplicados |
| Producción | Kanban + vista tabla, filtros (estado, cliente, prioridad, prenda, talle, servicio, matriz), matrices, órdenes de servicio, **pedidos sin stock**, **planilla de pedidos en Excel** para un cliente |
| Mermas | Órdenes perdidas: motivo, etapa, rehacer, cerrar con resolución |
| Ventas | Manuales + web, filtros por canal/rubro/cliente con estado de cuenta, confirmar transferencias |
| Cobranzas | Todo lo cobrado + cuenta corriente por cliente, recordatorio por WhatsApp |
| Caja | Disponible (Brubank + efectivo), saldo día a día, control contra Brubank, socios, compras por pagar |
| Compras | Mercadería / insumos / activos fijos, cuotas, **quién pagó (SAINT o socios)** y pagos de cuotas |
| Clientes, Proveedores, Galería | ABM; la galería alimenta `/galeria` y la home |

**El circuito de un pedido**

```
Pendiente → En producción → Fabricado → Entregado → Vendido → Cobrado
                                   (o Perdido → Mermas)
```

- El stock se descuenta **una sola vez**, al crear la orden de producción.
  La venta que la cierra va con `afecta_stock = false`.
- Si no hay stock, el pedido se puede **tomar igual** (ver 2026-10-26): lo
  que falta queda en `stock_pendiente` y la orden no pasa a producción hasta
  que se repone.
- Vendido y Cobrado los maneja la venta, no el Kanban.

### SQL que tiene que estar corrido en Supabase

En orden. Los que dicen **pendiente** hay que correrlos antes (o después,
según se indique) de usar la función nueva.

"Publicado" = la función que lo usa ya está en la web, así que en principio
se corrió. Confirmado contra la base solo donde lo dice.

| Archivo | Para qué | Estado |
|---|---|---|
| `schema.sql` → `orders.sql` → `gestion.sql` → `clientes.sql` → `produccion.sql` → `variantes.sql` → `compras-tipos-pago.sql` → `produccion-prioridad-fecha.sql` → `cobros.sql` | Base (ver README, Paso 2) | publicado (jul–ago 2026) |
| `stock-correcciones.sql` | Corrección de stock con motivo | publicado 2026-08-17 |
| `producto-molde.sql`, `producto-molde-libre.sql`, `producto-jerarquia.sql` | Tipo/molde y familia de productos | publicado 2026-09 |
| `galeria.sql` | Galería de trabajos | publicado 2026-09-25 |
| `produccion-servicios.sql` | Órdenes de servicio | publicado 2026-10-10 |
| `stock-upsert-variantes.sql` | Sumar stock crea la variante si falta | publicado 2026-10-11 (opcional) |
| `pagos-transferencia.sql` | Pago por transferencia | **confirmado** 2026-10-13 |
| `producto-tela.sql` | Tela como campo propio | publicado 2026-10-15 |
| `produccion-perdido.sql` | Estado Perdido + Mermas | publicado 2026-10-24 |
| `produccion-sin-stock.sql` | Tomar pedidos sin stock | **confirmado** 2026-10-27 (lo corrió el usuario) |
| `caja-socios.sql` | Socios, pagos de compras y Caja | **confirmado** 2026-11-09 (lo corrió el usuario) |
| `stock-movimientos.sql` | Libro de movimientos de stock (trigger) + pedidos WEB- con prenda pendiente | corrido (2026-12-29): control 0 descuadres, apertura 94 variantes = 211 u. |

Scripts de una sola vez / diagnóstico (no son migraciones):
`carga-compras-historicas.sql`, `unificar-productos.sql`,
`unificar-duplicados-auto.sql`, `diagnostico-stock.sql`,
`conciliacion-stock.sql`.

> Si algún "corrido" resulta no estarlo, el síntoma suele ser un error de
> columna inexistente al guardar. Todos se pueden correr más de una vez.

### Pendientes / ideas abiertas

- **Stock (conteo físico 2026-12-28):** remeras básicas y oversize ya
  coinciden. Falta corregir: Musculosa Negro M (sistema 5, contado 4) y
  Blanco L (sistema 1, contado 2); confirmar Remera Crop Top (6 en sistema,
  no contada), Oversize Heavyweight Crudo XL (1) y Oversize Estándar Negro
  Washed M (1). Gorras: contar y corregir con la lista de
  `conciliacion-stock.sql`.
- Publicar el libro de movimientos (el SQL ya se corrió el 2026-12-29).

- Cargar credenciales de Talo en Vercel (probar primero con `TALO_SANDBOX=1`).
- Caja recién estrenada (2026-11-09): registrar las cuotas ya pagadas de la
  bordadora, corregir las compras que pagaron los socios (hoy figuran como
  pagadas por SAINT) y hacer el primer control con Brubank para el ajuste
  inicial.

**Socios de SAINT:** Diego Cabral (DNI 35654566) y Santiago Torres
(DNI 36433456). Están en la tabla `socios`.

---

## Historial

Lo más nuevo arriba.

### 2026-12-28 — Stock con libro de movimientos: se cierran los agujeros

**Pedido:** después de la conciliación (entrada de abajo), corregir el
sistema para que el stock no se vuelva a desfasar.

**Cómo quedó:**

- **Libro `stock_movimientos`** (`supabase/stock-movimientos.sql`). Un
  trigger en `product_variantes` registra *todo* cambio de stock, venga de
  donde venga (funciones, ficha del producto, SQL a mano), con tipo, id de
  la compra/venta/orden, detalle y usuario. Arranca con una fila
  `apertura` por variante con el stock de ese momento: desde ahí, stock de
  una variante = suma de sus movimientos.
- **Faltante visible:** `descontar_stock_variante` sigue sin bajar de 0,
  pero lo que no pudo sacar queda en el movimiento como `faltante` (y lo
  devuelve). Antes esas salidas se perdían en silencio (causa de la compra
  del 25/09).
- **Compras y ventas editadas o borradas** mueven solo la diferencia
  (`aplicarDiferencia` en `src/lib/stock.ts`), no "devolver todo y volver a
  sumar". Borrar primero borra y después revierte.
- **Pedidos de WhatsApp** (`/api/pedido`) entran con
  `stock_pendiente = cantidad`: la prenda se toma al pasar a producción o al
  venderse, y borrar la orden no devuelve nada. No reservan al entrar a
  propósito (el endpoint es público: pedidos falsos vaciarían la tienda). El
  SQL marca así los pedidos WEB- abiertos que ya existían. En el tablero se
  ven como "Pedido web: la prenda se toma al pasarla a producción", no como
  "Sin stock".
- **Venta que cierra una orden** con prenda pendiente: la saca del stock en
  ese momento (forzado; si no hay, queda como faltante).
- **Borrar una orden Perdida** ya no devuelve la prenda.
- **Ficha del producto:** no deja quitar un talle/color con stock (salvo que
  en el mismo guardado se corrija a 0); las correcciones se aplican antes de
  quitar variantes. Muestra "Movimientos de stock" (últimos 50) debajo de las
  correcciones, con el aviso de faltante.
- **Pérdidas** quedan en el libro como `perdida`.
- Todo el movimiento de stock del código pasa por `src/lib/stock.ts`. Si la
  web se publica antes de correr el SQL, las llamadas reintentan con la firma
  vieja (sin registro) en vez de fallar.

**Decisiones:** el trigger y no solo las funciones, para que ningún camino
quede sin registrar. Sin FK a `products` en el libro, para que sobreviva al
borrado del producto. No se permite stock negativo (la web pública usa
`stock > 0`); el faltante cumple esa función sin romper nada.

**Verificación:** `tsc` y `next lint` limpios. El SQL **no se probó contra la
base** (la prueba en transacción con rollback fue bloqueada por permisos).

**Archivos:** `supabase/stock-movimientos.sql` (nuevo), `src/lib/stock.ts`
(nuevo), `src/app/admin/gestion-actions.ts`, `produccion-actions.ts`,
`actions.ts`, `src/app/api/pedido/route.ts`, `src/lib/confirmar-orden.ts`,
`src/lib/products.ts`, `src/lib/types.ts`, `ProductForm.tsx`,
`editar/[id]/page.tsx`, `ProduccionBoard.tsx`, `ProduccionTabla.tsx`,
`produccion/[id]/page.tsx`.

**SQL a correr:** `stock-movimientos.sql`, **antes** de publicar.

### 2026-12-28 — Conciliación de stock: dónde están las diferencias

Solo análisis: no se tocó la base ni el código de la web. Nada que publicar.

**Pedido:** hay mucha diferencia de stock; entrar a Supabase, conciliar y
ver dónde están las diferencias grandes.

**Cómo se hizo:** no existe un libro de movimientos, así que se reconstruyó
por variante: último conteo (corrección manual) o 0, + compras, − órdenes de
producción creadas después, contra el stock de hoy. Quedó en
`supabase/conciliacion-stock.sql` (solo lectura, se puede volver a correr).

**Resultado (2026-12-28):** stock total 211; 44 de 135 variantes no cierran;
sobran **67** unidades en neto (+68 / −1).

| Origen | Variantes | Unidades |
|---|---|---|
| Compra del 25/09 19:04 (id `a2e3354f…`, 26 líneas, gorras/pilusos/sombreros) | 12 | +22 |
| Stock que apareció sin ninguna compra (carga inicial en la ficha) | 13 | +21 |
| Salieron prendas sin compra registrada (hoy en 0, no infla) | 11 | +11 |
| Otros (mismo mecanismo del tope en 0, chicos) | 8 | +13 |

Las más grandes: Gorra Vintage Beige +5, Remera Oversize Heavyweight M
Negro +6, Gorra Vintage Kaki +4, Buzo Oversize M Negro +4, Gorra Vintage
Gris Claro +3, Gorra Baseball Bordo +3.

**Por qué pasa (mecanismos encontrados en el código):**

1. `descontar_stock_variante` nunca baja de 0. Si sale una prenda con la
   variante en 0, esa salida no queda en ningún lado. Cuando después se
   arregla la compra que no había sumado, entra completa y el stock queda
   inflado exactamente por las salidas perdidas (Beige: 5 órdenes en el
   medio → +5; Gris Claro → +3).
2. Doble arreglo de la misma compra: se corrigió a mano (ej. Piluso Bordo
   0→2, Baseball Bordo 0→3 "se compraron 3 en el pedido de septiembre") y
   además se editó la compra, que volvió a sumar.
3. Editar una compra revierte todo y vuelve a sumar; el revertir también
   topa en 0, así que si ya se vendió parte, la edición infla.
4. Pedidos de WhatsApp (`/api/pedido`, referencia `WEB-xxxx`) crean la orden
   sin descontar, pero al borrarla `deleteOrdenProduccion` devuelve la
   cantidad (stock de la nada) y si se vende la venta va con
   `afecta_stock=false` (la prenda nunca sale). Hoy hay 1 así, vendida.
5. Borrar una orden en estado Perdido también devuelve la prenda perdida.
6. Se borraron 8 órdenes (#5, 11, 12, 14, 22, 99, 120, 138); el historial se
   borra en cascada, así que no queda rastro de qué devolvieron.
7. El stock inicial de la ficha, borrar un talle/color de la ficha y
   "Registrar pérdida" mueven stock sin dejar registro.

**Pendiente (a decidir con el usuario):** contar físicamente las variantes
de la lista y corregirlas desde Productos; y en el código, que el stock se
pueda seguir (libro de movimientos), que editar compras aplique solo la
diferencia, y arreglar los puntos 4 y 5.

### 2026-12-04 — Marketing: historia de IG para remera lavada + musculosa

Fuera del repo (carpeta `SAINT_REEL_VENTA/`). Sin SQL, nada que publicar.

**Pedido:** un videíto para subir a historias de Instagram promocionando la
musculosa y una remera, con las fotos/videos de `MARKETING/Nueva carpeta`
(6 videos .MOV 4K HDR + 6 fotos HEIC).

**Cómo quedó:** `SAINT_REEL_VENTA/HISTORIA_REMERA_MUSCULOSA/`
`SAINT_Historia_Remera_Musculosa.mp4` (15 s, 1080×1920, música original 120 BPM)
y `_sin_musica.mp4` para ponerle un audio de IG. Estructura: máquina bordando
("RECIÉN SALIDAS de la máquina") → detalle del bordado en tarjeta → REMERA
"efecto lavado" (3 clips) → MUSCULOSA "negra" (2 clips + foto) → cierre con
dos polaroids, "¿Cuál te llevás?", "PEDILAS POR DM" y logo. Sin precio.

**Decisiones:** estilo stickers (Lilita con contorno, carteles amarillos,
destellos) porque es el que le gustó en los Reels. Textos dentro de la zona
segura de historias (ni arriba del todo ni sobre la barra de respuesta). El
título va arriba o abajo según el plano para no tapar el bordado. Se evitaron
los tramos de clip con manchas oscuras en la tela.

**Archivos:** `generador/historia_remeras.py` (video; los clips ya
convertidos a SDR 1080×1920 están en `HISTORIA_REMERA_MUSCULOSA/clips`, las
fotos a JPG en `/fotos`), `generador/musica_historia.py`. Se instaló
`pillow-heif` para leer las HEIC.

### 2026-11-23 — Producción: planilla de pedidos para un cliente (Excel)

Publicado el 2026-11-23 (commit `33b2656`). Sin SQL.

**Pedido:** poder bajar una planillita de pedidos para mandarle a un
cliente. Caso real: el cliente "Vendedora Edith" es una persona que ayuda a
vender; cuando se le mandan pedidos hay que pasarle prenda, descripción del
bordado, talle, color y al final el precio. Antes de bajarla, poder filtrar
(ej.: cliente Vendedora Edith + pedidos entregados).

**Cómo quedó:**

- En **Producción**, al lado del contador de órdenes, botón **"↓ Planilla de
  pedidos"**. Toma los filtros de la pantalla (cliente, prenda, talle,
  prioridad, prendas/servicios, matriz, búsqueda) y abre un panel donde:
  - se ven el cliente y los filtros que se van a aplicar (si no hay cliente
    elegido, avisa cómo elegirlo);
  - se eligen los **estados con casillas** (Pendiente … Cobrado, con cuántos
    pedidos hay de cada uno). Arrancan marcados los del filtro de estado de la
    pantalla, o todos si no hay;
  - opcional, **fecha del pedido** desde / hasta;
  - muestra cuántos pedidos y unidades van, y **Descargar Excel**.
- El Excel (`SAINT_<cliente>_<fecha>.xlsx`, hoja "Pedidos") lleva arriba
  "SAINT · Pedidos", el cliente/estados/período y la fecha de generación, y
  una fila por orden: N° orden, fecha, estado, prenda, bordado (descripción ·
  ubicación · tamaño), talle, color, cantidad, **precio unitario y total**, con
  fila de TOTAL (cantidad y plata). Cliente y Referencia aparecen como
  columnas solo si hay más de un cliente o alguna orden tiene referencia.
  Ordenado por fecha y número. Apaisado y ajustado al ancho para imprimir.

**Decisiones:**

- **Precio:** si la orden ya tiene venta, el de la venta (total − descuento,
  lo que realmente se cobra). Si no, el **precio de lista** de la prenda ×
  cantidad, en gris cursiva y con nota al pie. Un servicio sin prenda ni venta
  queda sin precio ("todavía no están cotizados"). El precio lo calcula el
  servidor desde la base, no lo manda el navegador.
- Es una planilla **para afuera**: no lleva costos, ganancia, observaciones ni
  nada interno.
- Estados con casillas y no el filtro de la pantalla tal cual: el filtro de
  la pantalla es por columna ("Entregado / Vendido" juntos) y "pedidos
  entregados" puede querer decir también los ya cobrados.
- El navegador manda los ids de las órdenes elegidas por **POST** (con muchas
  órdenes no entran en una URL) a `/admin/reportes/pedidos`, que verifica la
  sesión, valida que sean UUID y busca de a 100.

**Archivos:** `src/components/admin/DescargarPedidos.tsx` (nuevo),
`src/app/admin/reportes/pedidos/route.ts` (nuevo), `src/lib/reportes.ts`
(`reportePedidos`), `src/components/admin/ProduccionBoard.tsx`. Sin SQL.

### 2026-11-09 — Compras: quién pone la plata y cuotas · nueva sección Caja

Publicado el 2026-11-09 (commit `d50b218`); `caja-socios.sql` corrido el mismo día.

**Pedido:** (1) registrar a los socios con DNI; (2) que cada compra diga de
dónde salió la plata, porque a veces SAINT no llega y ponen los socios (ej.:
compra de 100 → 50 SAINT, 25 Diego, 25 Santi); hasta ahora se anotaba en el
detalle; (3) poder registrar compras en plazos y seguir pagándolas (la
bordadora, 24 cuotas, estaba cargada como una sola compra); (4) una sección
**Caja** con el disponible, para comparar siempre con Brubank, y cómo cambia
día a día (lo cobrado menos lo pagado).

**Cómo quedó:**

- **Socios:** tabla `socios` con Diego Cabral (35654566) y Santiago Torres
  (36433456).
- **Pagos de compras** (tabla `compra_pagos`): cada salida de plata hacia una
  compra es una fila con monto, fecha, medio y **quién pagó** (SAINT o un
  socio). Lo pagado y el saldo salen de sumar los pagos.
  - Al cargar una compra, sección **"¿De dónde sale la plata?"** con un monto
    para SAINT y uno por socio. De contado arranca todo en SAINT; botones
    "Todo SAINT", "Mitad SAINT, mitad socios" y "Nada todavía". Muestra lo
    pagado y lo que queda; no deja pasarse del total.
  - **Cuotas / plazos** se ofrecen con cualquier medio de pago (antes solo
    tarjeta de crédito). En cuotas el reparto arranca en 0.
  - En el listado cada compra muestra **Pagada / Cuota 7/24 · falta $X / Sin
    pagar** y "Pusieron socios" si corresponde. Botón **Pagos** → panel con el
    resumen (cuánto puso cada uno), la lista de pagos (se pueden quitar) y el
    formulario para registrar un pago o **varias cuotas de una** (crea una por
    mes desde la fecha elegida, así la caja las ve en su día).
  - Editar una compra no toca los pagos (se manejan desde el panel).
- **Caja** (`/admin/caja`, en el menú después de Cobranzas):
  - Disponible total, en Brubank y en efectivo; neto del período (cobrado −
    pagado ± otros). Períodos 30 / 90 días / 1 año / todo.
  - **Gráfico del saldo día a día** (con tooltip por día) y tabla **día por
    día**: cobrado, pagado, otros, neto y saldo al cierre.
  - **Control con Brubank:** se escribe el saldo real, muestra la diferencia
    al instante y qué puede faltar cargar; "Guardar control" deja historial
    (`caja_controles`) y "Guardar y ajustar el sistema" además carga un
    ajuste por la diferencia.
  - **Cargar movimiento:** aporte / devolución / retiro de un socio, gasto,
    otro ingreso, depósito de efectivo en Brubank (dos patas, se borran
    juntas) y ajuste (`caja_movimientos`).
  - **Socios:** cuánto puso cada uno en compras, aportes, devoluciones y
    cuánto le debe SAINT.
  - **Compras por pagar:** saldo pendiente por compra, con la cuota en que va.
  - Lista de movimientos del período; los manuales se pueden quitar.

**Decisiones:**

- La caja **no guarda un saldo**: se calcula siempre de cobros + ventas web
  pagadas − pagos de compras de SAINT ± movimientos manuales. Así no se
  desincroniza; para igualar con el banco se carga un ajuste.
- Lo que pone un socio en una compra **no sale de la caja**: queda como lo
  que SAINT le debe al socio. Cuando SAINT se lo devuelve, es una
  "Devolución a un socio" (eso sí sale de la caja). "Retiro de ganancia" es
  aparte y no reduce la deuda con el socio.
- Cuenta según el medio de pago: **Efectivo → efectivo, todo lo demás →
  Brubank** (transferencias, débito, el resumen de la tarjeta; las ventas web
  entran por transferencia al alias). Por eso el control se hace contra la
  parte Brubank, no contra el total.
- Fechas: las elegidas en un formulario (medianoche UTC) se toman como ese
  día; las que tienen hora real se pasan a hora argentina (`diaDe` en
  `src/lib/caja.ts`).
- **Migración:** las compras de contado cargadas antes del 2026-11-10 se dan
  por pagadas por SAINT en su fecha (era lo que se asumía). Las en cuotas
  (la bordadora) quedan con saldo abierto: hay que registrar las cuotas ya
  pagadas desde Pagos ("Cuántas cuotas: 8", primera 01/04/2026). Las compras
  que pagaron los socios hay que corregirlas: quitar el pago de SAINT y
  cargar quién puso cuánto.
- Si el SQL no está corrido, Compras sigue andando como antes (sin estado de
  pago) y Caja avisa que falta. Cargar una compra con pago sí pide el SQL: se
  chequea antes de guardar para no duplicar stock al reintentar.
- El tablero (gastos por mes, rentabilidad) no cambia: mide lo devengado (la
  compra entera en su fecha); la caja mide la plata que se movió.

**Archivos:** `supabase/caja-socios.sql` (nuevo, **correrlo**),
`src/lib/caja.ts`, `src/lib/caja-datos.ts`, `src/lib/gestion.ts`,
`src/lib/types.ts`, `src/app/admin/gestion-actions.ts`,
`src/app/admin/(panel)/caja/page.tsx`, `src/app/admin/(panel)/layout.tsx`,
`src/app/admin/(panel)/compras/page.tsx`,
`src/app/admin/(panel)/compras/nueva/page.tsx`,
`src/components/admin/CajaPanel.tsx`,
`src/components/admin/CompraPagosPanel.tsx`,
`src/components/admin/CompraForm.tsx`, `src/components/admin/ComprasList.tsx`,
`src/components/admin/MedioPagoCuotas.tsx`.

### 2026-11-04 — Marketing: Reel de la visita del Papa León XIV

**Pedido:** video de marketing para el merch de la visita del Papa León XIV
(fotos en `MARKETING/Visita del papa`), lindo y respetuoso.

**Cómo quedó:** Reel de 18 s en `SAINT_REEL_VENTA/VISITA_DEL_PAPA/` (con y sin
precio, sin música y portada) + `LEEME.md` con copy, historias y notas.
Escenas: aureola dorada que se dibuja ("El Papa viene a casa.") → primer plano
del bordado → las 3 gorras (camel, arena, negra) → foto de las tres →
remeras blanca y negra → cierre "Llevá la visita con vos." + DM + logo.

**Decisiones:** tono sobrio (sin stickers ni humor, por respeto), paleta del
bordado (azul marino, dorado, crema) y tipografía de la marca; música
original 100 BPM (pad tipo coro, campanitas, campana en cada cambio). Versión
principal sin precio porque no hay precio de remeras. No se dice "oficial" ni
se menciona fecha de la visita. Recortes de gorras con rembg `birefnet-general`
(el modelo por defecto las dejaba transparentes).

**Archivos (fuera del repo):** `generador/papa.py`, `musica_papa.py`,
`papa_preparar.py`, `recortes_papa/`. **SQL:** ninguno.

### 2026-11-03 — Filtro de cliente con buscador

**Pedido:** que el filtro de cliente deje buscar (como el segmentador de
Power BI), porque la lista va a crecer mucho.

**Cómo quedó:** el filtro de cliente de **Producción** (Tablero y Tabla),
**Ventas** y el **Tablero** de inicio pasó de un `<select>` a un campo que se
escribe y va filtrando ("cab" → Diego Cabral, Jose Cabral). Sin escribir
nada muestra la lista completa; la primera opción y la ✕ vuelven a "Todos
los clientes". Flechas + Enter para elegir con el teclado. Busca por
palabras, sin acentos ni mayúsculas. En Ventas, al costado de cada cliente
figura la cantidad de ventas.

**Decisiones:** se reusó `Buscador` (el de los formularios de compra/venta)
con una variante `compacto` del tamaño de los filtros, en vez de hacer otro
componente. Sigue siendo de **un** cliente a la vez (no multiselección con
casillas como Power BI): todos los filtros del panel son de un valor y así
no cambia la lógica de filtrado. Si hace falta elegir varios, se suma.

**Archivos:** `src/components/admin/Buscador.tsx`,
`src/components/admin/ProduccionBoard.tsx`,
`src/components/admin/VentasList.tsx`,
`src/components/admin/AnaliticaVentas.tsx`. Sin SQL.

### 2026-11-03 — Producción: corregir una venta cargada en $0 por error

**Pedido:** la orden #00091 (Remera Oversize, Jose Cabral) se vendió en $0
por error; como una venta en $0 queda cobrada sola, pasó a Cobrado y desde
Producción no había forma de volver atrás ni de editarle el precio (era
$24.000).

**Cómo quedó:**

- El detalle de la orden (sección "Venta y cobro") tiene el botón
  **Editar venta**, al lado de "Registrar cobro / Ver cobros". Antes editar
  solo se podía desde la pestaña Ventas.
- Al guardar la edición, el estado de cobro se **recalcula siempre** desde
  los cobros reales (`recalcular_cobro_venta`): si se pasa de $0 a $24.000,
  la venta vuelve a "pendiente de cobro" y la orden a **Vendido**, lista para
  "Cobrar". Si queda en $0, sigue cobrada.
- Si la venta cierra una orden, al guardar se vuelve al detalle de esa orden
  (antes iba siempre a Ventas).

**Decisiones:** no se agregó un "deshacer cobrado" aparte: el error real es
el precio, y corrigiéndolo el estado sale solo de los números (no se puede
desincronizar). El trigger de la base ya recalculaba al cambiar el total; la
llamada explícita cubre el caso en que no cambie el total o el descuento.

**Archivos:** `src/app/admin/gestion-actions.ts` (`updateVentaManual`),
`src/app/admin/(panel)/produccion/[id]/page.tsx`. Sin SQL nuevo.

### 2026-10-26 — Producción: tomar pedidos aunque no haya stock

Publicado el 2026-10-27 (commit `9c009cf`); `produccion-sin-stock.sql` corrido
el mismo día.

**Pedido:** poder crear una orden de producción aunque no haya stock de esa
prenda, con advertencia, y reponer después; mientras no esté la prenda, la
orden no puede pasar a producción.

**Cómo quedó:**

- El formulario de nueva orden ahora lista **todas** las prendas, colores y
  talles, también los que están en 0 (primero lo que tiene stock, y cada
  opción dice "sin stock" o "N en stock").
- Si la cantidad pedida supera el stock de la variante aparece un **aviso
  ámbar** con lo que hay y lo que falta, y la casilla **"Tomar el pedido
  igual"**. Sin marcarla no deja guardar (se valida también en el servidor).
- Al crear se descuenta lo que haya y el resto queda en la columna nueva
  `ordenes_produccion.stock_pendiente`.
- La orden se ve con el aviso **"Sin stock: faltan N"** en la tarjeta del
  Kanban, en la tabla y en el detalle.
- **No puede salir de Pendiente** (a En producción, Fabricado o Entregado)
  mientras falte stock. Cuando se repone (compra o corrección de stock) y se
  mueve la orden, el sistema descuenta en ese momento lo que faltaba y la deja
  avanzar. Si se repuso solo una parte, descuenta esa parte y avisa cuántas
  siguen faltando.
- Eliminar una orden devuelve solo lo que realmente se había descontado.
- **Rehacer** una merma ya no falla por falta de stock: la orden nueva se toma
  igual y queda esperando stock (hay un cliente esperando).

**Decisiones:**

- No se deja el stock en negativo: el faltante vive en la orden, no en la
  variante. Así el stock de productos sigue diciendo la verdad (lo que hay en
  el estante) y lo que se debe se ve en Producción.
- El descuento de lo pendiente se hace al pasar a producción y no al cargar
  la compra: la compra no tiene por qué saber qué orden la estaba esperando,
  y así no se reparte stock solo entre varias órdenes sin que nadie decida.
- La columna nueva solo se manda al crear cuando hay faltante, así las
  órdenes comunes siguen funcionando aunque el SQL no se haya corrido.

**Archivos:** `supabase/produccion-sin-stock.sql` (nuevo, **correrlo**),
`src/app/admin/produccion-actions.ts`,
`src/components/admin/OrdenProduccionForm.tsx`,
`src/components/admin/ProduccionBoard.tsx`,
`src/components/admin/ProduccionTabla.tsx`,
`src/app/admin/(panel)/produccion/[id]/page.tsx`, `src/lib/types.ts`.

### 2026-10-24 — Producción: pestaña Mermas

- Perdido y Cobrado ya no se ven en el tablero; lo perdido tampoco en Tabla.
- Al marcar una orden como perdida se pide motivo, detalle y si se rehace
  (orden nueva en Pendiente, prioridad alta, vinculada a la original).
- Pestaña Mermas: casos abiertos, costo perdido del mes y total, unidades,
  desglose por motivo y seguimiento (rehacer, cerrar con resolución, o volver
  a producción si fue un error). Requiere `produccion-perdido.sql`.

### 2026-10-24 — Producción: Cobrado sale del tablero y estado Perdido

- Las órdenes cobradas terminaron el circuito: no se muestran en el tablero
  (siguen en Tabla y en el detalle).
- Estado "Perdido" para prendas rotas o bordados que salieron mal. No toca
  stock (ya se descontó al crear la orden).

### 2026-10-24 — Cobranzas

- Una venta sin saldo (total 0 o descuento total) queda cobrada al cargarla
  y su orden pasa a Cobrado. "Marcar como cobrada" para las que quedaron
  trabadas.
- Pestaña **Cobranzas**: todo lo cobrado (manual + web) y la cuenta corriente
  por cliente. Botón de **recordatorio de saldo por WhatsApp** con el mensaje
  ya escrito.

### 2026-10-15 — Varias correcciones de productos, compras y producción

- **Producción:** filtros por prenda y por talle (armados con lo que aparece
  en las órdenes). La función que nombra el trabajo de una orden pasó a
  `constants` para que tablero, tabla y filtro coincidan.
- **Productos — tela:** campo propio para remeras y buzos (Heavyweight /
  Estándar…). El nombre no se toca (es lo que ve el cliente). El chequeo de
  duplicados la tiene en cuenta. Filtro por tela y columna en ventas/compras.
  Requiere `producto-tela.sql`.
- **Productos — duplicados:** script `unificar-duplicados-auto.sql` en tres
  pasos (mirar, ejecutar, confirmar); sobrevive el que tiene fotos y, entre
  esos, el más viejo. No se pierde stock ni historial.
- **Compras sin talle:** una línea sin talle no sumaba stock y no avisaba (así
  se perdieron 18 remeras de la compra del 8/10). Ahora talle y color son
  obligatorios cuando el producto los usa (formulario y servidor); se ofrecen
  los talles de la categoría, no solo los cargados. Botón de costo de envío.
  `diagnostico-stock.sql` para encontrar compras que no sumaron.
- **Compras — talle nuevo:** se puede comprar un talle que el producto no
  tenía; la compra crea la variante y suma el talle a la ficha.
- Redeploy para tomar credenciales de Talo.

### 2026-10-13 — Tienda: pago por transferencia

El carrito deja Mercado Pago y cobra por transferencia, como Tiendanube:
monto exacto + alias. Dos modos: Talo (automático por webhook) y cuenta
propia con centavos únicos (se confirma desde Ventas). La confirmación vive
en una sola función atómica que no descuenta stock dos veces. Ver
[`PAGO-POR-TRANSFERENCIA.md`](./PAGO-POR-TRANSFERENCIA.md).

### 2026-10-12 — Producción: vista de tabla y filtros

Con 63 órdenes el Kanban no alcanzaba. Vista tabla ordenable (fichas en
celular), la vista elegida se recuerda. Filtros por estado (por columna),
cliente, prioridad, prenda/servicio y matriz, válidos en las dos vistas.
Desde la tabla también se vende y se cobra.

### 2026-10-11 — Productos: frenar duplicados

El alta avisa si ya existe ese modelo + color y propone editarlo. El buscador
de compras muestra los talles de cada producto. SQL opcionales:
`unificar-productos.sql` y `stock-upsert-variantes.sql` (sumar stock a una
variante inexistente no hacía nada).

### 2026-10-10 — Producción: órdenes de servicio

La orden tiene tipo: prenda propia o **servicio de bordado**. En servicio la
prenda es opcional (si la trae el cliente no toca stock). El reporte de ventas
suma la columna "Tipo". Requiere `produccion-servicios.sql`.

### 2026-10-09 — Productos: stock talle por talle

Cada talle es un chip con su número (rojo 0, ámbar poco, gris ok). Filtro
"Con talles en 0" = lista de recompra.

### 2026-09-29 — Tablero: reportes en Excel

Ventas, compras y stock por variante, con filtro de período.

### 2026-09-25 — Gran actualización de catálogo y web

- **Productos:** listado por bloques (categoría → familia → tipo), precio
  editable en la fila y "precio del grupo/familia". Jerarquía de tres
  niveles; categorías finales: buzos, remeras, gorras y sombreros (crops pasan
  a tipo de remera, canguros a buzo). Lo sin clasificar se marca en ámbar.
  SQL: `producto-molde-libre.sql`, `producto-jerarquia.sql`.
- **Web:** productos del mismo modelo se agrupan en una tarjeta con sus
  colores; catálogo por secciones con orden "Sugerido"; animaciones (todo en
  `globals.css`, respeta reduced-motion); **previsualizador de bordado**
  (motivo/texto/imagen sobre la prenda, tamaño e hilo, 29 hilos + campo
  libre); **galería** de trabajos reales (`galeria.sql`).
- **Ficha:** muestra todos los colores del modelo.
- **Pedido por WhatsApp:** `/api/pedido` crea órdenes en Pendiente y devuelve
  el mensaje; siempre devuelve el mensaje aunque falle la base. El bordado
  está incluido en el precio (solo diseños muy complejos se hablan aparte).
- **Admin:** componente `Buscador` (filtra escribiendo, sin acentos) en lugar
  de desplegables largos; color en la etiqueta de cada producto.
- **Galería admin:** filtros por estado (web/home/archivo) y búsqueda.

### 2026-09-04 — Filtros de tienda y del tablero

- Tienda: búsqueda, talle y color múltiples, rango de precio, orden. Todo en
  la URL y filtrado en la base.
- Tablero: filtro por cliente, cobrado por mes (por fecha de cobro) y gastos
  por mes (mercadería / insumos / maquinaria). Facturado y cobrado comparten
  escala a propósito.
- Ventas: filtro por cliente con estado de cuenta.

### 2026-09-02 — Tabla de talles de la remera básica

`products.molde` para distinguir oversize de básica. `producto-molde.sql`.

### 2026-08-21 — Tablero, compras históricas y Kanban

- Compras y rentabilidad en el tablero (resultado del mes resta insumos pero
  no activos fijos). Filtro por rubro en ventas y tablero.
- Carga de 18 compras históricas ($4.081.586,19, incluye la bordadora Brother
  P910L en 24 cuotas) con `carga-compras-historicas.sql`.
- Kanban: Entregado y Vendido comparten columna; barra de scroll arriba;
  arreglo del botón "Ver".

### 2026-08-17 — Stock con motivo, editar compras, compartir producto

- El stock ya no se edita: se **corrige** con motivo obligatorio y queda
  historial (`stock-correcciones.sql`).
- Compras editables (revierte y reaplica stock).
- Botón compartir con el talle y color elegidos.

### 2026-08-13 — Cerrar el circuito: Vendido y Cobrado

"Cargar como vendido" desde Entregado; cobros parciales en la tabla `cobros`;
el estado de cobro lo calcula la base. Se corrigió el doble descuento de
stock (`afecta_stock = false`). La ganancia de una venta de producción usa el
`costo_total` de la orden. `cobros.sql`.

### 2026-08-01 a 2026-08-08 — Producción y tablero

Tabla de talles en la tienda; prenda en cascada (modelo → color → talle);
editar órdenes ya creadas; prioridad + fecha estimada con aviso de atraso
(el rojo queda reservado para "atrasado"); foto del producto en tarjeta y
detalle; compras con tipo (mercadería / insumo / activo fijo) y medio de pago
con cuotas; arreglo del gráfico de barras y torta por canal; stock bajo por
variante.

### 2026-07-29 a 2026-07-31 — Producción, clientes y stock por variante

Producción en 4 etapas (matrices con bucket privado, alta de orden, Kanban
drag & drop, detalle con historial); descuento y devolución de stock; master
de clientes; **stock por variante** (talle + color) en todo el sistema; la
venta online genera orden de producción; stock valorizado; tema claro de la
web; filtros de productos; analítica de ventas con filtro de fecha.

### 2026-07-18 a 2026-07-20 — Arranque

Tienda online con web pública, panel admin y Mercado Pago. Sistema de
gestión: proveedores, compras, ventas manuales, costo/ganancia y tablero.
WhatsApp real (+54 9 3512 08-1452) y botón flotante. Edición de ventas
manuales.

---

## Fuera del código

- **Reels de venta:** generador en `SAINT_REEL_VENTA/generador/` (fuera del
  repo). Estilo que funciona: gorras enteras, todas las fotos, stickers /
  polaroid, humor y ritmo; lo tierno y lento no. Excepción: el Reel de la
  visita del Papa (`VISITA_DEL_PAPA/`, `papa.py`) es sobrio a propósito.
- **Fotos:** `MARKETING/FOTOS DE GORRAS` (fuera del repo).
