# Agent Note: the provider editor keeps one model-catalog element

Status: implemented

## Problem

`ProviderEditor` rendered the custom model catalog with `h(DeepSeekModelsEditor, …)`, a function that created a new `freddie-deepseek-models-editor` element on every render. A model row's inputs commit on `change`, which re-renders the provider editor, so leaving a field with Tab replaced the whole catalog: focus fell to the document and the display name typed next went nowhere. In a live Settings → Models run, adding `hf:zai-org/GLM-5.3` and tabbing to its display name saved the model with no name. Each re-render also dropped the catalog's own state, such as an expanded Capacities row or a half-typed capacity.

## Decision

`ProviderEditor` holds the catalog element and updates it through the exported `renderDeepSeekModelsEditor(el, props)`, the same retained-element pattern the menus and modals use. The function-component export is gone.

## Alternatives considered

**Commit row edits on `input`.** It would re-render on every keystroke and still replace the element, so focus would move on the first character instead.

## Consequences

Tab order through a model row works, and the catalog's expanded rows and in-progress capacity text survive edits elsewhere in the provider editor.
