import { NETWORK_IMPORT_MAX_CHARS } from '@vtp/shared-types';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { requirePlatformPermission } from '@/lib/server/session';
import { runNetworkImport } from '../actions';

const EXAMPLE = `# Una fila por línea. Separa con ; (o coma o tabulador).
parada;terminal;Terminal de Tucupita;Tucupita;Delta Amacuro;9.0600;-62.0500
parada;parada;Piacoa;Piacoa;Delta Amacuro
ruta;J-12345678-9;Piacoa - Tucupita;bus
tramo;Piacoa - Tucupita;Piacoa;0
tramo;Piacoa - Tucupita;Terminal de Tucupita;180
tarifa;Piacoa - Tucupita;Piacoa;Terminal de Tucupita;7,50;USD
horario;Piacoa - Tucupita;06:00;mar+jue;2026-12-01;15;estándar`;

export default async function NetworkImportPage() {
  await requirePlatformPermission('network.manage');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Revisiones pendientes
        </Link>
        <PageTitle>Carga masiva de la red</PageTitle>
        <p className="text-sm text-muted-foreground">
          Carga paradas, rutas, tarifas y horarios de una vez. Primero «Revisar»: no guarda nada y
          te dice qué fila falla. «Cargar» guarda solo si todo está bien; las rutas quedan en
          borrador y las paradas o rutas que ya existen no se tocan, así que puedes volver a enviar
          el archivo.
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Archivo</CardTitle>
          <ActionForm action={runNetworkImport}>
            <Textarea
              name="csv"
              maxLength={NETWORK_IMPORT_MAX_CHARS}
              required
              rows={16}
              className="font-mono text-xs"
              placeholder={EXAMPLE}
              aria-label="Contenido del archivo"
            />
            <div className="flex gap-2">
              <SubmitButton name="apply" value="false" variant="outline">
                Revisar
              </SubmitButton>
              <SubmitButton
                name="apply"
                value="true"
                confirm="Se guardan las paradas, rutas (en borrador), tarifas y horarios del archivo. Si alguna fila falla no se guarda nada; lo que ya existe no se toca. Si no lo has pasado por «Revisar», hazlo primero."
                confirmTitle="¿Cargar el archivo?"
                confirmLabel="Sí, cargar"
              >
                Cargar
              </SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-2 p-6 text-sm">
          <CardTitle>Formato</CardTitle>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>
              <code>parada;tipo;nombre;ciudad;estado;latitud;longitud;dirección</code> — tipo:
              terminal o parada; coordenadas opcionales (van juntas).
            </li>
            <li>
              <code>ruta;RIF de la empresa;nombre;modo;alcance</code> — modo: bus, carro o moto;
              alcance: interurbana o suburbana (ambos opcionales). La empresa ya debe estar
              registrada.
            </li>
            <li>
              <code>tramo;ruta;parada;minutos</code> — en orden, el origen en 0. Si una parada se
              repite en varias ciudades, escribe «nombre @ ciudad».
            </li>
            <li>
              <code>tarifa;ruta;desde;hasta;monto;moneda</code> — USD (por defecto) o VES.
            </li>
            <li>
              <code>horario;ruta;hora;días;desde;asientos;clase;hasta</code> — días: lun-vie,
              mar+jue, todos; clase y hasta opcionales.
            </li>
          </ul>
        </CardContent>
      </Card>
    </>
  );
}
