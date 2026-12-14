import { StyleSheet } from 'react-native'

// oli look: warm grey page, white cards, black pill buttons, one clay accent for the gullak
export const c = {
  page: '#F3F2EF',
  card: '#FFFFFF',
  ink: '#111111',
  ink2: '#55544F',
  muted: '#8A8984',
  line: '#E6E5E1',
  lineStrong: '#D6D5D0',
  clay: '#B8562F',
  clayDark: '#8C3D1F',
  claySoft: '#F5E3D8',
  black: '#0E0E0E',
  white: '#FFFFFF',
  danger: '#A3341F',
  // links: a deeper clay so small text stays readable on white and grey, a light clay on the black card
  link: '#9E4524',
  linkOnDark: '#E8A07E',
}

export const f = {
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semi: 'Geist_600SemiBold',
  bold: 'Geist_700Bold',
}

export const r = { card: 28, pill: 999, small: 14 }

export const t = StyleSheet.create({
  hero: { fontFamily: f.bold, fontSize: 44, letterSpacing: -1.4, color: c.ink, fontVariant: ['tabular-nums'] },
  h1: { fontFamily: f.bold, fontSize: 30, letterSpacing: -0.8, color: c.ink, lineHeight: 34 },
  h2: { fontFamily: f.semi, fontSize: 20, letterSpacing: -0.3, color: c.ink },
  body: { fontFamily: f.regular, fontSize: 16, lineHeight: 23, color: c.ink2 },
  label: { fontFamily: f.medium, fontSize: 13, letterSpacing: 0.2, color: c.muted },
  num: { fontFamily: f.semi, fontSize: 17, color: c.ink, fontVariant: ['tabular-nums'] },
  small: { fontFamily: f.regular, fontSize: 13, lineHeight: 18, color: c.muted },
})
