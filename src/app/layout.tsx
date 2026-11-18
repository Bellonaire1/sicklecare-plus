import '../styles/theme.css';
import '../styles/components.css';
import '../styles/auth.css';
import '../styles/responsive.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { DM_Sans } from 'next/font/google';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';

const dmSans = DM_Sans({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-family-base',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#004D40',
};

export const metadata: Metadata = {
  title: {
    template: '%s | Sickle Care+',
    default: 'Sickle Care+ | AI-Assisted Sickle Cell Management',
  },
  description: 'A digital health platform for managing sickle cell disease, including symptom and hydration tracking, medication reminders, health education, and emergency medical identification.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Sickle Care+',
  },
  openGraph: {
    title: 'Sickle Care+',
    description: 'A digital health platform for managing sickle cell disease, including symptom and hydration tracking, medication reminders, and emergency medical identification.',
    url: 'https://sicklecareplus.com',
    siteName: 'Sickle Care+',
    locale: 'en_NG',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Sickle Care+',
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
    <html lang="en" className={dmSans.variable}>
      <body>
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
