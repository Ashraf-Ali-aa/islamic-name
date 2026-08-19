import { useCallback, useMemo, useRef, useState, useEffect } from 'react'
import type { IslamicName } from '~/data/schema'
import { AXES, categoryColor, type AxisId, type CategoryId } from '~/lib/axes'
import { primarySpelling } from '~/lib/dataset'
import { computePositions } from '~/lib/layout'

const PAD = { top: 16, right: 18, bottom: 30, left: 34 }

interface Props {
  names: IslamicName[]
  x: AxisId
  y: AxisId
  selected: string | undefined
  neighbourSlugs: string[]
  onSelect: (slug: string) => void
}

/**
 * The plane.
 *
 * SVG rather than canvas: at ~75 points there is no performance argument for
 * canvas, and SVG gives real focusable elements, which is the difference between
 * a chart a screen reader can use and one it cannot.
 *
 * Tapping empty space snaps to the nearest name. A user aiming at a region means
 * "something around here", and refusing to answer unless they hit a 5px dot
 * would make the whole interaction feel broken on a thumb.
 */
export function Plane({ names, x, y, selected, neighbourSlugs, onSelect }: Props) {
  const ref = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 340, h: 300 })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const box = entry?.contentRect
      if (box && box.width > 0 && box.height > 0) setSize({ w: box.width, h: box.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Percentile positions rather than raw scores — see lib/layout.ts for why.
  const positions = useMemo(() => computePositions(names), [names])

  const plot = useMemo(() => {
    const w = Math.max(1, size.w - PAD.left - PAD.right)
    const h = Math.max(1, size.h - PAD.top - PAD.bottom)
    return names.map((name) => {
      const pos = positions[name.slug]
      return {
        name,
        // y is inverted: the high end of an axis belongs at the top, the way a
        // reader expects a chart to work.
        cx: PAD.left + (pos?.[x] ?? 0.5) * w,
        cy: PAD.top + (1 - (pos?.[y] ?? 0.5)) * h,
      }
    })
  }, [names, x, y, size, positions])

  const neighbours = useMemo(() => new Set(neighbourSlugs), [neighbourSlugs])
  const selectedPoint = plot.find((p) => p.name.slug === selected)

  const snapToNearest = useCallback(
    (clientX: number, clientY: number) => {
      const rect = ref.current?.getBoundingClientRect()
      if (!rect) return
      const px = clientX - rect.left
      const py = clientY - rect.top
      let best: { slug: string; d: number } | null = null
      for (const p of plot) {
        const d = (p.cx - px) ** 2 + (p.cy - py) ** 2
        if (!best || d < best.d) best = { slug: p.name.slug, d }
      }
      if (best) onSelect(best.slug)
    },
    [plot, onSelect],
  )

  const xAxis = AXES[x]
  const yAxis = AXES[y]

  return (
    <svg
      ref={ref}
      className="plane"
      role="application"
      aria-label={`Name plane. Horizontal axis ${xAxis.label}, vertical axis ${yAxis.label}. Tap anywhere to select the nearest name, or use the list view.`}
      onPointerDown={(e) => {
        // Points handle their own taps; this is the snap-to-nearest fallback.
        if ((e.target as Element).closest('[data-point]')) return
        snapToNearest(e.clientX, e.clientY)
      }}
    >
      <line className="axis-line" x1={PAD.left} y1={size.h - PAD.bottom} x2={size.w - PAD.right} y2={size.h - PAD.bottom} />
      <line className="axis-line" x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={size.h - PAD.bottom} />

      <text className="axis-label" x={PAD.left} y={size.h - PAD.bottom + 15} textAnchor="start">
        {xAxis.low}
      </text>
      <text className="axis-label" x={size.w - PAD.right} y={size.h - PAD.bottom + 15} textAnchor="end">
        {xAxis.high}
      </text>
      <text className="axis-label" x={PAD.left - 8} y={PAD.top + 4} textAnchor="end" transform={`rotate(-90 ${PAD.left - 8} ${PAD.top + 4})`}>
        {yAxis.high}
      </text>
      <text className="axis-label" x={PAD.left - 8} y={size.h - PAD.bottom} textAnchor="start" transform={`rotate(-90 ${PAD.left - 8} ${size.h - PAD.bottom})`}>
        {yAxis.low}
      </text>

      {/* Connectors are drawn before the points so they sit underneath. Showing
          similarity as a line is what a swipe could never do: it reveals how far
          a suggestion sits from the criteria the user chose. */}
      {selectedPoint &&
        plot
          .filter((p) => neighbours.has(p.name.slug))
          .map((p) => (
            <line
              key={`link-${p.name.slug}`}
              className="link-line"
              x1={selectedPoint.cx}
              y1={selectedPoint.cy}
              x2={p.cx}
              y2={p.cy}
            />
          ))}

      {plot.map(({ name, cx, cy }) => {
        const isSelected = name.slug === selected
        const isNeighbour = neighbours.has(name.slug)
        const dim = Boolean(selected) && !isSelected && !isNeighbour
        return (
          <g key={name.slug} data-point>
            <circle
              className="point"
              cx={cx}
              cy={cy}
              r={isSelected ? 7 : isNeighbour ? 5.5 : 4.5}
              fill={categoryColor(name.category as CategoryId, { muted: dim })}
              opacity={dim ? 0.35 : 1}
            />
            {/* A 22px transparent target over a 9px dot: thumbs are not styluses. */}
            <circle
              className="point-hit"
              cx={cx}
              cy={cy}
              r={11}
              tabIndex={0}
              role="button"
              aria-label={`${primarySpelling(name)} — ${name.meaning.short}`}
              aria-pressed={isSelected}
              onPointerDown={() => onSelect(name.slug)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelect(name.slug)
                }
              }}
            />
          </g>
        )
      })}

      {selectedPoint && (
        <circle className="selected-ring" cx={selectedPoint.cx} cy={selectedPoint.cy} r={11} />
      )}
    </svg>
  )
}
