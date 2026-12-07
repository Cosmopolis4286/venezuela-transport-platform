import { normaliseApiBaseUrl } from './parse-env';

describe('normaliseApiBaseUrl', () => {
  it('strips trailing slashes', () => {
    expect(normaliseApiBaseUrl('http://10.0.2.2:4000/api/v1/')).toBe('http://10.0.2.2:4000/api/v1');
  });

  it('rejects missing or malformed values', () => {
    expect(() => normaliseApiBaseUrl(undefined)).toThrow(/EXPO_PUBLIC_API_BASE_URL/);
    expect(() => normaliseApiBaseUrl('localhost:4000')).toThrow();
  });

  it('requires https in a release build', () => {
    expect(() => normaliseApiBaseUrl('http://api.example.com/api/v1', false)).toThrow(/https/);
    expect(normaliseApiBaseUrl('https://api.example.com/api/v1/', false)).toBe(
      'https://api.example.com/api/v1',
    );
  });
});
