import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  CircleAlert,
  LoaderCircle,
  Plus,
  ReceiptText,
  UserRound,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'

const NAME_STORAGE_KEY = 'cuentapartida:participantName'

function getSavedName() {
  try {
    return window.localStorage.getItem(NAME_STORAGE_KEY)?.trim() || ''
  } catch {
    return ''
  }
}

function formatPrice(price, currency) {
  const amount = new Intl.NumberFormat('es-GT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(price))

  return `${currency || '$'}${amount}`
}

export default function RoomPage() {
  const { slug } = useParams()
  const [room, setRoom] = useState(null)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [participantName, setParticipantName] = useState(getSavedName)
  const [nameDraft, setNameDraft] = useState(getSavedName)
  const [editingName, setEditingName] = useState(!getSavedName())
  const [itemName, setItemName] = useState('')
  const [itemPrice, setItemPrice] = useState('')
  const [savingItem, setSavingItem] = useState(false)
  const [itemError, setItemError] = useState('')

  useEffect(() => {
    let isCurrent = true

    async function loadRoom() {
      setLoading(true)
      setLoadError('')
      setRoom(null)
      setItems([])

      if (!supabase) {
        setLoadError('Falta configurar la conexión con Supabase.')
        setLoading(false)
        return
      }

      const { data: roomData, error: roomError } = await supabase
        .from('rooms')
        .select('*')
        .eq('slug', slug)
        .maybeSingle()

      if (!isCurrent) return

      if (roomError) {
        setLoadError(roomError.message)
        setLoading(false)
        return
      }

      if (!roomData) {
        setLoadError('No encontramos esta sala. Revisa el enlace e intenta de nuevo.')
        setLoading(false)
        return
      }

      const { data: itemData, error: itemsError } = await supabase
        .from('items')
        .select('*')
        .eq('room_id', roomData.id)
        .order('created_at', { ascending: true })

      if (!isCurrent) return

      if (itemsError) {
        setLoadError(itemsError.message)
        setLoading(false)
        return
      }

      setRoom(roomData)
      setItems(itemData || [])
      setLoading(false)
    }

    loadRoom()

    return () => {
      isCurrent = false
    }
  }, [slug])

  function saveName(event) {
    event.preventDefault()
    const nextName = nameDraft.trim()
    if (!nextName) return

    try {
      window.localStorage.setItem(NAME_STORAGE_KEY, nextName)
    } catch {
      // Keep the name in component state if local storage is unavailable.
    }

    setParticipantName(nextName)
    setNameDraft(nextName)
    setEditingName(false)
  }

  function startRenaming() {
    setNameDraft(participantName)
    setEditingName(true)
  }

  async function addItem(event) {
    event.preventDefault()
    const name = itemName.trim()
    const price = Number(itemPrice)

    if (!name || !Number.isFinite(price) || price < 0 || !room || !supabase) return

    setSavingItem(true)
    setItemError('')

    const { data, error } = await supabase
      .from('items')
      .insert({ room_id: room.id, name, price })
      .select('*')
      .single()

    if (error) {
      setItemError(error.message)
      setSavingItem(false)
      return
    }

    setItems((currentItems) => [...currentItems, data])
    setItemName('')
    setItemPrice('')
    setSavingItem(false)
  }

  return (
    <main className="min-h-dvh px-4 py-5 sm:px-6 sm:py-8">
      <div className="mx-auto w-full max-w-xl">
        <header className="mb-6 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-sm font-medium text-stone-600 transition hover:bg-white hover:text-stone-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Inicio
          </Link>
          <div className="flex items-center gap-2 text-sm font-semibold tracking-tight text-stone-800">
            <span className="grid size-8 place-items-center rounded-xl bg-emerald-700 text-white">
              <ReceiptText className="size-4" aria-hidden="true" />
            </span>
            CuentaPartida
          </div>
        </header>

        {loading ? (
          <div className="grid min-h-64 place-items-center rounded-3xl border border-stone-200 bg-white">
            <p className="flex items-center gap-2 text-sm text-stone-600" role="status">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Cargando sala…
            </p>
          </div>
        ) : loadError ? (
          <div className="rounded-3xl border border-rose-200 bg-white p-6 text-center sm:p-8">
            <CircleAlert className="mx-auto size-7 text-rose-600" aria-hidden="true" />
            <p className="mt-3 text-sm leading-6 text-rose-800" role="alert">
              {loadError}
            </p>
            <Link
              to="/"
              className="mt-5 inline-flex min-h-12 items-center justify-center rounded-xl bg-stone-900 px-5 text-sm font-semibold text-white"
            >
              Volver al inicio
            </Link>
          </div>
        ) : (
          <>
            <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-[0_18px_60px_-42px_rgba(28,25,23,0.3)] sm:p-7">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
                Sala compartida
              </p>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-stone-950 sm:text-3xl">
                {room.restaurant_name || 'Cuenta compartida'}
              </h1>
              <p className="mt-1 text-sm text-stone-500">Código: {room.slug}</p>

              {editingName ? (
                <form onSubmit={saveName} className="mt-6 rounded-2xl bg-stone-50 p-4 sm:p-5">
                  <label htmlFor="participant-name" className="block text-sm font-semibold text-stone-900">
                    ¿Cómo te llamas?
                  </label>
                  <p className="mt-1 text-sm text-stone-500">
                    Usa un apodo para que el grupo te reconozca.
                  </p>
                  <input
                    id="participant-name"
                    autoComplete="nickname"
                    autoFocus
                    maxLength={40}
                    required
                    value={nameDraft}
                    onChange={(event) => setNameDraft(event.target.value)}
                    placeholder="Tu nombre"
                    className="mt-4 min-h-12 w-full rounded-xl border border-stone-300 bg-white px-4 text-base text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
                  />
                  <button
                    type="submit"
                    disabled={!nameDraft.trim()}
                    className="mt-3 min-h-12 w-full rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Entrar a la sala
                  </button>
                  {participantName && (
                    <button
                      type="button"
                      onClick={() => setEditingName(false)}
                      className="mt-2 min-h-11 w-full rounded-xl px-4 text-sm font-medium text-stone-600 hover:bg-stone-100"
                    >
                      Cancelar
                    </button>
                  )}
                </form>
              ) : (
                <div className="mt-5 flex items-center justify-between rounded-2xl bg-stone-50 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-800">
                      <UserRound className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs text-stone-500">Estás como</p>
                      <p className="truncate text-sm font-semibold text-stone-900">{participantName}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={startRenaming}
                    className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-100/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                  >
                    Cambiar
                  </button>
                </div>
              )}
            </section>

            {!editingName && (
              <>
                <section className="mt-5 rounded-3xl border border-stone-200/80 bg-white p-5 shadow-[0_18px_60px_-42px_rgba(28,25,23,0.3)] sm:p-7">
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight text-stone-950">Lo que pidieron</h2>
                      <p className="mt-1 text-sm text-stone-500">
                        {items.length === 1 ? '1 plato en la cuenta' : `${items.length} platos en la cuenta`}
                      </p>
                    </div>
                    <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-600">
                      {room.currency || '$'}
                    </span>
                  </div>

                  {items.length === 0 ? (
                    <div className="mt-5 rounded-2xl border border-dashed border-stone-300 px-4 py-7 text-center">
                      <p className="text-sm font-medium text-stone-700">Todavía no hay platos</p>
                      <p className="mt-1 text-sm text-stone-500">Agrega el primero para empezar la cuenta.</p>
                    </div>
                  ) : (
                    <ul className="mt-4 divide-y divide-stone-100">
                      {items.map((item) => (
                        <li key={item.id} className="flex min-h-14 items-center justify-between gap-4 py-3">
                          <span className="min-w-0 break-words text-sm font-medium text-stone-800">
                            {item.name}
                          </span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums text-stone-950">
                            {formatPrice(item.price, room.currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="mt-5 rounded-3xl border border-stone-200/80 bg-white p-5 shadow-[0_18px_60px_-42px_rgba(28,25,23,0.3)] sm:p-7">
                  <div className="mb-4">
                    <h2 className="text-lg font-semibold tracking-tight text-stone-950">Agregar un plato</h2>
                    <p className="mt-1 text-sm text-stone-500">Anota un pedido con su precio.</p>
                  </div>
                  <form onSubmit={addItem} className="space-y-3">
                    <div>
                      <label htmlFor="item-name" className="mb-1.5 block text-sm font-medium text-stone-700">
                        Nombre del plato
                      </label>
                      <input
                        id="item-name"
                        required
                        maxLength={120}
                        value={itemName}
                        onChange={(event) => setItemName(event.target.value)}
                        placeholder="Ej. Tacos al pastor"
                        className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-4 text-base text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
                      />
                    </div>
                    <div>
                      <label htmlFor="item-price" className="mb-1.5 block text-sm font-medium text-stone-700">
                        Precio
                      </label>
                      <div className="flex min-h-12 items-center rounded-xl border border-stone-300 bg-white focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/15">
                        <span className="pl-4 text-stone-500">{room.currency || '$'}</span>
                        <input
                          id="item-price"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          required
                          value={itemPrice}
                          onChange={(event) => setItemPrice(event.target.value)}
                          placeholder="0.00"
                          className="h-12 min-w-0 flex-1 rounded-r-xl bg-transparent px-3 text-base text-stone-900 outline-none placeholder:text-stone-400"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={savingItem || !itemName.trim() || itemPrice === ''}
                      className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-stone-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-stone-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 disabled:cursor-wait disabled:opacity-60"
                    >
                      {savingItem ? (
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="size-4" aria-hidden="true" />
                      )}
                      Agregar a la cuenta
                    </button>
                    {itemError && (
                      <p className="text-sm leading-6 text-rose-700" role="alert">
                        No se pudo guardar el plato: {itemError}
                      </p>
                    )}
                  </form>
                </section>
              </>
            )}
          </>
        )}
      </div>
    </main>
  )
}
