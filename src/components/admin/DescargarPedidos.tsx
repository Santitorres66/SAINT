"use client";

import { useState } from "react";
import type { OrdenProduccionVista } from "@/lib/types";
import { ESTADOS_PRODUCCION } from "@/lib/constants";
import { diaDe } from "@/lib/caja";

/**
 * Planilla de pedidos en Excel para mandarle a un cliente (por ejemplo, a una
 * vendedora): prenda, bordado, talle, color, cantidad y precio.
 *
 * Parte de lo que está filtrado en Producción (cliente, prenda, talle…) y acá
 * se terminan de elegir los estados y el período. Los estados van con
 * casillas porque el filtro de la pantalla es por columna y "entregados"
 * puede querer decir Entregado, Vendido y Cobrado a la vez.
 */

/** Estados que pueden ir en la planilla: lo perdido no se le pasa a nadie. */
const ESTADOS = ESTADOS_PRODUCCION.filter((e) => e.value !== "perdido");

function fmtDia(dia: string) {
  return dia.split("-").reverse().join("/");
}

function Panel({
  ordenes,
  estadosIniciales,
  filtros,
  cliente,
  onClose,
}: {
  ordenes: OrdenProduccionVista[];
  estadosIniciales: string[];
  filtros: string[];
  cliente: string;
  onClose: () => void;
}) {
  const [estados, setEstados] = useState<string[]>(
    estadosIniciales.length ? estadosIniciales : ESTADOS.map((e) => e.value),
  );
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");

  const enPeriodo = ordenes.filter((o) => {
    const dia = diaDe(o.fecha);
    return (!desde || dia >= desde) && (!hasta || dia <= hasta);
  });
  const elegidas = enPeriodo.filter((o) => estados.includes(o.estado));
  const unidades = elegidas.reduce((a, o) => a + (Number(o.cantidad) || 0), 0);
  const rangoInvalido = !!desde && !!hasta && desde > hasta;

  function alternar(estado: string) {
    setEstados((prev) =>
      prev.includes(estado)
        ? prev.filter((e) => e !== estado)
        : [...prev, estado],
    );
  }

  function descargar() {
    const partes = [cliente || "Todos los clientes"];
    if (estados.length < ESTADOS.length) {
      partes.push(
        ESTADOS.filter((e) => estados.includes(e.value))
          .map((e) => e.label)
          .join(", "),
      );
    }
    if (desde && hasta) partes.push(`del ${fmtDia(desde)} al ${fmtDia(hasta)}`);
    else if (desde) partes.push(`desde el ${fmtDia(desde)}`);
    else if (hasta) partes.push(`hasta el ${fmtDia(hasta)}`);

    // Un formulario común: la respuesta es un adjunto, así que el navegador
    // lo descarga y la página queda donde está.
    const form = document.createElement("form");
    form.method = "POST";
    form.action = "/admin/reportes/pedidos";
    for (const [name, value] of [
      ["ids", elegidas.map((o) => o.id).join(",")],
      ["titulo", partes.join(" · ")],
    ]) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
    form.remove();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:items-center">
      <div className="w-full max-w-lg space-y-5 rounded-2xl bg-white p-6 shadow-xl">
        <div>
          <h3 className="text-lg font-semibold text-neutral-900">
            Planilla de pedidos
          </h3>
          <p className="mt-1 text-sm text-neutral-500">
            Un Excel para mandarle al cliente: prenda, bordado, talle, color,
            cantidad y al final el precio. No lleva costos.
          </p>
        </div>

        <div className="rounded-lg bg-neutral-50 px-4 py-3 text-sm">
          <p className="font-medium text-neutral-700">
            {cliente || "Todos los clientes"}
          </p>
          {filtros.length > 0 ? (
            <p className="mt-0.5 text-neutral-500">{filtros.join(" · ")}</p>
          ) : null}
          {!cliente && (
            <p className="mt-1 text-xs text-neutral-500">
              Para la planilla de un solo cliente, cerrá esto y elegilo en el
              filtro de clientes.
            </p>
          )}
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-neutral-700">
            Estados
          </legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {ESTADOS.map((e) => {
              const cuantas = enPeriodo.filter(
                (o) => o.estado === e.value,
              ).length;
              return (
                <label
                  key={e.value}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-sm hover:bg-neutral-50"
                >
                  <input
                    type="checkbox"
                    checked={estados.includes(e.value)}
                    onChange={() => alternar(e.value)}
                  />
                  <span className="flex-1">{e.label}</span>
                  <span className="text-xs text-neutral-400">{cuantas}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div>
          <p className="mb-2 text-sm font-medium text-neutral-700">
            Fecha del pedido{" "}
            <span className="font-normal text-neutral-400">(opcional)</span>
          </p>
          <div className="flex flex-wrap gap-3">
            <label className="text-sm">
              <span className="block text-neutral-500">Desde</span>
              <input
                type="date"
                value={desde}
                max={hasta || undefined}
                onChange={(e) => setDesde(e.target.value)}
                className="mt-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-sm">
              <span className="block text-neutral-500">Hasta</span>
              <input
                type="date"
                value={hasta}
                min={desde || undefined}
                onChange={(e) => setHasta(e.target.value)}
                className="mt-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
            </label>
          </div>
          {rangoInvalido && (
            <p className="mt-2 text-sm text-red-600">
              La fecha &quot;desde&quot; es posterior a &quot;hasta&quot;.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4">
          <p className="text-sm text-neutral-600">
            {elegidas.length} {elegidas.length === 1 ? "pedido" : "pedidos"} ·{" "}
            {unidades} {unidades === 1 ? "unidad" : "unidades"}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-600 transition hover:bg-neutral-100"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={descargar}
              disabled={!elegidas.length || rangoInvalido}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-neutral-700 disabled:bg-neutral-300"
            >
              ↓ Descargar Excel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DescargarPedidos(props: {
  /** Órdenes que pasan los filtros de la pantalla, sin contar el de estado. */
  ordenes: OrdenProduccionVista[];
  /** Estados que deja ver el filtro de la pantalla (vacío = todos). */
  estadosIniciales: string[];
  /** Los demás filtros activos, para mostrar qué se va a bajar. */
  filtros: string[];
  cliente: string;
}) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 transition hover:bg-neutral-100"
      >
        ↓ Planilla de pedidos
      </button>
      {abierto && <Panel {...props} onClose={() => setAbierto(false)} />}
    </>
  );
}
