import { api } from './api.js';

let starting;

export function startMonitoring() {
  starting ||= api('/config').then(async ({ sentryDsn }) => {
    if (!sentryDsn) return;
    const Sentry = await import('@sentry/react');
    Sentry.init({
      dsn: sentryDsn,
      sendDefaultPii: false,
      beforeBreadcrumb: () => null,
      beforeSend(event) {
        delete event.request;
        delete event.user;
        return event;
      },
    });
  }).catch(() => undefined);
  return starting;
}
