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
  INSPECTION_OUTCOMES,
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
import { useT } from '@/i18n/use-t';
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
  const { t } = useT();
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
      setError(e instanceof ApiError && e.status === 404 ? t.scanner.notOurs : userMessage(e));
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
      setError(t.scanner.notVtp);
    } else if (kind === 'ticket') {
      if (!allowed.has('tickets.validate')) setError(t.scanner.noTickets);
      else {
        setOutcome({ kind: 'ticket' });
        void tickets.validate({ qr: data });
      }
    } else if (kind === 'staff') {
      if (!allowed.has('credentials.verify')) setError(t.scanner.noCredentials);
      else void verify('staff', data);
    } else if (!allowed.has('vehicles.verify')) {
      setError(t.scanner.noVehicles);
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
      <PageTitle title={t.scanner.title} />
      {name ? <Body muted>{name}</Body> : null}
      {showing ? (
        <>
          {tickets.busy ? <Body muted>{t.scanner.validating}</Body> : null}
          {error ? <Banner tone="error">{error}</Banner> : null}
          {tickets.error ? <Banner tone="error">{tickets.error}</Banner> : null}
          {tickets.result && tickets.offline ? (
            <Banner tone="info">{t.scanner.offlineChecked(tickets.listAt ?? '')}</Banner>
          ) : null}
          {tickets.result ? <ResultCard result={tickets.result} /> : null}
          {outcome?.kind === 'staff' ? <StaffResult data={outcome.data} /> : null}
          {outcome?.kind === 'vehicle' ? (
            <VehicleResult data={outcome.data} organizationId={organizationId} />
          ) : null}
          {outcome?.kind === 'vehicle' && allowed.has('vehicles.inspect') ? (
            <InspectionForm organizationId={organizationId} qr={outcome.qr} />
          ) : null}
          <Button title={t.scanner.scanAnother} onPress={next} />
        </>
      ) : (
        <>
          <Subheading>{t.scanner.aim}</Subheading>
          <Body muted>{t.scanner.aimHint(allowed.size === 0)}</Body>
          {!canRead ? (
            <Card>
              <Body>{t.scanner.noPermissions}</Body>
              <Body muted>{t.scanner.askAdmin}</Body>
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
              <Body>{t.scanner.cameraNeeded}</Body>
              {permission.canAskAgain ? (
                <Button title={t.scanner.allowCamera} onPress={() => void requestPermission()} />
              ) : (
                <Body muted>{t.scanner.cameraSettings}</Body>
              )}
            </Card>
          )}
          {busy || tickets.busy ? <Body muted>{t.scanner.verifying}</Body> : null}
        </>
      )}
    </Screen>
  );
}

function StaffResult({ data }: { data: StaffCredentialVerification }) {
  const { t, locale } = useT();
  const verdict = staffVerdict(data.result, locale);
  return (
    <>
      <Banner tone={verdict.tone}>{`${verdict.title}\n${verdict.detail}`}</Banner>
      <Card>
        <Row>
          <Badge label={t.roles[data.role]} />
          <Badge
            label={data.hasApprovedPhoto ? t.scanner.withPhoto : t.scanner.withoutPhoto}
            tone={data.hasApprovedPhoto ? 'success' : 'neutral'}
          />
        </Row>
        {data.crossOrganization ? (
          <Badge label={t.scanner.otherOrganization} tone="warning" />
        ) : null}
        <Heading>{data.fullName}</Heading>
        <Body muted>{data.organizationName}</Body>
        <Body muted>{t.scanner.expires(data.expiresAt.slice(0, 10))}</Body>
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
  const { t, locale } = useT();
  const verdict = vehicleVerdict(data.result, locale);
  return (
    <>
      <Banner tone={verdict.tone}>{`${verdict.title}\n${verdict.detail}`}</Banner>
      <Card>
        {data.crossOrganization ? (
          <Badge label={t.scanner.otherOrganization} tone="warning" />
        ) : null}
        <Heading>{data.plate}</Heading>
        {data.label ? <Body>{data.label}</Body> : null}
        <Body muted>{data.organizationName}</Body>
        {data.documents.map((d) => (
          <Row key={d.kind}>
            <Badge
              label={t.scanner.vehicleDocument[d.kind]}
              tone={
                d.status === 'valid' ? 'success' : d.status === 'expiring' ? 'warning' : 'danger'
              }
            />
            <Body muted>{t.scanner.until(d.expiresOn)}</Body>
          </Row>
        ))}
        {data.documents.length === 0 ? <Body muted>{t.scanner.noDocuments}</Body> : null}
      </Card>
      {data.lastInspection ? (
        <Body muted>
          {t.scanner.lastInspection(
            t.scanner.inspectionOutcome[data.lastInspection.outcome],
            data.lastInspection.createdAt.slice(0, 10),
            data.lastInspection.problems.map((p) => t.scanner.inspectionItem[p]).join(', '),
          )}
        </Body>
      ) : (
        <Body muted>{t.scanner.noInspections}</Body>
      )}
      {data.lastInspection?.photoIds.length ? (
        <Row>
          {data.lastInspection.photoIds.map((photoId, i) => (
            <AuthImage
              key={photoId}
              path={`/organizations/${organizationId}/credentials/vehicles/inspections/${data.lastInspection!.id}/photos/${photoId}`}
              size={72}
              accessibilityLabel={t.scanner.photoOf(i + 1)}
            />
          ))}
        </Row>
      ) : null}
      <Subheading>{t.scanner.assignedNow}</Subheading>
      {data.assignments.length ? (
        data.assignments.map((a, i) => (
          <Card key={i}>
            <Body>{a.routeName}</Body>
            <Body muted>
              {a.departsAt.slice(0, 16).replace('T', ' ')} · {a.driverName ?? t.scanner.noDriver}
            </Body>
          </Card>
        ))
      ) : (
        <Body muted>{t.scanner.noAssignments}</Body>
      )}
    </>
  );
}

/** Records an inspection of the vehicle just scanned (ADR-089): a log, it blocks nothing. */
function InspectionForm({ organizationId, qr }: { organizationId: string; qr: string }) {
  const { api } = useAuth();
  const { t } = useT();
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
      setError(t.scanner.noCamera);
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
        setError(t.scanner.photosFailed(left, INSPECTION_PHOTO_WINDOW_MINUTES));
      } else {
        setSaved(true);
        toast.show(t.scanner.inspectionSaved, 'success');
      }
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (saved) return <Banner tone="success">{t.scanner.inspectionSaved}</Banner>;
  return (
    <Card>
      <Subheading>{t.scanner.inspection}</Subheading>
      {inspectionId ? (
        <Banner tone="info">{t.scanner.photosPending}</Banner>
      ) : (
        <>
          <Row>
            {INSPECTION_OUTCOMES.map((o) => (
              <Button
                key={o}
                title={t.scanner.inspectionOutcome[o]}
                variant={outcome === o ? 'primary' : 'secondary'}
                onPress={() => setOutcome(o)}
              />
            ))}
          </Row>
          {outcome !== 'passed' ? (
            <>
              <Body muted>{t.scanner.found}</Body>
              <Row>
                {INSPECTION_ITEMS.map((item) => (
                  <Button
                    key={item}
                    title={t.scanner.inspectionItem[item]}
                    variant={problems.includes(item) ? 'primary' : 'secondary'}
                    onPress={() => toggle(item)}
                  />
                ))}
              </Row>
            </>
          ) : null}
          <Field
            label={t.scanner.noteOptional}
            value={notes}
            onChangeText={setNotes}
            maxLength={500}
          />
          <Body muted>{t.scanner.photos(INSPECTION_MAX_PHOTOS, photos.length)}</Body>
          <Row>
            <Button
              title={t.scanner.takePhoto}
              variant="secondary"
              disabled={photos.length >= INSPECTION_MAX_PHOTOS || busy}
              onPress={() => void take()}
            />
            {photos.length ? (
              <Button
                title={t.scanner.removeLast}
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
        title={inspectionId ? t.scanner.retryPhotos : t.scanner.saveInspection}
        loading={busy}
        onPress={() => void save()}
      />
    </Card>
  );
}
