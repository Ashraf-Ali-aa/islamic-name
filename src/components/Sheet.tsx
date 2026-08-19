import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion, useMotionValue, animate } from 'motion/react'

/**
 * The bottom sheet.
 *
 * It owns the vertical drag gesture outright. That is why "similar names" is a
 * tap on the plane rather than a swipe up: a nested-scroll scheme that tried to
 * share this gesture would be the jankiest thing in the app, and its failure
 * mode — half-open sheet, half-swiped card — reads as broken.
 */
export function Sheet({
  peek,
  children,
}: {
  /** Collapsed height in px. The plane keeps everything above it. */
  peek: number
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [expandedTop, setExpandedTop] = useState(0)
  const y = useMotionValue(0)
  const [expanded, setExpanded] = useState(false)

  // The sheet is positioned by translating from its expanded height down to the
  // peek height, so both snap points are known in px rather than percentages.
  const collapsedY = Math.max(0, expandedTop - peek)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const parent = el.parentElement
      if (!parent) return
      // The expanded sheet covers at most 82% of the app frame; the plane must
      // stay partly visible or the "persistent plane" decision means nothing.
      setExpandedTop(Math.round(parent.clientHeight * 0.82))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el.parentElement ?? el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const controls = animate(y, expanded ? 0 : collapsedY, {
      type: 'spring',
      stiffness: 380,
      damping: 38,
    })
    return () => controls.stop()
  }, [expanded, collapsedY, y])

  return (
    <motion.div
      className="sheet"
      ref={ref}
      style={{ height: expandedTop || undefined, y }}
      drag="y"
      dragConstraints={{ top: 0, bottom: collapsedY }}
      dragElastic={0.05}
      onDragEnd={(_, info) => {
        const projected = y.get() + info.velocity.y * 0.12
        setExpanded(projected < collapsedY / 2)
      }}
    >
      <div
        className="sheet-grip"
        onClick={() => setExpanded((v) => !v)}
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label={expanded ? 'Collapse details' : 'Expand details'}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setExpanded((v) => !v)
          }
        }}
      >
        <span />
      </div>
      <div className="sheet-body">{children}</div>
    </motion.div>
  )
}
