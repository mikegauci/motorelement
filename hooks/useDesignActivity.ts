'use client'

import { useCallback, useEffect, useRef, type SyntheticEvent } from 'react'
import { setDesigning } from '@/lib/conversion/designActivity'

export function useDesignActivity(hasDesign: boolean) {
  const startedRef = useRef(false)

  const start = useCallback(() => {
    startedRef.current = true
    setDesigning(true)
  }, [])

  useEffect(() => {
    if (hasDesign) start()
  }, [hasDesign, start])

  useEffect(
    () => () => {
      if (startedRef.current) setDesigning(false)
      startedRef.current = false
    },
    []
  )

  const onFieldUse = useCallback(
    (event: SyntheticEvent) => {
      if (event.target instanceof Element && event.target.matches('input, textarea')) start()
    },
    [start]
  )

  return { onClickCapture: onFieldUse, onFocusCapture: onFieldUse, onChangeCapture: onFieldUse }
}
