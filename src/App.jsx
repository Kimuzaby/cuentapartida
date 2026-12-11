import { useEffect, useState } from 'react'
import { CircleCheck, CircleX, LoaderCircle } from 'lucide-react'
import { isSupabaseConfigured } from './lib/supabase.js'

export default function App() {
  const [status, setStatus] = useState('checking')

  useEffect(() => {
    setStatus(isSupabaseConfigured ? 'ready' : 'missing')
  }, [])

  const statusContent = {
    checking: {
      icon: <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />,
      message: 'Verificando la configuración de Supabase…',
      style: 'text-stone-600',
    },
    ready: {
      icon: <CircleCheck className="size-4" aria-hidden="true" />,
      message: 'Cliente de Supabase configurado',
      style: 'text-emerald-700',
    },
    missing: {
      icon: <CircleX className="size-4" aria-hidden="true" />,
      message: 'Falta configurar el cliente de Supabase',
      style: 'text-amber-700',
    },
  }[status]

  return (
    <main className="grid min-h-dvh place-items-center px-6 py-12">
      <section className="flex w-full max-w-sm flex-col items-center gap-5 text-center">
        <h1 className="text-4xl font-semibold tracking-tight text-stone-900">
          CuentaPartida
        </h1>
        <p
          className={`flex items-center gap-2 text-sm ${statusContent.style}`}
          role="status"
          aria-live="polite"
        >
          {statusContent.icon}
          {statusContent.message}
        </p>
      </section>
    </main>
  )
}
