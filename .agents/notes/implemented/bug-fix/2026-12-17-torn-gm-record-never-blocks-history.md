# A torn gm record never blocks loading a session

Reopening or refreshing the page showed `Failed to load history: history unavailable for session "…": SyntaxError: Expected ',' or '}' after property value in JSON at position 59` and the session stayed unopenable. Loading a stored session calls `gmSessions.tail`, which parses the gm-lib mirror record (`.gm/sessions/<id>.json`). gm-lib writes that file non-atomically and several windows of the page share one file system, so a read could meet a half-written record. The mirror is derived from the Freddie log, which was intact.

`GmSessions.load` now treats a record that is not valid JSON as absent and logs a warning naming the session. `tail` returns no extra events and the next step or turn end rewrites the record from the log, so the damage heals itself. Other failures still propagate.
