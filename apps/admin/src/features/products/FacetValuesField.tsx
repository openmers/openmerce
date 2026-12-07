import { Checkbox, Hint, Text } from "@openmers/ui"
import type { FacetValueRef } from "../facets/facetsForm"
import type { FacetGroup, FacetValueOption } from "./facetValueOptions"

/** Values grouped by facet; attached values missing from the offered set stay visible and checked. */
function withAttached(groups: FacetGroup[], value: FacetValueRef[]): FacetGroup[] {
  const display = groups.map((group) => ({ ...group, values: [...group.values] }))
  const byFacet = new Map(display.map((group) => [group.facetCode, group]))
  for (const ref of value) {
    const group = byFacet.get(ref.facetCode)
    if (group) {
      if (!group.values.some((option) => option.code === ref.code)) {
        group.values.push({
          facetCode: ref.facetCode,
          code: ref.code,
          name: ref.code,
          offered: false,
        })
      }
      continue
    }
    const created: FacetGroup = {
      facetCode: ref.facetCode,
      name: ref.facetCode,
      values: [{ facetCode: ref.facetCode, code: ref.code, name: ref.code, offered: false }],
    }
    display.push(created)
    byFacet.set(ref.facetCode, created)
  }
  return display
}

/** Multi-select of product-level facet values, grouped by facet. */
export function FacetValuesField({
  groups,
  value,
  disabled,
  onChange,
}: {
  groups: FacetGroup[]
  value: FacetValueRef[]
  disabled: boolean
  onChange: (value: FacetValueRef[]) => void
}) {
  const display = withAttached(groups, value)

  function toggle(option: FacetValueOption, checked: boolean) {
    if (checked) {
      if (value.some((ref) => ref.facetCode === option.facetCode && ref.code === option.code)) {
        return
      }
      onChange([...value, { facetCode: option.facetCode, code: option.code }])
      return
    }
    onChange(
      value.filter((ref) => !(ref.facetCode === option.facetCode && ref.code === option.code)),
    )
  }

  return (
    <fieldset className="flex flex-col gap-3" disabled={disabled}>
      <legend className="txt-compact-small-plus text-foreground">Facet values</legend>
      <Text size="small" className="text-muted-foreground">
        Values attached at the product level.
      </Text>
      {display.length === 0 ? (
        <Text size="small" className="text-muted-foreground">
          No facet values are offered in this channel.
        </Text>
      ) : null}
      {display.map((group) => (
        <div key={group.facetCode} className="flex flex-col gap-2">
          <Text size="small" weight="plus">
            {group.name}
          </Text>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {group.values.map((option) => (
              <div key={`${option.facetCode}:${option.code}`} className="flex items-center gap-2">
                <Checkbox
                  checked={value.some(
                    (ref) => ref.facetCode === option.facetCode && ref.code === option.code,
                  )}
                  disabled={disabled}
                  aria-label={option.name}
                  onCheckedChange={(checked) => toggle(option, checked)}
                />
                <Text size="small">{option.name}</Text>
                {option.offered === false ? <Hint>Not offered in this channel</Hint> : null}
              </div>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  )
}
