# SPEC 13 — Medidas básicas de seguridad

> **Status:** Aprobado
> **Depends on:** SPEC 04, SPEC 12
> **Date:** 2026-12-09
> **Objetivo:** Aplicar el checklist de `references/security/security-checklist.md` (RLS verificada, contraseña de mínimo 8 caracteres con minúsculas, mayúsculas, dígitos y símbolos validada en cliente y servidor, límite de signups por IP, headers de seguridad en Next.js) y cerrar los warnings del advisor de seguridad de Supabase que se puedan resolver en el plan Free.

---

## Por qué este spec

`references/security/security-checklist.md` recoge cinco medidas mínimas. Revisando el estado actual (2026-12-09):

- **RLS:** ya está activa en `games`, `scores` y `profiles` desde SPEC 12, con las políticas `games_select_public`, `scores_select_public`, `scores_insert_own`, `profiles_select_public` y `profiles_update_own`. Falta comprobarlo con pruebas reales contra la API.
- **Contraseña mínima de 8:** el cliente ya la valida (`PASSWORD_MIN = 8` en `lib/authErrors.ts`, `minLength` en `Auth.tsx` y `AccountScreen.tsx`). Pero el cliente se puede saltar llamando a la API de Supabase directamente; el mínimo que manda es el del panel de Supabase Auth (por defecto 6). SPEC 12 lo incluyó como paso manual, pero no hay constancia de que se verificara.
- **Leaked password protection:** el advisor la marca como desactivada. Solo está disponible en el plan Pro de Supabase y el proyecto está en **Free**: queda bloqueada por plan.
- **Max signup rate:** el límite de "sign-ups and sign-ins" por IP sigue en el valor por defecto (30 cada 5 minutos).
- **Headers de seguridad:** `next.config.ts` no define ninguno.

Además:

- El usuario pide que la contraseña exija **minúsculas, mayúsculas, dígitos y símbolos**, validado con una expresión regular en los formularios de email + contraseña. Hoy solo se comprueba la longitud.
- El advisor avisa de que `public.rls_auto_enable()` es `SECURITY DEFINER` y se puede invocar por RPC (`/rest/v1/rpc/rls_auto_enable`) tanto con la anon key como con sesión. No debe ser accesible desde la API.

---

## Scope

**In:**

- **Supabase — base de datos** (vía `mcp__supabase__apply_migration`, sin archivos SQL locales):
  - Migración `NNN_revoke_rls_auto_enable_execute`: revoca `EXECUTE` sobre `public.rls_auto_enable()` a `public`, `anon` y `authenticated`.
- **Supabase — RLS:** verificación sin cambios de esquema (consulta de catálogo + pruebas con la anon key).
- **Supabase — configuración del panel** (paso manual del usuario):
  - Authentication → Sign In / Providers → Email: "Minimum password length" = **8**.
  - Authentication → Sign In / Providers → Email: "Password Requirements" = **Lowercase, uppercase letters, digits and symbols**.
  - Authentication → Rate Limits: "Rate limit for sign-ups and sign-ins" = **10 por IP cada 5 minutos**.
- **Complejidad de contraseña en el cliente:**
  - `lib/authErrors.ts`: `PASSWORD_SYMBOLS`, `PASSWORD_RULES`, `PASSWORD_PATTERN`, `validatePassword()` y el mensaje `MSG.passwordWeak`. Traducción del error `weak_password` del servidor según su motivo (`length` → `passwordShort`, `characters` → `passwordWeak`).
  - `components/PasswordRequirements.tsx` (nuevo): checklist en vivo con los 5 requisitos, que se marcan mientras se escribe.
  - Se aplica **solo donde se crea o cambia la contraseña**:
    - `components/screens/Auth.tsx` → modo **Crear cuenta** y modo **Nueva contraseña** (recuperación).
    - `components/screens/AccountScreen.tsx` → **cambiar contraseña**.
  - El checklist sustituye al hint "Mínimo 8 caracteres" en esos tres formularios.
  - Al enviar, si falla algún requisito, se muestra un único mensaje de error bajo el formulario (patrón de SPEC 12) y no se llama a Supabase.
  - Estilos del checklist en `app/globals.css`, diseñados con `/frontend-design` y coherentes con el resto de la pantalla de auth.
- `next.config.ts`: función `headers()` que aplica a `/(.*)` estos headers:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains`
- Protección de rutas con Proxy Next.js, información sobre proxy aquí: https://nextjs.org/docs/app/getting-started/proxy

Ejemplo: app/proxy.ts

```ts
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

// This function can be marked `async` if using `await` inside
export function proxy(request: NextRequest) {
  return NextResponse.redirect(new URL('/home', request.url))
}

// Alternatively, you can use a default export:
// export default function proxy(request: NextRequest) { ... }

export const config = {
  matcher: '/about/:path*',
}
```

- Documentación:
  - `references/security/security-checklist.md`: marcar las casillas completadas, añadir la de complejidad de contraseña y anotar que leaked password protection queda pendiente por plan Free.
  - `CLAUDE.md`: nueva sección **Seguridad** (headers de `next.config.ts`, ajustes de Auth del panel, regla de complejidad y dónde vive, función revocada, leaked password pendiente).

**Fuera de scope (para specs posteriores):**

- **Leaked password protection** (requiere plan Pro).
- **Content-Security-Policy.** Riesgo alto de romper Supabase, OAuth y los scripts inline de Next; merece su propio spec.
- Validar la complejidad en el **login**. Los usuarios con contraseñas antiguas tienen que poder seguir entrando.
- Forzar a los usuarios existentes a cambiar una contraseña que no cumpla la nueva regla.
- Medidor de fortaleza (barra débil/media/fuerte) o mostrar/ocultar contraseña.
- Captcha (hCaptcha / Turnstile) en el registro.
- Rate limiting propio en `app/api/contact/route.ts`.
- Cambios en las políticas RLS existentes.

---

## Data model

No se introducen tablas ni columnas. Hay un cambio de permisos en Postgres y nuevas constantes en TypeScript.

### Supabase — migración `NNN_revoke_rls_auto_enable_execute`

```sql
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
```

- `NNN` es el siguiente número libre en `supabase_migrations.schema_migrations` (comprobarlo antes de aplicar).
- La función no se borra ni se modifica: si la usa un event trigger, este se ejecuta con los privilegios de su dueño y sigue funcionando.

### `lib/authErrors.ts`

```ts
export const PASSWORD_MIN = 8 // ya existe

// Mismo set de símbolos que valida Supabase Auth, para que cliente y servidor no discrepen.
export const PASSWORD_SYMBOLS = '!@#$%^&*()_+-=[]{};\'\\:"|<>?,./`~'

export type PasswordRuleId = 'length' | 'lower' | 'upper' | 'digit' | 'symbol'

export const PASSWORD_RULES: readonly { id: PasswordRuleId; label: string; pattern: RegExp }[] = [
  { id: 'length', label: `Mínimo ${PASSWORD_MIN} caracteres`, pattern: /^.{8,}$/ },
  { id: 'lower', label: 'Una minúscula (a-z)', pattern: /[a-z]/ },
  { id: 'upper', label: 'Una mayúscula (A-Z)', pattern: /[A-Z]/ },
  { id: 'digit', label: 'Un número (0-9)', pattern: /\d/ },
  { id: 'symbol', label: 'Un símbolo (!@#$…)', pattern: /[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]/ },
]

// Regla completa en una sola expresión (equivale a cumplir todas las PASSWORD_RULES).
export const PASSWORD_PATTERN =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]).{8,}$/

// MSG añade:
passwordWeak: 'LA CONTRASEÑA DEBE TENER MINÚSCULAS, MAYÚSCULAS, NÚMEROS Y SÍMBOLOS.',

// Devuelve el mensaje de error o null si la contraseña es válida.
export function validatePassword(pass: string): string | null
//   length < PASSWORD_MIN          → MSG.passwordShort
//   !PASSWORD_PATTERN.test(pass)   → MSG.passwordWeak
//   si no                          → null
```

- `[a-z]` y `[A-Z]` son ASCII, igual que en Supabase: `ñ` o letras acentuadas no cuentan como minúscula/mayúscula.
- `authErrorMessage()`: el código `weak_password` deja de mapear siempre a `passwordShort`. Mira `reasons` del error (`AuthWeakPasswordError`): si incluye `'characters'` → `MSG.passwordWeak`; si no → `MSG.passwordShort`. Fallback por mensaje: `/password should contain/i` → `MSG.passwordWeak`.

### `components/PasswordRequirements.tsx`

```ts
type Props = { password: string; id?: string }
```

- Lista (`<ul>`) de los 5 `PASSWORD_RULES`, cada uno marcado como cumplido o pendiente según `rule.pattern.test(password)`.
- Accesible: el `<ul>` tiene `id` para que el input lo referencie con `aria-describedby`, y cada ítem lleva un texto para lectores de pantalla ("cumplido" / "pendiente"), además del icono o color.

### `next.config.ts`

```ts
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
]

// dentro de nextConfig:
headers: async () => [{ source: '/(.*)', headers: securityHeaders }],
```

Se conserva `allowedDevOrigins` tal cual. Antes de escribirlo, comprobar la API vigente de `headers` en `node_modules/next/dist/docs/`.

---

## Implementation plan

1. **Verificar RLS (sin cambios).**
   - Consulta de catálogo: `relrowsecurity = true` en `games`, `scores` y `profiles`, y las cinco políticas listadas arriba.
   - Pruebas con la anon key (`curl` a `/rest/v1/...` con `apikey` y sin sesión):
     - `GET /rest/v1/games` → 200 con filas.
     - `POST /rest/v1/games` → rechazado (401/403 o error RLS).
     - `POST /rest/v1/scores` → rechazado.
     - `PATCH /rest/v1/profiles?id=eq.<cualquiera>` → 0 filas afectadas o rechazado.
   - Test: todas las comprobaciones pasan. Si alguna falla, parar y avisar antes de seguir.
2. **Revocar `rls_auto_enable`.**
   - Inspeccionar la función y los event triggers que la usan (`pg_event_trigger`).
   - Comprobar el siguiente número de migración libre y aplicar `NNN_revoke_rls_auto_enable_execute`.
   - Test: `POST /rest/v1/rpc/rls_auto_enable` con la anon key devuelve error de permisos. `get_advisors` (security) ya no muestra los warnings `anon_security_definer_function_executable` ni `authenticated_security_definer_function_executable`.
3. **Complejidad de contraseña en el cliente.**
   - `lib/authErrors.ts`: añadir `PASSWORD_SYMBOLS`, `PASSWORD_RULES`, `PASSWORD_PATTERN`, `MSG.passwordWeak`, `validatePassword()` y la nueva traducción de `weak_password`.
   - Crear `components/PasswordRequirements.tsx`. Diseñar sus estilos con `/frontend-design` y añadirlos a `app/globals.css`.
   - `Auth.tsx`: en **Crear cuenta** y **Nueva contraseña**, sustituir `pass.length < PASSWORD_MIN` por `validatePassword(pass)` y el hint "Mínimo 8 caracteres" por `<PasswordRequirements>`. El campo de contraseña del **login** no cambia.
   - `AccountScreen.tsx`: lo mismo en **cambiar contraseña**.
   - Test: en `npm run dev`, al escribir en esos tres formularios los requisitos se marcan en vivo; enviar `abcdefgh` muestra `MSG.passwordWeak` sin llamada de red; `Abcdef1!` se acepta; el login con una contraseña antigua sin símbolos sigue funcionando.
4. **Configuración del panel de Supabase (manual, la hace el usuario).**
   - Authentication → Sign In / Providers → Email: "Minimum password length" = 8.
   - Authentication → Sign In / Providers → Email: "Password Requirements" = "Lowercase, uppercase letters, digits and symbols".
   - Authentication → Rate Limits: "Rate limit for sign-ups and sign-ins" = 10 (por IP, cada 5 minutos).
   - El implementador se detiene y pide al usuario que confirme que lo ha aplicado.
   - Test: `POST /auth/v1/signup` directo contra la API con `Abc1!xy` (7 caracteres) devuelve `weak_password` con motivo `length`; con `abcdefgh` devuelve `weak_password` con motivo `characters`. `authErrorMessage()` los traduce a `passwordShort` y `passwordWeak` respectivamente.
5. **Headers de seguridad.**
   - Leer la doc de `headers` en `node_modules/next/dist/docs/`.
   - Añadir `securityHeaders` y `headers()` a `next.config.ts`.
   - `npm run build && npm run start`.
   - Test: `curl -I http://localhost:3000/` y `curl -I http://localhost:3000/auth/callback` muestran los cinco headers. La app carga, se puede registrar una cuenta, iniciar sesión con email y con OAuth, jugar y guardar una puntuación.
6. **Protección de rutas con Proxy Next.js***
7. **Documentación.**
   - En `references/security/security-checklist.md`: marcar RLS, contraseña mínima, max signup rate y headers; añadir y marcar "Complejidad de contraseña (minúsculas, mayúsculas, dígitos y símbolos)". Leaked password: sin marcar, con la nota "Bloqueado: requiere plan Pro de Supabase (proyecto en Free)".
   - Añadir la sección **Seguridad** a `CLAUDE.md`.
   - Test: `npm run lint` sin errores; `get_advisors` (security) solo muestra `auth_leaked_password_protection`.

---

## Acceptance criteria

**RLS y base de datos**

- [ ] `games`, `scores` y `profiles` tienen `relrowsecurity = true` y sus políticas son las cinco listadas.
- [ ] Con la anon key y sin sesión: leer `games` funciona; insertar en `games` o `scores` falla; actualizar `profiles` no modifica ninguna fila.
- [ ] `POST /rest/v1/rpc/rls_auto_enable` con la anon key devuelve error de permisos.
- [ ] `get_advisors` (security) solo devuelve el warning `auth_leaked_password_protection`.

**Contraseña**

- [ ] `PASSWORD_PATTERN` acepta `Abcdef1!`, `Zz9~zzzz` y `P4ss\word` (barra invertida como símbolo).
- [ ] `PASSWORD_PATTERN` rechaza sin símbolo (`Abcdef12`), sin mayúscula (`abcdef1!`), sin minúscula (`ABCDEF1!`), sin dígito (`Abcdefg!`), corta (`Abc1!xy`) y con `ñ` como única minúscula (`ÑAAAAA1!`).
- [ ] En **Crear cuenta**, **Nueva contraseña** y **MI CUENTA → cambiar contraseña** se ve el checklist de 5 requisitos y cada uno se marca al cumplirse mientras se escribe.
- [ ] En esos tres formularios, enviar una contraseña que no cumple muestra un único mensaje bajo el formulario (`passwordShort` o `passwordWeak`) y no hace ninguna petición a Supabase.
- [ ] El formulario de **Iniciar sesión** no muestra el checklist ni valida complejidad; un usuario con contraseña antigua sin símbolos puede entrar.
- [ ] El input de contraseña referencia el checklist con `aria-describedby` y cada ítem expone su estado como texto.
- [ ] `POST /auth/v1/signup` con `Abc1!xy` devuelve `weak_password` (motivo `length`) y con `abcdefgh` devuelve `weak_password` (motivo `characters`).
- [ ] Si el servidor devuelve `weak_password` por `characters`, la app muestra `MSG.passwordWeak`; por `length`, `MSG.passwordShort`.

**Rate limit y headers**

- [ ] El panel de Supabase muestra "Rate limit for sign-ups and sign-ins" = 10.
- [ ] `curl -I` a `/` en `npm run start` devuelve `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` y `Strict-Transport-Security: max-age=63072000; includeSubDomains`.
- [ ] Los mismos headers aparecen en `/auth/callback`.
- [ ] `allowedDevOrigins` sigue en `next.config.ts` y `npm run dev` funciona desde `192.168.1.96`.

**Regresión y documentación**

- [ ] Registro con contraseña válida, login con email, login con Google o GitHub, jugar una partida y guardar la puntuación siguen funcionando.
- [ ] `references/security/security-checklist.md` tiene 5 casillas marcadas (incluida la de complejidad) y la nota de leaked password.
- [ ] `CLAUDE.md` tiene la sección **Seguridad**.
- [ ] `npm run lint` y `npm run build` terminan sin errores.

---

## Decisions

- **Sí:** ajustes de Auth como paso manual documentado en el panel, igual que en SPEC 12. Lo decidió el usuario.
- **No:** Management API con `SUPABASE_ACCESS_TOKEN`. Añade un secreto personal más para unos ajustes que se hacen una sola vez.
- **No:** leaked password protection en este spec. El proyecto está en plan Free y la función es de Pro. Queda documentada como pendiente.
- **Sí:** complejidad de contraseña validada con regex en el cliente **y** con "Password Requirements" en el panel. El cliente da feedback inmediato; el servidor impide saltarse la regla con una llamada directa a la API. Lo decidió el usuario.
- **Sí:** el set de símbolos es exactamente el de Supabase. Así cliente y servidor nunca discrepan.
- **No:** "cualquier carácter no alfanumérico" como símbolo. Aceptaría `ñ`, acentos o espacios que el servidor rechaza.
- **Sí:** la regla solo se aplica donde se crea o cambia la contraseña (registro, recuperación, MI CUENTA).
- **No:** validar complejidad en el login. Bloquearía a usuarios con contraseñas anteriores a este spec.
- **Sí:** checklist en vivo bajo el campo, más el mensaje único al enviar. Lo decidió el usuario.
- **Sí:** `PASSWORD_RULES` (una regex por requisito, para el checklist) y `PASSWORD_PATTERN` (regex única con lookaheads, para la validación). Ambas en `lib/authErrors.ts`, junto a `PASSWORD_MIN` y `USERNAME_PATTERN`.
- **Sí:** el client-side primero (paso 3) y el panel después (paso 4). Si se activa antes el panel, el servidor rechazaría contraseñas que el cliente deja pasar y el error se traduciría mal.
- **Sí:** límite de 10 sign-ups/sign-ins por IP cada 5 minutos. Frena bots sin bloquear a un jugador que se equivoca varias veces de contraseña.
- **No:** 5 cada 5 minutos. El contador incluye inicios de sesión y bloquearía a usuarios legítimos.
- **Sí:** los 3 headers del checklist + `Permissions-Policy` + `Strict-Transport-Security`. Riesgo de rotura casi nulo.
- **No:** `preload` en HSTS. Es difícil de revertir y obliga a que todos los subdominios sirvan HTTPS.
- **No:** Content-Security-Policy. Requiere un spec propio con pruebas de Supabase, OAuth y Next.
- **Sí:** `X-Frame-Options: DENY`. La app no se embebe en iframes de terceros.
- **Sí:** revocar `EXECUTE` sobre `rls_auto_enable()` en vez de borrarla o pasarla a `SECURITY INVOKER`. Es el cambio mínimo que cierra la exposición por RPC sin alterar su uso interno.
- **Sí:** RLS solo se verifica con pruebas; no hay migración. Las políticas de SPEC 12 ya cubren el checklist.
- **Sí (paso 6, decidido durante la implementación):** `middleware.ts` → `proxy.ts` en la **raíz** (Next 16 solo admite un proxy y debe estar al nivel de `app/`, no dentro). Además de refrescar la sesión, `/api/contact` solo acepta `POST` con `Origin` del propio host (405 / 403). Las pantallas (`cuenta`, `auth`…) son estado del cliente dentro de `/`, no URLs, así que el proxy no puede protegerlas; sus datos ya los protege RLS. Lo decidió el usuario.
- **Temporal:** el rate limit de sign-ups/sign-ins queda en 30 durante las pruebas; hay que devolverlo a 10 antes de cerrar el spec.

---

## Risks

| Riesgo                                                                                                   | Mitigación                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rls_auto_enable()` la invoca algo distinto de un event trigger (p. ej. desde el cliente o un cron).     | El paso 2 inspecciona antes sus usos. Si algo la llama con `anon`/`authenticated`, se para y se consulta al usuario.                                 |
| El set de símbolos del cliente y el de Supabase se desalinean (Supabase lo cambia o hay un typo).        | Los criterios de aceptación prueban casos frontera (incluida la barra invertida) contra el cliente y contra `/auth/v1/signup`.                       |
| Usuarios existentes con contraseñas que no cumplen la nueva regla.                                       | Supabase solo aplica los requisitos al crear o cambiar la contraseña; el login sigue funcionando. La regla les afecta solo si cambian la contraseña. |
| El checklist ocupa espacio y desborda la tarjeta de auth en móvil (360×740).                             | Se diseña con `/frontend-design` y se revisa en 390×844 y 360×740 durante el paso 3.                                                                 |
| El rate limit de 10 bloquea pruebas manuales durante el desarrollo (muchos logins seguidos desde la IP). | `authErrors.ts` ya traduce `over_request_rate_limit`. Si molesta en desarrollo, se sube temporalmente en el panel y se documenta.                    |
| HSTS fija HTTPS en el dominio de producción durante 2 años.                                              | Sin `preload`. En `localhost` sobre HTTP los navegadores ignoran HSTS, así que no afecta al desarrollo.                                              |
| `X-Frame-Options: DENY` rompe algún flujo embebido (popup OAuth, herramientas de preview).               | El paso 5 prueba OAuth con Google y GitHub en `npm run start`. OAuth usa redirección, no iframes.                                                    |

---

## What is **not** in this spec

- Leaked password protection (plan Pro).
- Content-Security-Policy.
- Validar complejidad en el login o forzar el cambio de contraseñas antiguas.
- Medidor de fortaleza o botón mostrar/ocultar contraseña.
- Captcha en registro o login.
- Rate limiting de `app/api/contact/route.ts`.
- Cambios en políticas RLS o en el esquema.
- SMTP propio.
