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
  SkeletonList,
  Subheading,
  openLegalPage,
  useApi,
  useAuth,
  useCurrentUser,
  userMessage,
} from '@vtp/mobile-core';
import { router } from 'expo-router';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';
import { isDateBetween, todayIso } from '@/lib/validation';

export default function EditApplication() {
  const resource = useApi<ProviderApplication>('/me/application');
  const isNew = resource.error?.code === 'NOT_FOUND';
  if (resource.loading) {
    return (
      <Screen>
        <SkeletonList count={3} />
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
  const { t, locale } = useT();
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
      <Subheading>{t.application.drive}</Subheading>
      <Body muted>{t.application.driveIntro}</Body>
      <Segmented
        label={t.application.whatWith}
        options={[
          { value: 'car', label: t.application.car },
          { value: 'motorcycle', label: t.application.motorcycle },
        ]}
        value={mode}
        onChange={setMode}
      />

      <Subheading>{t.application.personal}</Subheading>
      <Body muted>{t.application.personalHint}</Body>
      <Field
        label={t.application.firstName}
        value={form.firstName}
        onChangeText={set('firstName')}
      />
      <Field label={t.application.lastName} value={form.lastName} onChangeText={set('lastName')} />
      <Segmented
        label={t.application.document}
        options={IDENTITY_DOCUMENT_TYPES.map((value) => ({
          value,
          label: t.application.idType[value],
        }))}
        value={documentType}
        onChange={setDocumentType}
      />
      <Field
        label={t.application.documentNumber}
        value={form.documentNumber}
        onChangeText={set('documentNumber')}
        keyboardType={documentType === 'P' ? 'default' : 'number-pad'}
        autoCapitalize="characters"
        maxLength={20}
        error={
          badDocumentNumber
            ? documentType === 'P'
              ? t.application.passportHint
              : t.application.idHint
            : undefined
        }
      />
      <Field
        label={t.application.birthDate}
        placeholder={t.application.datePlaceholder}
        mask="date"
        value={form.birthDate}
        onChangeText={set('birthDate')}
        error={
          badBirthDate
            ? t.application.badBirthDate
            : underage
              ? t.application.underage(APPLICANT_MIN_AGE)
              : undefined
        }
      />
      <Field label={t.application.state} value={form.state} onChangeText={set('state')} />
      <Field label={t.application.city} value={form.city} onChangeText={set('city')} />

      <Subheading>
        {mode === 'motorcycle' ? t.application.yourMoto : t.application.yourCar}
      </Subheading>
      <Body muted>{t.application.vehicleHint}</Body>
      <Field
        label={t.application.plate}
        value={form.plate}
        onChangeText={set('plate')}
        autoCapitalize="characters"
        error={badPlate ? t.application.badPlate : undefined}
      />
      <Field label={t.application.make} value={form.make} onChangeText={set('make')} />
      <Field label={t.application.model} value={form.model} onChangeText={set('model')} />
      <Field
        label={t.application.year}
        value={form.year}
        onChangeText={set('year')}
        error={badYear ? t.application.badYear : undefined}
        keyboardType="number-pad"
        maxLength={4}
      />
      <Field label={t.application.color} value={form.color} onChangeText={set('color')} />

      <Body muted>{t.application.terms}</Body>
      <Button
        variant="link"
        title={t.application.readTerms}
        onPress={() => openLegalPage(LEGAL_PAGES.drivers, locale)}
      />

      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        title={existing ? t.application.saveChanges : t.application.continueToDocs}
        loading={busy}
        disabled={!complete}
        onPress={() => void save()}
      />
    </Screen>
  );
}
