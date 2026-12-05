import { createContext, type ReactNode, useContext } from "react"

const LocaleContext = createContext<string | undefined>(undefined)

/** Sets the default locale of date and time components below it (e.g. the store language). */
export function LocaleProvider({ locale, children }: { locale: string; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>
}

/** Locale from the nearest `LocaleProvider`, else the browser language, else `en`. */
export function useLocale(): string {
  const fromContext = useContext(LocaleContext)
  if (fromContext) return fromContext
  return typeof navigator === "undefined" ? "en" : navigator.language || "en"
}
