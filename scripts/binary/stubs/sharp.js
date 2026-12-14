const unavailable = () => {
  throw new Error('sharp is not available in the single-file binary: image attachments cannot be decoded or resized')
}

const sharp = Object.assign(unavailable, { kernel: new Proxy({}, { get: (_, name) => String(name) }) })

export default sharp
