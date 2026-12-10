import type { PayoutDestination } from '@/lib/payout-destination'
import { maskCryptoAddress, NETWORK_LABELS, type CryptoNetwork, type Stablecoin } from '@/lib/stablecoins'

const STORAGE_KEY = 'madallion-address-book-v1'
export const ADDRESS_COOLDOWN_MS = 24 * 60 * 60 * 1000

export type AddressBookEntry = {
  id: string
  asset: Stablecoin
  network: CryptoNetwork
  address: string
  address_masked: string
  added_at: number
  allowlisted_at?: number
}

export type AddressGuard = {
  allowed: boolean
  message: string
  entry?: AddressBookEntry
  cooldownEndsAt?: number
  needsAllowlist?: boolean
}

function entryId(asset: Stablecoin, network: CryptoNetwork, address: string) {
  return `${asset}:${network}:${address.trim()}`
}

function read(): AddressBookEntry[] {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is AddressBookEntry => Boolean(item && typeof item === 'object' && item.address && item.asset && item.network))
  } catch {
    return []
  }
}

function write(entries: AddressBookEntry[]) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  window.dispatchEvent(new Event('madallion-address-book-changed'))
}

export function loadAddressBook(): AddressBookEntry[] {
  return read().sort((a, b) => b.added_at - a.added_at)
}

export function upsertAddressBookEntry(input: {
  asset: Stablecoin
  network: CryptoNetwork
  address: string
}): AddressBookEntry {
  const address = input.address.trim()
  const entries = read()
  const id = entryId(input.asset, input.network, address)
  const existing = entries.find((entry) => entry.id === id)
  const next: AddressBookEntry = {
    id,
    asset: input.asset,
    network: input.network,
    address,
    address_masked: maskCryptoAddress(address),
    added_at: existing?.added_at ?? Date.now(),
    ...(existing?.allowlisted_at ? { allowlisted_at: existing.allowlisted_at } : {}),
  }
  write([next, ...entries.filter((entry) => entry.id !== id)])
  return next
}

export function allowlistAddressBookEntry(id: string): AddressBookEntry | null {
  const entries = read()
  const index = entries.findIndex((entry) => entry.id === id)
  if (index < 0) return null
  const next = { ...entries[index], allowlisted_at: Date.now() }
  entries[index] = next
  write(entries)
  return next
}

export function removeAddressBookEntry(id: string) {
  write(read().filter((entry) => entry.id !== id))
}

export function addressBookEntryForDestination(destination: PayoutDestination | null): AddressBookEntry | null {
  if (!destination) return null
  const last4 = destination.address_last4?.trim()
  const masked = destination.address_masked?.trim()
  const entries = read()
  return (
    entries.find((entry) => entry.asset === destination.asset && entry.network === destination.network && masked && entry.address_masked === masked) ??
    entries.find((entry) => entry.asset === destination.asset && entry.network === destination.network && last4 && entry.address.endsWith(last4)) ??
    null
  )
}

export function addressCooldownRemaining(entry: AddressBookEntry, now = Date.now()) {
  return Math.max(0, entry.added_at + ADDRESS_COOLDOWN_MS - now)
}

function toMs(value: unknown): number {
  const numeric = Number(value)
  if (Number.isFinite(numeric) && numeric > 0) return numeric < 1e12 ? numeric * 1000 : numeric
  const parsed = Date.parse(String(value ?? ''))
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

export function formatCooldown(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60_000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`
}

export function addressBookGuard(destination: PayoutDestination | null): AddressGuard {
  if (!destination) return { allowed: false, message: 'Save a payout wallet before withdrawing.' }

  // Server state is authoritative. A locally cached allowlist cannot override it.
  if (destination.allowlisted === true) {
    return { allowed: true, message: 'Allowlisted address.' }
  }
  const serverCooldownEndsAt = destination.cooldown_ends_at ? toMs(destination.cooldown_ends_at) : Number.NaN
  if (Number.isFinite(serverCooldownEndsAt)) {
    const remaining = serverCooldownEndsAt - Date.now()
    if (remaining > 0) {
      return {
        allowed: false,
        message: `New ${destination.asset} address on ${NETWORK_LABELS[destination.network]} is cooling down for ${formatCooldown(remaining)}.`,
        cooldownEndsAt: serverCooldownEndsAt,
      }
    }
  }
  if (destination.allowlisted === false) {
    return {
      allowed: false,
      message: 'Allowlist this address in your payout wallet card before withdrawing.',
      needsAllowlist: true,
    }
  }

  const entry = addressBookEntryForDestination(destination)
  if (entry) {
    const remaining = addressCooldownRemaining(entry)
    if (remaining > 0) {
      return {
        allowed: false,
        message: `New ${destination.asset} address on ${NETWORK_LABELS[destination.network]} is cooling down for ${formatCooldown(remaining)}.`,
        entry,
        cooldownEndsAt: entry.added_at + ADDRESS_COOLDOWN_MS,
      }
    }
    if (!entry.allowlisted_at) {
      return {
        allowed: false,
        message: 'Allowlist this address in your payout wallet card before withdrawing.',
        entry,
        needsAllowlist: true,
      }
    }
    return { allowed: true, message: 'Allowlisted address.', entry }
  }

  const updatedAt = destination.updated_at ? toMs(destination.updated_at) : Number.NaN
  if (Number.isFinite(updatedAt)) {
    const remaining = updatedAt + ADDRESS_COOLDOWN_MS - Date.now()
    if (remaining > 0) {
      return {
        allowed: false,
        message: `This newly saved address is cooling down for ${formatCooldown(remaining)}.`,
        cooldownEndsAt: updatedAt + ADDRESS_COOLDOWN_MS,
      }
    }
  }
  return { allowed: true, message: 'Saved destination.' }
}
