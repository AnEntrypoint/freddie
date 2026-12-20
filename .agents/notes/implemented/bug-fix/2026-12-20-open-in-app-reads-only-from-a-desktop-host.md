# Agent Note: Open In reads only from a host that can open paths

Status: implemented

## Problem

`freddie-client-ui-open-in-app` fetched the absolute path `/open-in-app/apps` on every page load. Only `freddie-host-open-in-app` on the Node web server answers it. In-browser Freddie deployments reuse the Web client's plugins but reach their host only through the client transport (`/api`), so the fetch went to the static origin and every page load logged `Failed to load resource: ... 404` for `/open-in-app/apps`. The same happened in a Node composition without the host row: with the host row disabled and the gateway's `nativeOpen: false`, a live `freddie web` page logged `http 404 /open-in-app/apps` and the console error.

## Decision

The client gates its first read on the same facts other native-desktop actions use: the connection must be loopback and the host description, read over the client transport, must report `canOpenPath: true`. The controller waits for the first host description and otherwise resolves an empty catalog without a request. The plugin now injects `connection`.

## Alternatives considered

**Move the three routes onto the API gateway.** It would make the catalog reachable through every transport, but an in-browser host has no desktop applications to list or launch, and the icon route serves binary images that `<img>` tags load directly. The capability flag already says whether the host can hand anything to a desktop.

**Leave the plugin out of in-browser compositions.** Those compositions are built from the Web client's plugin list in other repositories, and the client would still 404 in any Node composition that omits the host row.

## Consequences

Live `freddie web` with the host row disabled and `nativeOpen: false`: no request to `/open-in-app/*` and no console error. With `nativeOpen: true` and the host row mounted, the page still reads `/open-in-app/apps` (200). A desktop host whose platform probe reports `canOpenPath: false` no longer shows the control; such a host could not reliably open the directory anyway, and `nativeOpen: true` overrides the probe.
