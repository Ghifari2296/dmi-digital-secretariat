import { z } from 'zod';
import { validNewPassword } from './security.js';

export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Data yang dikirim belum valid.', result.error.issues.map(issue => ({
      field: issue.path.join('.'),
      message: issue.message,
    })));
  }
  return result.data;
}

export const idParam = z.string().trim().min(1).max(100);
export const statusEnum = z.enum(['Planned', 'Active', 'Completed', 'Cancelled']);
export const activityStatusEnum = z.enum(['Planned', 'Ongoing', 'Completed', 'Cancelled']);
export const meetingStatusEnum = z.enum(['Planned', 'Ongoing', 'Completed', 'Cancelled']);
export const userStatusEnum = z.enum(['Active', 'Inactive']);
export const memberRoleEnum = z.enum(['PIC', 'Member', 'Supervisor']);
export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Gunakan format tanggal YYYY-MM-DD.').refine(value => {
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}, 'Tanggal tidak valid.');
export const timestampSchema = z.string().trim().max(40)
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/, 'Gunakan tanggal/waktu ISO 8601 dengan zona waktu, misalnya 2026-11-01T09:00:00+07:00.')
  .refine(value => dateSchema.safeParse(value.slice(0, 10)).success && !Number.isNaN(Date.parse(value)), 'Tanggal/waktu tidak valid.')
  .transform(value => new Date(value).toISOString());
export const boundedText = (max = 2000) => z.string().trim().max(max);

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
}).strict();

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: emailSchema,
  password: z.string().refine(validNewPassword, 'Password minimal 12 karakter dan maksimal 72 byte UTF-8.'),
  role_id: z.string().trim().min(1).max(100),
  phone: boundedText(40).optional().default(''),
  division: boundedText(120).optional().default(''),
  status: userStatusEnum.optional().default('Active'),
}).strict();

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: emailSchema.optional(),
  role_id: z.string().trim().min(1).max(100).optional(),
  phone: boundedText(40).optional(),
  division: boundedText(120).optional(),
  status: userStatusEnum.optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'Setidaknya satu field harus diubah.');

export const updateOwnProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: emailSchema.optional(),
  phone: boundedText(40).optional(),
  division: boundedText(120).optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'Setidaknya satu field harus diubah.');

export const changePasswordSchema = z.object({
  current_password: z.string().min(1).max(128),
  new_password: z.string().refine(validNewPassword, 'Password minimal 12 karakter dan maksimal 72 byte UTF-8.'),
}).strict().refine(value => value.current_password !== value.new_password, {
  message: 'Password baru harus berbeda dari password saat ini.',
  path: ['new_password'],
});

const programObjectSchema = z.object({
  program_name: z.string().trim().min(2).max(180),
  description: boundedText(5000).optional().default(''),
  start_date: dateSchema,
  end_date: dateSchema,
  status: statusEnum.optional().default('Planned'),
}).strict();
export const createProgramSchema = programObjectSchema.refine(value => value.end_date >= value.start_date, {
  message: 'Tanggal selesai tidak boleh sebelum tanggal mulai.', path: ['end_date'],
});
export const updateProgramSchema = programObjectSchema.extend({
  description: boundedText(5000),
  status: statusEnum,
}).partial().strict()
  .refine(value => Object.keys(value).length > 0, 'Setidaknya satu field harus diubah.')
  .refine(value => !value.start_date || !value.end_date || value.end_date >= value.start_date, {
    message: 'Tanggal selesai tidak boleh sebelum tanggal mulai.', path: ['end_date'],
  });

export const createMemberSchema = z.object({
  user_id: z.string().trim().min(1).max(100),
  member_role: memberRoleEnum.optional().default('Member'),
}).strict();
export const updateMemberSchema = z.object({
  member_role: memberRoleEnum,
}).strict();

const activityObjectSchema = z.object({
  program_id: z.string().trim().min(1).max(100),
  activity_name: z.string().trim().min(2).max(180),
  description: boundedText(5000).optional().default(''),
  location: boundedText(250).optional().default(''),
  start_datetime: timestampSchema,
  end_datetime: timestampSchema,
  status: activityStatusEnum.optional().default('Planned'),
}).strict();
export const createActivitySchema = activityObjectSchema.refine(value => Date.parse(value.end_datetime) >= Date.parse(value.start_datetime), {
  message: 'Waktu selesai tidak boleh sebelum waktu mulai.', path: ['end_datetime'],
});
export const updateActivitySchema = activityObjectSchema.extend({
  description: boundedText(5000),
  location: boundedText(250),
  status: activityStatusEnum,
}).partial().strict()
  .refine(value => Object.keys(value).length > 0, 'Setidaknya satu field harus diubah.')
  .refine(value => !value.start_datetime || !value.end_datetime || Date.parse(value.end_datetime) >= Date.parse(value.start_datetime), {
    message: 'Waktu selesai tidak boleh sebelum waktu mulai.', path: ['end_datetime'],
  });
export const progressSchema = z.object({
  percentage: z.number().min(0).max(100),
  description: boundedText(3000).optional().default(''),
}).strict();

export const createMeetingSchema = z.object({
  program_id: z.string().trim().min(1).max(100).nullable().optional().default(null),
  title: z.string().trim().min(2).max(180),
  description: boundedText(5000).optional().default(''),
  meeting_date: timestampSchema,
  location: boundedText(250).optional().default(''),
  status: meetingStatusEnum.optional().default('Planned'),
}).strict();
export const updateMeetingSchema = createMeetingSchema.extend({
  program_id: idParam.nullable(),
  description: boundedText(5000),
  location: boundedText(250),
  status: meetingStatusEnum,
}).partial().strict().refine(value => Object.keys(value).length > 0, 'Setidaknya satu field harus diubah.');

export const createAttendanceSchema = z.object({
  user_id: z.string().trim().min(1).max(100).nullable().optional().default(null),
  participant_name: z.string().trim().min(2).max(160).optional(),
  phone: boundedText(40).optional().default(''),
  institution: boundedText(180).optional().default(''),
  position: boundedText(180).optional().default(''),
}).strict();

const documentObjectSchema = z.object({
  program_id: z.string().trim().min(1).max(100).nullable().optional().default(null),
  activity_id: z.string().trim().min(1).max(100).nullable().optional().default(null),
  meeting_id: z.string().trim().min(1).max(100).nullable().optional().default(null),
  document_name: z.string().trim().min(2).max(180),
  document_type: z.string().trim().min(2).max(80),
  drive_url: z.string().trim().url().max(2000),
}).strict();
export const createDocumentSchema = documentObjectSchema.refine(value => value.program_id || value.activity_id || value.meeting_id, {
  message: 'Dokumen harus dihubungkan ke program, kegiatan, atau rapat.', path: ['program_id'],
});
export const updateDocumentSchema = documentObjectSchema.extend({
  program_id: idParam.nullable(),
  activity_id: idParam.nullable(),
  meeting_id: idParam.nullable(),
}).partial().strict()
  .refine(value => Object.keys(value).length > 0, 'Setidaknya satu field harus diubah.');
