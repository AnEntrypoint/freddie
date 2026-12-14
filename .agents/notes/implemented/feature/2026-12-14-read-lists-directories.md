# `read` on a directory returns its entries

## Problem

`read` on a directory threw `FS_NOT_REGULAR_FILE` with the listing appended to the message. The conversation showed a red error card cut off after "Its contents:", and the model had to spend a turn on a second call to see what the error already knew. The agent hits this whenever it points `read` at a workspace root, so it surfaced in nearly every first exploration turn.

## Decision

`read` returns the directory's entries as a successful result: numbered lines, directories marked with a trailing `/`, hidden names and `node_modules` omitted, wrapped as `<type>directory</type>` with an "End of directory" footer, paged by `offset` and `limit`. The output value gains an optional `directory: true`; the file read-card presenter only matches `<type>file</type>`, so a directory renders as the generic card. No `fs/observed` state is recorded for a directory (observations track file versions for edit staleness). `read_image` on a directory stays an error.

## Rejected

- A second tool for listing: the model already reaches for `read` on a directory, and `glob` and `grep` cover recursive and pattern search.
- Keeping the error result and fixing only the card truncation: the model still pays an error turn for information the tool had.

## Verification

Headless profile against a scripted OpenAI-compatible stub (dummy key): the tool result for a directory, a nested directory, a missing path and a file, read from the request the stub received.
