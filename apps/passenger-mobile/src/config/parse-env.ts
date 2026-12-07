export function normaliseApiBaseUrl(value: string | undefined, allowHttp = true): string {
  if (!value || !/^https?:\/\/[^\s/]+/.test(value)) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL is missing or invalid. See .env.example.');
  }
  // A release build never talks to the API without TLS: tokens and ID numbers would travel in clear.
  if (!allowHttp && !value.startsWith('https://')) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must use https in a release build.');
  }
  return value.replace(/\/+$/, '');
}
