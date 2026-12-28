import { Body, Button, Card, PageTitle, Screen, Subheading, useApi } from '@vtp/mobile-core';
import {
  HELP_SUGGESTION_MESSAGE,
  helpSteps,
  whatsappLink,
  type HelpEntry,
  type SupportContact,
} from '@vtp/shared-types';
import { useState } from 'react';
import { Linking } from 'react-native';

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
  const support = useApi<SupportContact>('/support', { auth: false });
  const help = useApi<HelpEntry[]>('/help?audience=driver&locale=es', { auth: false });
  const entries = help.data ?? [];
  const number = support.data?.whatsapp;
  const open = (text: string) => void Linking.openURL(whatsappLink(number!, text));
  return (
    <Screen>
      <PageTitle title="Ayuda y soporte" subtitle="Preguntas, guías y cómo hablar con nosotros" />
      {number ? (
        <Card>
          <Button
            title="Escribir a soporte por WhatsApp"
            onPress={() => open('Hola, necesito ayuda con la app VTP.')}
          />
          <Button
            variant="secondary"
            title="Enviar una sugerencia"
            onPress={() => open(HELP_SUGGESTION_MESSAGE)}
          />
        </Card>
      ) : null}
      <Subheading>Preguntas frecuentes</Subheading>
      {entries
        .filter((entry) => entry.kind === 'faq')
        .map((entry) => (
          <Fold key={entry.id} title={entry.title}>
            <Body>{entry.body}</Body>
          </Fold>
        ))}
      <Subheading>Guías</Subheading>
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
      <Subheading>Novedades</Subheading>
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
