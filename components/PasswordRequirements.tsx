import { PASSWORD_RULES } from '@/lib/authErrors'

interface PasswordRequirementsProps {
  password: string
  id?: string
}

// SPEC 13 — Checklist en vivo de los requisitos de contraseña. Cada requisito es un "LED"
// que se enciende al cumplirse. El input lo referencia con aria-describedby={id}.
export default function PasswordRequirements({ password, id }: PasswordRequirementsProps) {
  return (
    <ul id={id} className="pw-reqs" aria-label="Requisitos de la contraseña">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.pattern.test(password)
        // Array + join: prettier-plugin-tailwindcss recorta los espacios de los template literals.
        const cls = ['pw-req', `pw-req-${rule.id}`, met && 'met'].filter(Boolean).join(' ')
        return (
          <li key={rule.id} className={cls}>
            <span className="pw-led" aria-hidden="true" />
            <span>{rule.label}</span>
            <span className="pw-sr">{met ? ': cumplido' : ': pendiente'}</span>
          </li>
        )
      })}
    </ul>
  )
}
