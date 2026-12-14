import manifest from '../package.json' with { type: 'json' }

const { version } = manifest

export const APP_IDENTITY = {
  product: 'freddie',
  version,
  url: 'https://github.com/lanmower/freddie',
}

export function userAgent(identity = APP_IDENTITY) {
  return `${identity.product}/${identity.version} (+${identity.url})`
}

export function attributionHeaders(identity = APP_IDENTITY) {
  return { 'user-agent': userAgent(identity) }
}
