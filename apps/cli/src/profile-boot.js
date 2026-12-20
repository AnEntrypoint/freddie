import { process } from '@freddie/freddie-runtime/process'
import { existsSync, readdirSync, writeFileSync } from '@freddie/freddie-runtime/fs'
import { join, relative, resolve } from '@freddie/freddie-runtime/path'
import { fileURLToPath, pathToFileURL } from '@freddie/freddie-runtime/url'
import {
  boot,
  COMPOSITION_ERROR_CODE,
  composeEntries,
  healProfilesModuleFallback,
  installFailLoud,
  loadOptionalPatches,
  loadOverlayPatches,
  loadProfile,
  PROFILE_PATCH_FILENAME,
  watchUserPatches,
} from '@freddie/freddie-app-boot'
import { resolveFreddieHome } from '@freddie/freddie-home-paths'
import { ModuleLoader } from '@freddie/cordis-plugin-loader'
import { Logger } from '@freddie/cordis'

const LOGGER_ERROR_LEVEL = 0

function exportLoggerErrorsToStderr(ctx) {
  const exporter = {
    levels: { default: LOGGER_ERROR_LEVEL },
    export: (message) => {
      process.stderr.write(`${NAME}: [${message.name}] ${Logger.format(exporter, message)}\n`)
    },
  }
  ctx.logger.exporter(exporter)
}

const reloadsModules = internal => internal !== undefined && internal.hot !== false

const FiberState = { PENDING: 0, LOADING: 1, ACTIVE: 2, FAILED: 3, DISPOSED: 4, UNLOADING: 5 }

const SHIPPED_PRESET_ROOT = fileURLToPath(new URL('../config/agent-presets/', import.meta.url))

const WORKSPACE_ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const WORKSPACE_PACKAGES_DIR = join(WORKSPACE_ROOT, 'packages')
const WORKSPACE_FRAMEWORK_DIR = join(WORKSPACE_ROOT, 'framework')

function findSrcDirs(root) {
  const dirs = []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'node_modules') continue
    const full = join(root, entry.name)
    if (entry.name === 'src') { dirs.push(full); continue }
    dirs.push(...findSrcDirs(full))
  }
  return dirs
}

import { FREDDIE_LAUNCH_ENVIRONMENT_KEY } from '@freddie/freddie-launch-environment'
import { provideCmdline } from '@freddie/freddie-cmdline'
import { createProcessShutdown } from './process-shutdown.js'
import { onLauncherExit } from './launch.js'

const NAME = 'freddie'

export function homePatchPath() {
  return join(resolveFreddieHome(), PROFILE_PATCH_FILENAME)
}

export const INSTALL_ANCHOR = fileURLToPath(new URL('../package.json', import.meta.url))

const PROFILE_ROOT_CONFIG = `# freddie profile root — an empty entry list. The tree is composed as patches:
# each bundle in package.json's freddie.profile.bundles, then cordis.patch.yml, then any
# --patch overlays. Edit cordis.patch.yml, not this file.
[]
`

export const PROFILE_ROOT_FILENAME = 'cordis.yml'

export function exitOnCompositionError(compose) {
  try {
    return compose()
  } catch (error) {
    if (error?.code !== COMPOSITION_ERROR_CODE) throw error
    process.stderr.write(`${error.message}\n`)
    return process.exit(1)
  }
}

export function prepareProfile(name, userLayer = true) {
  healProfilesModuleFallback(INSTALL_ANCHOR)
  const profile = loadProfile(NAME, name, INSTALL_ANCHOR, undefined, { userLayer })
  writeFileSync(join(profile.dir, PROFILE_ROOT_FILENAME), PROFILE_ROOT_CONFIG)
  return profile
}

function allPatches(composed) {
  return [
    ...composed.bundlePatches,
    ...composed.profile.patches,
    ...composed.homePatches,
    ...composed.overlays,
  ]
}

function findComposedRow(entries, id) {
  for (const entry of entries) {
    if (entry?.id === id) return entry
    const inserted = entry?.insert
    if (inserted !== undefined) {
      const nested = findComposedRow(Array.isArray(inserted) ? inserted : [inserted], id)
      if (nested !== undefined) return nested
    }
  }
}

function composeProfile(name, patchFiles) {
  const profile = prepareProfile(name)
  const homePatches = loadOptionalPatches(NAME, homePatchPath()) ?? []
  const overlays = patchFiles.flatMap(file => loadOverlayPatches(NAME, resolve(file)))
  const bundlePatches = profile.layers.flatMap(layer => layer.patches)
  const rows = new Map()
  for (const row of composeEntries([bundlePatches, profile.patches, homePatches, overlays])) {
    if (typeof row.id === 'string') rows.set(row.id, row)
  }
  const composedOverlays = [...overlays]
  if (rows.has('agent-presets')) {
    composedOverlays.push({
      id: 'agent-presets',
      config: {
        ...(rows.get('agent-presets')?.config ?? {}),
        roots: [{ path: SHIPPED_PRESET_ROOT, trust: 'system' }],
      },
    })
  }
  const hmrRow = rows.get('hmr') ?? findComposedRow(bundlePatches, 'hmr')
  let deferredHmrRoots
  if (hmrRow !== undefined && hmrRow.disabled !== true && !reloadsModules(ModuleLoader.fromInternal())) {
    composedOverlays.push({ id: 'hmr', disabled: true })
  } else if (hmrRow !== undefined && hmrRow.disabled !== true && existsSync(WORKSPACE_PACKAGES_DIR)) {
    const config = {
      ...(hmrRow.config ?? {}),
      base: pathToFileURL(WORKSPACE_ROOT).href,
      root: [],
    }
    if (rows.has('hmr')) composedOverlays.push({ id: 'hmr', config })
    else bundlePatches.push({ id: 'hmr', config })
    deferredHmrRoots = () => [
      ...findSrcDirs(WORKSPACE_PACKAGES_DIR),
      ...findSrcDirs(join(WORKSPACE_ROOT, 'apps')),
      ...existsSync(WORKSPACE_FRAMEWORK_DIR) ? findSrcDirs(WORKSPACE_FRAMEWORK_DIR) : [],
    ].map(dir => relative(WORKSPACE_ROOT, dir).split('\\').join('/'))
  }
  return { profile, bundlePatches, homePatches, overlays: composedOverlays, rows, deferredHmrRoots }
}

function suppressShutdownError(ctx, signal, error) {
  if (signal.aborted) return
  if (ctx.fiber.state !== FiberState.ACTIVE || ctx.get('loader') === undefined) return
  throw error
}

async function quiesceAgents(ctx) {
  const agents = ctx.fiber.state === FiberState.ACTIVE ? ctx.get('agents') : undefined
  if (agents === undefined) return
  const live = agents.list()
  for (const agent of live) agent.cancel({ kind: 'disposed' })
  await Promise.all(live.map(agent => agent.whenIdle()))
}

async function disposeApp(ctx) {
  if (ctx === undefined) return
  await quiesceAgents(ctx)
  await ctx.fiber.dispose()
}

export async function runProfile(options) {
  const composed = exitOnCompositionError(() => composeProfile(options.profile, options.patchFiles))
  const app = {}
  const shutdown = createProcessShutdown(() => disposeApp(app.current))
  const signalShutdown = new AbortController()
  const interrupt = (code) => {
    signalShutdown.abort()
    shutdown.interrupt(code)
  }
  const terminatedCode = options.profile === 'web' ? 0 : 143
  process.on('SIGTERM', () => { interrupt(terminatedCode) })
  process.on('SIGINT', () => { interrupt(130) })
  onLauncherExit(process, () => {
    signalShutdown.abort()
    void shutdown.shutdown(terminatedCode)
  })
  installFailLoud(NAME, process, () => disposeApp(app.current))

  const rootConfig = join(composed.profile.dir, PROFILE_ROOT_FILENAME)
  const composeLive = () => structuredClone([
    ...composed.profile.layers.flatMap(layer => loadOptionalPatches(NAME, layer.patchPath) ?? []),
    ...loadOptionalPatches(NAME, composed.profile.patchPath) ?? [],
    ...loadOptionalPatches(NAME, homePatchPath()) ?? [],
    ...composed.overlays,
  ])
  const ctx = await boot(NAME, rootConfig, structuredClone(allPatches(composed)), (hostCtx) => {
    app.current = hostCtx
    exportLoggerErrorsToStderr(hostCtx)
    hostCtx.provide(FREDDIE_LAUNCH_ENVIRONMENT_KEY, options.environment)
    provideCmdline(hostCtx, {
      args: options.args,
      exit: code => void shutdown.shutdown(code),
    })
  })
  app.current = ctx
  const loader = ctx.get('loader')
  if (loader !== undefined) loader.exit = () => { void shutdown.interrupt(75) }
  if (!signalShutdown.signal.aborted
    && ctx.fiber.state === FiberState.ACTIVE
    && ctx.get('loader') !== undefined
    && reloadsModules(ctx.loader.internal)) {
    try {
      if (ctx.get('hmr') !== undefined && composed.deferredHmrRoots !== undefined) {
        ctx.hmr.watchRoots(composed.deferredHmrRoots())
      }
      if (ctx.get('hmr') === undefined) {
        if (ctx.get('timer') === undefined) {
          await ctx.loader.create({ name: '@freddie/cordis-plugin-timer' })
        }
        await ctx.loader.create({ name: '@freddie/cordis-plugin-hmr', config: { root: [] } })
      }
      for (const layer of composed.profile.layers) {
        await watchUserPatches(ctx, {
          binName: NAME,
          filename: layer.patchPath,
          compose: composeLive,
        })
      }
      await watchUserPatches(ctx, {
        binName: NAME,
        filename: composed.profile.patchPath,
        compose: composeLive,
      })
      await watchUserPatches(ctx, {
        binName: NAME,
        filename: homePatchPath(),
        compose: composeLive,
      })
    } catch (error) {
      suppressShutdownError(ctx, signalShutdown.signal, error)
    }
  }
  return { ctx, shutdown }
}
