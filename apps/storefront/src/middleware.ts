import { defineMiddleware } from "astro:middleware"

// The admin Store tab embeds the storefront in an iframe; only the admin origin may frame it.
const adminOrigin = process.env.OPENMERS_ADMIN_ORIGIN ?? "http://localhost:5173"

export const onRequest = defineMiddleware(async (_context, next) => {
  const response = await next()
  response.headers.set("Content-Security-Policy", `frame-ancestors 'self' ${adminOrigin}`)
  return response
})
