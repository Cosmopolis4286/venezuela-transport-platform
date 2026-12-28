import {
  Body,
  Button,
  Card,
  PageTitle,
  Screen,
  Subheading,
  SupportButton,
  useApi,
} from '@vtp/mobile-core';
import { helpSteps, whatsappLink, type HelpEntry, type SupportContact } from '@vtp/shared-types';
import { useState } from 'react';
import { Linking } from 'react-native';
import { SavedAt } from '@/components/saved-at';
import { useT } from '@/i18n/use-t';

function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Button
        variant="link"
        title={`${open ? '▾' : '▸'} ${title}`}
        onPress={() => setOpen((value) => !value)}
      />
      {open ? children : null}
    </Card>
  );
}

/** Help center (ADR-172): questions, guides and news written by the platform, in the app's language. */
export default function HelpScreen() {
  const { t, locale } = useT();
  const help = useApi<HelpEntry[]>(`/help?audience=passenger&locale=${locale}`, {
    auth: false,
    cache: true,
  });
  const support = useApi<SupportContact>('/support', { auth: false, cache: true });
  const number = support.data?.whatsapp;
  const entries = help.data ?? [];
  return (
    <Screen>
      <SavedAt savedAt={help.savedAt} />
      <PageTitle title={t.nav.help} subtitle={t.home.help} />
      <SupportButton />
      {number ? (
        <Button
          variant="secondary"
          title={t.help.suggest}
          onPress={() => void Linking.openURL(whatsappLink(number, t.help.suggestMessage))}
        />
      ) : null}
      <Subheading>{t.help.faq}</Subheading>
      {entries
        .filter((entry) => entry.kind === 'faq')
        .map((entry) => (
          <Fold key={entry.id} title={entry.title}>
            <Body>{entry.body}</Body>
          </Fold>
        ))}
      <Subheading>{t.help.guides}</Subheading>
      {entries
        .filter((entry) => entry.kind === 'guide')
        .map((entry) => (
          <Fold key={entry.id} title={entry.title}>
            {helpSteps(entry.body).map((step, i) => (
              <Body key={step}>
                {i + 1}. {step}
              </Body>
            ))}
          </Fold>
        ))}
      <Subheading>{t.help.news}</Subheading>
      {entries
        .filter((entry) => entry.kind === 'news')
        .map((entry) => (
          <Card key={entry.id}>
            <Subheading>{entry.title}</Subheading>
            {entry.date ? <Body muted>{entry.date}</Body> : null}
            <Body>{entry.body}</Body>
          </Card>
        ))}
    </Screen>
  );
}
