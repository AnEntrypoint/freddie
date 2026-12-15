import { createRequire } from '@freddie/freddie-runtime/module'

const require = createRequire(import.meta.url)

let loaded

const load = () => (loaded ??= require('sharp'))

const sharp = (...args) => load()(...args)

Object.defineProperty(sharp, 'kernel', { get: () => load().kernel })

export default sharp
