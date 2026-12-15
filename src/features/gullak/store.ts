import { useStore } from '@nanostores/react'
import { map } from 'nanostores'
import { createMMKV } from 'react-native-mmkv'

const storage = createMMKV({ id: 'gullak' })
const KEY = 'settings:v1'

export type WalletMode = 'wallet' | 'watch' | 'sample'

export type Settings = {
  onboarded: boolean
  country: string
  bracket: string | null
  customRate: number | null
  mode: WalletMode | null
  watchAddress: string | null
  // last connected wallet, so the background check knows what to read
  walletAddress: string | null
  // sales already offered for the jar, so we don't nag twice
  seenSales: string[]
  lastCheck: number
  // tax the user says they have paid, per country and tax year, in that country's currency
  paid: Record<string, number>
}

const initial: Settings = {
  onboarded: false,
  country: 'us',
  bracket: null,
  customRate: null,
  mode: null,
  watchAddress: null,
  walletAddress: null,
  seenSales: [],
  lastCheck: 0,
  paid: {},
}

function load(): Settings {
  try {
    const raw = storage.getString(KEY)
    return raw ? { ...initial, ...JSON.parse(raw) } : initial
  } catch {
    return initial
  }
}

export const $settings = map<Settings>(load())
$settings.listen((v) => storage.set(KEY, JSON.stringify(v)))

export function setSettings(patch: Partial<Settings>) {
  $settings.set({ ...$settings.get(), ...patch })
}

export function resetSettings() {
  $settings.set(initial)
}

export const useSettings = () => useStore($settings)

// per wallet too, so payments you record never show up on the sample or a watched address
export const paidKey = (country: string, year: string, wallet: string | null) => `${country}:${year}:${wallet ?? ''}`
