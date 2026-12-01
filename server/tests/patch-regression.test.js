import test from 'node:test';
import assert from 'node:assert/strict';

import {
  updateProgramSchema,
  updateActivitySchema,
  updateMeetingSchema,
  updateDocumentSchema,
} from '../validation.js';

test('Partial updates preserve omitted fields', () => {
  const cases = [
    [updateProgramSchema, { program_name: 'Updated program' }],
    [updateActivitySchema, { activity_name: 'Updated activity' }],
    [updateMeetingSchema, { title: 'Updated meeting' }],
    [updateDocumentSchema, { document_name: 'Updated document' }],
  ];

  for (const [schema, input] of cases) {
    assert.deepEqual(schema.parse(input), input);
    assert.equal(schema.safeParse({}).success, false);
    assert.equal(schema.safeParse({
      ...input, unknown_field: true
    }).success, false);
  }

  assert.deepEqual(
    updateMeetingSchema.parse({ program_id: null }),
    { program_id: null }
  );
});
