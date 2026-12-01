import '../styles/theme.css';
import '../styles/components.css';
import '../styles/auth.css';
import '../styles/responsive.css';
import './globals.css';
import '../styles/premium.css';
import '../styles/mobile-acceptance.css';
import type { Metadata, Viewport } from 'next';
import { DM_Sans } from 'next/font/google';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';
import { ThemeInitializer } from '@/components/ThemePreferences';

const dmSans = DM_Sans({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-family-base',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#0A1F3C',
};

export const metadata: Metadata = {
  title: {
    template: '%s | SickleCare+',
    default: 'SickleCare+ | AI-Assisted Sickle Cell Management',
  },
  description: 'A digital health platform for managing sickle cell disease, including symptom and hydration tracking, medication reminders, health education, and emergency medical identification.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'SickleCare+',
  },
  openGraph: {
    title: 'SickleCare+',
    description: 'A digital health platform for managing sickle cell disease, including symptom and hydration tracking, medication reminders, and emergency medical identification.',
    url: 'https://sicklecareplus.com',
    siteName: 'SickleCare+',
    locale: 'en_NG',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'SickleCare+',
    description: 'A digital health platform for managing sickle cell disease, including symptom and hydration tracking, medication reminders, and emergency medical identification.',
  },
  keywords: ['Sickle Cell', 'Health Platform', 'Crisis Management', 'Caregiver App', 'Nigeria'],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${dmSans.variable} sc-premium`}>
      <body>
        <ThemeInitializer />
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
