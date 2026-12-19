export const COMPOSITION_ERROR_CODE = 'FREDDIE_COMPOSITION'

export function compositionError(message) {
  const error = new Error(message)
  error.code = COMPOSITION_ERROR_CODE
  return error
}
