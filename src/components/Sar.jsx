import RiyalSymbol from './RiyalSymbol'
import { fmtMoney } from '../lib/format'

// Inline SAR amount that never breaks between glyph and number. `sign` forces a leading +/−.
export default function Sar({ value, size = 11, sign = false, className = '' }) {
  const neg = value < 0
  return (
    <span className={`inline-flex items-center gap-0.5 whitespace-nowrap tabular-nums ${className}`}>
      {neg ? '−' : sign && value > 0 ? '+' : ''}
      <RiyalSymbol size={size} className="opacity-70" />
      {fmtMoney(Math.abs(value))}
    </span>
  )
}
