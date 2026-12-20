import { Body, Button, Card, Hero, Screen, Subheading, useApi } from '@vtp/mobile-core';
import {
  HELP_FAQ,
  HELP_GUIDES,
  HELP_NEWS,
  HELP_SUGGESTION_MESSAGE,
  forHelpAudience,
  whatsappLink,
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

/** Help center (ADR-170): questions, guides, news and support, from `@vtp/shared-types`. */
export default function HelpScreen() {
  const support = useApi<SupportContact>('/support', { auth: false });
  const number = support.data?.whatsapp;
  const open = (text: string) => void Linking.openURL(whatsappLink(number!, text));
  return (
    <Screen>
      <Hero title="Ayuda y soporte" subtitle="Preguntas, guías y cómo hablar con nosotros" />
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
      {forHelpAudience(HELP_FAQ, 'driver').map((item) => (
        <Fold key={item.id} title={item.question}>
          <Body>{item.answer}</Body>
        </Fold>
      ))}
      <Subheading>Guías</Subheading>
      {forHelpAudience(HELP_GUIDES, 'driver').map((guide) => (
        <Fold key={guide.id} title={guide.title}>
          <Body muted>{guide.summary}</Body>
          {guide.steps.map((step, i) => (
            <Body key={step}>
              {i + 1}. {step}
            </Body>
          ))}
        </Fold>
      ))}
      <Subheading>Novedades</Subheading>
      {forHelpAudience(HELP_NEWS, 'driver').map((item) => (
        <Card key={item.title}>
          <Subheading>{item.title}</Subheading>
          <Body muted>{item.date}</Body>
          <Body>{item.text}</Body>
        </Card>
      ))}
    </Screen>
  );
}
