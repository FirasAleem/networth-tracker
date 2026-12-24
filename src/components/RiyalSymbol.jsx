// Saudi Riyal Sign (U+20C1, Unicode 17.0). Where a font on the device has the glyph it's shown as
// real text, so it selects and copies like any character. Elsewhere the official SAMA symbol is drawn
// as an SVG, with the character hidden beside it so copying still includes it.
const ASPECT = 1124.14 / 1256.39 // width / height ≈ 0.895
const RIYAL_UNICODE = '\u{20C1}' // SAUDI RIYAL SIGN
// Inter has no such character. Asking for the system font keeps the browser from downloading more of Inter to look.
const FONT = '-apple-system, system-ui, sans-serif'
const EM_HEIGHT = 0.706 // the glyph is ~0.71 em tall, so font-size = size / 0.706 matches the SVG's height

// Draw the sign once and compare it with an unassigned code point in the same block. Most systems
// draw every missing character the same way (macOS's Last Resort glyph is per block), so a different
// drawing means a real font has it. Some (Linux) draw a box with the code inside, different for every
// character: there two unassigned code points also differ, so compare widths instead.
let native
function hasGlyph() {
  if (native === undefined) {
    try {
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      ctx.canvas.width = ctx.canvas.height = 32
      ctx.font = `24px ${FONT}`
      const draw = ch => { ctx.clearRect(0, 0, 32, 32); ctx.fillText(ch, 2, 26); return ctx.getImageData(0, 0, 32, 32).data.join() }
      const width = ch => ctx.measureText(ch).width
      native = draw('\u{20CE}') === draw('\u{20CF}')
        ? draw(RIYAL_UNICODE) !== draw('\u{20CF}')
        : width(RIYAL_UNICODE) !== width('\u{20CF}')
    } catch {
      native = false
    }
  }
  return native
}

export default function RiyalSymbol({ size = 24, className = '', copyable = true }) {
  if (hasGlyph()) {
    // h-/w- utilities size the SVG; the text glyph sizes by font instead.
    const cls = className.replace(/(^|\s)(sm:|md:|lg:)?[hw]-\S+/g, '')
    return (
      <span className={`inline-flex items-center shrink-0 leading-none ${cls}`} style={{ fontFamily: FONT, fontSize: size / EM_HEIGHT }}>
        {RIYAL_UNICODE}
      </span>
    )
  }
  // relative: the hidden copy of the character is absolute, and would otherwise stretch the page
  return (
    <span className="relative inline-flex items-center" aria-label="Saudi Riyal">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 1124.14 1256.39"
        width={size * ASPECT}
        height={size}
        className={`inline-block shrink-0 ${className}`}
        fill="currentColor"
        role="img"
        aria-hidden="true"
        preserveAspectRatio="xMidYMid meet"
      >
        <path d="M699.62,1113.02h0c-20.06,44.48-33.32,92.75-38.4,143.37l424.51-90.24c20.06-44.47,33.31-92.75,38.4-143.37l-424.51,90.24Z" />
        <path d="M1085.73,895.8c20.06-44.47,33.32-92.75,38.4-143.37l-330.68,70.33v-135.2l292.27-62.11c20.06-44.47,33.32-92.75,38.4-143.37l-330.68,70.27V66.13c-50.67,28.45-95.67,66.32-132.25,110.99v403.35l-132.25,28.11V0c-50.67,28.44-95.67,66.32-132.25,110.99v525.69l-295.91,62.88c-20.06,44.47-33.33,92.75-38.42,143.37l334.33-71.05v170.26l-358.3,76.14c-20.06,44.47-33.32,92.75-38.4,143.37l375.04-79.7c30.53-6.35,56.77-24.4,73.83-49.24l68.78-101.97v-.02c7.14-10.55,11.3-23.27,11.3-36.97v-149.98l132.25-28.11v270.4l424.53-90.28Z" />
      </svg>
      {copyable && <span className="sr-copy" style={{ fontFamily: FONT }}>{RIYAL_UNICODE}</span>}
    </span>
  )
}
