import { useState } from 'react'
import { ArrowRight, LoaderCircle, ReceiptText, Sparkles } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'

const SLUG_CHARACTERS = 'abcdefghjkmnpqrstuvwxyz23456789'

function createRoomSlug() {
  const randomBytes = crypto.getRandomValues(new Uint8Array(4))
  const suffix = Array.from(
    randomBytes,
    (value) => SLUG_CHARACTERS[value % SLUG_CHARACTERS.length],
  ).join('')

  return `mesa-${suffix}`
}

export default function HomePage() {
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  async function createRoom() {
    if (!supabase) {
      setError('Falta configurar la conexión con Supabase.')
      return
    }

    setCreating(true)
    setError('')

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const slug = createRoomSlug()
      const { data, error: insertError } = await supabase
        .from('rooms')
        .insert({ slug })
        .select('slug')
        .single()

      if (!insertError && data) {
        navigate(`/sala/${data.slug}`)
        return
      }

      if (insertError?.code !== '23505' || attempt === 3) {
        setError(insertError?.message || 'No se pudo crear la sala. Intenta de nuevo.')
        setCreating(false)
        return
      }
    }

    setCreating(false)
  }

  return (
    <main className="grid min-h-dvh place-items-center px-5 py-10">
      <section className="w-full max-w-md">
        <div className="mb-8 flex items-center justify-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-2xl bg-emerald-700 text-white shadow-sm">
            <ReceiptText className="size-5" strokeWidth={2.2} aria-hidden="true" />
          </span>
          <span className="text-lg font-semibold tracking-tight text-stone-900">
            CuentaPartida
          </span>
        </div>

        <div className="rounded-[2rem] border border-stone-200/80 bg-white p-6 shadow-[0_24px_70px_-38px_rgba(28,25,23,0.28)] sm:p-9">
          <span className="mb-5 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
            <Sparkles className="size-3.5" aria-hidden="true" />
            Fácil de compartir
          </span>
          <h1 className="text-3xl font-semibold tracking-tight text-stone-950 sm:text-4xl">
            CuentaPartida
          </h1>
          <p className="mt-3 max-w-sm text-base leading-7 text-stone-600">
            Una sala para anotar lo que pidió cada quien y repartir la cuenta sin vueltas.
          </p>

          <button
            type="button"
            onClick={createRoom}
            disabled={creating}
            className="mt-8 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-5 py-4 text-base font-semibold text-white shadow-lg shadow-emerald-900/10 transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-70"
          >
            {creating ? (
              <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <>
                Crear sala rápida
                <ArrowRight className="size-5" aria-hidden="true" />
              </>
            )}
          </button>

          {error && (
            <p className="mt-4 text-sm leading-6 text-rose-700" role="alert">
              {error}
            </p>
          )}
        </div>
      </section>
    </main>
  )
}
