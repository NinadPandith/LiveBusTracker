import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Driver',
  manifest: '/drive/manifest.webmanifest',
  robots: { index: false },
};

export default function DriveLayout({ children }: { children: React.ReactNode }) {
  return children;
}
