import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get('lat'));
  const lng = Number(searchParams.get('lng'));
  const lang = searchParams.get('lang') === 'en' ? 'en' : 'zh';

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ location: '' }, { status: 400 });
  }

  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=${lang}`;
    const res = await fetch(url, { next: { revalidate: 86400 } });
    if (res.ok) {
      const data = (await res.json()) as {
        city?: string;
        locality?: string;
        principalSubdivision?: string;
        countryName?: string;
      };
      const parts = [data.city || data.locality, data.principalSubdivision, data.countryName]
        .map((s) => (s || '').trim())
        .filter(Boolean);
      const unique = Array.from(new Set(parts));
      if (unique.length) {
        return NextResponse.json({ location: unique.slice(0, 2).join(', ') });
      }
    }
  } catch {
    // Fallback below
  }

  return NextResponse.json({ location: `${lat.toFixed(3)}, ${lng.toFixed(3)}` });
}
