import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
} from "@openmers/ui"
import { useState } from "react"
import { ChannelsCell } from "../channels/ChannelsCell"
import type { ChannelOption } from "../channels/ChannelsField"
import { FacetValueDelete } from "./FacetValueDelete"
import { FacetValueDialog } from "./FacetValueDialog"
import type { FacetDetail, FacetValueDetail } from "./facetsForm"

/** Values of one facet: add, edit (with channel assignment) and delete. */
export function FacetValuesTable({
  facet,
  languages,
  channels,
  canWrite,
}: {
  facet: FacetDetail
  languages: string[]
  channels?: ChannelOption[]
  canWrite: boolean
}) {
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<FacetValueDetail | null>(null)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Text size="small" weight="plus">
          Values
        </Text>
        {canWrite ? (
          <Button size="small" variant="secondary" onClick={() => setCreating(true)}>
            Add value
          </Button>
        ) : null}
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHeaderCell>Code</TableHeaderCell>
            <TableHeaderCell>Name</TableHeaderCell>
            <TableHeaderCell>Channels</TableHeaderCell>
            {canWrite ? <TableHeaderCell>Actions</TableHeaderCell> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {facet.values.length === 0 ? (
            <TableRow>
              <TableCell colSpan={canWrite ? 4 : 3}>
                <Text size="small" className="text-muted-foreground">
                  No values yet.
                </Text>
              </TableCell>
            </TableRow>
          ) : (
            facet.values.map((value) => (
              <TableRow key={value.code}>
                <TableCell>{value.code}</TableCell>
                <TableCell>{value.translations[0]?.name ?? "—"}</TableCell>
                <TableCell>
                  <ChannelsCell channelIds={value.channelIds} isPending={false} isError={false} />
                </TableCell>
                {canWrite ? (
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button size="small" variant="secondary" onClick={() => setEditing(value)}>
                        Edit
                      </Button>
                      <FacetValueDelete facetCode={facet.code} value={value} />
                    </div>
                  </TableCell>
                ) : null}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      {creating ? (
        <FacetValueDialog
          key="new"
          open
          onOpenChange={(open) => {
            if (!open) setCreating(false)
          }}
          facetCode={facet.code}
          languages={languages}
          channels={channels}
          onSaved={() => setCreating(false)}
        />
      ) : null}

      {editing ? (
        <FacetValueDialog
          key={editing.code}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null)
          }}
          facetCode={facet.code}
          value={editing}
          languages={languages}
          channels={channels}
          onSaved={() => setEditing(null)}
        />
      ) : null}
    </div>
  )
}
