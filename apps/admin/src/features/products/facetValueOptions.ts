import { useStore } from "@nanostores/react"
import { useQueries, useQuery } from "@tanstack/react-query"
import { orpc, rpc } from "../../lib/api"
import { $channel } from "../../lib/channel"
import { usePermissions } from "../../lib/permissions"

export type FacetValueOption = {
  facetCode: string
  code: string
  name: string
  /** False for values already attached but no longer offered in the active channel. */
  offered?: boolean
}

export type FacetGroup = { facetCode: string; name: string; values: FacetValueOption[] }

const FACET_LIMIT = 100

/**
 * Facet values offered in the active channel, grouped by facet. Values linked to no channel, or to
 * another channel, are left out; the picker still keeps the ones already attached to the product.
 */
export function useFacetValueOptions() {
  const { can } = usePermissions()
  const enabled = can("products:read")
  const list = useQuery({
    ...rpc.admin.facets.list.queryOptions({ input: { limit: FACET_LIMIT } }),
    enabled,
  })
  const codes = list.data?.items.map((item) => item.code) ?? []
  const details = useQueries({
    queries: codes.map((code) => ({
      ...rpc.admin.facets.get.queryOptions({ input: { code } }),
      enabled,
    })),
  })
  const channelCode = useStore($channel)
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: can("channels:read"),
  })
  const activeChannel = channels.data?.find((channel) =>
    channelCode ? channel.code === channelCode : channel.isDefault,
  )

  const groups: FacetGroup[] = []
  for (const detail of details) {
    const facet = detail.data
    if (!facet) continue
    const offered = facet.values
      .filter((value) => !activeChannel || value.channelIds.includes(activeChannel.id))
      .map((value) => ({
        facetCode: facet.code,
        code: value.code,
        name: value.translations[0]?.name ?? value.code,
        offered: true,
      }))
    if (offered.length === 0) continue
    groups.push({
      facetCode: facet.code,
      name: facet.translations[0]?.name ?? facet.code,
      values: offered,
    })
  }

  return { groups, isLoading: list.isPending || details.some((detail) => detail.isPending) }
}
