import {
  PROBLEM_KIND_LABELS,
  PROBLEM_KINDS,
  type Locale,
  type MyProblemReport,
  type ProblemKind,
} from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Alert } from '@/components/ui/alert';
import { Field } from '@/components/ui/label';
import {
  followUpBookingProblem,
  reportBookingProblem,
} from '@/app/[lang]/(inner)/reserva/[id]/actions';

const copy: Record<
  Locale,
  {
    title: string;
    intro: string;
    kind: string;
    comment: string;
    commentHint: string;
    send: string;
    open: string;
    resolved: string;
    sentAt: string;
    answer: string;
    closed: string;
    history: string;
    created: string;
    resolvedAt: string;
    reopenedAt: string;
    companySays: string;
    youSaid: string;
    reply: string;
    replyHint: string;
    sendReply: string;
  }
> = {
  es: {
    title: '¿Tuviste algún problema durante el viaje?',
    intro: 'Puedes informar a la empresa desde aquí. Tienes hasta 7 días después de la llegada.',
    kind: '¿Qué ocurrió?',
    comment: 'Detalles (opcional)',
    commentHint: 'Incluye datos útiles, sin compartir información bancaria o contraseñas.',
    send: 'Enviar reporte',
    open: 'Tu reporte está en revisión por la empresa.',
    resolved: 'La empresa respondió a tu reporte.',
    sentAt: 'Enviado',
    answer: 'Respuesta de la empresa',
    closed: 'El plazo para reportar este viaje ya terminó.',
    history: 'Historial del reporte',
    created: 'Reporte enviado',
    resolvedAt: 'Reporte respondido',
    reopenedAt: 'Respondiste a la empresa',
    companySays: 'Respuesta de la empresa',
    youSaid: 'Tu respuesta',
    reply: '¿No quedó resuelto? Contéstale a la empresa',
    replyHint: 'Puedes escribirle hasta 3 veces, dentro de los 7 días de su respuesta.',
    sendReply: 'Enviar respuesta',
  },
  en: {
    title: 'Did something go wrong during your trip?',
    intro: 'You can report it to the operator here, up to 7 days after arrival.',
    kind: 'What happened?',
    comment: 'Details (optional)',
    commentHint: 'Add useful context. Do not include bank details or passwords.',
    send: 'Send report',
    open: 'Your report is being reviewed by the operator.',
    resolved: 'The operator replied to your report.',
    sentAt: 'Submitted',
    answer: 'Operator response',
    closed: 'The reporting window for this trip has ended.',
    history: 'Report history',
    created: 'Report submitted',
    resolvedAt: 'Report answered',
    reopenedAt: 'You replied to the operator',
    companySays: 'Operator response',
    youSaid: 'Your reply',
    reply: 'Not solved? Reply to the operator',
    replyHint: 'You can write up to 3 times, within 7 days of its answer.',
    sendReply: 'Send reply',
  },
  'pt-BR': {
    title: 'Ocorreu algum problema durante a viagem?',
    intro: 'Você pode informar a empresa por aqui, até 7 dias após a chegada.',
    kind: 'O que aconteceu?',
    comment: 'Detalhes (opcional)',
    commentHint: 'Inclua informações úteis, sem compartilhar dados bancários ou senhas.',
    send: 'Enviar relato',
    open: 'Seu relato está sendo analisado pela empresa.',
    resolved: 'A empresa respondeu ao seu relato.',
    sentAt: 'Enviado',
    answer: 'Resposta da empresa',
    closed: 'O prazo para relatar esta viagem terminou.',
    history: 'Histórico do relato',
    created: 'Relato enviado',
    resolvedAt: 'Relato respondido',
    reopenedAt: 'Você respondeu à empresa',
    companySays: 'Resposta da empresa',
    youSaid: 'Sua resposta',
    reply: 'Não ficou resolvido? Responda à empresa',
    replyHint: 'Você pode escrever até 3 vezes, em até 7 dias após a resposta dela.',
    sendReply: 'Enviar resposta',
  },
};

const labels: Record<Locale, Record<ProblemKind, string>> = {
  es: PROBLEM_KIND_LABELS,
  en: {
    overcharged: 'I was overcharged',
    incomplete_route: 'The route was not completed',
    did_not_leave: 'The trip did not depart',
    unsafe_driving: 'Unsafe driving',
    other: 'Other problem',
  },
  'pt-BR': {
    overcharged: 'Cobrança acima do valor',
    incomplete_route: 'O trajeto não foi concluído',
    did_not_leave: 'A viagem não saiu',
    unsafe_driving: 'Condução perigosa',
    other: 'Outro problema',
  },
};

export function BookingProblemReport({
  bookingId,
  base,
  lang,
  report,
  canSubmit,
  locale,
}: {
  bookingId: string;
  base: string;
  lang: string;
  report: MyProblemReport | null;
  canSubmit: boolean;
  locale: Locale;
}) {
  const t = copy[locale];
  return (
    <section
      className="flex flex-col gap-3 rounded-lg border p-4"
      aria-labelledby="problem-report-title"
    >
      <div className="flex flex-col gap-1">
        <h2 id="problem-report-title" className="font-semibold">
          {t.title}
        </h2>
        <p className="text-sm text-muted-foreground">{t.intro}</p>
      </div>
      {report ? (
        <div className="flex flex-col gap-2 text-sm">
          <Alert>{report.status === 'resolved' ? t.resolved : t.open}</Alert>
          <p className="font-medium">{labels[locale][report.kind]}</p>
          <p className="text-xs text-muted-foreground">
            {t.sentAt}: {new Intl.DateTimeFormat(locale).format(Date.parse(report.createdAt))}
          </p>
          {report.history?.length ? (
            <ol aria-label={t.history} className="flex flex-col gap-2 border-l pl-3 text-xs">
              {report.history.map((entry, index) => (
                <li key={`${entry.action}-${entry.occurredAt}-${index}`}>
                  <p className="font-medium">
                    {entry.action === 'created'
                      ? t.created
                      : entry.action === 'reopened'
                        ? t.reopenedAt
                        : t.resolvedAt}
                  </p>
                  <time dateTime={entry.occurredAt} className="text-muted-foreground">
                    {new Intl.DateTimeFormat(locale, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(Date.parse(entry.occurredAt))}
                  </time>
                  {entry.details ? <p className="mt-1">{entry.details}</p> : null}
                </li>
              ))}
            </ol>
          ) : null}
          {report.messages.map((message, index) => (
            <div
              key={`${message.createdAt}-${index}`}
              className={
                message.fromCompany ? 'rounded-md bg-muted/50 p-3' : 'rounded-md border p-3'
              }
            >
              <p className="mb-1 font-medium">{message.fromCompany ? t.companySays : t.youSaid}</p>
              <p>{message.body}</p>
            </div>
          ))}
          {report.canFollowUp ? (
            <ActionForm
              action={followUpBookingProblem}
              resetOnSuccess
              hidden={{
                bookingId,
                lang,
                ...(base.startsWith('/portal/') ? { portal: '1' } : {}),
              }}
            >
              <Field label={t.reply} htmlFor="problemFollowUp" hint={t.replyHint}>
                <textarea
                  id="problemFollowUp"
                  name="body"
                  required
                  minLength={3}
                  rows={3}
                  maxLength={500}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                />
              </Field>
              <SubmitButton>{t.sendReply}</SubmitButton>
            </ActionForm>
          ) : null}
        </div>
      ) : canSubmit ? (
        <ActionForm
          action={reportBookingProblem}
          hidden={{
            bookingId,
            lang,
            ...(base.startsWith('/portal/') ? { portal: '1' } : {}),
          }}
        >
          <Field label={t.kind} htmlFor="problemKind">
            <select
              id="problemKind"
              name="kind"
              required
              defaultValue=""
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="" disabled>
                —
              </option>
              {PROBLEM_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {labels[locale][kind]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t.comment} htmlFor="problemComment" hint={t.commentHint}>
            <textarea
              id="problemComment"
              name="comment"
              rows={3}
              maxLength={500}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            />
          </Field>
          <SubmitButton>{t.send}</SubmitButton>
        </ActionForm>
      ) : (
        <p className="text-sm text-muted-foreground">{t.closed}</p>
      )}
    </section>
  );
}
