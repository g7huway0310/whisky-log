export function sanitizeSafeNextPath(rawNext: string | null | undefined): string {
  const candidate = (rawNext || '').trim();
  if (!candidate || !candidate.startsWith('/')) return '/';
  if (candidate.startsWith('//') || candidate.startsWith('/\\')) return '/';
  if (/[\r\n\t\\]/.test(candidate)) return '/';

  try {
    const parsed = new URL(candidate, 'https://whiskylog.invalid');
    if (parsed.origin !== 'https://whiskylog.invalid') return '/';
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

export function assertSameOrigin(request: Request): Response | null {
  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    return Response.json({ error: 'FORBIDDEN_CROSS_ORIGIN' }, { status: 403 });
  }

  const originHeader = request.headers.get('origin')?.trim();
  if (!originHeader) return null;

  try {
    const originUrl = new URL(originHeader);
    const requestUrl = new URL(request.url);
    if (originUrl.origin === requestUrl.origin) return null;

    const vercelUrl = process.env.VERCEL_URL?.trim().toLowerCase();
    const prodUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim().toLowerCase();
    const originHost = originUrl.host.toLowerCase();
    if (
      originUrl.protocol === 'https:' &&
      ((vercelUrl && originHost === vercelUrl) || (prodUrl && originHost === prodUrl))
    ) {
      return null;
    }

    return Response.json({ error: 'FORBIDDEN_CROSS_ORIGIN' }, { status: 403 });
  } catch {
    return Response.json({ error: 'FORBIDDEN_CROSS_ORIGIN' }, { status: 403 });
  }
}
