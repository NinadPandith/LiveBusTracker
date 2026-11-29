/** Per-organisation PWA manifest, so "Add to Home Screen" opens this org's map. */
export async function GET(_req: Request, { params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const slug = org.replace(/[^a-z0-9-]/g, '');
  return Response.json(
    {
      name: 'Live Bus Tracker',
      short_name: 'Bus Tracker',
      description: 'See your bus live and know when it reaches your stop.',
      id: `/t/${slug}`,
      start_url: `/t/${slug}`,
      scope: `/t/${slug}`,
      display: 'standalone',
      background_color: '#f8fafc',
      theme_color: '#1d4ed8',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=3600' } },
  );
}
