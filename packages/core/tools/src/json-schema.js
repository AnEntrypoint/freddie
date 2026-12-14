import { HarnessError } from '@freddie/freddie-llm'
import * as gmSchema from 'gm-lib/schema'

export { isJsonSchemaRecord, isPlainJsonArray } from 'gm-lib/schema'

export class JsonSchemaError extends HarnessError {
  constructor(violations) {
    super(`unsupported JSON schema: ${violations.join('; ')}`, 'UNSUPPORTED_SCHEMA')
    this.name = 'JsonSchemaError'
    this.violations = violations
  }
}

const asHarnessError = (check) => (schema) => {
  try {
    check(schema)
  } catch (error) {
    if (error instanceof gmSchema.JsonSchemaError) throw new JsonSchemaError(error.violations)
    throw error
  }
}

export const assertSupportedJsonSchema = asHarnessError(gmSchema.assertSupportedJsonSchema)

export const assertObjectJsonSchema = asHarnessError(gmSchema.assertObjectJsonSchema)

export const validateJsonSchemaValue = gmSchema.validateJsonSchemaValue
