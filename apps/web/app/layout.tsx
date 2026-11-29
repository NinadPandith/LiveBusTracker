import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import { ServiceWorker } from '@/components/ServiceWorker';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Live Bus Tracker', template: '%s · Live Bus Tracker' },
  description: 'See your bus move live and know when it reaches your stop.',
  applicationName: 'Live Bus Tracker',
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Bus Tracker', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#1d4ed8' },
    { media: '(prefers-color-scheme: dark)', color: '#0b1220' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh font-sans antialiased">
        {children}
        <ServiceWorker />
        <Analytics />
      </body>
    </html>
  );
}
