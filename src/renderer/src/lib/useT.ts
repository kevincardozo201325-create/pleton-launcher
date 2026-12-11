import { useMemo } from 'react'
import { useApp } from '../store/app'
import { createT, type TFunction } from './i18n'

export function useT(): TFunction {
  const locale = useApp((state) => state.settings?.locale ?? 'es')
  return useMemo(() => createT(locale), [locale])
}

export function useLocale(): 'es' | 'en' {
  return useApp((state) => state.settings?.locale ?? 'es')
}
