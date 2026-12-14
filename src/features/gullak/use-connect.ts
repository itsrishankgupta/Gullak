import { useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { isCancel } from './jar/actions'
import { setSettings } from './store'

// connecting from anywhere switches gullak to that wallet and reloads everything for it
export function useConnect() {
  const { connect } = useMobileWallet()
  const qc = useQueryClient()
  return async () => {
    try {
      const account = await connect()
      setSettings({ mode: 'wallet', walletAddress: account.address })
      qc.invalidateQueries()
      return account
    } catch (e) {
      if (!isCancel(e)) throw e
      return null
    }
  }
}
