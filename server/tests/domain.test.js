import test from 'node:test';
import assert from 'node:assert/strict';
import { getUpcomingMeetings } from '../../src/domain.js';

test('upcoming meetings exclude past planned, completed, cancelled and invalid-date records', () => {
  const now = new Date('2026-12-04T12:00:00.000Z');
  const meetings = [
    { meeting_id: 'past', meeting_date: '2026-12-04T09:00:00.000Z', status: 'Planned' },
    { meeting_id: 'ongoing', meeting_date: '2026-12-04T10:00:00.000Z', status: 'Ongoing' },
    { meeting_id: 'today', meeting_date: '2026-12-04T12:30:00.000Z', status: 'Planned' },
    { meeting_id: 'future', meeting_date: '2026-12-05T09:00:00.000Z', status: 'Planned' },
    { meeting_id: 'completed', meeting_date: '2026-12-06T09:00:00.000Z', status: 'Completed' },
    { meeting_id: 'cancelled', meeting_date: '2026-12-07T09:00:00.000Z', status: 'Cancelled' },
    { meeting_id: 'invalid', meeting_date: 'not-a-date', status: 'Planned' },
  ];
  assert.deepEqual(getUpcomingMeetings(meetings, now).map(meeting => meeting.meeting_id), ['ongoing', 'today', 'future']);
});

test('upcoming meeting calculation accepts numeric timestamps and rejects invalid reference times', () => {
  const now = Date.parse('2026-12-04T12:00:00.000Z');
  const meetings = [{ meeting_id: 'future', meeting_date: '2026-12-05T09:00:00.000Z', status: 'Planned' }];
  assert.equal(getUpcomingMeetings(meetings, now).length, 1);
  assert.throws(() => getUpcomingMeetings(meetings, Number.NaN), /Waktu acuan/);
});
