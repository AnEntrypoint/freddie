import { Service } from '@freddie/cordis'

const TYPERT_REMOTE_SEGMENT_PATTERN = /^[A-Za-z0-9_$.-]+$/

function isTypertRemoteSegment(value) {
  return value !== '.' && value !== '..' && TYPERT_REMOTE_SEGMENT_PATTERN.test(value)
}

const LOOKUP_FAILURE_BRAND = Symbol.for('freddie.typert.lookup-failure')

const REMOTE_MARKERS = Symbol.for('freddie.typert.remote-markers')

export class TypertLookupFailure extends Error {
  failure

  constructor(failure) {
    super('Typert lookup policy rejected the requested identity')
    this.name = 'TypertLookupFailure'
    this.failure = failure
    Object.defineProperty(this, LOOKUP_FAILURE_BRAND, { value: true })
  }

  static [Symbol.hasInstance](value) {
    return typeof value === 'object' && value !== null && value[LOOKUP_FAILURE_BRAND] === true
  }
}

function markersOf(prototype) {
  return Object.hasOwn(prototype, REMOTE_MARKERS) ? prototype[REMOTE_MARKERS] : undefined
}

function bindTypertRemote(service, serviceKey, options = {}) {
  validateName('service key', serviceKey)
  const namespace = options.namespace ?? serviceKey
  validateName('namespace', namespace)
  return Object.freeze({ service, serviceKey, namespace })
}

export class TypertRemoteService extends Service {
  typertRemote

  constructor(ctx, serviceKey, options = {}) {
    super(ctx, serviceKey)
    this.typertRemote = bindTypertRemote(this, this.name, options)
  }
}

export function Remote(methodOrExportName, context) {
  if (typeof methodOrExportName === 'string') {
    validateName('Remote export name', methodOrExportName)
    return function (_method, decoratorContext) {
      addMarkerInitializer(decoratorContext, { kind: 'direct' }, methodOrExportName)
    }
  }
  if (context === undefined) throw new TypeError('typert-protocol: Remote decorator context is missing')
  addMarkerInitializer(context, { kind: 'direct' })
}


export function remoteMethods(service) {
  const found = new Map()
  for (let prototype = Object.getPrototypeOf(service); prototype !== null; prototype = Object.getPrototypeOf(prototype)) {
    for (const [method, marker] of markersOf(prototype) ?? []) {
      if (!found.has(method)) found.set(method, { method, ...marker })
    }
  }
  return [...found.values()]
}

function addMarkerInitializer(context, invocation, exportName) {
  if (context.private || context.static || typeof context.name !== 'string') {
    throw new TypeError('typert-protocol: Remote decorators require a public instance method with a string name')
  }
  const method = context.name
  context.addInitializer(function () {
    const prototype = Object.getPrototypeOf(this)
    if (prototype === null) {
      throw new TypeError(`typert-protocol: cannot mark Remote method "${method}" on an object without a prototype`)
    }
    mark(prototype, method, invocation, exportName)
  })
}

function mark(prototype, method, invocation, exportName) {
  let table = markersOf(prototype)
  if (table === undefined) {
    table = new Map()
    Object.defineProperty(prototype, REMOTE_MARKERS, { value: table })
  }
  const marker = {
    ...(exportName === undefined || exportName === method ? {} : { exportName }),
    invocation: Object.freeze(invocation),
  }
  const current = table.get(method)
  if (current !== undefined) {
    if (current.exportName === marker.exportName && sameInvocation(current.invocation, invocation)) return
    throw new Error(`typert-protocol: Remote method "${method}" has conflicting invocation markers`)
  }
  table.set(method, Object.freeze(marker))
}

function sameInvocation(left, right) {
  return left.kind === right.kind
    && (left.kind === 'direct' || (right.kind === 'context' && left.context === right.context))
}

function validateName(subject, value) {
  if (!isTypertRemoteSegment(value)) {
    throw new TypeError(`typert-protocol: ${subject} must contain only RPC endpoint segment characters`)
  }
}
