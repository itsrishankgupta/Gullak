import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { PROXY_URL } from '../config'

// devnet only: the proxy sends a little test SOL (for fees) and test USDC so a judge can try jars with an empty wallet
export function useFaucet() {
  const { account } = useMobileWallet()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      if (!account?.address) throw new Error('Connect a wallet first.')
      const res = await fetch(`${PROXY_URL}/v1/devnet/faucet`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address: account.address }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error ?? `faucet ${res.status}`)
      return body as { sol: number; usdc: number; signature: string }
    },
    onSuccess: () => {
      // devnet can take a few seconds to show the new balance, so look a few times
      for (const ms of [1500, 4000, 8000]) setTimeout(() => qc.invalidateQueries({ queryKey: ['usdc'] }), ms)
    },
  })
}
