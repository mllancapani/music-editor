import { useEffect, useLayoutEffect, useRef } from 'react'

/** Runs `callback` on every animation frame while `active` is true. */
export function useAnimationFrame(callback: () => void, active: boolean): void {
  const ref = useRef(callback)
  useLayoutEffect(() => {
    ref.current = callback
  })
  useEffect(() => {
    if (!active) return
    let id = requestAnimationFrame(function loop() {
      ref.current()
      id = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(id)
  }, [active])
}
