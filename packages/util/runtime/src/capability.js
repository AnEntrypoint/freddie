export async function hasModule(specifier) {
  try {
    await import(specifier)
    return true
  } catch {
    return false
  }
}
