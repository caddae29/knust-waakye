import waakyeImg from '@/assets/food/waakye.jpg'
import gariImg from '@/assets/food/gari.jpg'
import saladImg from '@/assets/food/salad.jpg'
import spaghettiImg from '@/assets/food/spaghetti.jpg'
import beefImg from '@/assets/food/beef.jpg'
import weleImg from '@/assets/food/wele.jpg'
import eggImg from '@/assets/food/egg.jpg'
import sausageImg from '@/assets/food/sausage.jpg'
import shitoImg from '@/assets/food/shito.jpg'

export type ItemId = 'waakye' | 'gari' | 'salad' | 'spaghetti' | 'beef' | 'wele' | 'egg' | 'sausage' | 'shito'
export type GoingId = 'gari' | 'salad' | 'spaghetti' | 'beef' | 'wele'
export type PayState = 'paid' | 'pending' | 'unpaid'
export type PayMethod = 'momo' | 'collect'
export type Status = 'new' | 'cooking' | 'ready' | 'collected' | 'noshow'
export type Network = 'mtn' | 'telecel' | 'airteltigo'
export type Shito = 'hot' | 'mild' | 'unset' | null
export type SausageSize = 'small' | 'big'
export type Fulfil = 'pickup' | 'delivery'

export const ITEM_IDS: ItemId[] = ['waakye', 'gari', 'salad', 'spaghetti', 'beef', 'wele', 'egg', 'sausage', 'shito']
export const GOING: GoingId[] = ['gari', 'salad', 'spaghetti', 'beef', 'wele']
export const TIME_SLOTS = [660, 690, 720, 750, 780]
/** Common drop-off spots near the stall, offered as one-tap chips. */
export const PLACES = ['Unity Hall', 'Katanga', 'Africa Hall', 'Brunei', 'Ayeduase', 'Commercial Area']

/** The pictures and names that ship with the app, used until (or unless) Auntie sets her own. */
export const BUILT_IN_ITEMS: Record<ItemId, { name: string; img: string }> = {
  waakye: { name: 'Waakye', img: waakyeImg },
  gari: { name: 'Gari', img: gariImg },
  salad: { name: 'Salad', img: saladImg },
  spaghetti: { name: 'Spaghetti', img: spaghettiImg },
  beef: { name: 'Beef', img: beefImg },
  wele: { name: 'Wele', img: weleImg },
  egg: { name: 'Egg', img: eggImg },
  sausage: { name: 'Sausage', img: sausageImg },
  shito: { name: 'Shito', img: shitoImg },
}

/**
 * What every screen shows for an item: Auntie's name and photo from the database, else the built-in ones.
 * Updated in place by setItemInfo when the menu loads or changes; the store then redraws the screens.
 */
export const ITEMS: Record<ItemId, { name: string; img: string; photo: string | null }> = Object.fromEntries(
  ITEM_IDS.map((id) => [id, { ...BUILT_IN_ITEMS[id], photo: null }]),
) as Record<ItemId, { name: string; img: string; photo: string | null }>

export function setItemInfo(id: ItemId, name: string | null, photo: string | null) {
  ITEMS[id] = { name: name?.trim() || BUILT_IN_ITEMS[id].name, img: photo || BUILT_IN_ITEMS[id].img, photo: photo || null }
}

/** Ordering step for items sold "going" (by the cedi). */
export const STEP: Record<'waakye' | GoingId, number> = { waakye: 5, gari: 1, salad: 1, spaghetti: 1, beef: 5, wele: 5 }

/** Auntie's own price list. These are only the starting values; she changes them on the Items screen. */
export interface Prices {
  waakye: number
  gari: number
  salad: number
  spaghetti: number
  beef: number
  wele: number
  egg: number
  sausageSmall: number
  sausageBig: number
  delivery: number
}
export const START_PRICES: Prices = { waakye: 10, gari: 1, salad: 1, spaghetti: 1, beef: 5, wele: 5, egg: 3, sausageSmall: 3, sausageBig: 8, delivery: 5 }

export interface VoiceFlags {
  heard: ItemId[]
  refused: ItemId[]
  unclear: ItemId[]
  finished: ItemId[]
}

/** One pack of waakye. Going amounts are in cedis; egg and sausage prices are frozen when the order is made. */
export interface Pack {
  waakye: number
  going: Partial<Record<GoingId, number>>
  eggs: number
  sausage: { size: SausageSize; qty: number } | null
  shito: Shito
  eggPrice: number
  sausagePrice: { small: number; big: number }
  voice?: VoiceFlags
}

export interface Order {
  id: string
  code: string
  customerId: string
  packs: Pack[]
  heard: Pack[] | null
  pickup: number
  fulfil: Fulfil
  address?: string
  deliveryFee: number
  audioUrl?: string
  payState: PayState
  method: PayMethod
  payChosen: boolean
  deposit: number
  depositPaid?: boolean
  depositNetwork?: Network
  status: Status
  createdAt: number
  pendingSince: number | null
  voiceSecs: number
  transcript: string
  readyAt: number | null
  network?: Network
  momoRef?: string
  paidAt?: number
  changes?: string[]
  asked?: ItemId[]
}

export interface Customer {
  id: string
  name: string
  phone: string
  momoCount: number
  override: 'unlock' | 'lock' | null
  dots: number
  daysSince: number
  usual: Pack[] | null
  address?: string
}

export interface Message {
  id: number
  customerId: string
  kind: 'confirm' | 'late' | 'ready' | 'remind' | 'full' | 'regular' | 'finished' | 'receipt'
  text: string
  at: number
}

export const newPack = (p: Prices): Pack => ({
  waakye: p.waakye,
  going: {},
  eggs: 0,
  sausage: null,
  shito: null,
  eggPrice: p.egg,
  sausagePrice: { small: p.sausageSmall, big: p.sausageBig },
})

/** Re-freeze fixed prices to today's list (used when a saved usual is re-ordered). */
export const repricePack = (pk: Pack, p: Prices): Pack => ({
  ...pk,
  waakye: Math.max(pk.waakye, p.waakye),
  going: Object.fromEntries(Object.entries(pk.going).map(([k, v]) => [k, Math.max(v ?? 0, p[k as GoingId])])),
  eggPrice: p.egg,
  sausagePrice: { small: p.sausageSmall, big: p.sausageBig },
  voice: undefined,
})

export const packHas = (pk: Pack, id: ItemId) => {
  if (id === 'waakye') return pk.waakye > 0
  if (id === 'egg') return pk.eggs > 0
  if (id === 'sausage') return !!pk.sausage && pk.sausage.qty > 0
  if (id === 'shito') return pk.shito !== null
  return (pk.going[id] ?? 0) > 0
}

export interface Line {
  id: ItemId
  name: string
  amount: number
  free?: boolean
  /** Short tag for Auntie's chips, e.g. "x2", "big", "hot". */
  tag?: string
}

export const packLines = (pk: Pack): Line[] => {
  const lines: Line[] = [{ id: 'waakye', name: 'Waakye pack', amount: pk.waakye }]
  for (const g of GOING) {
    const v = pk.going[g] ?? 0
    if (v > 0) lines.push({ id: g, name: ITEMS[g].name, amount: v })
  }
  if (pk.sausage && pk.sausage.qty > 0) {
    const { size, qty } = pk.sausage
    lines.push({ id: 'sausage', name: `Sausage (${size})${qty > 1 ? ` x${qty}` : ''}`, amount: qty * pk.sausagePrice[size], tag: `${size}${qty > 1 ? ` x${qty}` : ''}` })
  }
  if (pk.eggs > 0) lines.push({ id: 'egg', name: pk.eggs > 1 ? `Egg x${pk.eggs}` : 'Egg', amount: pk.eggs * pk.eggPrice, tag: `x${pk.eggs}` })
  if (pk.shito === 'hot' || pk.shito === 'mild') lines.push({ id: 'shito', name: `Shito (${pk.shito})`, amount: 0, free: true, tag: pk.shito })
  return lines
}

export interface PriceProblem {
  pack: number
  id: ItemId
  said: number
  min: number
}

/** Amounts a customer asked for that fall below Auntie's minimum price. */
export const belowMinimum = (packs: Pack[], p: Prices): PriceProblem[] =>
  packs.flatMap((pk, i) => {
    const out: PriceProblem[] = []
    if (pk.waakye < p.waakye) out.push({ pack: i, id: 'waakye', said: pk.waakye, min: p.waakye })
    for (const g of GOING) {
      const v = pk.going[g] ?? 0
      if (v > 0 && v < p[g]) out.push({ pack: i, id: g, said: v, min: p[g] })
    }
    return out
  })

export const packTotal = (pk: Pack) => packLines(pk).reduce((s, l) => s + l.amount, 0)
export const orderTotal = (o: { packs: Pack[]; deliveryFee?: number }) => o.packs.reduce((s, p) => s + packTotal(p), 0) + (o.deliveryFee ?? 0)
export const orderPacks = (o: { packs: Pack[] }) => o.packs.length
export const orderHas = (o: { packs: Pack[] }, id: ItemId) => o.packs.some((p) => packHas(p, id))
export const balanceDue = (o: Order) => orderTotal(o) - (o.depositPaid ? o.deposit : 0)
/** Food only: the total without the delivery fee. */
export const foodTotal = (o: { packs: Pack[] }) => o.packs.reduce((s, p) => s + packTotal(p), 0)

/** Shop-wide rules, loaded from the shop_settings table (amounts in cedis). */
export interface ShopSettings {
  unlockAfter: number
  depositSmall: number
  depositLarge: number
  depositThreshold: number
}
export const START_SETTINGS: ShopSettings = { unlockAfter: 5, depositSmall: 8, depositLarge: 20, depositThreshold: 20 }

/** Deposit for a pay-when-you-collect order: the small one up to the threshold of food, the large one above it. */
export const depositFor = (food: number, s: ShopSettings) => (food <= s.depositThreshold ? s.depositSmall : s.depositLarge)

export const fmtTime = (m: number) => {
  const h = Math.floor(m / 60)
  const mm = m % 60
  return `${h > 12 ? h - 12 : h}:${String(mm).padStart(2, '0')}`
}
export const cedi = (n: number) => `GH¢${n}`
export const ced = (n: number) => `¢${n}`

export const mask = (phone: string) => `••• ${phone.replace(/\D/g, '').slice(-3)}`

const AVATAR = ['#B4441F', '#1F6B3A', '#6B3FA0', '#0F6E8C', '#A0522D', '#8A6D00', '#B03A6B', '#2F4F9E']
export const avatarColor = (phone: string) => {
  let h = 0
  for (const c of phone.replace(/\D/g, '')) h = (h * 31 + Number(c)) % 9973
  return AVATAR[h % AVATAR.length]
}
export const initial = (name: string) => (name.trim()[0] ?? '#').toUpperCase()
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'Customer'

export const initials = (name: string) => {
  const words = name.replace(/[^A-Za-z\s]/g, '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return 'GH'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase().padEnd(2, 'X')
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}

/** 8 chars: initials(2) + year(2) + random letter(1) + unique pickup code(3). */
export const makeOrderId = (name: string, activeCodes: string[]) => {
  const yy = String(new Date().getFullYear()).slice(2)
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  let code = ''
  do code = String(Math.floor(Math.random() * 1000)).padStart(3, '0')
  while (activeCodes.includes(code))
  const letter = letters[Math.floor(Math.random() * letters.length)]
  return { id: `${initials(name)}${yy}${letter}${code}`, code }
}

const spokenTime = (m: number) => {
  const h = Math.floor(m / 60)
  const mm = m % 60
  const hh = h > 12 ? h - 12 : h
  return mm === 0 ? `${hh} o'clock` : `${hh} ${mm}`
}

/** Clear, unhurried English readback: "Ama, two packs. Pack one: waakye 15 cedis, gari 2 cedis, no egg..." */
export const spokenOrder = (o: Order, c: Customer | undefined) => {
  const name = c?.name ? firstName(c.name) : 'Customer'
  const n = o.packs.length
  const parts = [`${name}. ${n} pack${n > 1 ? 's' : ''}.`]
  o.packs.forEach((pk, i) => {
    const bits = packLines(pk).map((l) =>
      l.id === 'shito' ? `${pk.shito} shito` : l.id === 'egg' ? `${pk.eggs} egg` : l.id === 'sausage' ? `${pk.sausage?.qty} ${pk.sausage?.size} sausage` : `${l.id === 'waakye' ? 'waakye' : l.name} ${l.amount} cedis`,
    )
    for (const r of pk.voice?.refused ?? []) bits.push(`no ${ITEMS[r].name}`)
    if (pk.shito === null) bits.push('no shito')
    parts.push(`${n > 1 ? `Pack ${i + 1}: ` : ''}${bits.join(', ')}.`)
  })
  parts.push(o.fulfil === 'delivery' ? `Delivery to ${o.address ?? 'customer'}, ${spokenTime(o.pickup)}.` : `Pickup ${spokenTime(o.pickup)}.`)
  return parts.join(' ')
}

// ---------- Demo clock and canned voice notes ----------

export const START_CLOCK = 630 // 10:30

const P = START_PRICES
const pk = (waakye: number, going: Partial<Record<GoingId, number>>, eggs = 0, sausage: Pack['sausage'] = null, shito: Shito = null, voice?: VoiceFlags): Pack => ({
  waakye, going, eggs, sausage, shito, eggPrice: P.egg, sausagePrice: { small: P.sausageSmall, big: P.sausageBig }, voice,
})
const v = (heard: ItemId[], refused: ItemId[] = [], unclear: ItemId[] = []): VoiceFlags => ({ heard, refused, unclear, finished: [] })

export interface VoiceScript {
  name?: string
  phone?: string
  transcript: string
  pickup: number
  packs: Pack[]
}

export const WALK_IN_NOTES: VoiceScript[] = [
  { name: 'Nana Yeboah', phone: '0245113872', pickup: 750, transcript: 'Auntie, waakye twenty cedis, beef ten, wele five, gari three, egg two. Shito hot. Twelve thirty.', packs: [pk(20, { beef: 10, wele: 5, gari: 3 }, 2, null, 'hot', v(['waakye', 'beef', 'wele', 'gari', 'egg', 'shito']))] },
  { name: 'Adwoa Sarpong', phone: '0501238846', pickup: 720, transcript: 'Me pɛ two packs. Ten cedis each. First one salad two, beef five. Second one gari, emm... wele? No shito. Twelve.', packs: [pk(10, { salad: 2, beef: 5 }, 0, null, null, v(['waakye', 'salad', 'beef'], ['shito'])), pk(10, { gari: 1 }, 0, null, null, v(['waakye', 'gari'], ['shito'], ['wele']))] },
  { name: 'Selorm Kpodo', phone: '0262904417', pickup: 690, transcript: 'Waakye fifteen, sausage small two, egg one, no salad please. Shito mild. Eleven thirty.', packs: [pk(15, {}, 1, { size: 'small', qty: 2 }, 'mild', v(['waakye', 'sausage', 'egg', 'shito'], ['salad']))] },
]

/** What the system "hears" when the signed-in customer records in the app (demo). */
export const APP_VOICE_SCRIPTS: VoiceScript[] = [
  { pickup: 720, transcript: 'Auntie, waakye five cedis, gari one cedi, egg one. Shito hot.', packs: [pk(5, { gari: 1 }, 1, null, 'hot', v(['waakye', 'gari', 'egg', 'shito']))] },
  { pickup: 720, transcript: 'Hello Auntie. Waakye fifteen cedis, gari two, beef five, egg one, shito hot. Twelve o’clock.', packs: [pk(15, { gari: 2, beef: 5 }, 1, null, 'hot', v(['waakye', 'gari', 'beef', 'egg', 'shito']))] },
  { pickup: 750, transcript: 'Auntie, packs mmienu. One ten cedis with wele five and spaghetti two. Second one ten cedis, egg, and... salad? Shito mild both. Twelve thirty.', packs: [pk(10, { wele: 5, spaghetti: 2 }, 0, null, 'mild', v(['waakye', 'wele', 'spaghetti', 'shito'])), pk(10, {}, 1, null, 'mild', v(['waakye', 'egg', 'shito'], [], ['salad']))] },
]

/**
 * The start of today's selling day (ms): today at Auntie's start time, or yesterday's if that is
 * still ahead. Items finished before this count as back on. Ghana is on UTC all year.
 */
export function dayStart(resetAt: number, now = Date.now()) {
  const d = new Date(now)
  const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + resetAt * 60_000
  return t > now ? t - 86_400_000 : t
}
