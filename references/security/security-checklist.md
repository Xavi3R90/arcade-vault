## Checklist de seguridad básico

Aplicado en SPEC 13 (`specs/13-security-hardening.md`).

- [x] RLS: Row Level Security habilitado en `games`, `scores` y `profiles` (verificado con la anon key: lectura pública, sin escritura anónima). _2026-12-09 (security-guardian): re-verificado; 5 políticas según SPEC 12, 10 pruebas con la anon key OK._
- [x] Minimum password length — mínimo 8 caracteres (panel de Supabase Auth + `PASSWORD_MIN` en `lib/authErrors.ts`).
- [x] Complejidad de contraseña (minúsculas, mayúsculas, dígitos y símbolos) — panel "Password Requirements" + `PASSWORD_PATTERN` / `validatePassword()` en `lib/authErrors.ts`.
- [ ] Leaked password protection — **Bloqueado: requiere plan Pro de Supabase (proyecto en Free).**
- [ ] Max signup rate — limitar signups por IP (anti-bot): objetivo **10 por IP cada 5 minutos**. **Pendiente:** temporalmente en 30 durante las pruebas; marcar cuando el panel vuelva a 10. _2026-12-09: sigue sin confirmar (SEC-005)._
- [x] Headers de seguridad en Next.js (`next.config.ts`). _2026-12-09: los 5 headers verificados con `curl -I` en `/` y `/auth/callback`._

```ts
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
]

// En la config de Next.js:
headers: async () => [{ source: '/(.*)', headers: securityHeaders }]
```

### Otras medidas aplicadas en SPEC 13

- `public.rls_auto_enable()` (SECURITY DEFINER) ya no es ejecutable por `public`, `anon` ni `authenticated` (migración `015_revoke_rls_auto_enable_execute`). El event trigger `ensure_rls` sigue funcionando.
- `proxy.ts` (antes `middleware.ts`): `/api/contact` solo acepta `POST` con `Origin` del propio sitio (405 / 403 en otro caso).

### Pendiente para specs posteriores

- Content-Security-Policy.
- Rate limiting propio y escape de HTML en `app/api/contact/route.ts`.
- Captcha en registro.

_2026-12-09 (security-guardian): auditoría completa; hallazgos abiertos en `security-findings.md` (SEC-001 a SEC-011)._
