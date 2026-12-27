import './globals.css';
import type { Metadata, Viewport } from 'next';
import Feedback from '@/components/Feedback';
import AuthHashRescue from '@/components/AuthHashRescue';
import PwaRegister from '@/components/PwaRegister';
import LiveMeetingProvider from '@/components/LiveMeeting';
import { SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title: { default: 'ADITH — Advancing Digital Innovation Through Humanity', template: '%s | ADITH' },
  description: 'ADITH connects Sephry Tech Corp, Sterling Technologies and Rizzbase: services, companies, work, marketplace, careers and ADITH Live.',
  metadataBase: new URL(SITE_URL),
  alternates: { canonical: `${SITE_URL}/` },
  openGraph: {
    type: 'website', siteName: 'ADITH', url: `${SITE_URL}/`,
    title: 'ADITH — Advancing Digital Innovation Through Humanity',
    description: 'Services, companies, work, marketplace, careers and ADITH Live from Sephry Tech Corp, Sterling Technologies and Rizzbase.',
    images: [{ url: `${SITE_URL}/icons/512`, width: 512, height: 512, type: 'image/png', alt: 'ADITH' }],
  },
  twitter: { card: 'summary', title: 'ADITH', description: 'Advancing Digital Innovation Through Humanity.', images: [`${SITE_URL}/icons/512`] },
  applicationName: 'ADITH Workspace',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'ADITH', statusBarStyle: 'black-translucent' },
  icons: {
    icon: [{ url: '/icons/192', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/icons/180', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover',
  themeColor: [{ media: '(prefers-color-scheme: dark)', color: '#0F0F10' }, { media: '(prefers-color-scheme: light)', color: '#FFFFFF' }],
};

const themeScript = `try{var t=localStorage.getItem('theme');document.documentElement.dataset.theme=t==='light'?'light':'dark'}catch(e){document.documentElement.dataset.theme='dark'}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" /><link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@500;600;700&family=Geist:wght@300;400;500;600&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet" />
      </head>
      <body><AuthHashRescue /><PwaRegister /><LiveMeetingProvider>{children}</LiveMeetingProvider><Feedback /></body>
    </html>
  );
}
