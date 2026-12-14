import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, Rect } from 'react-native-svg'
import { c } from './theme'

// the gullak: a clay pot that fills from the bottom. level 0..1
export function GullakPot({
  level = 0,
  size = 120,
  cracked = false,
  coin = false,
}: {
  level?: number
  size?: number
  cracked?: boolean
  coin?: boolean
}) {
  const l = Math.max(0, Math.min(1, level))
  // body spans y 32..108 inside the 120 box
  const fillTop = 108 - 76 * l
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Defs>
        <ClipPath id="body">
          <Ellipse cx="60" cy="70" rx="42" ry="38" />
        </ClipPath>
      </Defs>
      {coin ? (
        <G>
          <Circle cx="60" cy="9" r="7.5" fill={c.clay} stroke={c.clayDark} strokeWidth="2" />
          <Circle cx="60" cy="9" r="4" fill="none" stroke={c.claySoft} strokeWidth="1.5" />
        </G>
      ) : null}
      <Rect x="44" y="104" width="32" height="8" rx="4" fill={c.clayDark} />
      <Ellipse cx="60" cy="70" rx="42" ry="38" fill={c.claySoft} />
      <G clipPath="url(#body)">
        <Rect x="0" y={fillTop} width="120" height={120 - fillTop} fill={c.clay} />
        <Rect x="0" y={fillTop} width="120" height="2.5" fill={c.clayDark} opacity={l > 0 && l < 1 ? 0.5 : 0} />
      </G>
      <Ellipse cx="60" cy="70" rx="42" ry="38" fill="none" stroke={c.clayDark} strokeWidth="2.5" />
      <Path
        d="M44 35 C44 29 47 26 52 26 L68 26 C73 26 76 29 76 35"
        fill={c.claySoft}
        stroke={c.clayDark}
        strokeWidth="2.5"
      />
      <Rect x="40" y="20" width="40" height="9" rx="4.5" fill={c.clay} stroke={c.clayDark} strokeWidth="2.5" />
      <Rect x="52" y="22.5" width="16" height="4" rx="2" fill={c.ink} />
      {cracked ? (
        <Path
          d="M38 52 L50 62 L44 72 L58 80 L52 92 L64 100"
          fill="none"
          stroke={c.ink}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ) : null}
    </Svg>
  )
}
