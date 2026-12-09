# Hallazgos de seguridad — Arcade Vault

Mantenido por el agente `security-guardian`. Fuentes: SPEC 12, SPEC 13, `security-checklist.md`.

Última auditoría: 2026-12-09 (completa) · Última migración revisada: 015_revoke_rls_auto_enable_execute

## Resumen

| ID      | Severidad | Área  | Título                                                                        | Estado   | Detectado  | Última verificación |
| ------- | --------- | ----- | ----------------------------------------------------------------------------- | -------- | ---------- | ------------------- |
| SEC-001 | alta      | Deps  | `next@16.3.4` con advisories críticos/altos (RCE, SSRF, cache poisoning)      | abierto  | 2026-12-09 | 2026-12-09          |
| SEC-002 | media     | App   | `/api/contact` mete la entrada sin escapar en el HTML del email y sin límites | abierto  | 2026-12-09 | 2026-12-09          |
| SEC-003 | media     | App   | `/api/contact` sin rate limiting; la guarda de `Origin` es falsificable       | abierto  | 2026-12-09 | 2026-12-09          |
| SEC-004 | media     | BD    | `scores` sin FK a `games` ni CHECK de rango en `score`                        | abierto  | 2026-12-09 | 2026-12-09          |
| SEC-005 | media     | Panel | Rate limit de sign-ups/sign-ins en 30 (objetivo 10) — no verificable por MCP  | abierto  | 2026-12-09 | 2026-12-09          |
| SEC-006 | baja      | App   | Sin Content-Security-Policy                                                   | abierto  | 2026-12-09 | 2026-12-09          |
| SEC-007 | baja      | Auth  | Leaked password protection desactivada (bloqueado por plan Free)              | abierto  | 2026-12-09 | 2026-12-09          |
| SEC-008 | baja      | App   | `/api/contact` devuelve `err.message` al cliente y falla con tipos no string  | abierto  | 2026-12-09 | 2026-12-09          |
| SEC-009 | baja      | App   | Header `X-Powered-By: Next.js` expuesto                                       | abierto  | 2026-12-09 | 2026-12-09          |
| SEC-010 | baja      | BD    | `profiles_update_own` permite modificar `created_at` (sin grants por columna) | abierto  | 2026-12-09 | 2026-12-09          |
| SEC-011 | info      | Auth  | El registro revela si un email ya existe (`identities: []`)                   | abierto  | 2026-12-09 | 2026-12-09          |
| SEC-012 | alta      | BD    | `rls_auto_enable()` (SECURITY DEFINER) ejecutable por RPC                     | resuelto | 2026-12-09 | 2026-12-09          |

## SEC-001 — `next@16.3.4` con advisories críticos/altos

- **Severidad / Área / Estado:** alta / Dependencias / abierto. `npm audit` lo clasifica como `critical`; se rebaja a `alta` porque los vectores más graves dependen de funciones que hoy no se usan (`next/og`, `use cache`, SVG en Image Optimization), aunque `/_next/image` está activo por defecto.
- **Evidencia:** `npm audit --omit=dev --json` (2026-12-09) → `{"high":2,"critical":1}`:
  - `next` 16.0.0 – 16.4.4 (`critical`), corregido en **16.5.1** (sin salto de major). Incluye GHSA-2464-fhr4-w9xw (RCE en Image Optimization con SVG), GHSA-cjq9-62q9-8jv4 (SSRF en Image Optimization), GHSA-vcvr-r3jv-pc5j (RCE en `next/og`), GHSA-p3m5-59mp-jv5r (DoS con Server Actions), GHSA-4jqv-mc3x-m676 / GHSA-mcj8-r9mp-w47p (cache poisoning SSG/ISR self-hosted), GHSA-f3mh-rxg3-f5g2 (cookies HttpOnly en Edge), entre otros.
  - `sharp` < 0.35.5 (`high`, librsvg, transitiva de `next`).
  - `source-map-js` 1.0.0 – 1.2.1 (`high`, DoS, transitiva).
  - Con devDependencies: 2 críticas, 4 altas, 7 moderadas.
- **Impacto:** según despliegue y funciones usadas: SSRF/DoS vía `/_next/image`, envenenamiento de caché, y RCE si se habilitan los vectores afectados.
- **Corrección propuesta:** `npm install next@16.5.1 eslint-config-next@16.5.1` (alinear `eslint-config-next`), luego `npm audit` para comprobar que `sharp` y `source-map-js` quedan resueltos por la actualización; `npm run lint && npm run build` y prueba de regresión (auth, guardado de puntuación, juegos). Antes, revisar `node_modules/next/dist/docs/` por cambios de API en 16.5.
- **Historial:** 2026-12-09 detectado.

## SEC-002 — `/api/contact` mete la entrada sin escapar en el HTML del email

- **Severidad / Área / Estado:** media / App / abierto.
- **Evidencia:** `app/api/contact/route.ts:43` interpola `name`, `email` y `msg` directamente en `html`; `:42` mete `name` en `subject`. `:31` solo comprueba que no estén vacíos (sin tipo ni longitud máxima).
- **Impacto:** quien envíe el formulario puede inyectar HTML arbitrario (enlaces, imágenes de rastreo, formularios de phishing) en un email que llega al buzón del dueño desde un remitente de confianza; mensajes de tamaño ilimitado.
- **Corrección propuesta:** validar `typeof === 'string'` y longitudes (p. ej. `name` ≤ 60, `email` ≤ 254 con regex básica, `msg` ≤ 2000); escapar `& < > " '` antes de interpolar (o enviar con `text:` en vez de `html:`); quitar saltos de línea de `name` antes de usarlo en `subject`. Encaja en un `/spec contact-hardening` junto a SEC-003 y SEC-008.
- **Historial:** 2026-12-09 detectado (pendiente ya conocido en el checklist).

## SEC-003 — `/api/contact` sin rate limiting; la guarda de `Origin` es falsificable

- **Severidad / Área / Estado:** media / App / abierto.
- **Evidencia:** `proxy.ts:15-23` compara `Origin` con `x-forwarded-host ?? host`, cabeceras que controla cualquier cliente no navegador. Prueba contra el servidor local (2026-12-09): `POST` con `Origin: https://evil.example` → 403 (correcto), pero con `Origin: https://evil.example` + `X-Forwarded-Host: evil.example` y cuerpo vacío → llega al handler (400 `name, email and msg are required.`; no se envió email). En producción detrás de Vercel `x-forwarded-host` lo fija la plataforma, pero basta con enviar `Origin: https://<host-real>` desde un script. No hay rate limiting en `app/api/contact/route.ts`.
- **Impacto:** un bot puede enviar emails en bucle vía Resend: agota la cuota, ensucia el buzón y puede afectar a la reputación del remitente. La guarda solo frena abusos desde navegadores de terceros (CSRF), no scripts — el comentario de `proxy.ts:5` sobrestima la protección.
- **Corrección propuesta:** rate limiting por IP (p. ej. Upstash Ratelimit o una tabla en Supabase con ventana deslizante) y captcha (Turnstile) en el formulario; no confiar en `x-forwarded-host` salvo detrás de un proxy conocido (comparar con un `SITE_URL` de entorno). `/spec contact-hardening`.
- **Historial:** 2026-12-09 detectado.

## SEC-004 — `scores` sin FK a `games` ni CHECK de rango en `score`

- **Severidad / Área / Estado:** media / BD / abierto.
- **Evidencia:** `select ... from pg_constraint where connamespace='public'::regnamespace` → `scores` solo tiene `scores_pkey` y `scores_user_id_fkey`; ningún CHECK en `scores`. Columnas: `score integer not null`, `game_id text not null`. Datos actuales sanos (6 filas, 0 negativas, 0 > 10M, 0 con juego inexistente).
- **Impacto:** cualquier usuario autenticado puede insertar por la API puntuaciones arbitrarias (negativas o 2147483647) y en `game_id` inexistentes, ensuciando el Salón de la Fama. RLS impide suplantar a otro jugador, pero no la integridad del valor. (Las puntuaciones calculadas en cliente nunca serán a prueba de trampas; esto solo pone límites razonables.)
- **Corrección propuesta (no aplicada):**
  ```sql
  -- NNN_scores_integrity
  alter table public.scores
    add constraint scores_game_id_fkey foreign key (game_id) references public.games(id),
    add constraint scores_score_range check (score between 0 and 10000000);
  ```
  Ajustar el máximo al juego con más puntuación posible. Opcional: limitar inserciones por usuario y minuto en el trigger `scores_set_player_name`.
- **Historial:** 2026-12-09 detectado.

## SEC-005 — Rate limit de sign-ups/sign-ins en 30 (objetivo 10)

- **Severidad / Área / Estado:** media / Panel Supabase / abierto (no verificado: no hay acceso por MCP).
- **Evidencia:** `security-checklist.md` y SPEC 13 (Decisions, "Temporal") indican que se dejó en 30 durante las pruebas.
- **Impacto:** 3 veces más intentos de fuerza bruta de login y registros de bots por IP que lo decidido.
- **Corrección propuesta:** Authentication → Rate Limits → "Rate limit for sign-ups and sign-ins" = 10 y confirmarlo para cerrar el hallazgo.
- **Historial:** 2026-12-09 detectado.

## SEC-006 — Sin Content-Security-Policy

- **Severidad / Área / Estado:** baja / App / abierto (fuera de scope de SPEC 13 por decisión).
- **Evidencia:** `next.config.ts:5-11` no incluye CSP; `curl -sI http://localhost:3000/` no devuelve `Content-Security-Policy`. No se encontraron sinks XSS (`dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, `document.write`) en `app/`, `components/`, `lib/`.
- **Impacto:** sin segunda línea de defensa si en el futuro aparece un XSS (por ejemplo, en un juego nuevo).
- **Corrección propuesta:** `/spec csp` con CSP basada en nonce desde `proxy.ts`, `connect-src` hacia el dominio de Supabase, `frame-ancestors 'none'`, y pruebas de OAuth.
- **Historial:** 2026-12-09 detectado.

## SEC-007 — Leaked password protection desactivada

- **Severidad / Área / Estado:** baja / Auth / abierto. Bloqueado por plan Free (pendiente conocido).
- **Evidencia:** `get_advisors(security)` → `auth_leaked_password_protection` (WARN), que es el único lint.
- **Impacto:** se aceptan contraseñas filtradas que cumplen la regla de complejidad.
- **Corrección propuesta:** activarla si el proyecto pasa a Pro.
- **Historial:** 2026-12-09 detectado.

## SEC-008 — `/api/contact` filtra `err.message` y falla con tipos no string

- **Severidad / Área / Estado:** baja / App / abierto.
- **Evidencia:** `app/api/contact/route.ts:46-47` devuelve `err.message` del SDK de Resend al cliente; `:31` llama a `.trim()` sobre valores que pueden no ser string (`{"name":1}` → excepción no controlada → 500).
- **Impacto:** detalles internos del proveedor de email visibles al cliente; errores 500 fáciles de provocar.
- **Corrección propuesta:** devolver un mensaje genérico (`'No se pudo enviar el mensaje.'`) y loguear el detalle en servidor; validar tipos antes de `trim()` (ver SEC-002).
- **Historial:** 2026-12-09 detectado.

## SEC-009 — Header `X-Powered-By: Next.js`

- **Severidad / Área / Estado:** baja / App / abierto.
- **Evidencia:** `curl -sI http://localhost:3000/` → `X-Powered-By: Next.js`; `next.config.ts:13-16` sin `poweredByHeader: false`.
- **Impacto:** facilita reconocer el framework (relevante mientras SEC-001 siga abierto).
- **Corrección propuesta:** añadir `poweredByHeader: false` en `nextConfig`.
- **Historial:** 2026-12-09 detectado.

## SEC-010 — `profiles_update_own` permite modificar `created_at`

- **Severidad / Área / Estado:** baja / BD / abierto.
- **Evidencia:** `pg_policies` → `profiles_update_own` (UPDATE, `authenticated`, `using` y `with_check` `(select auth.uid()) = id`); `information_schema.role_table_grants` → `authenticated` tiene `UPDATE` sobre toda la tabla `profiles` (columnas `id`, `username`, `created_at`).
- **Impacto:** un usuario puede reescribir la fecha de creación de su propio perfil. No afecta a otros usuarios; `id` está protegido por `with_check` y `username` por CHECK + unique.
- **Corrección propuesta (no aplicada):**
  ```sql
  revoke update on public.profiles from anon, authenticated;
  grant update (username) on public.profiles to authenticated;
  ```
- **Historial:** 2026-12-09 detectado.

## SEC-011 — El registro revela si un email ya existe

- **Severidad / Área / Estado:** info / Auth / abierto.
- **Evidencia:** `components/screens/Auth.tsx:96-98` muestra `MSG.emailTaken` cuando `signUp` devuelve `identities: []`. Es el comportamiento de Supabase con confirmación de email (la API lo revela igualmente); la app solo lo hace visible.
- **Impacto:** enumeración de emails registrados (acotada por el rate limit de sign-ups, ver SEC-005).
- **Corrección propuesta:** decisión de producto. Si se prioriza la privacidad, mostrar siempre "revisa tu correo"; si no, marcar como `aceptado`.
- **Historial:** 2026-12-09 detectado.

## SEC-012 — `rls_auto_enable()` (SECURITY DEFINER) ejecutable por RPC

- **Severidad / Área / Estado:** alta / BD / resuelto.
- **Evidencia:** `has_function_privilege('anon'|'authenticated'|'public', 'public.rls_auto_enable()'::regprocedure, 'EXECUTE')` → `false`; `POST /rest/v1/rpc/rls_auto_enable` con la anon key → 401 `42501 permission denied for function rls_auto_enable`. `proconfig = {search_path=pg_catalog}`. El event trigger `ensure_rls` sigue habilitado (`evtenabled = 'O'`).
- **Impacto:** (previo) cualquiera podía invocar una función SECURITY DEFINER por la API.
- **Corrección aplicada:** migración `015_revoke_rls_auto_enable_execute` (SPEC 13).
- **Historial:** 2026-12-09 detectado y resuelto (verificado con catálogo y prueba con la anon key).
