const TERMINAL_MEETING_STATUSES = new Set(['Completed', 'Cancelled']);

/**
 * Return meetings that have not ended yet, plus meetings explicitly marked
 * Ongoing. Invalid dates and terminal statuses are excluded.
 */
export function getUpcomingMeetings(meetings = [], now = Date.now()) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(nowMs)) throw new TypeError('Waktu acuan harus berupa Date atau timestamp yang valid.');

  return meetings
    .filter(meeting => {
      if (!meeting || TERMINAL_MEETING_STATUSES.has(meeting.status)) return false;
      const startsAt = Date.parse(meeting.meeting_date);
      return Number.isFinite(startsAt) && (startsAt >= nowMs || meeting.status === 'Ongoing');
    })
    .sort((a, b) => Date.parse(a.meeting_date) - Date.parse(b.meeting_date));
}
