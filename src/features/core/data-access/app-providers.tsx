import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppState, View } from 'react-native'
import type { AppIdentity } from '@wallet-ui/react-native-kit'
import { MobileWalletProvider } from '@wallet-ui/react-native-kit'
import { HeroUINativeProvider } from 'heroui-native/provider'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import type { PropsWithChildren, ReactNode } from 'react'

import { ClusterProvider, useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { createClusterProps } from '@/features/cluster/data-access/create-cluster-props'
import { StatusBar } from 'expo-status-bar'

const identity: AppIdentity = { name: 'Gullak', uri: 'https://gullak-proxy.vercel.app', icon: 'icon.png' }
const queryClient = new QueryClient()

// react query only knows "focus" on the web; on a phone it's the app coming back to the front
focusManager.setEventListener((onFocus) => {
  const sub = AppState.addEventListener('change', (state) => onFocus(state === 'active'))
  return () => sub.remove()
})
const clusterConfig = createClusterProps()

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <HeroUINativeProvider config={{ devInfo: { stylingPrinciples: false } }}>
        <QueryClientProvider client={queryClient}>
          <ClusterProvider store={clusterConfig.store}>
            <AppWalletProviders>{children}</AppWalletProviders>
          </ClusterProvider>
        </QueryClientProvider>
      </HeroUINativeProvider>
    </GestureHandlerRootView>
  )
}

function AppWalletProviders({ children }: PropsWithChildren) {
  const { cluster } = useAppCluster()

  return (
    <MobileWalletProvider cluster={cluster} identity={identity}>
      <View style={{ flex: 1, backgroundColor: '#F3F2EF' }}>
        {children}
        <StatusBar style="dark" />
      </View>
    </MobileWalletProvider>
  )
}
