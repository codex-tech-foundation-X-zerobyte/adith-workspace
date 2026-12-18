import './globals.css';
import type { Metadata } from 'next';
import Feedback from '@/components/Feedback';
import AuthHashRescue from '@/components/AuthHashRescue';

export const metadata: Metadata = {
  title: { default: 'ADITH', template: '%s | ADITH' },
  description: 'Advancing Digital Innovation Through Humanity.',
};

const themeScript = `try{var t=localStorage.getItem('theme');document.documentElement.dataset.theme=t==='light'?'light':'dark'}catch(e){document.documentElement.dataset.theme='dark'}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@500;600;700&family=Geist:wght@300;400;500;600&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet" />
      </head>
      <body><AuthHashRescue />{children}<Feedback /></body>
    </html>
  );
}
