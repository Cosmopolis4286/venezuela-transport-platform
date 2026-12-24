'use client';

import {
  ORGANIZATION_DOCUMENT_LABELS,
  ORGANIZATION_TYPES,
  ORGANIZATION_TYPE_LABELS,
  requiredOrganizationDocuments,
  type OrganizationType,
} from '@vtp/shared-types';
import {
  Bike,
  BusFront,
  CarTaxiFront,
  Check,
  Palmtree,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';

const TYPE_INFO: Record<OrganizationType, { icon: LucideIcon; summary: string; can: string[] }> = {
  bus_company: {
    icon: BusFront,
    summary: 'Salidas programadas y venta de puestos',
    can: [
      'Publicar rutas, tarifas y horarios',
      'Vender puestos con mapa de asientos y cobrar por la plataforma',
      'Asignar vehículo y conductor a cada salida y validar boletos',
    ],
  },
  taxi_line: {
    icon: CarTaxiFront,
    summary: 'Taxis desde y hacia los terminales',
    can: [
      'Recibir pedidos de pasajeros de los terminales que sirves',
      'Despachar con tu tablero: el primer conductor que acepta se queda el viaje',
      'Fijar tarifas por tramo y ver tus ingresos',
    ],
  },
  moto_line: {
    icon: Bike,
    summary: 'Mototaxis para tramos cortos',
    can: [
      'Recibir pedidos de pasajeros en tu zona',
      'Despachar con tu tablero y fijar tarifas por tramo',
      'Registrar tus conductores y sus documentos',
    ],
  },
  terminal: {
    icon: Warehouse,
    summary: 'Terminal de pasajeros',
    can: [
      'Publicar tu terminal y las empresas que salen de él',
      'Mostrar a los pasajeros las salidas y el estado de la terminal',
      'Coordinar taxis y mototaxis que atienden tu terminal',
    ],
  },
  tourism_operator: {
    icon: Palmtree,
    summary: 'Agencia, guía o posada que vende sus propias salidas',
    can: [
      'Publicar tus paseos, paquetes y experiencias con fotos y precio',
      'Abrir salidas con fecha y cupos, y ver quién reservó',
      'Cobrar por la plataforma y recibir tus liquidaciones',
    ],
  },
};

/**
 * The organization type as cards (a radio group named `type`), and under them what the
 * chosen type can do and which documents the reviewers will ask for.
 */
export function TypeCards({ defaultValue = 'bus_company' }: { defaultValue?: OrganizationType }) {
  const [type, setType] = useState<OrganizationType>(defaultValue);
  const info = TYPE_INFO[type];
  return (
    <fieldset className="flex flex-col gap-3 sm:col-span-2">
      <legend className="mb-2 text-sm font-medium">¿Qué vas a registrar?</legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ORGANIZATION_TYPES.map((option) => {
          const { icon: Icon, summary } = TYPE_INFO[option];
          const selected = option === type;
          return (
            <label
              key={option}
              className={cn(
                'relative flex cursor-pointer flex-col gap-2 rounded-xl border bg-card p-4 transition-colors hover:bg-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                selected && 'border-primary bg-primary/5 ring-1 ring-primary',
              )}
            >
              <input
                type="radio"
                name="type"
                value={option}
                checked={selected}
                onChange={() => setType(option)}
                className="sr-only"
              />
              <span className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                {selected ? <Check className="h-4 w-4 text-primary" aria-hidden /> : null}
              </span>
              <span className="text-sm font-semibold">{ORGANIZATION_TYPE_LABELS[option]}</span>
              <span className="text-xs text-muted-foreground">{summary}</span>
            </label>
          );
        })}
      </div>
      <div
        className="grid gap-4 rounded-xl bg-muted/40 p-4 text-sm sm:grid-cols-2"
        aria-live="polite"
      >
        <div>
          <p className="mb-1 font-medium">
            Con {ORGANIZATION_TYPE_LABELS[type].toLowerCase()} podrás
          </p>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            {info.can.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="mb-1 font-medium">Te pediremos después</p>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            {requiredOrganizationDocuments(type).map((kind) => (
              <li key={kind}>{ORGANIZATION_DOCUMENT_LABELS[kind]}</li>
            ))}
          </ul>
        </div>
      </div>
    </fieldset>
  );
}
