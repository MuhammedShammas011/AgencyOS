import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { AgencyStoreProvider } from '@/lib/context/agency-store-context';
import { MeetingStoreWrapper } from '@/components/meetings/meeting-store-wrapper';
import { Toaster } from 'sonner';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Agency OS — Internal Agency Intelligence Platform',
  description: 'Proprietary operating system and command center for high-end creative, marketing, and design agencies.',
  icons: {
    icon: [
      { url: '/Branding/Group.png', type: 'image/png' },
      { url: '/icon.png', type: 'image/png' },
      { url: '/favicon.ico', sizes: 'any' },
    ],
    shortcut: '/Branding/Group.png',
    apple: '/Branding/Group.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased selection:bg-[#D7FF64] selection:text-[#121606]`}
    >
      <body className="min-h-full flex flex-col bg-[#F7F6F2] text-[#171717]">
        {/* The store reads the current time and live data, so render it per request. */}
        <Suspense fallback={null}>
        <AgencyStoreProvider>
          <MeetingStoreWrapper>
            {children}
            <Toaster
              position="bottom-right"
              toastOptions={{
                style: {
                  background: '#1C1C1A',
                  color: '#FFFFFF',
                  border: '1px solid #2F2F2C',
                  borderRadius: '8px',
                  fontFamily: 'var(--font-sans)',
                },
              }}
            />
          </MeetingStoreWrapper>
        </AgencyStoreProvider>
        </Suspense>
      </body>
    </html>
  );
}
