/**
 * Everything that talks to Supabase about orders: reading today's order list,
 * placing orders, and changing status. Converts between the app's shapes
 * (cedis, minutes of the day, ItemId) and the database (pesewas, timestamps, uuids).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { ITEMS, ITEM_IDS, START_PRICES, dayStart, setItemInfo, type Customer, type Fulfil, type ItemId, type Network, type Order, type Pack, type PayMethod, type PayState, type Prices, type SausageSize, type ShopSettings, type Status } from './data'
import { auntieDb, customerDb } from './supabase'

// ---------- Menu (items table) ----------

interface Menu {
  /** App item → database item id. */
  toDb: Map<ItemId, string>
  /** Database item id → app item. Items the app does not show (e.g. Chicken) are absent. */
  toApp: Map<string, ItemId>
  sausage: { small: number; big: number }
  /** Auntie's prices from the database (cedis). */
  prices: Partial<Prices>
  /** When each item was marked finished (ms), or null. Absent until 004 is run. */
  finishedAt?: Record<ItemId, number | null>
}

let menuPromise: Promise<Menu> | null = null

/** "Waakye pack" → waakye, "Gari" → gari, ... */
const appItemFor = (name: string): ItemId | undefined => {
  const first = name.trim().toLowerCase().split(/\s+/)[0] as ItemId
  return ITEM_IDS.includes(first) ? first : undefined
}

interface DbItem {
  id: string
  name: string
  photo_url: string | null
  app_key?: string | null
  min_pesewas?: number | null
  unit_pesewas?: number | null
  is_finished?: boolean
  finished_at?: string | null
}

/** Reads the items with as many columns as this database has (003 adds app_key, 004 adds finished_at). */
async function readItems(): Promise<{ rows: DbItem[]; hasFinishedAt: boolean }> {
  const tries: [string, boolean][] = [
    ['id, name, photo_url, app_key, min_pesewas, unit_pesewas, is_finished, finished_at', true],
    ['id, name, photo_url, app_key, min_pesewas, unit_pesewas, is_finished', false],
    ['id, name, photo_url, min_pesewas, unit_pesewas, is_finished', false],
  ]
  for (const [columns, hasFinishedAt] of tries) {
    const r = await customerDb.from('items').select(columns)
    if (!r.error) return { rows: r.data as unknown as DbItem[], hasFinishedAt }
    if (r.error.code !== '42703') throw r.error
  }
  throw new Error('The items table is missing columns. Run the SQL files in supabase/sql/.')
}

const appItemOf = (row: DbItem): ItemId | undefined =>
  row.app_key && ITEM_IDS.includes(row.app_key as ItemId) ? (row.app_key as ItemId) : appItemFor(row.name)

/** Only real web addresses count as photos (an old placeholder text is ignored). */
const photoOf = (url: string | null) => (url && /^https?:\/\//.test(url) ? url : null)

/** Which price on Auntie's Items screen each item's database column holds. */
const PRICE_KEY: Partial<Record<ItemId, { key: keyof Prices; column: 'min_pesewas' | 'unit_pesewas' }>> = {
  waakye: { key: 'waakye', column: 'min_pesewas' },
  gari: { key: 'gari', column: 'min_pesewas' },
  salad: { key: 'salad', column: 'min_pesewas' },
  spaghetti: { key: 'spaghetti', column: 'min_pesewas' },
  beef: { key: 'beef', column: 'min_pesewas' },
  wele: { key: 'wele', column: 'min_pesewas' },
  egg: { key: 'egg', column: 'unit_pesewas' },
}

export function loadMenu(): Promise<Menu> {
  menuPromise ??= (async () => {
    const [items, sizes] = await Promise.all([
      readItems(),
      customerDb.from('item_sizes').select('item_id, label, price_pesewas'),
    ])
    if (sizes.error) throw sizes.error
    const toDb = new Map<ItemId, string>()
    const toApp = new Map<string, ItemId>()
    const prices: Partial<Prices> = {}
    const finishedAt = Object.fromEntries(ITEM_IDS.map((i) => [i, null])) as Record<ItemId, number | null>
    for (const row of items.rows) {
      const id = appItemOf(row)
      if (!id) continue
      toDb.set(id, row.id)
      toApp.set(row.id, id)
      setItemInfo(id, row.name, photoOf(row.photo_url))
      const pk = PRICE_KEY[id]
      const pesewas = pk ? row[pk.column] : null
      if (pk && typeof pesewas === 'number' && pesewas > 0) prices[pk.key] = pesewas / 100
      if (row.is_finished && row.finished_at) finishedAt[id] = Date.parse(row.finished_at)
    }
    const sausage = { small: START_PRICES.sausageSmall, big: START_PRICES.sausageBig }
    for (const sz of sizes.data as { item_id: string; label: string; price_pesewas: number }[]) {
      if (toApp.get(sz.item_id) === 'sausage' && (sz.label === 'small' || sz.label === 'big')) sausage[sz.label] = sz.price_pesewas / 100
    }
    prices.sausageSmall = sausage.small
    prices.sausageBig = sausage.big
    return { toDb, toApp, sausage, prices, finishedAt: items.hasFinishedAt ? finishedAt : undefined }
  })().catch((e) => { menuPromise = null; throw e })
  return menuPromise
}

// ---------- Value mapping ----------

const STATUS_TO_DB: Record<Status, string> = { new: 'new', cooking: 'cooking', ready: 'ready', collected: 'collected', noshow: 'no_show' }
const STATUSES: Status[] = ['new', 'cooking', 'ready', 'collected', 'noshow']
/** Unknown values (e.g. a status added in the database later) become null and the order is skipped, not crashed on. */
const statusFromDb = (s: string | null): Status | null => {
  const v = s === 'no_show' ? 'noshow' : s === 'waiting' ? 'ready' : s
  return STATUSES.includes(v as Status) ? (v as Status) : null
}
const PAY_STATES: PayState[] = ['paid', 'pending', 'unpaid']
const payStateFromDb = (v: string | null): PayState => (PAY_STATES.includes(v as PayState) ? (v as PayState) : 'unpaid')
const cedisOf = (pesewas: number | null | undefined) => (typeof pesewas === 'number' && Number.isFinite(pesewas) ? pesewas / 100 : 0)
const payModeToDb = (m: PayMethod) => (m === 'momo' ? 'now' : 'on_collection')
const payModeFromDb = (m: string | null): PayMethod => (m === 'now' ? 'momo' : 'collect')
const NETWORKS: Network[] = ['mtn', 'telecel', 'airteltigo']
const networkFromDb = (n: string | null) => (NETWORKS.includes(n as Network) ? (n as Network) : undefined)
const overrideFromDb = (v: boolean | null): Customer['override'] => (v === true ? 'unlock' : v === false ? 'lock' : null)
export const overrideToDb = (v: Customer['override']) => (v === 'unlock' ? true : v === 'lock' ? false : null)

/** Ghana is on UTC all year, so a pickup time in minutes maps straight onto today's UTC date. */
export const today = () => new Date().toISOString().slice(0, 10)
const pickupAt = (mins: number) => `${today()}T${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}:00Z`
const minutesOf = (ts: string | null) => {
  if (!ts) return null
  const d = new Date(ts)
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}

// ---------- Rows ----------

interface DbCustomer {
  id: string
  name: string | null
  phone: string | null
  completed_payments: number | null
  no_show_count: number | null
  pay_later_override: boolean | null
}

interface DbLine {
  item_id: string
  size_label: string | null
  quantity: number
  amount_pesewas: number
  price_at_order: number
  is_refused: boolean
  is_uncertain: boolean
  from_voice: boolean
}

interface DbPayment {
  amount_pesewas: number
  is_deposit: boolean
  status: string
  network: string | null
  reference: string | null
}

interface DbOrder {
  order_code: string
  pickup_code: string
  customer_id: string
  status: string
  pay_mode: string | null
  payment_status: string | null
  fulfil: string | null
  delivery_address: string | null
  delivery_fee_pesewas: number
  deposit_pesewas: number
  payments: DbPayment[]
  voice_note_url: string | null
  pickup_at: string | null
  created_at: string
  ready_at: string | null
  customers: DbCustomer | null
  packs: { pack_number: number; order_items: DbLine[] }[]
}

const CUSTOMER_COLUMNS = 'id, name, phone, completed_payments, no_show_count, pay_later_override'
const ORDER_SELECT = `order_code, pickup_code, customer_id, status, pay_mode, payment_status, voice_note_url, pickup_at, created_at, ready_at,
  fulfil, delivery_address, delivery_fee_pesewas, deposit_pesewas,
  payments (amount_pesewas, is_deposit, status, network, reference),
  customers (${CUSTOMER_COLUMNS}),
  packs (pack_number, order_items (item_id, size_label, quantity, amount_pesewas, price_at_order, is_refused, is_uncertain, from_voice))`

export const customerFromDb = (c: DbCustomer): Customer => ({
  id: c.id,
  name: c.name ?? '',
  phone: c.phone ?? '',
  momoCount: c.completed_payments ?? 0,
  override: overrideFromDb(c.pay_later_override),
  dots: c.no_show_count ?? 0,
  daysSince: 0,
  usual: null,
})

function packFromDb(lines: DbLine[], menu: Menu): Pack {
  const pack: Pack = { waakye: 0, going: {}, eggs: 0, sausage: null, shito: null, eggPrice: START_PRICES.egg, sausagePrice: menu.sausage }
  const heard: ItemId[] = []
  const refused: ItemId[] = []
  const unclear: ItemId[] = []
  let fromVoice = false
  for (const l of lines ?? []) {
    const id = menu.toApp.get(l.item_id)
    if (!id) continue
    if (l.from_voice) fromVoice = true
    if (l.is_refused) { refused.push(id); continue }
    if (l.is_uncertain) unclear.push(id)
    if (l.quantity === 0) continue // a voice-note remark, not in the pack
    if (l.from_voice) heard.push(id)
    if (id === 'waakye') pack.waakye = cedisOf(l.amount_pesewas)
    else if (id === 'egg') { pack.eggs = l.quantity ?? 0; pack.eggPrice = cedisOf(l.price_at_order) || START_PRICES.egg }
    else if (id === 'sausage') pack.sausage = { size: (l.size_label === 'big' ? 'big' : 'small') as SausageSize, qty: l.quantity }
    else if (id === 'shito') pack.shito = l.size_label === 'hot' || l.size_label === 'mild' ? l.size_label : 'unset'
    else pack.going[id] = cedisOf(l.amount_pesewas)
  }
  if (fromVoice) pack.voice = { heard, refused, unclear, finished: [] }
  return pack
}

function orderFromDb(o: DbOrder, menu: Menu): Order | null {
  const status = statusFromDb(o.status)
  if (!status || !o.order_code || !o.customer_id) return null
  const packs = [...(o.packs ?? [])].sort((a, b) => a.pack_number - b.pack_number).map((p) => packFromDb(p.order_items, menu))
  const fromVoice = packs.some((p) => p.voice)
  const payments = o.payments ?? []
  const deposit = payments.find((p) => p.is_deposit && p.status === 'success')
  const paid = payments.find((p) => !p.is_deposit && p.status === 'success')
  return {
    id: o.order_code.trim(),
    code: (o.pickup_code ?? '').trim(),
    customerId: o.customer_id,
    packs,
    heard: fromVoice ? packs : null,
    pickup: minutesOf(o.pickup_at) ?? 720,
    fulfil: o.fulfil === 'delivery' ? 'delivery' : 'pickup',
    address: o.delivery_address ?? undefined,
    deliveryFee: cedisOf(o.delivery_fee_pesewas),
    audioUrl: o.voice_note_url ?? undefined,
    payState: payStateFromDb(o.payment_status),
    method: payModeFromDb(o.pay_mode),
    payChosen: o.pay_mode !== null,
    deposit: cedisOf(o.deposit_pesewas),
    depositPaid: !!deposit,
    depositNetwork: networkFromDb(deposit?.network ?? null),
    network: networkFromDb(paid?.network ?? null),
    momoRef: paid?.reference ?? undefined,
    status,
    createdAt: minutesOf(o.created_at) ?? 0,
    pendingSince: null,
    voiceSecs: 0,
    transcript: '',
    readyAt: minutesOf(o.ready_at),
  }
}

function packToDb(p: Pack, menu: Menu) {
  const fromVoice = !!p.voice
  const unclear = new Set(p.voice?.unclear ?? [])
  const inPack = new Set<ItemId>()
  const itemId = (id: ItemId) => {
    const dbId = menu.toDb.get(id)
    if (!dbId) throw new Error(`"${id}" is not on the menu in Supabase`)
    return dbId
  }
  const line = (id: ItemId, extra: Record<string, unknown>) => {
    inPack.add(id)
    return { item_id: itemId(id), from_voice: fromVoice, is_uncertain: unclear.has(id), is_refused: false, quantity: 1, ...extra }
  }
  const lines = [line('waakye', { amount_pesewas: Math.round(p.waakye * 100) })]
  for (const [g, amount] of Object.entries(p.going)) if (amount) lines.push(line(g as ItemId, { amount_pesewas: Math.round(amount * 100) }))
  if (p.eggs > 0) lines.push(line('egg', { quantity: p.eggs }))
  if (p.sausage && p.sausage.qty > 0) lines.push(line('sausage', { size_label: p.sausage.size, quantity: p.sausage.qty }))
  if (p.shito) lines.push(line('shito', { size_label: p.shito === 'unset' ? null : p.shito }))
  // What the voice note said but is not in the pack: refused items, and unsure items left out.
  for (const r of p.voice?.refused ?? []) lines.push({ item_id: itemId(r), from_voice: true, is_uncertain: false, is_refused: true, quantity: 0 })
  for (const u of unclear) if (!inPack.has(u)) lines.push({ item_id: itemId(u), from_voice: true, is_uncertain: true, is_refused: false, quantity: 0 })
  return { items: lines }
}

// ---------- Reads ----------

/** Today's orders this client may see: all of them for Auntie, only their own for a customer. */
export async function loadOrders(db: SupabaseClient) {
  const menu = await loadMenu()
  const { data, error } = await db.from('orders').select(ORDER_SELECT).eq('order_day', today()).order('created_at')
  if (error) throw error
  const rows = (data ?? []) as unknown as DbOrder[]
  const customers = new Map<string, Customer>()
  for (const r of rows) if (r.customers) customers.set(r.customers.id, customerFromDb(r.customers))
  const orders: Order[] = []
  for (const r of rows) {
    // One damaged row must not stop the whole list from loading.
    try {
      const o = orderFromDb(r, menu)
      if (o) orders.push(o)
      else console.warn('[orders] skipped an order with an unknown status or missing fields', r.order_code)
    } catch (e) {
      console.warn('[orders] skipped an order that could not be read', r.order_code, e)
    }
  }
  return { orders, customers: [...customers.values()] }
}

/** The signed-in customer's own row, or null if they have not saved their details yet. */
export async function loadOwnCustomer(userId: string) {
  const { data, error } = await customerDb.from('customers').select(CUSTOMER_COLUMNS).eq('id', userId).maybeSingle()
  if (error) throw error
  return data ? customerFromDb(data as DbCustomer) : null
}

export async function saveCustomer(name: string, phone: string) {
  const { data, error } = await customerDb.rpc('save_customer', { p_name: name, p_phone: phone })
  // 23505 = "already taken". The only thing this call can clash on is the number (the row's id is the
  // person's own), so tell them plainly instead of showing a database message.
  if (error?.code === '23505' && !/email/i.test(`${error.message} ${error.details ?? ''}`)) {
    throw Object.assign(new Error('This number has been used already.'), { code: 'phone_taken' })
  }
  if (error) throw error
  return customerFromDb(data as DbCustomer)
}

/** True when this Auntie login is marked as a seller in profiles. */
export async function isSeller(userId: string) {
  const { data, error } = await auntieDb.from('profiles').select('is_seller').eq('id', userId).maybeSingle()
  if (error) throw error
  return !!(data as { is_seller: boolean } | null)?.is_seller
}

// ---------- Writes ----------

/** A simulated MoMo deposit that succeeded. */
export interface DepositProof {
  network: Network
  reference: string
}

const depositToDb = (d: DepositProof | null | undefined) => (d ? { network: d.network, reference: d.reference } : null)

/**
 * `method` null means a voice order whose customer has not chosen how to pay yet.
 * Pay-when-you-collect orders must carry the deposit, or the database refuses them.
 */
export async function placeOrder(o: { id: string; code: string; packs: Pack[]; pickup: number; method: PayMethod | null; fulfil: Fulfil; address?: string; deposit?: DepositProof | null }) {
  const menu = await loadMenu()
  const { error } = await customerDb.rpc('place_order', {
    p_order_code: o.id,
    p_pickup_code: o.code,
    p_pickup_at: pickupAt(o.pickup),
    p_pay_mode: o.method ? payModeToDb(o.method) : null,
    // Recordings are only kept in the browser for now; there is no storage bucket yet.
    p_voice_note_url: null,
    p_packs: o.packs.map((p) => packToDb(p, menu)),
    p_fulfil: o.fulfil,
    p_delivery_address: o.fulfil === 'delivery' ? (o.address ?? null) : null,
    p_deposit: depositToDb(o.deposit),
  })
  if (error?.message.includes('SHOP_CLOSED')) throw new Error('Sorry, Auntie has stopped taking orders for now. Try again when she opens.')
  const finished = error?.message.match(/ITEM_FINISHED:(.+)/)
  if (finished) throw new Error(`Sorry, ${finished[1].trim().toLowerCase()} has finished. Remove it and try again.`)
  if (error) throw error
}

export async function setPayMode(orderCode: string, method: PayMethod, deposit?: DepositProof | null) {
  const { error } = await customerDb.rpc('set_pay_mode', { p_order_code: orderCode, p_pay_mode: payModeToDb(method), p_deposit: depositToDb(deposit) })
  if (error) throw error
}

/** Saves the simulated MoMo result for a pay-now order: 'pending' when the prompt goes out, then the outcome. */
export async function recordPayment(orderCode: string, status: 'pending' | 'success' | 'failed', network?: Network, reference?: string) {
  const { error } = await customerDb.rpc('record_payment', { p_order_code: orderCode, p_status: status, p_network: network ?? null, p_reference: reference ?? null })
  if (error) throw error
}

const SETTINGS_COLUMNS = 'delivery_fee_pesewas, unlock_after_orders, deposit_small_pesewas, deposit_large_pesewas, deposit_threshold_pesewas'

export async function loadSettings(): Promise<{ settings: ShopSettings; deliveryFee: number; resetAt?: number; takingOrders?: boolean; cooked?: number }> {
  // Newer columns arrive with later SQL files (004, 007); read without them before then.
  const tries = [`${SETTINGS_COLUMNS}, finished_reset_minutes, taking_orders, cooked_packs`, `${SETTINGS_COLUMNS}, finished_reset_minutes`, SETTINGS_COLUMNS]
  let res = await customerDb.from('shop_settings').select(tries[0]).maybeSingle()
  for (const cols of tries.slice(1)) if (res.error?.code === '42703') res = await customerDb.from('shop_settings').select(cols).maybeSingle()
  const { data, error } = res
  if (error) throw error
  if (!data) throw new Error('shop_settings is empty: run supabase/sql/002_delivery_deposit.sql')
  const r = data as unknown as { delivery_fee_pesewas: number; unlock_after_orders: number; deposit_small_pesewas: number; deposit_large_pesewas: number; deposit_threshold_pesewas: number; finished_reset_minutes?: number; taking_orders?: boolean; cooked_packs?: number }
  return {
    resetAt: r.finished_reset_minutes,
    takingOrders: r.taking_orders,
    cooked: r.cooked_packs,
    deliveryFee: r.delivery_fee_pesewas / 100,
    settings: { unlockAfter: r.unlock_after_orders, depositSmall: r.deposit_small_pesewas / 100, depositLarge: r.deposit_large_pesewas / 100, depositThreshold: r.deposit_threshold_pesewas / 100 },
  }
}

/** Auntie changes an order's status. `stamp` records when it happened (off for undo). */
export async function setOrderStatus(orderCode: string, status: Status, opts: { payState?: PayState; stamp?: boolean } = {}) {
  const patch: Record<string, unknown> = { status: STATUS_TO_DB[status] }
  if (opts.payState) patch.payment_status = opts.payState
  if (opts.stamp !== false) {
    const now = new Date().toISOString()
    if (status === 'cooking') patch.confirmed_at = now
    if (status === 'ready') patch.ready_at = now
    if (status === 'collected') patch.collected_at = now
  }
  const { error } = await auntieDb.from('orders').update(patch).eq('order_code', orderCode)
  if (error) throw error
}

/** Auntie updates a customer's no-show count and pay-later lock. */
export async function updateCustomer(id: string, patch: { no_show_count?: number; pay_later_override?: boolean | null; completed_payments?: number }) {
  const { error } = await auntieDb.from('customers').update(patch).eq('id', id)
  if (error) throw error
}

// ---------- Item photos and names (Auntie only) ----------

const PHOTO_BUCKET = 'item-photos'

/** Loads the menu again (after Auntie or another phone changed an item). */
export function reloadMenu() {
  menuPromise = null
  return loadMenu()
}

/** The storage path inside our bucket for a photo URL, or null for any other picture. */
const photoPath = (url: string | null) => {
  const marker = `/storage/v1/object/public/${PHOTO_BUCKET}/`
  const at = url?.indexOf(marker) ?? -1
  return url && at >= 0 ? decodeURIComponent(url.slice(at + marker.length).split('?')[0]) : null
}

/** Updates one item row; row-level security silently skips the row for anyone who is not Auntie. */
async function updateItem(id: ItemId, patch: { name?: string; photo_url?: string | null; min_pesewas?: number; unit_pesewas?: number; is_finished?: boolean }) {
  const menu = await loadMenu()
  const dbId = menu.toDb.get(id)
  if (!dbId) throw new Error('This item is not in the database menu.')
  const { data, error } = await auntieDb.from('items').update(patch).eq('id', dbId).select('id')
  if (error) throw error
  if (!data?.length) throw new Error("Only Auntie's account can change items. Sign in again on Auntie's phone.")
}

/** Uploads a new photo for an item, points the item at it, then deletes the photo it replaced. */
export async function uploadItemPhoto(id: ItemId, photo: Blob) {
  const old = photoPath(ITEMS[id].photo)
  const path = `${id}/${Date.now()}.jpg`
  const up = await auntieDb.storage.from(PHOTO_BUCKET).upload(path, photo, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false })
  if (up.error) throw up.error
  const url = auntieDb.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl
  try {
    await updateItem(id, { photo_url: url })
  } catch (e) {
    await auntieDb.storage.from(PHOTO_BUCKET).remove([path])
    throw e
  }
  setItemInfo(id, ITEMS[id].name, url)
  if (old) await auntieDb.storage.from(PHOTO_BUCKET).remove([old])
}

/** Removes an item's photo; the built-in picture shows again. */
export async function removeItemPhoto(id: ItemId) {
  const old = photoPath(ITEMS[id].photo)
  await updateItem(id, { photo_url: null })
  setItemInfo(id, ITEMS[id].name, null)
  if (old) await auntieDb.storage.from(PHOTO_BUCKET).remove([old])
}

export async function renameItem(id: ItemId, name: string) {
  const clean = name.trim()
  if (!clean) throw new Error('Type a name first.')
  await updateItem(id, { name: clean })
  setItemInfo(id, clean, ITEMS[id].photo)
}

// ---------- Prices, finished list and start time (Auntie only) ----------

const pending = new Map<string, { timer: number; flying: boolean }>()

/** True while a change to this setting is waiting to be saved, so a reload does not undo her latest tap. */
export const isSaving = (key: string) => pending.has(key)

/**
 * Saves a setting a moment after Auntie's last change to it: five taps on + send one save.
 * A newer change to the same setting replaces one that has not been sent yet.
 */
export function saveSoon(key: string, write: () => Promise<void>, onError: (e: unknown) => void, wait = 600) {
  const old = pending.get(key)
  if (old && !old.flying) window.clearTimeout(old.timer)
  const entry = { timer: 0, flying: false }
  entry.timer = window.setTimeout(() => {
    entry.flying = true
    write()
      .catch(onError)
      .finally(() => { if (pending.get(key) === entry) pending.delete(key) })
  }, wait)
  pending.set(key, entry)
}

const pesewas = (cedis: number) => Math.round(cedis * 100)

async function updateSettings(patch: { delivery_fee_pesewas?: number; finished_reset_minutes?: number; taking_orders?: boolean; cooked_packs?: number }) {
  const { data, error } = await auntieDb.from('shop_settings').update(patch).eq('id', true).select('id')
  if (error) throw error
  if (!data?.length) throw new Error("Only Auntie's account can change settings. Sign in again on Auntie's phone.")
}

export async function savePrice(key: keyof Prices, cedis: number) {
  if (key === 'delivery') return updateSettings({ delivery_fee_pesewas: pesewas(cedis) })
  if (key === 'sausageSmall' || key === 'sausageBig') {
    const menu = await loadMenu()
    const dbId = menu.toDb.get('sausage')
    if (!dbId) throw new Error('Sausage is not in the database menu.')
    const { data, error } = await auntieDb.from('item_sizes').update({ price_pesewas: pesewas(cedis) }).eq('item_id', dbId).eq('label', key === 'sausageSmall' ? 'small' : 'big').select('id')
    if (error) throw error
    if (!data?.length) throw new Error("Only Auntie's account can change prices. Sign in again on Auntie's phone.")
    return
  }
  return updateItem(key, key === 'egg' ? { unit_pesewas: pesewas(cedis) } : { min_pesewas: pesewas(cedis) })
}

export const saveFinished = (id: ItemId, on: boolean) => updateItem(id, { is_finished: on })

export const saveResetAt = (minutes: number) => updateSettings({ finished_reset_minutes: minutes })
/**
 * The Open switch and Cooked today. Until supabase/sql/007_shop_open.sql is run their columns do not
 * exist: the switch then still works on Auntie's phone, just without being saved, and shows no error.
 */
const saveIfReady = (patch: { taking_orders?: boolean; cooked_packs?: number }) =>
  updateSettings(patch).catch((e: { code?: string }) => {
    if (e?.code === '42703' || e?.code === 'PGRST204') { console.warn('[settings] not saved: run supabase/sql/007_shop_open.sql', e); return }
    throw e
  })
export const saveTaking = (on: boolean) => saveIfReady({ taking_orders: on })
export const saveCooked = (packs: number) => saveIfReady({ cooked_packs: packs })

/** Auntie has seen the morning banner: clear the old finished flags so it does not show again. */
export async function acceptReopened(ids: ItemId[], resetAt: number) {
  const menu = await loadMenu()
  const dbIds = ids.map((i) => menu.toDb.get(i)).filter((x): x is string => !!x)
  if (!dbIds.length) return
  // Only rows still finished from before today's start; one she finished again this morning stays finished.
  const { error } = await auntieDb.from('items').update({ is_finished: false }).in('id', dbIds).lt('finished_at', new Date(dayStart(resetAt)).toISOString())
  if (error) throw error
}
