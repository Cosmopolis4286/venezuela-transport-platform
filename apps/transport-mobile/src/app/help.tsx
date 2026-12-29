import { Body, Button, Card, PageTitle, Screen, Subheading, useApi } from '@vtp/mobile-core';
import { helpSteps, whatsappLink, type HelpEntry, type SupportContact } from '@vtp/shared-types';
import { useState } from 'react';
import { Linking } from 'react-native';
import { useT } from '@/i18n/use-t';

/** A card that opens and closes on tap. */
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

/** Help center (ADR-171): questions, guides, news and support, from `@vtp/shared-types`. */
export default function HelpScreen() {
  const { t, locale } = useT();
  const support = useApi<SupportContact>('/support', { auth: false });
  const help = useApi<HelpEntry[]>(`/help?audience=driver&locale=${locale}`, { auth: false });
  const entries = help.data ?? [];
  const number = support.data?.whatsapp;
  const open = (text: string) => void Linking.openURL(whatsappLink(number!, text));
  return (
    <Screen>
      <PageTitle title={t.help.title} subtitle={t.help.subtitle} />
      {number ? (
        <Card>
          <Button title={t.help.whatsapp} onPress={() => open(t.help.hello)} />
          <Button
            variant="secondary"
            title={t.help.suggest}
            onPress={() => open(t.help.suggestion)}
          />
        </Card>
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
