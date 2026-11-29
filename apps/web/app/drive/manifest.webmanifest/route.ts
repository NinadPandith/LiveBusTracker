export function GET() {
  return Response.json(
    {
      name: 'Bus Tracker · Driver',
      short_name: 'Driver',
      id: '/drive',
      start_url: '/drive',
      scope: '/drive',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#0b1220',
      theme_color: '#15803d',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json' } },
  );
}
