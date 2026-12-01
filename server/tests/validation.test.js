import test from 'node:test';
import assert from 'node:assert/strict';
import { dateSchema, timestampSchema, createProgramSchema, createActivitySchema, progressSchema, createDocumentSchema, createUserSchema } from '../validation.js';
test('calendar dates and ISO timestamp offsets are normalized and validated',()=>{
  assert.equal(dateSchema.safeParse('2026-02-30').success,false);
  assert.equal(timestampSchema.parse('2026-12-01T09:00:00+07:00'),'2026-12-01T02:00:00.000Z');
  assert.equal(timestampSchema.safeParse('2026-12-01T09:00:00').success,false);
});
test('business constraints and mass assignment',()=>{
  assert.equal(createProgramSchema.safeParse({program_name:'Test',start_date:'2026-12-02',end_date:'2026-12-01'}).success,false);
  assert.equal(createActivitySchema.safeParse({activity_name:'Test'}).success,false);
  for(const value of [-1,101,NaN,'50']) assert.equal(progressSchema.safeParse({percentage:value}).success,false);
  assert.equal(progressSchema.safeParse({percentage:75}).success,true);
  assert.equal(createDocumentSchema.safeParse({document_name:'Test',document_type:'Memo',drive_url:'https://drive.google.com'}).success,false);
  assert.equal(createUserSchema.safeParse({name:'Test',email:'test@example.test',password:'a'.repeat(73),role_id:'role-staff'}).success,false);
});
