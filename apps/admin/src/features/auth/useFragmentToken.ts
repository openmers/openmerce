import { useLocation, useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"

/**
 * Reads `#token=` once, then drops the fragment from the address bar so the secret does not stay
 * in the URL, the history entry or a copied link. The value lives on in component state.
 */
export function useFragmentToken(): string {
  const navigate = useNavigate()
  const location = useLocation()
  const [token] = useState(() => new URLSearchParams(location.hash).get("token") ?? "")
  const hasHash = location.hash !== ""
  useEffect(() => {
    if (hasHash) void navigate({ to: location.pathname, hash: "", replace: true })
  }, [hasHash, location.pathname, navigate])
  return token
}
