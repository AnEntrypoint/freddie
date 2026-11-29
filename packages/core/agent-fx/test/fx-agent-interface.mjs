let observed
try {
  const module = await import('fx:host/agent')
  observed = { agent: typeof module.agent, persistence: typeof module.persistence }
} catch (error) {
  observed = { agent: 'missing', error: String(error.message).slice(0, 160) }
}
console.log(JSON.stringify(observed))
