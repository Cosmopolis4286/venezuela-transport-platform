import {
  ApiError,
  AuthImage,
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  Heading,
  PageTitle,
  Row,
  Screen,
  Subheading,
  useAuth,
  useColors,
  userMessage,
  useToast,
} from '@vtp/mobile-core';
import {
  INSPECTION_MAX_PHOTOS,
  INSPECTION_PHOTO_WINDOW_MINUTES,
  INSPECTION_ITEMS,
  INSPECTION_ITEM_LABELS,
  INSPECTION_OUTCOME_LABELS,
  INSPECTION_OUTCOMES,
  ORGANIZATION_ROLE_LABELS,
  VEHICLE_DOCUMENT_LABELS,
  type InspectionItem,
  type InspectionOutcome,
  type VehicleInspection,
  type StaffCredentialVerification,
  type VehicleVerification,
} from '@vtp/shared-types';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { ResultCard } from '@/lib/result-card';
import { qrKind, staffVerdict, vehicleVerdict } from '@/lib/staff-credential';
import { useTicketCheck } from '@/lib/use-ticket-check';

const REPEAT_MS = 4000;

type Outcome =
  | { kind: 'staff'; data: StaffCredentialVerification }
  | { kind: 'vehicle'; data: VehicleVerification; qr: string }
  | { kind: 'ticket' };

/**
 * One camera for every QR of VTP. It reads the code's family and sends it to that family's own
 * validator (tickets, staff credentials, vehicle stickers), each with its own permission: reading
 * a code never gives anyone a permission, and a family the person may not read is refused here
 * and again by the server. Tickets keep working without signal (ADR-049); the others need it.
 */
export default function ScannerScreen() {
  const { organizationId, name, can } = useLocalSearchParams<{
    organizationId: string;
    name?: string;
    can?: string;
  }>();
  const allowed = new Set((can ?? '').split(',').filter(Boolean));
  const canRead =
    allowed.has('tickets.validate') ||
    allowed.has('credentials.verify') ||
    allowed.has('vehicles.verify');
  const { api } = useAuth();
  const colors = useColors();
  const [permission, requestPermission] = useCameraPermissions();
  const tickets = useTicketCheck(organizationId);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const last = useRef<{ data: string; at: number } | null>(null);
  // State updates are asynchronous; prevent two different QR codes starting parallel checks.
  const scanInFlight = useRef(false);

  const showing =
    outcome !== null || error !== null || tickets.result !== null || tickets.error !== null;
  const canScan = !busy && !tickets.busy && !showing;

  const verify = async (kind: 'staff' | 'vehicle', data: string) => {
    setBusy(true);
    try {
      const path = kind === 'staff' ? 'staff' : 'vehicles';
      const body = { qr: data };
      const result = await api.request<StaffCredentialVerification & VehicleVerification>(
        `/organizations/${organizationId}/credentials/${path}/verify`,
        { method: 'POST', body },
      );
      setOutcome({ kind, data: result, qr: data } as Outcome);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 404
          ? 'Este código no es de esta organización o ya no existe.'
          : userMessage(e),
      );
    } finally {
      setBusy(false);
    }
  };

  const onScanned = ({ data }: BarcodeScanningResult) => {
    const now = Date.now();
    if (scanInFlight.current || busy || tickets.busy || showing) return;
    if (last.current?.data === data && now - last.current.at < REPEAT_MS) return;
    last.current = { data, at: now };
    scanInFlight.current = true;
    const kind = qrKind(data);
    if (kind === 'other') {
      setError('Ese código no es de VTP.');
    } else if (kind === 'ticket') {
      if (!allowed.has('tickets.validate')) setError('No tienes permiso para validar boletos.');
      else {
        setOutcome({ kind: 'ticket' });
        void tickets.validate({ qr: data });
      }
    } else if (kind === 'staff') {
      if (!allowed.has('credentials.verify'))
        setError('No tienes permiso para verificar credenciales.');
      else void verify('staff', data);
    } else if (!allowed.has('vehicles.verify')) {
      setError('No tienes permiso para verificar vehículos.');
    } else void verify('vehicle', data);
  };

  const next = () => {
    scanInFlight.current = false;
    setOutcome(null);
    setError(null);
    tickets.reset();
  };

  return (
    <Screen>
      <PageTitle title="Escanear QR" />
      {name ? <Body muted>{name}</Body> : null}
      {showing ? (
        <>
          {tickets.busy ? <Body muted>Validando…</Body> : null}
          {error ? <Banner tone="error">{error}</Banner> : null}
          {tickets.error ? <Banner tone="error">{tickets.error}</Banner> : null}
          {tickets.result && tickets.offline ? (
            <Banner tone="info">
              Validado sin señal con la lista de las {tickets.listAt}. Se enviará solo al volver la
              señal.
            </Banner>
          ) : null}
          {tickets.result ? <ResultCard result={tickets.result} /> : null}
          {outcome?.kind === 'staff' ? <StaffResult data={outcome.data} /> : null}
          {outcome?.kind === 'vehicle' ? (
            <VehicleResult data={outcome.data} organizationId={organizationId} />
          ) : null}
          {outcome?.kind === 'vehicle' && allowed.has('vehicles.inspect') ? (
            <InspectionForm organizationId={organizationId} qr={outcome.qr} />
          ) : null}
          <Button title="Escanear otro" onPress={next} />
        </>
      ) : (
        <>
          <Subheading>Apunta al QR</Subheading>
          <Body muted>
            Sirve para boletos, credenciales del personal y pegatinas de vehículos
            {allowed.size ? '' : ' (no tienes permisos de lectura aquí)'}.
          </Body>
          {!canRead ? (
            <Card>
              <Body>
                No tienes permisos para validar boletos ni verificar credenciales o vehículos.
              </Body>
              <Body muted>
                Solicita al administrador de tu organización el acceso que corresponda a tus
                funciones.
              </Body>
            </Card>
          ) : !permission ? null : permission.granted ? (
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel="Visor de códigos QR"
              accessibilityHint="Enfoca el QR de un boleto o credencial VTP."
              style={{
                height: 320,
                borderRadius: 12,
                overflow: 'hidden',
                backgroundColor: colors.surface,
              }}
            >
              <CameraView
                style={{ flex: 1 }}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={canScan ? onScanned : undefined}
              />
            </View>
          ) : (
            <Card>
              <Body>Para leer códigos, la app necesita usar la cámara. Solo se usa aquí.</Body>
              {permission.canAskAgain ? (
                <Button title="Permitir cámara" onPress={() => void requestPermission()} />
              ) : (
                <Body muted>
                  Activa el permiso de cámara para VTP Transportistas en los ajustes del teléfono.
                </Body>
              )}
            </Card>
          )}
          {busy || tickets.busy ? <Body muted>Verificando…</Body> : null}
        </>
      )}
    </Screen>
  );
}

function StaffResult({ data }: { data: StaffCredentialVerification }) {
  const verdict = staffVerdict(data.result);
  return (
    <>
      <Banner tone={verdict.tone}>{`${verdict.title}\n${verdict.detail}`}</Banner>
      <Card>
        <Row>
          <Badge label={ORGANIZATION_ROLE_LABELS[data.role]} />
          <Badge
            label={data.hasApprovedPhoto ? 'Con foto aprobada' : 'Sin foto'}
            tone={data.hasApprovedPhoto ? 'success' : 'neutral'}
          />
        </Row>
        {data.crossOrganization ? <Badge label="De otra organización" tone="warning" /> : null}
        <Heading>{data.fullName}</Heading>
        <Body muted>{data.organizationName}</Body>
        <Body muted>Vence {data.expiresAt.slice(0, 10)}</Body>
      </Card>
    </>
  );
}

function VehicleResult({
  data,
  organizationId,
}: {
  data: VehicleVerification;
  organizationId: string;
}) {
  const verdict = vehicleVerdict(data.result);
  return (
    <>
      <Banner tone={verdict.tone}>{`${verdict.title}\n${verdict.detail}`}</Banner>
      <Card>
        {data.crossOrganization ? <Badge label="De otra organización" tone="warning" /> : null}
        <Heading>{data.plate}</Heading>
        {data.label ? <Body>{data.label}</Body> : null}
        <Body muted>{data.organizationName}</Body>
        {data.documents.map((d) => (
          <Row key={d.kind}>
            <Badge
              label={VEHICLE_DOCUMENT_LABELS[d.kind]}
              tone={
                d.status === 'valid' ? 'success' : d.status === 'expiring' ? 'warning' : 'danger'
              }
            />
            <Body muted>hasta {d.expiresOn}</Body>
          </Row>
        ))}
        {data.documents.length === 0 ? <Body muted>Sin papeles registrados.</Body> : null}
      </Card>
      {data.lastInspection ? (
        <Body muted>
          Última inspección: {INSPECTION_OUTCOME_LABELS[data.lastInspection.outcome]},{' '}
          {data.lastInspection.createdAt.slice(0, 10)}
          {data.lastInspection.problems.length
            ? ` (${data.lastInspection.problems.map((p) => INSPECTION_ITEM_LABELS[p]).join(', ')})`
            : ''}
        </Body>
      ) : (
        <Body muted>Sin inspecciones registradas.</Body>
      )}
      {data.lastInspection?.photoIds.length ? (
        <Row>
          {data.lastInspection.photoIds.map((photoId, i) => (
            <AuthImage
              key={photoId}
              path={`/organizations/${organizationId}/credentials/vehicles/inspections/${data.lastInspection!.id}/photos/${photoId}`}
              size={72}
              accessibilityLabel={`Foto ${i + 1} de la última inspección`}
            />
          ))}
        </Row>
      ) : null}
      <Subheading>Asignado ahora</Subheading>
      {data.assignments.length ? (
        data.assignments.map((a, i) => (
          <Card key={i}>
            <Body>{a.routeName}</Body>
            <Body muted>
              {a.departsAt.slice(0, 16).replace('T', ' ')} · {a.driverName ?? 'Sin conductor'}
            </Body>
          </Card>
        ))
      ) : (
        <Body muted>Sin viajes asignados cerca de esta hora.</Body>
      )}
    </>
  );
}

/** Records an inspection of the vehicle just scanned (ADR-089): a log, it blocks nothing. */
function InspectionForm({ organizationId, qr }: { organizationId: string; qr: string }) {
  const { api } = useAuth();
  const toast = useToast();
  const [outcome, setOutcome] = useState<InspectionOutcome>('passed');
  const [problems, setProblems] = useState<InspectionItem[]>([]);
  const [notes, setNotes] = useState('');
  // Photos taken but not sent yet: they go right after the record (ADR-104).
  const [photos, setPhotos] = useState<string[]>([]);
  const [inspectionId, setInspectionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const toggle = (item: InspectionItem) =>
    setProblems((now) => (now.includes(item) ? now.filter((i) => i !== item) : [...now, item]));

  const take = async () => {
    setError(null);
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError('Sin permiso para usar la cámara. Actívalo en los ajustes del teléfono.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.5 });
    const asset = result.canceled ? null : result.assets[0];
    if (asset) setPhotos((now) => [...now, asset.uri].slice(0, INSPECTION_MAX_PHOTOS));
  };

  /** Sends the photos still waiting; the ones that fail stay for another try. */
  const sendPhotos = async (id: string, uris: string[]) => {
    const failed: string[] = [];
    for (const uri of uris) {
      try {
        const form = new FormData();
        // React Native's FormData uploads a local file from { uri, name, type }; the API checks
        // the real type from the content.
        form.append('file', { uri, name: 'foto.jpg', type: 'image/jpeg' } as unknown as Blob);
        await api.request(
          `/organizations/${organizationId}/credentials/vehicles/inspections/${id}/photos`,
          { method: 'POST', form },
        );
      } catch {
        failed.push(uri);
      }
    }
    setPhotos(failed);
    return failed.length;
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      let id = inspectionId;
      if (!id) {
        const created = await api.request<VehicleInspection>(
          `/organizations/${organizationId}/credentials/vehicles/inspections`,
          {
            method: 'POST',
            body: { qr, outcome, problems: outcome === 'passed' ? [] : problems, notes },
          },
        );
        id = created.id;
        setInspectionId(id);
      }
      const left = await sendPhotos(id, photos);
      if (left > 0) {
        setError(
          `La inspección quedó registrada, pero ${left} foto(s) no se enviaron. Pulsa «Reintentar fotos» (tienes ${INSPECTION_PHOTO_WINDOW_MINUTES} minutos).`,
        );
      } else {
        setSaved(true);
        toast.show('Inspección registrada.', 'success');
      }
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (saved) return <Banner tone="success">Inspección registrada.</Banner>;
  return (
    <Card>
      <Subheading>Registrar inspección</Subheading>
      {inspectionId ? (
        <Banner tone="info">Inspección registrada. Falta enviar las fotos.</Banner>
      ) : (
        <>
          <Row>
            {INSPECTION_OUTCOMES.map((o) => (
              <Button
                key={o}
                title={INSPECTION_OUTCOME_LABELS[o]}
                variant={outcome === o ? 'primary' : 'secondary'}
                onPress={() => setOutcome(o)}
              />
            ))}
          </Row>
          {outcome !== 'passed' ? (
            <>
              <Body muted>¿Qué encontraste?</Body>
              <Row>
                {INSPECTION_ITEMS.map((item) => (
                  <Button
                    key={item}
                    title={INSPECTION_ITEM_LABELS[item]}
                    variant={problems.includes(item) ? 'primary' : 'secondary'}
                    onPress={() => toggle(item)}
                  />
                ))}
              </Row>
            </>
          ) : null}
          <Field label="Nota (opcional)" value={notes} onChangeText={setNotes} maxLength={500} />
          <Body muted>
            Fotos (opcional, hasta {INSPECTION_MAX_PHOTOS}): {photos.length} tomada(s).
          </Body>
          <Row>
            <Button
              title="Tomar foto"
              variant="secondary"
              disabled={photos.length >= INSPECTION_MAX_PHOTOS || busy}
              onPress={() => void take()}
            />
            {photos.length ? (
              <Button
                title="Quitar la última"
                variant="secondary"
                disabled={busy}
                onPress={() => setPhotos((now) => now.slice(0, -1))}
              />
            ) : null}
          </Row>
        </>
      )}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        title={inspectionId ? 'Reintentar fotos' : 'Guardar inspección'}
        loading={busy}
        onPress={() => void save()}
      />
    </Card>
  );
}
