# Agent Note: pictures in tool results reach the model

Status: implemented

## Problem

A tool such as `desktop` or `read_image` answers with an `image` block that holds an attachment reference. `agent-gm` is the only request path of a turn and dropped those pictures twice: the result of a call just made was reduced to its text, and a picture from the history was forwarded to gm-lib with no media type and no bytes. A model was told about a picture it could never see.

## Decision

`agent-gm` reads the bytes through `ctx.attachments.readImage` where it converts messages for gm-lib, both for the history of each request and for the results of the calls it just ran. The log keeps the reference only. gm-lib already handles a model that refuses pictures.

## Alternatives considered

**Resolve the bytes in the tool and put them in the result.** Base64 in session events, which the attachment seam exists to prevent.

**`readImageRequest` with a route-sized policy.** The stored picture is already normalized, and a page's attachment store derives no request versions.

**Send pictures only to models that declare image input.** The engine's routes declare no modalities, and gm-lib already retries without pictures when a model refuses them.

## Consequences

Requests with pictures are larger and each picture is sent again for as long as it stays in the history. Pictures attached by a user are still not sent.

## Verification

`packages/core/agent-gm/test/engine-scripted.mjs` checks the request bodies for an earlier and a new tool-result picture. thebird's page was driven against a real Freefall with a stand-in model server that received the screenshots.
