import { getPublicOrigin } from '@/lib/publicUrl';

const req = (url: string, headers: Record<string, string> = {}) => ({ url, headers: new Headers(headers) });

describe('getPublicOrigin', () => {
  const saved = { a: process.env.APP_URL, b: process.env.NEXT_PUBLIC_APP_URL };
  beforeEach(() => { delete process.env.APP_URL; delete process.env.NEXT_PUBLIC_APP_URL; });
  afterAll(() => { process.env.APP_URL = saved.a; process.env.NEXT_PUBLIC_APP_URL = saved.b; });

  it('uses APP_URL (origin only) even when the proxy hides the public host', () => {
    process.env.APP_URL = 'https://nibaudit.nibbank.com.et/login';
    expect(getPublicOrigin(req('http://localhost:4000/api/auth/forgot-password'))).toBe('https://nibaudit.nibbank.com.et');
  });

  it('does not let a spoofed forwarded host override APP_URL', () => {
    process.env.APP_URL = 'https://nibaudit.nibbank.com.et';
    expect(getPublicOrigin(req('http://localhost:4000/x', { 'x-forwarded-host': 'evil.example' }))).toBe('https://nibaudit.nibbank.com.et');
  });

  it('falls back to forwarded headers, then the request origin', () => {
    expect(getPublicOrigin(req('http://localhost:4000/x', { 'x-forwarded-host': 'nibaudit.nibbank.com.et', 'x-forwarded-proto': 'https' }))).toBe('https://nibaudit.nibbank.com.et');
    expect(getPublicOrigin(req('http://localhost:9002/x'))).toBe('http://localhost:9002');
  });

  it('ignores an invalid APP_URL', () => {
    process.env.APP_URL = 'not a url';
    expect(getPublicOrigin(req('http://localhost:9002/x'))).toBe('http://localhost:9002');
  });
});
