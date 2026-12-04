# SSE end-of-stream: a final data DONE line without a blank line

- The synthetic endpoint (https://api.synthetic.new/openai/v1) sends its last event as `data: [DONE]` and closes the connection without the blank line that terminates an SSE event. A spec-correct parser never dispatches that event, so llm-deepseek reported the turn as "SSE stream ended without [DONE]" after the reply text had arrived.
- parseSse now appends the terminating blank line when the stream ends with a `data: [DONE]` line, and nothing else. Streams that end without that line keep the existing STREAM_CLOSED error (provider-parity.js still records it).
- The default model comes from the agent-default-model row (config provider and model), not from the provider list; the Node web profile reads the same row.
- Live check: the Node web profile with the synthetic endpoint, one-word prompt, reply "pong", turn completed (Input 9.4K tok, Output 40 tok). Result file: /workspace/tmp/freddie-item1/95-turn.json.
