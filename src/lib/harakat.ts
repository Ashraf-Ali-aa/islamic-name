import { useCallback, useEffect, useState } from 'react'

const KEY = 'islamic-name:harakat:v1'
const CHANGED = 'islamic-name:harakat-changed'

/**
 * Whether to show the vowel diacritics.
 *
 * On by default: the name is displayed large, where harakat actually resolve,
 * and they tell the reader how to say it — which is the point of an app with a
 * pronounceability axis. Off is for readers who want the everyday written form.
 *
 * Both forms are stored in the data, so this is a lookup rather than a regex.
 */
export function useHarakat() {
  // Must match the prerendered HTML on first paint, so the stored preference is
  // read in an effect rather than during render.
  const [show, setShow] = useState(true)

  useEffect(() => {
    const sync = () => setShow(localStorage.getItem(KEY) !== '0')
    sync()
    window.addEventListener(CHANGED, sync)
    return () => window.removeEventListener(CHANGED, sync)
  }, [])

  const toggle = useCallback(() => {
    const next = localStorage.getItem(KEY) === '0'
    localStorage.setItem(KEY, next ? '1' : '0')
    window.dispatchEvent(new Event(CHANGED))
  }, [])

  return { show, toggle }
}
