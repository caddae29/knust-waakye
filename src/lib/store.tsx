import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react'
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import {
  ITEMS,
  ITEM_IDS,
  START_CLOCK,
  START_PRICES,
  START_SETTINGS,
  WALK_IN_NOTES,
  balanceDue,
  cedi,
  dayStart,
  firstName,
  fmtTime,
  makeOrderId,
  orderTotal,
  packHas,
  packLines,
  type Customer,
  type Fulfil,
  type GoingId,
  type ItemId,
  type Message,
  type Network,
  type Order,
  type Pack,
  type PayMethod,
  type Prices,
  type ShopSettings,
  type VoiceScript,
} from './data'
import * as remote from './remote'
import { friendlyError } from './friendlyError'
import { DEMO, auntieDb, customerDb } from './supabase'

export interface State {
  now: number
  customers: Customer[]
  orders: Order[]
  messages: Message[]
  takingOrders: boolean
  cooked: number
  /** Unlock and deposit rules from shop_settings. */
  settings: ShopSettings
  prices: Prices
  /** Which items count as finished right now (derived from finishedAt and resetAt). */
  finished: Record<ItemId, boolean>
  /** When each item was marked finished (ms), or null. */
  finishedAt: Record<ItemId, number | null>
  /** Items that were finished yesterday and came back on at this morning's start time; shown to Auntie until she taps OK. */
  reopened: ItemId[]
  resetAt: number
  nextMomo: 'success' | 'fail'
  walkInIndex: number
  seq: number
  /** Last Supabase read/write failure, shown above the phones. */
  remoteError: string | null
  /** Bumped whenever item names or photos change, so screens that read ITEMS redraw. */
  menuVersion: number
}

const noFinishTimes = () => Object.fromEntries(ITEM_IDS.map((i) => [i, null])) as Record<ItemId, number | null>

/** Finished counts only since this morning's start time; anything older is back on and listed for Auntie. */
function withFinished(s: State, finishedAt: Record<ItemId, number | null>, resetAt = s.resetAt): State {
  const start = dayStart(resetAt)
  const finished = Object.fromEntries(ITEM_IDS.map((i) => [i, finishedAt[i] !== null && finishedAt[i]! >= start])) as Record<ItemId, boolean>
  const reopened = ITEM_IDS.filter((i) => finishedAt[i] !== null && finishedAt[i]! < start)
  return { ...s, resetAt, finishedAt, finished, reopened }
}

const noneFinished = () => Object.fromEntries(ITEM_IDS.map((i) => [i, false])) as Record<ItemId, boolean>

const initial = (): State => ({
  now: START_CLOCK,
  // Customers and orders come from Supabase once someone signs in on either phone.
  customers: [],
  orders: [],
  messages: [],
  takingOrders: true,
  cooked: 40,
  settings: { ...START_SETTINGS },
  prices: { ...START_PRICES },
  finished: noneFinished(),
  finishedAt: noFinishTimes(),
  reopened: [],
  resetAt: 360,
  nextMomo: 'success',
  walkInIndex: 0,
  seq: 1,
  remoteError: null,
  menuVersion: 0,
})

type Action =
  | { type: 'reset' }
  | { type: 'advance'; mins: number }
  | { type: 'walkIn' }
  | { type: 'setNextMomo'; value: 'success' | 'fail' }
  | { type: 'setTaking'; value: boolean }
  | { type: 'setCooked'; value: number }
  | { type: 'setPrice'; key: keyof Prices; value: number }
  | { type: 'toggleFinished'; id: ItemId }
  | { type: 'setResetAt'; value: number }
  | { type: 'placeOrder'; customerId: string; packs: Pack[]; pickup: number; method: PayMethod; id: string; code: string; deposit: number; depositProof?: remote.DepositProof } & Delivery
  | { type: 'voiceOrder'; customerId: string; script: VoiceScript; voiceSecs: number; id: string; code: string; pickup: number; audioUrl?: string } & Delivery
  | { type: 'updateDraft'; id: string; packs: Pack[]; pickup: number }
  | { type: 'accept'; id: string }
  | { type: 'choosePay'; id: string; method: PayMethod; deposit: number; depositProof?: remote.DepositProof }
  | { type: 'setStatus'; id: string; status: Order['status'] }
  | { type: 'ready'; id: string }
  | { type: 'delay'; id: string; mins: number }
  | { type: 'paymentPending'; id: string }
  | { type: 'paymentResult'; id: string; ok: boolean; network?: Network; ref?: string }
  | { type: 'paidCash'; id: string }
  | { type: 'noShow'; id: string }
  | { type: 'clearDot'; customerId: string }
  | { type: 'toggleOverride'; customerId: string }
  | { type: 'remind'; customerId: string; kind: 'remind' | 'regular' }
  | { type: 'askRemove'; id: string; item: ItemId }
  | { type: 'sendReceipt'; id: string }
  | { type: 'restore'; order?: Order; customer?: Customer; finished?: Record<ItemId, boolean> }
  | { type: 'sync'; orders: Order[]; customers: Customer[] }
  | { type: 'remoteError'; message: string | null }
  | { type: 'settings'; settings: ShopSettings; deliveryFee?: number; resetAt?: number; takingOrders?: boolean; cooked?: number }
  /** Item names or photos changed (ITEMS was updated in place); redraw. */
  /** The real app follows the real time of day (Ghana = UTC); the demo moves its clock by hand. */
  | { type: 'setClock'; now: number }
  | { type: 'menu'; prices?: Partial<Prices>; finishedAt?: Partial<Record<ItemId, number | null>> }
  /** Auntie tapped OK on the "switched back on for today" banner. */
  | { type: 'acceptReopened' }

export interface Delivery {
  fulfil: Fulfil
  address?: string
}

const deliveryFields = (s: State, d: Delivery) => ({ fulfil: d.fulfil, address: d.fulfil === 'delivery' ? d.address : undefined, deliveryFee: d.fulfil === 'delivery' ? s.prices.delivery : 0 })

const msg = (s: State, customerId: string, kind: Message['kind'], text: string): State => ({
  ...s,
  seq: s.seq + 1,
  messages: [...s.messages, { id: s.seq, customerId, kind, text, at: s.now }],
})

const patchOrder = (s: State, id: string, fn: (o: Order) => Partial<Order>): State => ({
  ...s,
  orders: s.orders.map((o) => (o.id === id ? { ...o, ...fn(o) } : o)),
})

const patchCustomer = (s: State, id: string, fn: (c: Customer) => Partial<Customer>): State => ({
  ...s,
  customers: s.customers.map((c) => (c.id === id ? { ...c, ...fn(c) } : c)),
})

const ACCEPTED = ['cooking', 'ready', 'collected']
export const packsLeft = (s: State) => s.cooked - s.orders.filter((o) => ACCEPTED.includes(o.status)).reduce((n, o) => n + o.packs.length, 0)
export const isOpen = (s: State) => s.takingOrders && !s.finished.waakye && packsLeft(s) > 0
export const activeCodes = (s: State) => s.orders.filter((o) => o.status !== 'collected' && o.status !== 'noshow').map((o) => o.code)
/**
 * Pay when you collect: unlocked after enough paid orders, or early by Auntie.
 * Auntie can also lock anyone (two no-shows lock automatically). The database applies the same rule.
 */
export const payLaterAllowed = (c: Customer, s: ShopSettings) => c.override === 'unlock' || (c.override !== 'lock' && c.momoCount >= s.unlockAfter)

/** Apply today's finished list to what the customer said: finished items are struck, never dropped. */
const applyFinished = (packs: Pack[], finished: Record<ItemId, boolean>): Pack[] =>
  packs.map((p) => {
    const gone = ITEM_IDS.filter((i) => i !== 'waakye' && finished[i] && packHas(p, i))
    if (!gone.length) return p
    const next: Pack = { ...p, going: { ...p.going } }
    for (const g of gone) {
      if (g === 'egg') next.eggs = 0
      else if (g === 'sausage') next.sausage = null
      else if (g === 'shito') next.shito = null
      else delete next.going[g as GoingId]
    }
    next.voice = { heard: p.voice?.heard ?? [], refused: p.voice?.refused ?? [], unclear: p.voice?.unclear ?? [], finished: [...(p.voice?.finished ?? []), ...gone] }
    return next
  })

const orderText = (packs: Pack[]) =>
  packs.map((p, i) => `${packs.length > 1 ? `Pack ${i + 1}: ` : ''}${packLines(p).map((l) => `${l.name} ${l.free ? 'free' : cedi(l.amount)}`).join(', ')}`).join('. ')

/** Human-readable list of what Auntie corrected compared with what the recording drafted. */
const diffPacks = (before: Pack[], after: Pack[]) => {
  const changes: string[] = []
  if (before.length !== after.length) changes.push(`${before.length} pack${before.length > 1 ? 's' : ''} → ${after.length}`)
  after.forEach((p, i) => {
    const b = before[i]
    if (!b) return
    const bl = new Map(packLines(b).map((l) => [l.name.replace(/ x\d+$/, '').replace(/ \(.*\)$/, ''), l]))
    const al = new Map(packLines(p).map((l) => [l.name.replace(/ x\d+$/, '').replace(/ \(.*\)$/, ''), l]))
    const prefix = after.length > 1 ? `Pack ${i + 1}: ` : ''
    for (const [k, l] of al) {
      const old = bl.get(k)
      if (!old) changes.push(`${prefix}${l.name} added`)
      else if (old.name !== l.name || old.amount !== l.amount) changes.push(`${prefix}${old.name} ${old.free ? 'free' : cedi(old.amount)} → ${l.name} ${l.free ? 'free' : cedi(l.amount)}`)
    }
    for (const [k, l] of bl) if (!al.has(k)) changes.push(`${prefix}${l.name} removed`)
  })
  return changes
}

const stripVoice = (packs: Pack[]) => packs.map((p) => ({ ...p, voice: undefined }))

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'reset':
      return initial()
    case 'advance': {
      const now = s.now + a.mins
      return {
        ...s,
        now,
        // Pending MoMo payments expire to red after 10 minutes.
        orders: s.orders.map((o) => (o.payState === 'pending' && o.pendingSince !== null && now - o.pendingSince >= 10 ? { ...o, payState: 'unpaid', pendingSince: null } : o)),
      }
    }
    case 'setClock':
      return a.now === s.now ? s : reducer(s, { type: 'advance', mins: a.now - s.now })
    case 'walkIn': {
      if (!isOpen(s)) return s
      const note = WALK_IN_NOTES[s.walkInIndex % WALK_IN_NOTES.length]
      let customer = s.customers.find((c) => c.phone === note.phone)
      let next = s
      if (!customer) {
        customer = { id: `w${s.seq}`, name: note.name ?? '', phone: note.phone ?? '0200000000', momoCount: 0, override: null, dots: 0, daysSince: 99, usual: null }
        next = { ...s, customers: [...s.customers, customer] }
      }
      const { id, code } = makeOrderId(customer.name, activeCodes(s))
      const packs = applyFinished(note.packs, s.finished)
      const order: Order = {
        id, code, customerId: customer.id, packs, heard: packs, pickup: note.pickup, fulfil: 'pickup', deliveryFee: 0, payState: 'unpaid', method: 'collect', payChosen: true,
        deposit: 0, status: 'new', createdAt: s.now, pendingSince: null, voiceSecs: 8 + (s.walkInIndex % 3) * 3, transcript: note.transcript, readyAt: null,
      }
      return { ...next, walkInIndex: s.walkInIndex + 1, seq: next.seq + 1, orders: [...next.orders, order] }
    }
    case 'setNextMomo':
      return { ...s, nextMomo: a.value }
    case 'setTaking':
      return { ...s, takingOrders: a.value }
    case 'setCooked':
      return { ...s, cooked: Math.max(0, a.value) }
    case 'setPrice':
      return { ...s, prices: { ...s.prices, [a.key]: Math.max(1, a.value) } }
    case 'toggleFinished':
      return withFinished(s, { ...s.finishedAt, [a.id]: s.finished[a.id] ? null : Date.now() })
    case 'setResetAt':
      return withFinished(s, s.finishedAt, Math.max(240, Math.min(600, a.value)))
    case 'placeOrder': {
      const order: Order = {
        id: a.id, code: a.code, customerId: a.customerId, packs: a.packs, heard: null, pickup: a.pickup, ...deliveryFields(s, a),
        payState: a.method === 'momo' ? 'pending' : 'unpaid', method: a.method, payChosen: true, deposit: a.deposit, depositPaid: !!a.depositProof, depositNetwork: a.depositProof?.network, status: 'new',
        createdAt: s.now, pendingSince: null, voiceSecs: 0, transcript: '', readyAt: null,
      }
      return patchCustomer({ ...s, orders: [...s.orders, order] }, a.customerId, (c) => ({ usual: stripVoice(a.packs), daysSince: 0, address: order.address ?? c.address }))
    }
    case 'voiceOrder': {
      const packs = applyFinished(a.script.packs, s.finished)
      const order: Order = {
        id: a.id, code: a.code, customerId: a.customerId, packs, heard: packs, pickup: a.pickup, ...deliveryFields(s, a), audioUrl: a.audioUrl, payState: 'unpaid', method: 'collect', payChosen: false,
        deposit: 0, status: 'new', createdAt: s.now, pendingSince: null, voiceSecs: a.voiceSecs, transcript: a.script.transcript, readyAt: null,
      }
      return patchCustomer({ ...s, orders: [...s.orders, order] }, a.customerId, (c) => ({ address: order.address ?? c.address }))
    }
    case 'updateDraft':
      return patchOrder(s, a.id, () => ({ packs: a.packs, pickup: a.pickup }))
    case 'accept': {
      const o = s.orders.find((x) => x.id === a.id)
      if (!o) return s
      const changes = o.heard ? diffPacks(o.heard, o.packs) : []
      let next = patchOrder(s, a.id, () => ({ status: 'cooking', changes }))
      if (!o.payChosen) next = patchCustomer(next, o.customerId, () => ({ usual: stripVoice(o.packs), daysSince: 0 }))
      const changed = changes.length ? `Changed: ${changes.join('; ')}. ` : ''
      return msg(next, o.customerId, 'confirm', `Auntie confirmed ${o.id}. ${changed}${orderText(o.packs)}.${o.deliveryFee ? ` Delivery ${cedi(o.deliveryFee)}.` : ''} Total ${cedi(orderTotal(o))}. ${o.fulfil === 'delivery' ? `Delivery to ${o.address} at` : 'Pickup'} ${fmtTime(o.pickup)}.`)
    }
    case 'choosePay':
      return patchOrder(s, a.id, () => ({
        payChosen: true, method: a.method, deposit: a.deposit, depositPaid: !!a.depositProof, depositNetwork: a.depositProof?.network,
        payState: a.method === 'collect' ? 'unpaid' : 'pending',
      }))
    case 'setStatus':
      return patchOrder(s, a.id, () => ({ status: a.status, ...(a.status === 'cooking' ? { readyAt: null } : {}) }))
    case 'ready': {
      const o = s.orders.find((x) => x.id === a.id)
      if (!o) return s
      const next = patchOrder(s, a.id, () => ({ status: 'ready', readyAt: s.now }))
      return msg(next, o.customerId, 'ready', o.fulfil === 'delivery' ? `Your food is on the way. Give code ${o.code} at the door.` : `Your food is ready. Pickup code ${o.code}.`)
    }
    case 'delay': {
      const o = s.orders.find((x) => x.id === a.id)
      if (!o) return s
      const next = patchOrder(s, a.id, (x) => ({ pickup: x.pickup + a.mins }))
      return msg(next, o.customerId, 'late', `Auntie needs ${a.mins} more minutes. New time ${fmtTime(o.pickup + a.mins)}.`)
    }
    case 'paymentPending':
      return patchOrder(s, a.id, () => ({ payState: 'pending', method: 'momo', pendingSince: s.now }))
    case 'paymentResult': {
      const o = s.orders.find((x) => x.id === a.id)
      if (!o) return s
      const paidMeta = a.ok ? { network: a.network, momoRef: a.ref, paidAt: s.now } : {}
      const next = patchOrder(s, a.id, () => ({ payState: a.ok ? 'paid' : 'unpaid', pendingSince: null, ...paidMeta }))
      return a.ok ? patchCustomer(next, o.customerId, (c) => ({ momoCount: c.momoCount + 1 })) : next
    }
    case 'paidCash': {
      const o = s.orders.find((x) => x.id === a.id)
      if (!o) return s
      const next = patchOrder(s, a.id, () => ({ payState: 'paid', status: 'collected' }))
      // Cash at the stall counts towards unlocking pay-when-you-collect, like MoMo.
      return o.payState === 'paid' ? next : patchCustomer(next, o.customerId, (c) => ({ momoCount: c.momoCount + 1 }))
    }
    case 'noShow': {
      const o = s.orders.find((x) => x.id === a.id)
      if (!o) return s
      const next = patchOrder(s, a.id, () => ({ status: 'noshow' }))
      // Two missed pickups lock the customer to PAY NOW until Auntie unlocks them.
      return patchCustomer(next, o.customerId, (c) => (c.dots + 1 >= 2 ? { dots: c.dots + 1, override: 'lock', momoCount: 0 } : { dots: c.dots + 1 }))
    }
    case 'clearDot':
      return patchCustomer(s, a.customerId, (c) => ({ dots: Math.max(0, c.dots - 1) }))
    case 'toggleOverride':
      return patchCustomer(s, a.customerId, (c) => ({ override: payLaterAllowed(c, s.settings) ? 'lock' : 'unlock' }))
    case 'remind': {
      const c = s.customers.find((x) => x.id === a.customerId)
      const name = c?.name ? firstName(c.name) : ''
      return msg(s, a.customerId, a.kind, a.kind === 'regular' ? `Auntie misses you${name ? `, ${name}` : ''}. Waakye is hot today.` : `Auntie is waiting for you${name ? `, ${name}` : ''}.`)
    }
    case 'askRemove': {
      const o = s.orders.find((x) => x.id === a.id)
      if (!o) return s
      const without = o.packs.map((p) => applyFinished([p], { ...noneFinished(), [a.item]: true })[0])
      const newTotal = orderTotal({ packs: without, deliveryFee: o.deliveryFee })
      const diff = orderTotal(o) - newTotal
      const refund = o.payState === 'paid' ? ` Refund ${cedi(diff)}.` : ''
      const next = patchOrder(s, a.id, (x) => ({ asked: [...(x.asked ?? []), a.item] }))
      return msg(next, o.customerId, 'finished', `Sorry, ${ITEMS[a.item].name.toLowerCase()} has finished. Remove it? New total ${cedi(newTotal)}.${refund}`)
    }
    case 'sendReceipt': {
      const o = s.orders.find((x) => x.id === a.id)
      if (!o) return s
      const pay = o.payState === 'paid' ? `Paid in full ${cedi(orderTotal(o))}, ref ${o.momoRef ?? '-'}` : `To pay at the stall ${cedi(balanceDue(o))}`
      return msg(s, o.customerId, 'receipt', `Receipt ${o.id}. ${orderText(o.packs)}.${o.deliveryFee ? ` Delivery ${cedi(o.deliveryFee)}.` : ''} Total ${cedi(orderTotal(o))}. ${pay}.`)
    }
    case 'restore': {
      let next = s
      if (a.order) { const o = a.order; next = patchOrder(next, o.id, () => o) }
      if (a.customer) { const c = a.customer; next = patchCustomer(next, c.id, () => c) }
      if (a.finished) { const f = a.finished; next = withFinished(next, Object.fromEntries(ITEM_IDS.map((i) => [i, f[i] ? (next.finished[i] ? next.finishedAt[i] : Date.now()) : null])) as Record<ItemId, number | null>) }
      return next
    }
    case 'sync': {
      // Supabase owns status, payment, delivery and deposit details and the customer's counters.
      // Fields it has no columns for (transcript, Auntie's pack edits) stay local.
      const customers = [...s.customers]
      for (const c of a.customers) {
        const i = customers.findIndex((x) => x.id === c.id)
        if (i < 0) customers.push(c)
        else customers[i] = { ...customers[i], name: c.name, phone: c.phone, override: c.override, dots: c.dots, momoCount: c.momoCount }
      }
      const orders = [...s.orders]
      for (const o of a.orders) {
        const i = orders.findIndex((x) => x.id === o.id)
        if (i < 0) { orders.push(o); continue }
        const local = orders[i]
        // Writes go out after the screen changes, so keep a local "paid", deposit or pay choice the database has not caught up with yet.
        orders[i] = {
          ...local,
          status: o.status,
          payState: local.payState === 'paid' && o.payState !== 'paid' ? 'paid' : o.payState,
          fulfil: o.fulfil,
          address: o.address,
          deliveryFee: o.deliveryFee,
          ...(o.payChosen ? { payChosen: true, method: o.method } : {}),
          ...(o.depositPaid ? { deposit: o.deposit, depositPaid: true, depositNetwork: o.depositNetwork } : {}),
          ...(o.momoRef ? { network: o.network, momoRef: o.momoRef } : {}),
          readyAt: local.readyAt ?? o.readyAt,
        }
      }
      return { ...s, customers, orders }
    }
    case 'remoteError':
      return { ...s, remoteError: a.message }
    case 'settings':
    {
      const next = {
        ...s,
        settings: a.settings,
        prices: a.deliveryFee === undefined ? s.prices : { ...s.prices, delivery: a.deliveryFee },
        takingOrders: a.takingOrders ?? s.takingOrders,
        cooked: a.cooked ?? s.cooked,
      }
      return a.resetAt === undefined ? next : withFinished(next, next.finishedAt, a.resetAt)
    }
    case 'menu': {
      const next = { ...s, menuVersion: s.menuVersion + 1, prices: { ...s.prices, ...a.prices } }
      // Also re-checked at each morning's start time, so items come back even if nothing else changed.
      return withFinished(next, { ...next.finishedAt, ...a.finishedAt })
    }
    case 'acceptReopened': {
      const finishedAt = { ...s.finishedAt }
      for (const i of s.reopened) finishedAt[i] = null
      return withFinished(s, finishedAt)
    }
  }
}

/** The test layout shows the raw error for whoever is building the app; the real app shows plain words. */
const errorText = (e: unknown) => (DEMO ? (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e)) : friendlyError(e))

/** Database writes for an action, given the state just before it ran. Runs one at a time, in order. */
function remoteWrite(a: Action, s: State): Promise<unknown> | null {
  const order = 'id' in a ? s.orders.find((o) => o.id === a.id) : undefined
  const customerOf = (id: string | undefined) => s.customers.find((c) => c.id === id)
  switch (a.type) {
    case 'placeOrder':
      return remote.placeOrder({ id: a.id, code: a.code, packs: a.packs, pickup: a.pickup, method: a.method, fulfil: a.fulfil, address: a.address, deposit: a.depositProof })
    case 'voiceOrder':
      return remote.placeOrder({ id: a.id, code: a.code, packs: applyFinished(a.script.packs, s.finished), pickup: a.pickup, method: null, fulfil: a.fulfil, address: a.address })
    case 'choosePay':
      return remote.setPayMode(a.id, a.method, a.depositProof)
    case 'paymentPending':
      return remote.recordPayment(a.id, 'pending')
    case 'paymentResult':
      return remote.recordPayment(a.id, a.ok ? 'success' : 'failed', a.network, a.ref)
    case 'accept':
      return remote.setOrderStatus(a.id, 'cooking')
    case 'setStatus':
      return remote.setOrderStatus(a.id, a.status)
    case 'ready':
      return remote.setOrderStatus(a.id, 'ready')
    case 'paidCash':
      return remote.setOrderStatus(a.id, 'collected', { payState: 'paid' })
    case 'noShow': {
      const c = customerOf(order?.customerId)
      if (!c) return remote.setOrderStatus(a.id, 'noshow')
      const dots = c.dots + 1
      // Customer first, so the live reload triggered by the order change sees both.
      return remote
        .updateCustomer(c.id, dots >= 2 ? { no_show_count: dots, pay_later_override: false, completed_payments: 0 } : { no_show_count: dots })
        .then(() => remote.setOrderStatus(a.id, 'noshow'))
    }
    case 'clearDot': {
      const c = customerOf(a.customerId)
      return c ? remote.updateCustomer(c.id, { no_show_count: Math.max(0, c.dots - 1) }) : null
    }
    case 'toggleOverride': {
      const c = customerOf(a.customerId)
      return c ? remote.updateCustomer(c.id, { pay_later_override: !payLaterAllowed(c, s.settings) }) : null
    }
    case 'restore': {
      // Undo: put the order and customer back exactly as they were.
      const c = a.customer
      const writeCustomer = c ? remote.updateCustomer(c.id, { no_show_count: c.dots, pay_later_override: remote.overrideToDb(c.override), completed_payments: c.momoCount }) : Promise.resolve()
      const o = a.order
      return writeCustomer.then(() => (o ? remote.setOrderStatus(o.id, o.status, { payState: o.payState, stamp: false }) : undefined))
    }
    default:
      return null
  }
}

/** Keeps today's orders in step with Supabase for every signed-in phone. */
function useRemoteOrders(dispatch: React.Dispatch<Action>, reloaders: React.RefObject<Set<() => void>>) {
  useEffect(() => {
    const report = (e: unknown) => dispatch({ type: 'remoteError', message: errorText(e) })
    // One client in the real app, two in the demo; never subscribe the same one twice.
    const stops = ([...new Set([customerDb, auntieDb])] as SupabaseClient[]).map((db, n) => {
      let channel: RealtimeChannel | null = null
      let userId: string | null = null
      let timer = 0
      const reload = () => {
        window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          if (!userId) return
          remote.loadOrders(db).then((r) => dispatch({ type: 'sync', ...r })).catch(report)
        }, 250)
      }
      reloaders.current.add(reload)
      const { data } = db.auth.onAuthStateChange((_event, session) => {
        // Supabase asks that no other calls run inside this callback, so defer the work.
        window.setTimeout(() => {
          const next = session?.user.id ?? null
          if (next === userId) return
          userId = next
          if (channel) { void db.removeChannel(channel); channel = null }
          if (!userId) return
          reload()
          channel = db
            .channel(`orders-${n}-${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, reload)
            .subscribe()
        }, 0)
      })
      return () => {
        data.subscription.unsubscribe()
        if (channel) void db.removeChannel(channel)
        window.clearTimeout(timer)
        reloaders.current.delete(reload)
      }
    })
    return () => stops.forEach((stop) => stop())
  }, [dispatch, reloaders])
}

/**
 * Saves Auntie's own settings. Returns true when the action is fully handled here
 * (an undo that also restores an order or customer still goes through the normal queue).
 */
function saveSetting(a: Action, before: State, report: (e: unknown) => void): boolean {
  switch (a.type) {
    case 'setPrice': {
      const key = a.key
      const value = Math.max(1, a.value)
      remote.saveSoon(`price:${key}`, () => remote.savePrice(key, value), report)
      return true
    }
    case 'toggleFinished': {
      const id = a.id
      const on = !before.finished[id]
      remote.saveSoon(`finished:${id}`, () => remote.saveFinished(id, on), report, 0)
      return true
    }
    case 'setResetAt': {
      const value = Math.max(240, Math.min(600, a.value))
      remote.saveSoon('resetAt', () => remote.saveResetAt(value), report)
      return true
    }
    case 'setTaking': {
      const on = a.value
      remote.saveSoon('taking', () => remote.saveTaking(on), report, 0)
      return true
    }
    case 'setCooked': {
      const packs = Math.max(0, a.value)
      remote.saveSoon('cooked', () => remote.saveCooked(packs), report)
      return true
    }
    case 'acceptReopened':
      remote.acceptReopened(before.reopened, before.resetAt).catch(report)
      return true
    case 'restore': {
      const f = a.finished
      if (f) for (const id of ITEM_IDS) if (f[id] !== before.finished[id]) remote.saveSoon(`finished:${id}`, () => remote.saveFinished(id, f[id]), report, 0)
      return !a.order && !a.customer
    }
    default:
      return false
  }
}

/** A loaded menu as an action, leaving out any price or finished switch Auntie is still saving. */
function menuAction(m: Awaited<ReturnType<typeof remote.loadMenu>>): Action {
  const prices: Partial<Prices> = {}
  for (const [k, v] of Object.entries(m.prices) as [keyof Prices, number][]) if (!remote.isSaving(`price:${k}`)) prices[k] = v
  const finishedAt = m.finishedAt && (Object.fromEntries(ITEM_IDS.filter((i) => !remote.isSaving(`finished:${i}`)).map((i) => [i, m.finishedAt![i]])) as Partial<Record<ItemId, number | null>>)
  return { type: 'menu', prices, finishedAt }
}

function settingsAction(r: Awaited<ReturnType<typeof remote.loadSettings>>): Action {
  return {
    type: 'settings',
    settings: r.settings,
    deliveryFee: remote.isSaving('price:delivery') ? undefined : r.deliveryFee,
    resetAt: remote.isSaving('resetAt') ? undefined : r.resetAt,
    takingOrders: remote.isSaving('taking') ? undefined : r.takingOrders,
    cooked: remote.isSaving('cooked') ? undefined : r.cooked,
  }
}

/** Loads item names, photos, prices and finished times, and reloads them whenever Auntie changes one. */
function useRemoteMenu(dispatch: React.Dispatch<Action>) {
  useEffect(() => {
    let timer = 0
    const report = (e: unknown) => dispatch({ type: 'remoteError', message: errorText(e) })
    const reload = (fresh: boolean) => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        ;(fresh ? remote.reloadMenu() : remote.loadMenu()).then((m) => dispatch(menuAction(m))).catch(report)
      }, 250)
    }
    const reloadSettings = () => remote.loadSettings().then((r) => dispatch(settingsAction(r))).catch(report)
    reload(false)
    // The menu is public, so one subscription on the customer client covers both phones.
    const channel = customerDb
      .channel('items-menu')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, () => reload(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'item_sizes' }, () => reload(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shop_settings' }, () => void reloadSettings())
      .subscribe()
    return () => {
      window.clearTimeout(timer)
      void customerDb.removeChannel(channel)
    }
  }, [dispatch])
}

const Ctx = createContext<{ state: State; dispatch: React.Dispatch<Action> } | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, localDispatch] = useReducer(reducer, undefined, initial)
  const stateRef = useRef(state)
  stateRef.current = state
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const reloaders = useRef(new Set<() => void>())

  const loadSettings = useCallback(() => {
    remote.loadSettings().then((r) => localDispatch(settingsAction(r))).catch((e) => localDispatch({ type: 'remoteError', message: errorText(e) }))
  }, [])
  useEffect(loadSettings, [loadSettings])

  // Every action updates the screen at once; matching database writes follow, one at a time.
  const report = useCallback((e: unknown) => localDispatch({ type: 'remoteError', message: errorText(e) }), [])

  const dispatch = useCallback((a: Action) => {
    const before = stateRef.current
    localDispatch(a)
    if (a.type === 'reset') {
      loadSettings()
      remote.reloadMenu().then((m) => localDispatch(menuAction(m))).catch(report)
      reloaders.current.forEach((reload) => reload())
      return
    }
    // Auntie's prices, finished switches and start time: saved shortly after her last tap.
    if (saveSetting(a, before, report)) return
    queue.current = queue.current.then(() => remoteWrite(a, before)).catch((e) => localDispatch({ type: 'remoteError', message: errorText(e) }))
    // Auntie accepted the order that uses the last cooked pack: stop taking orders. Only here (not
    // on every count change), so loading the day's orders never switches the shop off by itself.
    if (a.type === 'accept' && before.takingOrders) {
      const o = before.orders.find((x) => x.id === a.id)
      const left = packsLeft(before)
      if (o && o.status === 'new' && left > 0 && left - o.packs.length <= 0) {
        const stop: Action = { type: 'setTaking', value: false }
        localDispatch(stop)
        saveSetting(stop, before, report)
      }
    }
  }, [loadSettings, report])

  useRemoteOrders(localDispatch, reloaders)
  useRemoteMenu(localDispatch)

  // At her next start time, yesterday's finished items come back on (and the banner lists them).
  useEffect(() => {
    const wait = dayStart(state.resetAt) + 86_400_000 - Date.now()
    const t = window.setTimeout(() => localDispatch({ type: 'menu' }), Math.min(wait + 1000, 2_147_000_000))
    return () => window.clearTimeout(t)
  }, [state.resetAt, state.menuVersion])

  const value = useMemo(() => ({ state, dispatch }), [state, dispatch])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useStore outside provider')
  return v
}

export const findCustomer = (s: State, id: string) => s.customers.find((c) => c.id === id)
