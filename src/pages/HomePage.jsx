import { useRef, useState } from 'react'
import {
  ArrowRight,
  Camera,
  LoaderCircle,
  ReceiptText,
  Sparkles,
  UsersRound,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'

const SLUG_CHARACTERS = 'abcdefghjkmnpqrstuvwxyz23456789'
const DEMO_ITEMS = [
  { name: 'Pupusa Revuelta', price: 1.5 },
  { name: 'Pupusa Revuelta', price: 1.5 },
  { name: 'Pupusa de Queso', price: 1.25 },
  { name: 'Orden de Yuca Frita', price: 4.5 },
  { name: 'Horchata', price: 2 },
  { name: 'Horchata', price: 2 },
]

function createRoomSlug() {
  const randomBytes = crypto.getRandomValues(new Uint8Array(4))
  const suffix = Array.from(
    randomBytes,
    (value) => SLUG_CHARACTERS[value % SLUG_CHARACTERS.length],
  ).join('')

  return `mesa-${suffix}`
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const imageUrl = URL.createObjectURL(file)
    const image = new Image()

    image.onload = () => {
      URL.revokeObjectURL(imageUrl)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(imageUrl)
      reject(new Error('No pudimos abrir esa imagen.'))
    }
    image.src = imageUrl
  })
}

async function compressImage(file) {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona una imagen para escanear la cuenta.')
  }

  const image = await loadImage(file)
  const scale = Math.min(1, 1024 / image.naturalWidth)
  const width = Math.max(1, Math.round(image.naturalWidth * scale))
  const height = Math.max(1, Math.round(image.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const context = canvas.getContext('2d')
  if (!context) throw new Error('No pudimos preparar la imagen.')

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.drawImage(image, 0, 0, width, height)

  const dataUrl = canvas.toDataURL('image/jpeg', 0.75)
  return dataUrl.slice(dataUrl.indexOf(',') + 1)
}

async function insertRoomWithRetries(roomValues) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { data, error } = await supabase
      .from('rooms')
      .insert({ ...roomValues, slug: createRoomSlug() })
      .select('id, slug')
      .single()

    if (!error && data) return { data, error: null }
    if (error?.code !== '23505' || attempt === 3) return { data: null, error }
  }

  return { data: null, error: new Error('No se pudo crear una sala nueva.') }
}

function normalizeReceipt(receipt) {
  if (!receipt || !Array.isArray(receipt.items)) {
    throw new Error('La lectura no devolvió una lista de platos.')
  }

  const items = receipt.items
    .map((item) => ({
      name: typeof item?.name === 'string' ? item.name.trim() : '',
      price: typeof item?.price === 'number' ? item.price : Number.NaN,
    }))
    .filter((item) => item.name && Number.isFinite(item.price) && item.price >= 0)

  if (!items.length) {
    throw new Error('No encontramos platos con precio en esa foto.')
  }

  const tip = typeof receipt.suggested_tip_percent === 'number'
    ? receipt.suggested_tip_percent
    : Number.NaN

  return {
    restaurant_name: typeof receipt.restaurant_name === 'string'
      ? receipt.restaurant_name.trim().slice(0, 120) || 'Cuenta compartida'
      : 'Cuenta compartida',
    currency: typeof receipt.currency === 'string'
      ? receipt.currency.trim().slice(0, 8) || '$'
      : '$',
    tip_percent: Number.isFinite(tip) ? Math.min(100, Math.max(0, Math.round(tip))) : 10,
    items,
  }
}

export default function HomePage() {
  const navigate = useNavigate()
  const fileInputRef = useRef(null)
  const [creating, setCreating] = useState(false)
  const [creatingDemo, setCreatingDemo] = useState(false)
  const [demoMessage, setDemoMessage] = useState('')
  const [scanning, setScanning] = useState(false)
  const [scanMessage, setScanMessage] = useState('')
  const [error, setError] = useState('')

  async function createQuickRoom() {
    if (!supabase) {
      setError('Falta configurar la conexión con Supabase.')
      return
    }

    setCreating(true)
    setError('')
    const { data, error: insertError } = await insertRoomWithRetries({})

    if (insertError || !data) {
      setError('No pudimos crear la sala. Intenta de nuevo en un momento.')
      setCreating(false)
      return
    }

    navigate(`/sala/${data.slug}`)
  }

  async function createDemoRoom() {
    if (!supabase) {
      setError('Falta configurar la conexión con Supabase.')
      return
    }

    setCreatingDemo(true)
    setError('')
    setDemoMessage('Creando la sala de prueba…')
    let roomId = ''

    try {
      const { data: room, error: roomError } = await insertRoomWithRetries({
        restaurant_name: 'Pupusería La Bendición',
        currency: '$',
        tip_percent: 10,
      })
      if (roomError || !room) throw roomError || new Error('No se creó la sala.')
      roomId = room.id

      setDemoMessage('Agregando los platos…')
      const itemIds = []
      for (const item of DEMO_ITEMS) {
        const { data, error: itemError } = await supabase
          .from('items')
          .insert({ room_id: room.id, ...item })
          .select('id')
          .single()
        if (itemError || !data) throw itemError || new Error('No se guardó un plato.')
        itemIds.push(data.id)
      }

      setDemoMessage('Preparando ejemplos de reparto…')
      const { error: claimsError } = await supabase.from('claims').insert([
        { item_id: itemIds[0], participant_name: 'Xavi' },
        { item_id: itemIds[4], participant_name: 'Xavi' },
        { item_id: itemIds[0], participant_name: 'Ana' },
        { item_id: itemIds[4], participant_name: 'Ana' },
      ])
      if (claimsError) throw claimsError

      navigate(`/sala/${room.slug}`)
    } catch (demoError) {
      if (roomId) await supabase.from('rooms').delete().eq('id', roomId)
      console.error('Demo room creation failed:', demoError)
      setError('No pudimos preparar la sala demo. Intenta de nuevo o crea una cuenta manual.')
    } finally {
      setCreatingDemo(false)
      setDemoMessage('')
    }
  }

  async function scanReceipt(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!supabase) {
      setError('Falta configurar la conexión con Supabase.')
      return
    }

    setScanning(true)
    setError('')

    try {
      setScanMessage('Preparando la foto…')
      const imageBase64 = await compressImage(file)

      setScanMessage('Leyendo los platos y precios…')
      const { data, error: functionError } = await supabase.functions.invoke(
        'parse-receipt',
        { body: { imageBase64 } },
      )

      if (functionError) throw functionError
      const receipt = normalizeReceipt(data)

      setScanMessage('Creando tu sala…')
      const { data: room, error: roomError } = await insertRoomWithRetries({
        restaurant_name: receipt.restaurant_name,
        currency: receipt.currency,
        tip_percent: receipt.tip_percent,
      })

      if (roomError || !room) {
        throw new Error('No pudimos crear la sala para esta cuenta.')
      }

      setScanMessage('Guardando los platos…')
      const { error: itemsError } = await supabase.from('items').insert(
        receipt.items.map((item) => ({
          room_id: room.id,
          name: item.name,
          price: item.price,
        })),
      )

      if (itemsError) {
        await supabase.from('rooms').delete().eq('id', room.id)
        throw new Error('La sala se creó, pero no pudimos guardar los platos.')
      }

      navigate(`/sala/${room.slug}`)
    } catch (scanError) {
      console.error('Receipt scan failed:', scanError)
      setError(
        'No pudimos leer la cuenta. Prueba con una foto más nítida o crea una sala y agrega los platos manualmente.',
      )
    } finally {
      setScanning(false)
      setScanMessage('')
    }
  }

  const busy = creating || creatingDemo || scanning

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

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={scanReceipt}
            className="hidden"
            aria-label="Seleccionar foto de cuenta"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy}
            className="mt-8 flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-emerald-700 px-5 py-4 text-base font-semibold text-white shadow-lg shadow-emerald-900/10 transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-70"
          >
            {scanning ? (
              <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <Camera className="size-5" aria-hidden="true" />
            )}
            <span>{scanning ? scanMessage || 'Analizando la cuenta…' : 'Escanear foto de cuenta'}</span>
          </button>

          <button
            type="button"
            onClick={createDemoRoom}
            disabled={busy}
            className="mt-3 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-base font-semibold text-emerald-900 transition hover:border-emerald-300 hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-70"
          >
            {creatingDemo ? (
              <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <UsersRound className="size-5" aria-hidden="true" />
            )}
            {creatingDemo ? demoMessage || 'Preparando demo…' : 'Probar con cuenta demo en vivo'}
          </button>

          <div className="my-5 flex items-center gap-3 text-xs font-medium uppercase tracking-wider text-stone-400">
            <span className="h-px flex-1 bg-stone-200" />
            o empieza sin foto
            <span className="h-px flex-1 bg-stone-200" />
          </div>

          <button
            type="button"
            onClick={createQuickRoom}
            disabled={busy}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-stone-700 transition hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-70"
          >
            {creating ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <>
                Crear cuenta manual
                <ArrowRight className="size-4" aria-hidden="true" />
              </>
            )}
          </button>

          {error && (
            <p className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-800" role="alert">
              {error}
            </p>
          )}
        </div>
      </section>
    </main>
  )
}
