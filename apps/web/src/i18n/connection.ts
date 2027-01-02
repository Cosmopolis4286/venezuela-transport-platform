/**
 * Texts of the connection features (offline banner, saved tickets, error page). They are shown
 * from client components that must not pull in the whole message catalogue, so they live apart.
 * The key is the language segment of the URL (`es`, `en`, `pt-br`); anything else is Spanish.
 */
export interface ConnectionText {
  offline: string;
  online: string;
  saveTicket: string;
  saveHint: string;
  saved: string;
  savedHint: string;
  removeSaved: string;
  saveFailed: string;
  errorTitle: string;
  errorBody: string;
  errorOffline: string;
  retry: string;
  home: string;
  notFoundTitle: string;
  notFoundBody: string;
  search: string;
  formOffline: string;
  formFailed: string;
}

const TEXTS: Record<'es' | 'en' | 'pt-br', ConnectionText> = {
  es: {
    offline:
      'Sin conexión. Verás lo que ya estaba guardado y lo demás espera a que vuelva la señal.',
    online: 'De vuelta en línea.',
    saveTicket: 'Guardar boleto sin conexión',
    saveHint:
      'Lo guardamos en este teléfono o computador para que lo veas aunque no tengas señal en la parada.',
    saved: 'Boleto guardado sin conexión',
    savedHint:
      'Puedes abrir esta misma página sin señal. Se actualiza cada vez que la abres con conexión y se borra solo a los 30 días.',
    removeSaved: 'Quitar del dispositivo',
    saveFailed: 'No pudimos guardarlo. Revisa tu conexión e inténtalo de nuevo.',
    errorTitle: 'No pudimos mostrar esta página',
    errorBody: 'Puede ser un problema momentáneo o una señal débil. Inténtalo de nuevo.',
    errorOffline: 'Parece que no tienes conexión. Cuando vuelva la señal, inténtalo de nuevo.',
    retry: 'Intentar de nuevo',
    home: 'Ir al inicio',
    notFoundTitle: 'Esta página no existe',
    notFoundBody: 'Puede que el enlace esté mal escrito o que ya no esté disponible.',
    search: 'Buscar viajes',
    formOffline:
      'No hay conexión. No enviamos nada y tus datos siguen aquí: inténtalo cuando vuelva la señal.',
    formFailed:
      'No pudimos completar el envío (señal débil o caída). Tus datos siguen aquí. Antes de repetirlo, revisa si la acción ya se hizo para no duplicarla.',
  },
  en: {
    offline: 'You are offline. You will see what was already saved; the rest waits for the signal.',
    online: 'Back online.',
    saveTicket: 'Save ticket for offline use',
    saveHint:
      'We keep it on this phone or computer so you can show it even with no signal at the stop.',
    saved: 'Ticket saved for offline use',
    savedHint:
      'You can open this page without signal. It refreshes whenever you open it online and is removed after 30 days.',
    removeSaved: 'Remove from this device',
    saveFailed: 'We could not save it. Check your connection and try again.',
    errorTitle: 'We could not show this page',
    errorBody: 'It may be a temporary problem or a weak signal. Please try again.',
    errorOffline: 'You seem to be offline. Try again when the signal is back.',
    retry: 'Try again',
    home: 'Go to the home page',
    notFoundTitle: 'This page does not exist',
    notFoundBody: 'The link may be mistyped or no longer available.',
    search: 'Search trips',
    formOffline:
      'You are offline. Nothing was sent and your data is still here: try again when the signal is back.',
    formFailed:
      'We could not complete the request (weak signal or outage). Your data is still here. Before repeating it, check whether it already went through so it is not duplicated.',
  },
  'pt-br': {
    offline: 'Sem conexão. Você verá o que já estava salvo; o resto espera o sinal voltar.',
    online: 'De volta online.',
    saveTicket: 'Salvar bilhete para ver sem conexão',
    saveHint: 'Guardamos neste aparelho para você mostrar o bilhete mesmo sem sinal na parada.',
    saved: 'Bilhete salvo sem conexão',
    savedHint:
      'Você pode abrir esta página sem sinal. Ela se atualiza sempre que você a abre online e é apagada após 30 dias.',
    removeSaved: 'Remover do aparelho',
    saveFailed: 'Não foi possível salvar. Verifique sua conexão e tente de novo.',
    errorTitle: 'Não foi possível mostrar esta página',
    errorBody: 'Pode ser um problema momentâneo ou sinal fraco. Tente de novo.',
    errorOffline: 'Você parece estar sem conexão. Tente de novo quando o sinal voltar.',
    retry: 'Tentar de novo',
    home: 'Ir para o início',
    notFoundTitle: 'Esta página não existe',
    notFoundBody: 'O link pode estar digitado errado ou não estar mais disponível.',
    search: 'Buscar viagens',
    formOffline:
      'Sem conexão. Nada foi enviado e seus dados continuam aqui: tente quando o sinal voltar.',
    formFailed:
      'Não foi possível concluir o envio (sinal fraco ou queda). Seus dados continuam aqui. Antes de repetir, confira se a ação já foi feita para não duplicá-la.',
  },
};

export function connectionText(segment: string): ConnectionText {
  const key = segment.toLowerCase();
  return key === 'en' || key === 'pt-br' ? TEXTS[key] : TEXTS.es;
}

/** The language segment of a path (`/en/reserva/…` → `en`); Spanish for the portal and admin. */
export function segmentOf(pathname: string): string {
  const first = pathname.split('/')[1]?.toLowerCase() ?? '';
  return first === 'en' || first === 'pt-br' ? first : 'es';
}
