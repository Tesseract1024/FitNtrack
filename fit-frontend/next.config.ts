import type { NextConfig } from 'next';
import { PRIVATE_NO_STORE_HEADERS } from './src/lib/jwt-claims';

const PRIVATE_PAGE_HEADERS = [
  { key: 'Cache-Control', value: PRIVATE_NO_STORE_HEADERS['Cache-Control'] },
  { key: 'Pragma', value: PRIVATE_NO_STORE_HEADERS.Pragma },
  { key: 'Vary', value: 'Cookie' },
];

const PRIVATE_PAGE_SOURCES = [
  '/',
  '/login',
  '/me',
  '/me/:path*',
  '/today',
  '/tracker',
  '/clients',
  '/clients/:path*',
  '/messages',
  '/checkins',
  '/checkins/:path*',
  '/programs',
  '/programs/:path*',
  '/exercises',
  '/settings',
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  devIndicators: false,
  // Allow local tunnel & LAN dev origins so Next.js 16 serves /_next/* assets during remote mobile testing.
  allowedDevOrigins: [
    '*.trycloudflare.com',
    '*.ngrok-free.app',
    '*.ngrok.io',
    ...(process.env.DEV_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  ],
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/manifest.webmanifest',
        headers: [
          { key: 'Content-Type', value: 'application/manifest+json; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
        ],
      },
      ...PRIVATE_PAGE_SOURCES.map((source) => ({
        source,
        headers: PRIVATE_PAGE_HEADERS,
      })),
    ];
  },
};

export default config;
