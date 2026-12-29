import {
  APPLICANT_MIN_AGE,
  IDENTITY_DOCUMENT_TYPES,
  LEGAL_PAGES,
  ageOn,
  normalizeDocumentNumber,
  plateProblem,
  type ApplicationInput,
  type IdentityDocumentType,
  type OnDemandMode,
  type ProviderApplication,
} from '@vtp/shared-types';
import {
  Banner,
  Body,
  Button,
  Field,
  LoadError,
  Screen,
  Segmented,
  Subheading,
  openLegalPage,
  useApi,
  useAuth,
  useCurrentUser,
  userMessage,
} from '@vtp/mobile-core';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { isDateBetween, todayIso } from '@/lib/validation';

const DOCUMENT_TYPE_LABELS: Record<IdentityDocumentType, string> = {
  V: 'Cédula V',
  E: 'Cédula E',
  P: 'Pasaporte',
};

export default function EditApplication() {
  const resource = useApi<ProviderApplication>('/me/application');
  const isNew = resource.error?.code === 'NOT_FOUND';
  if (resource.loading) {
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  }
  if (resource.error && !isNew) {
    return (
      <Screen>
        <LoadError onRetry={resource.reload} loading={resource.loading}>
          {resource.error.userMessage}
        </LoadError>
      </Screen>
    );
  }
  return <ApplicationForm existing={resource.data ?? null} />;
}

/**
 * "Drive with VTP" (ADR-039): an independent driver with their own car or motorcycle. No role or
 * company to pick: staff of a company or line join by its invitation, not here.
 */
function ApplicationForm({ existing }: { existing: ProviderApplication | null }) {
  const user = useCurrentUser();
  const { api } = useAuth();
  const [mode, setMode] = useState<OnDemandMode>(existing?.mode ?? 'car');
  const [form, setForm] = useState({
    firstName: existing?.firstName ?? user.firstName ?? '',
    lastName: existing?.lastName ?? user.lastName ?? '',
    documentNumber: existing?.documentNumber ?? '',
    birthDate: existing?.birthDate ?? '',
    state: existing?.state ?? '',
    city: existing?.city ?? '',
    plate: existing?.vehicle?.plate ?? '',
    make: existing?.vehicle?.make ?? '',
    model: existing?.vehicle?.model ?? '',
    year: existing?.vehicle ? String(existing.vehicle.year) : '',
    color: existing?.vehicle?.color ?? '',
  });
  const [documentType, setDocumentType] = useState<IdentityDocumentType>(
    existing?.documentType ?? 'V',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const badBirthDate =
    form.birthDate !== '' && !isDateBetween(form.birthDate, '1900-01-01', todayIso());
  const badDocumentNumber =
    form.documentNumber.trim() !== '' &&
    normalizeDocumentNumber(documentType, form.documentNumber) === null;
  const underage =
    form.birthDate.length === 10 &&
    !badBirthDate &&
    !Number.isNaN(ageOn(form.birthDate)) &&
    ageOn(form.birthDate) < APPLICANT_MIN_AGE;
  const badPlate = form.plate.trim() !== '' && plateProblem(form.plate) !== null;
  const badYear =
    form.year.length === 4 &&
    (Number(form.year) < 1950 || Number(form.year) > Number(todayIso().slice(0, 4)) + 1);
  const complete =
    form.firstName.trim() &&
    form.lastName.trim() &&
    form.documentNumber.trim() &&
    !badDocumentNumber &&
    form.birthDate !== '' &&
    !badBirthDate &&
    !underage &&
    form.plate.trim() &&
    !badPlate &&
    form.make.trim() &&
    form.model.trim() &&
    /^\d{4}$/.test(form.year) &&
    Number(form.year) >= 1950 &&
    Number(form.year) <= Number(todayIso().slice(0, 4)) + 1 &&
    form.color.trim();

  const save = async () => {
    setBusy(true);
    setError(null);
    const input: ApplicationInput = {
      mode,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      documentType,
      documentNumber: form.documentNumber.trim(),
      birthDate: form.birthDate,
      state: form.state.trim() || undefined,
      city: form.city.trim() || undefined,
      vehicle: {
        plate: form.plate.trim(),
        make: form.make.trim(),
        model: form.model.trim(),
        year: Number(form.year),
        color: form.color.trim(),
      },
    };
    try {
      await api.request<ProviderApplication>('/me/application', {
        method: existing ? 'PATCH' : 'POST',
        body: input,
      });
      if (existing) router.back();
      else router.replace('/application');
    } catch (e) {
      setError(userMessage(e));
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Subheading>Conduce con VTP</Subheading>
      <Body muted>
        Trabaja por tu cuenta, con tu carro o tu moto, cuando quieras. Revisamos tus documentos y,
        al aprobarlos, empiezas a recibir viajes. ¿Trabajas con una línea o empresa? Pídele que te
        invite: no necesitas esta solicitud.
      </Body>
      <Segmented
        label="¿Con qué vas a trabajar?"
        options={[
          { value: 'car', label: 'Carro (taxi)' },
          { value: 'motorcycle', label: 'Moto (mototaxi)' },
        ]}
        value={mode}
        onChange={setMode}
      />

      <Subheading>Datos personales</Subheading>
      <Body muted>Tal como aparecen en tu documento de identidad.</Body>
      <Field label="Nombres" value={form.firstName} onChangeText={set('firstName')} />
      <Field label="Apellidos" value={form.lastName} onChangeText={set('lastName')} />
      <Segmented
        label="Documento"
        options={IDENTITY_DOCUMENT_TYPES.map((value) => ({
          value,
          label: DOCUMENT_TYPE_LABELS[value],
        }))}
        value={documentType}
        onChange={setDocumentType}
      />
      <Field
        label="Número de documento"
        value={form.documentNumber}
        onChangeText={set('documentNumber')}
        keyboardType={documentType === 'P' ? 'default' : 'number-pad'}
        autoCapitalize="characters"
        maxLength={20}
        error={
          badDocumentNumber
            ? documentType === 'P'
              ? 'El pasaporte lleva de 6 a 12 letras o números.'
              : 'La cédula lleva de 6 a 9 números, como 12345678.'
            : undefined
        }
      />
      <Field
        label="Fecha de nacimiento"
        placeholder="AAAA-MM-DD"
        mask="date"
        value={form.birthDate}
        onChangeText={set('birthDate')}
        error={
          badBirthDate
            ? 'Escribe una fecha de nacimiento real, como 1990-04-21.'
            : underage
              ? `Debes tener al menos ${APPLICANT_MIN_AGE} años para conducir con VTP.`
              : undefined
        }
      />
      <Field label="Estado (opcional)" value={form.state} onChangeText={set('state')} />
      <Field label="Ciudad (opcional)" value={form.city} onChangeText={set('city')} />

      <Subheading>{mode === 'motorcycle' ? 'Tu moto' : 'Tu carro'}</Subheading>
      <Body muted>
        Solo tú podrás usarlo en VTP. Luego subirás su carnet de circulación y su póliza RCV.
      </Body>
      <Field
        label="Placa"
        value={form.plate}
        onChangeText={set('plate')}
        autoCapitalize="characters"
        error={
          badPlate ? 'Escribe la placa como aparece en el carnet, por ejemplo AB123CD.' : undefined
        }
      />
      <Field label="Marca" value={form.make} onChangeText={set('make')} />
      <Field label="Modelo" value={form.model} onChangeText={set('model')} />
      <Field
        label="Año"
        value={form.year}
        onChangeText={set('year')}
        error={badYear ? 'Escribe un año entre 1950 y el próximo año.' : undefined}
        keyboardType="number-pad"
        maxLength={4}
      />
      <Field label="Color" value={form.color} onChangeText={set('color')} />

      <Body muted>
        Al continuar aceptas las Condiciones para Conductores Independientes: VTP conecta tus viajes
        con los pasajeros; no es tu empleador.
      </Body>
      <Button
        variant="link"
        title="Leer las Condiciones para Conductores Independientes"
        onPress={() => openLegalPage(LEGAL_PAGES.drivers, 'es')}
      />

      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        title={existing ? 'Guardar cambios' : 'Continuar a los documentos'}
        loading={busy}
        disabled={!complete}
        onPress={() => void save()}
      />
    </Screen>
  );
}
