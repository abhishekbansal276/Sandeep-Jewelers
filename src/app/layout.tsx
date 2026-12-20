// Root Layout
import type { Metadata } from 'next';
import { Inter, Playfair_Display } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { ConfirmProvider } from '@/context/ConfirmContext';
import { Toaster } from 'react-hot-toast';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const playfair = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-playfair',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Jewellery ERP',
  description: 'Multi-branch Jewellery Store Management System',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable}`}>
      <body className="min-h-screen">
        <AuthProvider>
          <ConfirmProvider>
            {children}
            <Toaster
              position="top-right"
              toastOptions={{
                style: {
                  background: '#1C1F26',
                  color: '#F5F6F8',
                  border: '1px solid #313643',
                  borderRadius: '12px',
                  boxShadow: '0 12px 28px -6px rgba(20, 22, 27, 0.25)',
                  fontSize: '0.875rem',
                  fontWeight: 500,
                },
                success: {
                  iconTheme: {
                    primary: '#FACC15',
                    secondary: '#14161B',
                  },
                },
              }}
            />
          </ConfirmProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
