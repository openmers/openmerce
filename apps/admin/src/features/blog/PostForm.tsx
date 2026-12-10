import {
  Alert,
  Button,
  Container,
  Hint,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@openmers/ui"
import type { FormEvent, ReactNode } from "react"
import { type ChannelOption, ChannelsField } from "../channels/ChannelsField"
import { PostTranslationFields } from "./PostTranslationFields"
import type { CoverMediaOption, PostErrors, PostFormValues, PostStatus } from "./postsForm"

type TagOption = { publicId: string; name: string }

/** Controlled post fields; the caller validates against the mirrored contract rules. */
export function PostForm({
  mode,
  values,
  errors,
  canSave,
  pending,
  channels,
  channelIds,
  tags,
  tagIds,
  media,
  onChange,
  onChannelChange,
  onTagChange,
  onSubmit,
  children,
}: {
  mode: "create" | "edit"
  values: PostFormValues
  errors: PostErrors
  canSave: boolean
  pending: boolean
  channels?: ChannelOption[]
  channelIds: string[]
  tags?: TagOption[]
  tagIds: string[]
  /** Latest public images; `undefined` hides the cover field (no media permission). */
  media?: CoverMediaOption[]
  onChange: (values: PostFormValues) => void
  onChannelChange: (channelIds: string[]) => void
  onTagChange: (tagIds: string[]) => void
  onSubmit: () => void
  children?: ReactNode
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  const toggleTag = (publicId: string) =>
    onTagChange(
      tagIds.includes(publicId) ? tagIds.filter((id) => id !== publicId) : [...tagIds, publicId],
    )

  const selectedCover = media?.find((item) => item.publicId === values.coverMediaId)

  return (
    <Container>
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}
        <fieldset className="flex flex-col gap-3" disabled={!canSave}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="status">Status</Label>
              <Select
                value={values.status}
                onValueChange={(status) => onChange({ ...values, status: status as PostStatus })}
              >
                <SelectTrigger id="status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="published">Published</SelectItem>
                </SelectContent>
              </Select>
              <Hint>Only published, dated posts are served on the storefront.</Hint>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="publishedAt">Published date</Label>
              <Input
                id="publishedAt"
                type="date"
                value={values.publishedAt}
                onChange={(event) => onChange({ ...values, publishedAt: event.target.value })}
              />
              <Hint>A published post with no date is stamped on save.</Hint>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="authorName">Author</Label>
              <Input
                id="authorName"
                value={values.authorName}
                onChange={(event) => onChange({ ...values, authorName: event.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="robots">Robots</Label>
              <Input
                id="robots"
                value={values.robots}
                placeholder="noindex, nofollow"
                onChange={(event) => onChange({ ...values, robots: event.target.value })}
              />
            </div>
          </div>

          {media ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor="coverMediaId">Cover image</Label>
              <div className="flex items-center gap-3">
                <Select
                  value={values.coverMediaId || "none"}
                  onValueChange={(value) =>
                    onChange({ ...values, coverMediaId: value === "none" ? "" : value })
                  }
                >
                  <SelectTrigger id="coverMediaId">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No cover</SelectItem>
                    {media.map((item, index) => (
                      <SelectItem key={item.publicId} value={item.publicId}>
                        Image {index + 1}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedCover ? (
                  <img
                    src={selectedCover.url}
                    alt=""
                    className="h-16 w-16 rounded border border-border object-cover"
                  />
                ) : null}
              </div>
              <Hint>The latest library images of this channel.</Hint>
            </div>
          ) : null}

          <PostTranslationFields values={values} errors={errors} onChange={onChange} />

          {tags ? (
            <div className="flex flex-col gap-1">
              <Label>Tags</Label>
              <div className="flex flex-wrap gap-2">
                {tags.length === 0 ? (
                  <Hint>No tags yet.</Hint>
                ) : (
                  tags.map((tag) => (
                    <label key={tag.publicId} className="flex items-center gap-1 text-sm">
                      <input
                        type="checkbox"
                        checked={tagIds.includes(tag.publicId)}
                        onChange={() => toggleTag(tag.publicId)}
                      />
                      {tag.name || tag.publicId}
                    </label>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </fieldset>

        {channels ? (
          <ChannelsField
            channels={channels}
            value={channelIds}
            noun="post"
            disabled={!canSave}
            onChange={onChannelChange}
          />
        ) : null}

        <div className="flex items-center justify-end gap-2">
          {children}
          {canSave ? (
            <Button type="submit" isLoading={pending}>
              {mode === "create" ? "Create" : "Save"}
            </Button>
          ) : null}
        </div>
      </form>
    </Container>
  )
}
