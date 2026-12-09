import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// SPEC 13 — Proxy de Next.js 16 (antes middleware.ts).
// 1. Protege /api/contact: solo POST y solo desde el propio sitio (cabecera Origin).
//    Evita que otras webs o scripts usen el formulario para enviar emails vía Resend.
// 2. Refresca la sesión de Supabase en cada petición (igual que el antiguo middleware).

// Host público de la petición. Detrás de un proxy inverso (p. ej. Vercel) llega en x-forwarded-host.
function requestHost(request: NextRequest): string | null {
  return request.headers.get('x-forwarded-host') ?? request.headers.get('host')
}

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  const host = requestHost(request)
  if (!origin || !host) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

function guardContact(request: NextRequest): NextResponse | null {
  if (request.method !== 'POST') {
    return NextResponse.json({ error: 'Method Not Allowed' }, { status: 405, headers: { Allow: 'POST' } })
  }
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  return null
}

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === '/api/contact') {
    const rejected = guardContact(request)
    if (rejected) return rejected
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  await supabase.auth.getUser()

  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
