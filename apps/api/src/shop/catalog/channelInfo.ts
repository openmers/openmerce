import { base } from "../../orpc/base"

/** `shop.catalog.channelInfo`: the resolved channel's code, default language and available languages. */
export const getChannelInfo = base.shop.catalog.channelInfo.handler(({ context }) => ({
  code: context.ctx.channel.code,
  defaultLang: context.ctx.channel.defaultLang,
  langs: [...context.ctx.channel.langs],
}))
