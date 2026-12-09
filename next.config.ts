import type { NextConfig } from "next";

// SPEC 13 — Headers de seguridad para todas las rutas.
// Sin Content-Security-Policy (spec propio) ni `preload` en HSTS (difícil de revertir).
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  allowedDevOrigins: ['192.168.1.96'],
  headers: async () => [{ source: '/(.*)', headers: securityHeaders }],
};

export default nextConfig;
