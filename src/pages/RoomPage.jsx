import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  CircleAlert,
  Copy,
  LoaderCircle,
  Pencil,
  Plus,
  ReceiptText,
  Trash2,
  UserRound,
  UsersRound,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'

const NAME_STORAGE_KEY = 'cuentapartida:participantName'
const TIP_PRESETS = [0, 10, 15]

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
  }).format(Number(price) || 0)

  return `${currency || '$'}${amount}`
}

function calculateShares(items, claims) {
  const claimsByItem = new Map()

  for (const claim of claims) {
    const itemClaims = claimsByItem.get(claim.item_id) || []
    itemClaims.push(claim)
    claimsByItem.set(claim.item_id, itemClaims)
  }

  const participantSubtotals = new Map()
  let subtotal = 0
  let assignedSubtotal = 0

  for (const item of items) {
    const price = Number(item.price) || 0
    subtotal += price

    const itemClaims = claimsByItem.get(item.id) || []
    if (!itemClaims.length) continue

    assignedSubtotal += price
    const share = price / itemClaims.length
    for (const claim of itemClaims) {
      participantSubtotals.set(
        claim.participant_name,
        (participantSubtotals.get(claim.participant_name) || 0) + share,
      )
    }
  }

  return { claimsByItem, participantSubtotals, subtotal, assignedSubtotal }
}

export default function RoomPage() {
  const { slug } = useParams()
  const [room, setRoom] = useState(null)
  const [items, setItems] = useState([])
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [liveError, setLiveError] = useState('')
  const [realtimeStatus, setRealtimeStatus] = useState('connecting')
  const [participantName, setParticipantName] = useState(getSavedName)
  const [nameDraft, setNameDraft] = useState(getSavedName)
  const [editingName, setEditingName] = useState(() => !getSavedName())
  const [itemName, setItemName] = useState('')
  const [itemPrice, setItemPrice] = useState('')
  const [savingItem, setSavingItem] = useState(false)
  const [itemError, setItemError] = useState('')
  const [itemActionError, setItemActionError] = useState('')
  const [editingItemId, setEditingItemId] = useState('')
  const [editingItemName, setEditingItemName] = useState('')
  const [editingItemPrice, setEditingItemPrice] = useState('')
  const [itemActionId, setItemActionId] = useState('')
  const [busyItemId, setBusyItemId] = useState('')
  const [claimError, setClaimError] = useState('')
  const [savingTip, setSavingTip] = useState(false)
  const [showCustomTip, setShowCustomTip] = useState(false)
  const [customTip, setCustomTip] = useState('')
  const [tipError, setTipError] = useState('')
  const [linkCopied, setLinkCopied] = useState(false)
  const itemsRef = useRef([])

  const {
    claimsByItem,
    participantSubtotals,
    subtotal,
    assignedSubtotal,
  } = useMemo(() => calculateShares(items, claims), [items, claims])
  const tipPercent = Number(room?.tip_percent ?? 10)
  const tipTotal = subtotal * (tipPercent / 100)
  const accountTotal = subtotal + tipTotal
  const unassignedSubtotal = Math.max(0, subtotal - assignedSubtotal)
  const assignedProgress = subtotal > 0
    ? Math.min(100, (assignedSubtotal / subtotal) * 100)
    : 0
  const ownSubtotal = participantName
    ? participantSubtotals.get(participantName) || 0
    : 0
  const ownTotal = ownSubtotal * (1 + tipPercent / 100)
  const participantTotals = Array.from(participantSubtotals.entries())
    .map(([name, personSubtotal]) => ({
      name,
      subtotal: personSubtotal,
      tip: personSubtotal * (tipPercent / 100),
      total: personSubtotal * (1 + tipPercent / 100),
    }))
    .sort((first, second) => first.name.localeCompare(second.name, 'es'))

  useEffect(() => {
    let isCurrent = true
    let channel

    const setCurrentItems = (nextItems) => {
      itemsRef.current = nextItems
      setItems(nextItems)
    }

    async function refreshClaims(itemIds = itemsRef.current.map((item) => item.id)) {
      if (!isCurrent || !supabase) return
      if (!itemIds.length) {
        setClaims([])
        return
      }

      const { data, error } = await supabase
        .from('claims')
        .select('*')
        .in('item_id', itemIds)

      if (!isCurrent) return
      if (error) {
        setLiveError(error.message)
        return
      }

      setLiveError('')
      setClaims(data || [])
    }

    async function refreshItemsAndClaims(roomId) {
      if (!isCurrent || !supabase) return

      const { data, error } = await supabase
        .from('items')
        .select('*')
        .eq('room_id', roomId)
        .order('created_at', { ascending: true })

      if (!isCurrent) return
      if (error) {
        setLiveError(error.message)
        return
      }

      setLiveError('')
      const nextItems = data || []
      setCurrentItems(nextItems)
      await refreshClaims(nextItems.map((item) => item.id))
    }

    async function refreshRoom(roomId) {
      if (!isCurrent || !supabase) return

      const { data, error } = await supabase
        .from('rooms')
        .select('*')
        .eq('id', roomId)
        .maybeSingle()

      if (!isCurrent) return
      if (error) {
        setLiveError(error.message)
        return
      }
      if (!data) {
        setLoadError('Esta sala ya no está disponible.')
        return
      }

      setRoom(data)
      setCustomTip(String(data.tip_percent ?? 10))
      setLiveError('')
    }

    async function loadRoom() {
      setLoading(true)
      setLoadError('')
      setLiveError('')
      setRoom(null)
      setClaims([])
      setCurrentItems([])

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

      setRoom(roomData)
      setCustomTip(String(roomData.tip_percent ?? 10))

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

      const nextItems = itemData || []
      setCurrentItems(nextItems)

      if (nextItems.length) {
        const { data: claimData, error: claimsError } = await supabase
          .from('claims')
          .select('*')
          .in('item_id', nextItems.map((item) => item.id))

        if (!isCurrent) return
        if (claimsError) {
          setLoadError(claimsError.message)
          setLoading(false)
          return
        }
        setClaims(claimData || [])
      }

      setLoading(false)

      const roomId = roomData.id
      channel = supabase
        .channel(`room-${roomId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'rooms' },
          (payload) => {
            const changedRoom = payload.new || payload.old
            if (changedRoom?.id !== roomId) return

            if (payload.eventType === 'DELETE') {
              setLoadError('Esta sala ya no está disponible.')
              return
            }

            setRoom(payload.new)
            setCustomTip(String(payload.new.tip_percent ?? 10))
          },
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'items' },
          (payload) => {
            const changedItem = payload.new || payload.old
            const knownItem = itemsRef.current.some((item) => item.id === changedItem?.id)
            const belongsToRoom = payload.new?.room_id === roomId
              || payload.old?.room_id === roomId
              || knownItem

            if (belongsToRoom) void refreshItemsAndClaims(roomId)
          },
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'claims' },
          () => void refreshClaims(),
        )
        .subscribe((status) => {
          if (!isCurrent) return
          if (status === 'SUBSCRIBED') {
            setRealtimeStatus('connected')
            setLiveError('')
            void refreshRoom(roomId)
            void refreshItemsAndClaims(roomId)
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setRealtimeStatus('disconnected')
            setLiveError('La conexión en vivo se interrumpió. Intentando reconectar…')
          } else if (status === 'CLOSED') {
            setRealtimeStatus('disconnected')
          }
        })
    }

    loadRoom()

    return () => {
      isCurrent = false
      if (channel && supabase) void supabase.removeChannel(channel)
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

    itemsRef.current = [...itemsRef.current, data]
    setItems((currentItems) => [...currentItems, data])
    setItemName('')
    setItemPrice('')
    setSavingItem(false)
  }

  function startEditingItem(item) {
    setEditingItemId(item.id)
    setEditingItemName(item.name)
    setEditingItemPrice(String(item.price))
    setItemActionError('')
  }

  function cancelEditingItem() {
    setEditingItemId('')
    setEditingItemName('')
    setEditingItemPrice('')
  }

  async function saveItemEdit(event, item) {
    event.preventDefault()
    const name = editingItemName.trim()
    const price = Number(editingItemPrice)
    if (!name || !Number.isFinite(price) || price < 0 || !supabase) return

    setItemActionId(item.id)
    setItemActionError('')
    const { data, error } = await supabase
      .from('items')
      .update({ name, price })
      .eq('id', item.id)
      .select('*')
      .single()

    if (error) {
      setItemActionError(`No se pudo actualizar el plato: ${error.message}`)
    } else if (data) {
      itemsRef.current = itemsRef.current.map((current) => (
        current.id === data.id ? data : current
      ))
      setItems((currentItems) => currentItems.map((current) => (
        current.id === data.id ? data : current
      )))
      cancelEditingItem()
    }
    setItemActionId('')
  }

  async function deleteItem(item) {
    if (!supabase || itemActionId) return
    const confirmed = window.confirm(`¿Eliminar “${item.name}” de la cuenta? También se borrarán sus reclamos.`)
    if (!confirmed) return

    setItemActionId(item.id)
    setItemActionError('')
    const { error } = await supabase
      .from('items')
      .delete()
      .eq('id', item.id)

    if (error) {
      setItemActionError(`No se pudo eliminar el plato: ${error.message}`)
    } else {
      itemsRef.current = itemsRef.current.filter((current) => current.id !== item.id)
      setItems((currentItems) => currentItems.filter((current) => current.id !== item.id))
      setClaims((currentClaims) => currentClaims.filter((claim) => claim.item_id !== item.id))
      if (editingItemId === item.id) cancelEditingItem()
    }
    setItemActionId('')
  }

  async function copyRoomLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
    } catch {
      const field = document.createElement('textarea')
      field.value = window.location.href
      field.style.position = 'fixed'
      field.style.opacity = '0'
      document.body.appendChild(field)
      field.select()
      const copied = document.execCommand('copy')
      field.remove()
      if (!copied) {
        setLiveError('No se pudo copiar el enlace. Copia la dirección desde el navegador.')
        return
      }
    }

    setLinkCopied(true)
    window.setTimeout(() => setLinkCopied(false), 1800)
  }

  async function toggleClaim(item) {
    if (!participantName || !supabase || busyItemId) return

    const existingClaim = claims.find(
      (claim) => claim.item_id === item.id
        && claim.participant_name === participantName,
    )

    setBusyItemId(item.id)
    setClaimError('')

    if (existingClaim) {
      const { error } = await supabase
        .from('claims')
        .delete()
        .eq('id', existingClaim.id)

      if (error) {
        setClaimError(error.message)
      } else {
        setClaims((currentClaims) => currentClaims.filter(
          (claim) => claim.id !== existingClaim.id,
        ))
      }
    } else {
      const { data, error } = await supabase
        .from('claims')
        .insert({ item_id: item.id, participant_name: participantName })
        .select('*')
        .single()

      if (error?.code === '23505') {
        await refreshClaimsForCurrentItems()
      } else if (error) {
        setClaimError(error.message)
      } else if (data) {
        setClaims((currentClaims) => [
          ...currentClaims.filter((claim) => claim.id !== data.id),
          data,
        ])
      }
    }

    setBusyItemId('')
  }

  async function refreshClaimsForCurrentItems() {
    if (!supabase) return
    const itemIds = itemsRef.current.map((item) => item.id)
    if (!itemIds.length) {
      setClaims([])
      return
    }

    const { data, error } = await supabase
      .from('claims')
      .select('*')
      .in('item_id', itemIds)

    if (error) {
      setClaimError(error.message)
      return
    }
    setClaims(data || [])
  }

  async function updateTip(nextTip) {
    const value = Number(nextTip)
    if (!Number.isInteger(value) || value < 0 || value > 100 || !room || !supabase) {
      setTipError('Ingresa un porcentaje entero entre 0 y 100.')
      return false
    }

    setSavingTip(true)
    setTipError('')
    const { data, error } = await supabase
      .from('rooms')
      .update({ tip_percent: value })
      .eq('id', room.id)
      .select('*')
      .single()

    setSavingTip(false)
    if (error) {
      setTipError(error.message)
      return false
    }

    setRoom(data)
    setCustomTip(String(value))
    setShowCustomTip(!TIP_PRESETS.includes(value))
    return true
  }

  async function applyCustomTip(event) {
    event.preventDefault()
    await updateTip(customTip)
  }

  const selectedPreset = TIP_PRESETS.includes(tipPercent) ? tipPercent : 'custom'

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
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
                    Sala compartida
                  </p>
                  <h1 className="mt-2 text-2xl font-semibold tracking-tight text-stone-950 sm:text-3xl">
                    {room.restaurant_name || 'Cuenta compartida'}
                  </h1>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <p className="text-sm text-stone-500">Código: {room.slug}</p>
                    <button
                      type="button"
                      onClick={copyRoomLink}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                    >
                      {linkCopied ? (
                        <Check className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="size-3.5" aria-hidden="true" />
                      )}
                      {linkCopied ? '¡Link copiado!' : 'Copiar link de sala'}
                    </button>
                  </div>
                </div>
                <span className={`mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${realtimeStatus === 'connected' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
                  {realtimeStatus === 'connected' ? (
                    <Wifi className="size-3.5" aria-hidden="true" />
                  ) : (
                    <WifiOff className="size-3.5" aria-hidden="true" />
                  )}
                  {realtimeStatus === 'connected' ? 'En vivo' : 'Conectando'}
                </span>
              </div>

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
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-stone-500">Total de la cuenta</p>
                      <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums text-stone-950">
                        {formatPrice(accountTotal, room.currency)}
                      </p>
                      <p className="mt-1 text-xs text-stone-500">
                        {formatPrice(subtotal, room.currency)} subtotal + {formatPrice(tipTotal, room.currency)} propina
                      </p>
                    </div>
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-800">
                      <ReceiptText className="size-5" aria-hidden="true" />
                    </span>
                  </div>

                  <div className="mt-6 rounded-2xl bg-stone-50 p-4">
                    <div className="mb-2 flex items-center justify-between gap-3 text-xs font-medium">
                      <span className="text-stone-700">Asignado a participantes</span>
                      <span className="tabular-nums text-stone-600">{Math.round(assignedProgress)}%</span>
                    </div>
                    <div
                      className="h-2.5 overflow-hidden rounded-full bg-stone-200"
                      role="progressbar"
                      aria-label="Progreso de la cuenta asignada"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(assignedProgress)}
                    >
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-[width] duration-300"
                        style={{ width: `${assignedProgress}%` }}
                      />
                    </div>
                    <div className="mt-2 flex justify-between gap-3 text-xs tabular-nums">
                      <span className="text-emerald-800">{formatPrice(assignedSubtotal, room.currency)} asignado</span>
                      <span className="text-stone-500">{formatPrice(unassignedSubtotal, room.currency)} por asignar</span>
                    </div>
                  </div>

                  <div className="mt-4 rounded-2xl bg-emerald-800 p-4 text-white sm:p-5">
                    <p className="text-sm font-medium text-emerald-100">Tu total a pagar (con propina)</p>
                    <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                      {formatPrice(ownTotal, room.currency)}
                    </p>
                    <p className="mt-1 text-xs text-emerald-100/90">
                      Tu parte {formatPrice(ownSubtotal, room.currency)} + {tipPercent}% de propina
                    </p>
                  </div>
                </section>

                <section className="mt-5 rounded-3xl border border-stone-200/80 bg-white p-5 shadow-[0_18px_60px_-42px_rgba(28,25,23,0.3)] sm:p-7">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold tracking-tight text-stone-950">Propina</h2>
                    {savingTip && <LoaderCircle className="size-4 animate-spin text-stone-400" aria-label="Guardando propina" />}
                  </div>
                  <p className="mt-1 text-sm text-stone-500">Se reparte según lo que paga cada quien.</p>
                  <div className="mt-4 grid grid-cols-4 gap-2">
                    {TIP_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={savingTip}
                        onClick={() => updateTip(preset)}
                        aria-pressed={selectedPreset === preset}
                        className={`min-h-12 rounded-xl border px-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-60 ${selectedPreset === preset ? 'border-emerald-700 bg-emerald-50 text-emerald-900' : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400'}`}
                      >
                        {preset}%
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={savingTip}
                      onClick={() => {
                        setCustomTip(TIP_PRESETS.includes(tipPercent) ? '' : String(tipPercent))
                        setShowCustomTip((visible) => !visible)
                      }}
                      aria-pressed={selectedPreset === 'custom' || showCustomTip}
                      className={`min-h-12 rounded-xl border px-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-60 ${(selectedPreset === 'custom' || showCustomTip) ? 'border-emerald-700 bg-emerald-50 text-emerald-900' : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400'}`}
                    >
                      Otro
                    </button>
                  </div>
                  {showCustomTip && (
                    <form onSubmit={applyCustomTip} className="mt-3 flex gap-2">
                      <label className="sr-only" htmlFor="custom-tip">Porcentaje personalizado</label>
                      <div className="flex min-h-12 flex-1 items-center rounded-xl border border-stone-300 px-3 focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/15">
                        <input
                          id="custom-tip"
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max="100"
                          step="1"
                          required
                          value={customTip}
                          onChange={(event) => setCustomTip(event.target.value)}
                          placeholder="Porcentaje"
                          className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-stone-400"
                        />
                        <span className="text-sm text-stone-500">%</span>
                      </div>
                      <button
                        type="submit"
                        disabled={savingTip || customTip === ''}
                        className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-stone-900 px-4 text-sm font-semibold text-white disabled:opacity-60"
                      >
                        <Check className="size-4" aria-hidden="true" />
                        Aplicar
                      </button>
                    </form>
                  )}
                  {tipError && <p className="mt-3 text-sm text-rose-700" role="alert">{tipError}</p>}
                </section>

                <section className="mt-5 rounded-3xl border border-stone-200/80 bg-white p-5 shadow-[0_18px_60px_-42px_rgba(28,25,23,0.3)] sm:p-7">
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight text-stone-950">Lo que pidieron</h2>
                      <p className="mt-1 text-sm text-stone-500">
                        {items.length === 1 ? '1 plato en la cuenta' : `${items.length} platos en la cuenta`}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-600">
                      <UsersRound className="size-3.5" aria-hidden="true" />
                      {participantTotals.length}
                    </span>
                  </div>

                  {items.length === 0 ? (
                    <div className="mt-5 rounded-2xl border border-dashed border-stone-300 px-4 py-7 text-center">
                      <p className="text-sm font-medium text-stone-700">Todavía no hay platos</p>
                      <p className="mt-1 text-sm text-stone-500">Agrega el primero para empezar la cuenta.</p>
                    </div>
                  ) : (
                    <ul className="mt-4 space-y-3">
                      {items.map((item) => {
                        const itemClaims = claimsByItem.get(item.id) || []
                        const itemShare = itemClaims.length
                          ? Number(item.price) / itemClaims.length
                          : Number(item.price)
                        const isClaimed = itemClaims.some(
                          (claim) => claim.participant_name === participantName,
                        )

                        return (
                          <li
                            key={item.id}
                            className={`overflow-hidden rounded-2xl border transition ${isClaimed ? 'border-emerald-300 bg-emerald-50/70' : 'border-stone-200 bg-white'}`}
                          >
                            {editingItemId === item.id ? (
                              <form onSubmit={(event) => saveItemEdit(event, item)} className="space-y-3 bg-stone-50 p-4">
                                <label className="sr-only" htmlFor={`edit-name-${item.id}`}>Nombre del plato</label>
                                <input
                                  id={`edit-name-${item.id}`}
                                  required
                                  maxLength={120}
                                  value={editingItemName}
                                  onChange={(event) => setEditingItemName(event.target.value)}
                                  className="min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
                                />
                                <div className="flex gap-2">
                                  <label className="sr-only" htmlFor={`edit-price-${item.id}`}>Precio</label>
                                  <div className="flex min-h-11 min-w-0 flex-1 items-center rounded-xl border border-stone-300 bg-white px-3 focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/15">
                                    <span className="text-sm text-stone-500">{room.currency || '$'}</span>
                                    <input
                                      id={`edit-price-${item.id}`}
                                      type="number"
                                      inputMode="decimal"
                                      min="0"
                                      step="0.01"
                                      required
                                      value={editingItemPrice}
                                      onChange={(event) => setEditingItemPrice(event.target.value)}
                                      className="h-10 min-w-0 flex-1 bg-transparent px-2 text-sm outline-none"
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={cancelEditingItem}
                                    disabled={itemActionId !== ''}
                                    aria-label="Cancelar edición"
                                    className="grid size-11 shrink-0 place-items-center rounded-xl border border-stone-300 bg-white text-stone-600 hover:bg-stone-100 disabled:opacity-60"
                                  >
                                    <X className="size-4" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={itemActionId !== '' || !editingItemName.trim() || editingItemPrice === ''}
                                    aria-label="Guardar cambios"
                                    className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60"
                                  >
                                    {itemActionId === item.id ? (
                                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                                    ) : (
                                      <Check className="size-4" aria-hidden="true" />
                                    )}
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <>
                                <div className="flex items-start gap-1 p-2">
                                  <button
                                    type="button"
                                    onClick={() => toggleClaim(item)}
                                    disabled={busyItemId !== '' || itemActionId !== ''}
                                    aria-pressed={isClaimed}
                                    className="min-h-16 min-w-0 flex-1 rounded-xl p-2 text-left transition hover:bg-black/[0.025] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-70"
                                  >
                                    <span className="flex items-start justify-between gap-4">
                                      <span className="min-w-0">
                                        <span className="block break-words text-sm font-semibold text-stone-900">
                                          {item.name}
                                        </span>
                                        <span className="mt-1 block text-xs text-stone-500">
                                          {itemClaims.length
                                            ? `${itemClaims.length} ${itemClaims.length === 1 ? 'persona comparte' : 'personas comparten'} · ${formatPrice(itemShare, room.currency)} por persona`
                                            : 'Sin asignar · toca para reclamar'}
                                        </span>
                                      </span>
                                      <span className="shrink-0 text-sm font-semibold tabular-nums text-stone-950">
                                        {formatPrice(item.price, room.currency)}
                                      </span>
                                    </span>
                                  </button>
                                  <div className="flex shrink-0 items-center gap-0.5 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => startEditingItem(item)}
                                      disabled={itemActionId !== ''}
                                      aria-label={`Editar ${item.name}`}
                                      className="grid size-10 place-items-center rounded-xl text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-50"
                                    >
                                      <Pencil className="size-4" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deleteItem(item)}
                                      disabled={itemActionId !== ''}
                                      aria-label={`Eliminar ${item.name}`}
                                      className="grid size-10 place-items-center rounded-xl text-stone-500 transition hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:opacity-50"
                                    >
                                      {itemActionId === item.id ? (
                                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                                      ) : (
                                        <Trash2 className="size-4" aria-hidden="true" />
                                      )}
                                    </button>
                                  </div>
                                </div>
                                {itemClaims.length > 0 && (
                                  <div className="flex flex-wrap gap-2 px-3 pb-3">
                                    {itemClaims.map((claim) => (
                                      <span
                                        key={claim.id}
                                        className={`inline-flex min-h-8 items-center rounded-full px-3 py-1 text-xs font-medium ${claim.participant_name === participantName ? 'bg-emerald-700 text-white' : 'bg-stone-100 text-stone-700'}`}
                                      >
                                        {claim.participant_name} · {formatPrice(itemShare, room.currency)}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  {itemActionError && <p className="mt-3 text-sm text-rose-700" role="alert">{itemActionError}</p>}
                  {claimError && <p className="mt-3 text-sm text-rose-700" role="alert">{claimError}</p>}
                  <p className="mt-4 text-xs leading-5 text-stone-500">
                    Toca un plato para agregarlo o quitarlo de tu parte.
                  </p>
                  {liveError && <p className="mt-2 text-xs leading-5 text-amber-800" role="status">{liveError}</p>}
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

                <section className="mb-8 mt-5 rounded-3xl border border-stone-200/80 bg-white p-5 shadow-[0_18px_60px_-42px_rgba(28,25,23,0.3)] sm:p-7">
                  <div className="mb-4 flex items-center gap-2">
                    <UsersRound className="size-5 text-emerald-800" aria-hidden="true" />
                    <h2 className="text-lg font-semibold tracking-tight text-stone-950">Total por persona</h2>
                  </div>
                  {participantTotals.length === 0 ? (
                    <p className="rounded-2xl bg-stone-50 px-4 py-5 text-center text-sm text-stone-500">
                      Los totales aparecerán cuando alguien reclame un plato.
                    </p>
                  ) : (
                    <ul className="divide-y divide-stone-100">
                      {participantTotals.map((person) => (
                        <li key={person.name} className="flex items-center justify-between gap-4 py-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-stone-900">
                              {person.name}{person.name === participantName ? ' (tú)' : ''}
                            </p>
                            <p className="mt-0.5 text-xs text-stone-500">
                              {formatPrice(person.subtotal, room.currency)} + {formatPrice(person.tip, room.currency)} propina
                            </p>
                          </div>
                          <p className="shrink-0 text-sm font-semibold tabular-nums text-stone-950">
                            {formatPrice(person.total, room.currency)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </div>
    </main>
  )
}
