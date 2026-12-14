import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { address, type Address } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { createMMKV } from 'react-native-mmkv'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { USDC } from '../config'
import { breakJar, listJars, lockJar, takeBack, usdcBalance } from './actions'
import type { Jar } from './jupiter-lock'

export function useNetwork() {
  const { client, cluster, setCluster } = useAppCluster()
  const devnet = cluster.id !== 'solana:mainnet'
  return {
    client,
    devnet,
    mint: devnet ? USDC.devnet : USDC.mainnet,
    label: devnet ? 'Devnet' : 'Mainnet',
    setDevnet: (d: boolean) => setCluster((d ? 'solana:devnet' : 'solana:mainnet') as never),
  }
}

// jar names live on the phone. the chain only knows amount and date
const names = createMMKV({ id: 'gullak-jars' })
export type JarKind = 'tax' | 'savings'
export const jarMeta = (escrow: string): { kind: JarKind; name: string } => {
  const raw = names.getString(escrow)
  return raw ? JSON.parse(raw) : { kind: 'savings', name: 'Jar' }
}
const saveMeta = (escrow: string, kind: JarKind, name: string) => names.set(escrow, JSON.stringify({ kind, name }))

export function useJars() {
  const { account } = useMobileWallet()
  const { client, mint, devnet } = useNetwork()
  const user = account?.address ? address(account.address) : null
  return useQuery({
    queryKey: ['jars', user, devnet],
    queryFn: () => listJars(client, user as Address, mint),
    enabled: !!user,
    staleTime: 20_000,
  })
}

export function useUsdcBalance() {
  const { account } = useMobileWallet()
  const { client, mint, devnet } = useNetwork()
  const user = account?.address ? address(account.address) : null
  return useQuery({
    queryKey: ['usdc', user, devnet],
    queryFn: () => usdcBalance(client, user as Address, mint),
    enabled: !!user,
    staleTime: 15_000,
  })
}

export function useJarActions() {
  const { account, signTransactions } = useMobileWallet()
  const { client, mint } = useNetwork()
  const qc = useQueryClient()
  const user = () => {
    if (!account?.address) throw new Error('Connect a wallet first.')
    return address(account.address)
  }
  const refresh = () => {
    const again = () => {
      qc.invalidateQueries({ queryKey: ['jars'] })
      qc.invalidateQueries({ queryKey: ['usdc'] })
    }
    again()
    setTimeout(again, 3000)
  }
  const lock = useMutation({
    mutationFn: async (p: { amount: bigint; unlockAt: number; canBreak: boolean; kind: JarKind; name: string }) => {
      const res = await lockJar({
        client,
        user: user(),
        mint,
        amount: p.amount,
        unlockAt: p.unlockAt,
        canBreak: p.canBreak,
        signTransactions,
      })
      saveMeta(res.escrow, p.kind, p.name)
      return res
    },
    onSuccess: refresh,
  })
  const open = useMutation({
    mutationFn: (jar: Jar) => takeBack({ client, user: user(), jar, signTransactions }),
    onSuccess: refresh,
  })
  const crack = useMutation({
    mutationFn: (jar: Jar) => breakJar({ client, user: user(), jar, signTransactions }),
    onSuccess: refresh,
  })
  return { lock, open, crack }
}
