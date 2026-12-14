import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { PROXY_URL } from '../config'
import type { Currency, WalletData } from '../contract'
import { useSettings } from '../store'
import sample from '../sample-wallet.json'

export const SAMPLE_ADDRESS = (sample as unknown as WalletData).wallet

// offline: true means we are showing the copy saved inside the app, not live data
export type LoadedWallet = WalletData & { offline?: boolean }

export function useActiveAddress() {
  const { account } = useMobileWallet()
  const s = useSettings()
  if (s.mode === 'sample') return SAMPLE_ADDRESS
  if (s.mode === 'watch') return s.watchAddress
  return account?.address ?? null
}

async function fetchWallet(address: string, cur: Currency, isSample: boolean, fresh = false): Promise<LoadedWallet> {
  try {
    const res = await fetch(`${PROXY_URL}/v1/gullak/${address}?cur=${cur}${fresh ? '&fresh=1' : ''}`)
    const body = await res.json()
    if (!res.ok) throw new Error(body.error ?? `proxy ${res.status}`)
    return { ...body, sample: isSample }
  } catch (e) {
    // the sample still works with no network, from the copy saved in the app, and says so
    if (isSample) return { ...(sample as unknown as WalletData), sample: true, offline: true }
    throw e
  }
}

const keyFor = (address: string | null, cur: Currency) => ['gullak', address, cur]

export function useWalletData(cur: Currency) {
  const address = useActiveAddress()
  const s = useSettings()
  return useQuery({
    queryKey: keyFor(address, cur),
    queryFn: () => fetchWallet(address!, cur, s.mode === 'sample'),
    enabled: !!address,
    staleTime: 60_000,
    retry: 1,
  })
}

// pull-to-refresh: ask the server to skip its own short cache too
export function useFreshWallet(cur: Currency) {
  const address = useActiveAddress()
  const s = useSettings()
  const qc = useQueryClient()
  return async () => {
    if (!address) return
    const data = await fetchWallet(address, cur, s.mode === 'sample', true)
    qc.setQueryData(keyFor(address, cur), data)
  }
}
