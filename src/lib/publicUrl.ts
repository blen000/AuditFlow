/**
 * The address users reach the app at. Behind a reverse proxy (IIS/ARR) the request
 * URL the app sees is its internal address (e.g. http://localhost:4000), so links and
 * redirects built from it would point users at localhost.
 *
 * Order: APP_URL (set this in production, e.g. https://nibaudit.nibbank.com.et),
 * then the proxy's forwarded headers, then the request's own origin (local dev).
 * APP_URL wins because forwarded/Host headers can be spoofed by the caller, which
 * matters for password-reset links.
 */
export function getPublicOrigin(req: { headers: Headers; url: string }): string {
  const configured = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through to the request-derived origin
    }
  }

  const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  if (host) {
    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    return `${proto}://${host}`;
  }

  return new URL(req.url).origin;
}
