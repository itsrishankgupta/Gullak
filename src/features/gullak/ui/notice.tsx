import { useStore } from '@nanostores/react'
import { atom } from 'nanostores'
import { Modal, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, T } from './kit'
import { c, r } from './theme'

type Action = { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }
type Notice = { title: string; body?: string; actions: Action[] }

const $notice = atom<Notice | null>(null)

// same shape as Alert.alert, but drawn in gullak's own style instead of the grey system box
export function alert(title: string, body?: string, actions?: Action[]) {
  $notice.set({ title, body, actions: actions?.length ? actions : [{ text: 'OK' }] })
}

export function NoticeHost() {
  const n = useStore($notice)
  const insets = useSafeAreaInsets()
  const close = () => $notice.set(null)
  return (
    <Modal visible={!!n} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <Pressable
        onPress={close}
        style={{ flex: 1, backgroundColor: 'rgba(14,14,14,0.45)', justifyContent: 'flex-end' }}
      >
        <Pressable
          onPress={() => {}}
          style={{
            backgroundColor: c.card,
            borderTopLeftRadius: r.card,
            borderTopRightRadius: r.card,
            padding: 22,
            paddingBottom: insets.bottom + 18,
            gap: 12,
          }}
        >
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, alignSelf: 'center' }} />
          <T kind="h2">{n?.title}</T>
          {n?.body ? <T>{n.body}</T> : null}
          <View style={{ gap: 8, marginTop: 6 }}>
            {n?.actions.map((a) => (
              <Button
                key={a.text}
                label={a.text}
                kind={a.style === 'destructive' ? 'clay' : a.style === 'cancel' ? 'line' : 'black'}
                onPress={() => {
                  close()
                  a.onPress?.()
                }}
              />
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  )
}
