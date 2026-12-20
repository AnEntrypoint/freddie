# Agent Note: the session sidebar tree is one Tab stop

Status: implemented

## Problem

Every sidebar row carried `tabindex="0"` and every row action button was focusable, so with four sessions in one workspace the sidebar took eleven Tab presses to cross. The rows already declared `tree`/`treeitem` roles and ArrowUp/ArrowDown handling, which promise the composite-widget pattern: one Tab stop, arrows inside.

## Decision

Rows render `tabindex="-1"`. `FreddieWorkspaceBrowser` keeps one tab stop per `role="tree"` below it: the row last focused in that tree (remembered on `focusin`), else the row with `aria-selected="true"`, else the first row. The stop row gets `tabindex="0"`, and the buttons, links and fields whose nearest `treeitem` is a row get the same tabindex as that row, so Tab from the focused row reaches its actions menu or **New session in** button, and the actions of other rows stay out of the Tab order. A `MutationObserver` on the browser reapplies the stops in a microtask after any child-list change, since the tree, flat list, archived list and search results re-render independently of the browser. ArrowUp/ArrowDown now move within the focused row's own tree, and Home/End jump to its ends. Row keydown handlers are unchanged, so Enter and Space on a nested button still reach that button.

## Alternatives considered

**Compute the stop during render and pass it to each row.** Four custom elements render rows on their own schedules and the session row skips re-rendering on equal props, so a render-time stop would need a shared store and a prop on every row; the DOM pass sees exactly what is mounted.

**Use `aria-activedescendant` on the tree.** Focus would stay on the tree container, but the rows contain real buttons the user must reach, and the hover card and removal-focus logic already focus rows directly.

**Leave row actions in the Tab order.** That keeps one stop per row in practice and defeats the change.

## Consequences

Crossing the sidebar takes one Tab per tree. Reaching a row's actions requires arrowing to the row first. Left and Right do not expand or collapse Workspace rows yet; Enter and Space still do.
