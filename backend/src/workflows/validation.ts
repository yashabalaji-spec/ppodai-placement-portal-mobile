import { z } from 'zod';

export const departmentCodeSchema = z.enum([
  'CSE', 'ISE', 'AIML', 'AIDS', 'ECE', 'EEE',
  'ME', 'CV', 'CS-AIML', 'AE', 'MBA', 'M.Tech',
]);

export const studentRegistrationSchema = z.object({
  name: z.string().trim().min(3).max(150),
  identifier: z.string().trim().min(3).max(50),
  collegeEmail: z.string().trim().email(),
  personalEmail: z.string().trim().email().optional(),
  mobile: z.string().trim().regex(/^\d{10}$/),
  departmentCode: departmentCodeSchema,
  batch: z.string().trim().min(3).max(20),
  admissionYear: z.number().int().min(2000).max(2100),
  password: z.string().min(12).max(128),
}).strict();

export const studentProfileSchema = z.object({
  usn: z.string().trim().min(3).max(50),
  fullName: z.string().trim().min(3).max(150),
  dateOfBirth: z.string().date().optional(),
  gender: z.enum(['female', 'male', 'non_binary', 'prefer_not_to_say']).optional(),
  collegeEmail: z.string().trim().email(),
  personalEmail: z.string().trim().email().optional(),
  mobile: z.string().trim().regex(/^\d{10}$/),
  departmentCode: departmentCodeSchema,
  batch: z.string().trim().min(3).max(20),
  admissionYear: z.number().int().min(2000).max(2100),
  graduationYear: z.number().int().min(2000).max(2100).optional(),
  ugDegree: z.string().trim().min(2).max(100),
  mastersDegree: z.string().trim().max(100).optional(),
  mastersSpecialization: z.string().trim().max(150).optional(),
  tenthPercentage: z.number().min(0).max(100).nullable().optional(),
  twelfthPercentage: z.number().min(0).max(100).nullable().optional(),
  careerSummary: z.string().trim().max(3000).optional(),
  diplomaQualification: z.record(z.string(), z.unknown()).optional(),
  careerExperience: z.record(z.string(), z.unknown()).optional(),
  address: z.string().trim().max(500).optional(),
  cgpa: z.number().min(0).max(10),
  activeBacklogs: z.number().int().min(0).max(20),
}).strict();

export const studentProfilePatchSchema = z.object({
  phone: z.string().trim().max(32).optional(),
  cgpa: z.number().min(0).max(10).optional(),
  semester: z.number().int().min(1).max(12).optional(),
  academicData: z.object({
    ugDegree: z.string().trim().max(100).nullable().optional(),
    masterDegree: z.string().trim().max(100).nullable().optional(),
    mastersSpecialization: z.string().trim().max(150).nullable().optional(),
    tenthPercentage: z.number().min(0).max(100).nullable().optional(),
    twelfthPercentage: z.number().min(0).max(100).nullable().optional(),
  }).strict().optional(),
  personalData: z.object({
    dateOfBirth: z.string().date().nullable().optional(),
    gender: z.enum(['female', 'male', 'non_binary', 'prefer_not_to_say']).nullable().optional(),
    address: z.string().trim().max(500).nullable().optional(),
    personalEmail: z.string().trim().email().max(254).or(z.literal('')).nullable().optional(),
  }).strict().optional(),
  careerSummary: z.string().trim().max(3000).nullable().optional(),
  diplomaQualification: z.record(z.string(), z.unknown()).optional(),
  careerExperience: z.record(z.string(), z.unknown()).optional(),
  links: z.object({
    github: z.string().trim().url().max(2048).or(z.literal('')).optional(),
    linkedin: z.string().trim().url().max(2048).or(z.literal('')).optional(),
  }).strict().optional(),
  portfolioEntries: z.array(z.object({
    id: z.string().uuid().optional(),
    type: z.enum(['skill', 'project', 'internship', 'research', 'achievement', 'certification']),
    data: z.record(z.string(), z.unknown()),
  }).strict()).max(100).optional(),
  deletedPortfolioEntryIds: z.array(z.string().uuid()).max(100).optional(),
}).strict().refine(value => Object.keys(value).length > 0, {
  message: 'At least one profile field is required.',
});

export const resumeSchema = z.object({
  title: z.string().trim().min(1).max(150),
  templateCode: z.enum(['professional', 'modern']),
  summary: z.string().trim().min(20).max(3000),
  githubUrl: z.string().trim().url().optional().or(z.literal('')),
  linkedinUrl: z.string().trim().url().optional().or(z.literal('')),
}).strict();

export const resumePdfSchema = z.object({
  fullName: z.string().trim().min(3).max(150),
  summary: z.string().trim().min(20).max(3000),
  email: z.string().trim().email(),
  mobile: z.string().trim().regex(/^\d{10}$/),
  education: z.string().trim().min(5).max(1000),
  skills: z.array(z.string().trim().min(1).max(100)).max(100),
  projects: z.array(z.string().trim().min(1).max(300)).max(50),
  internships: z.array(z.string().trim().min(1).max(300)).max(50),
  certifications: z.array(z.string().trim().min(1).max(300)).max(50),
  achievements: z.array(z.string().trim().min(1).max(300)).max(50),
  githubUrl: z.string().trim().url().optional().or(z.literal('')),
  linkedinUrl: z.string().trim().url().optional().or(z.literal('')),
}).strict();

export const driveQuestionSchema = z.object({
  prompt: z.string().trim().min(1).max(2000),
  answerType: z.enum(['text', 'number', 'boolean', 'single_choice', 'multiple_choice']),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(300)).max(100).default([]),
}).strict().superRefine((question, context) => {
  if (
    (question.answerType === 'single_choice' || question.answerType === 'multiple_choice') &&
    question.options.length === 0
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Choice questions must include at least one option.',
      path: ['options'],
    });
  }
  if (new Set(question.options).size !== question.options.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Question options must be unique.',
      path: ['options'],
    });
  }
});

const driveDetailsObjectSchema = z.object({
  companyId: z.string().uuid(),
  roleTitle: z.string().trim().min(1).max(200),
  description: z.string().max(10000).default(''),
  venue: z.string().trim().max(500).default(''),
  campus: z.string().trim().max(200).default(''),
  timezone: z.string().trim().min(1).max(80),
  registrationOpensAt: z.string().datetime({ offset: true }),
  registrationDeadline: z.string().datetime({ offset: true }),
  minCgpa: z.number().min(0).max(10).default(0),
  maxActiveBacklogs: z.number().int().min(0).max(100).default(0),
  minTenthPercentage: z.number().min(0).max(100).nullable().optional(),
  minTwelfthPercentage: z.number().min(0).max(100).nullable().optional(),
  bondRequired: z.boolean().default(false),
  bondDetails: z.string().trim().max(5000).default(''),
  departmentCodes: z.array(departmentCodeSchema).max(12).min(1),
  questions: z.array(driveQuestionSchema).max(15).default([]),
}).strict();

function validateDriveDetails(
  drive: z.infer<typeof driveDetailsObjectSchema>,
  context: z.RefinementCtx,
) {
  if (new Date(drive.registrationDeadline) <= new Date(drive.registrationOpensAt)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Registration deadline must be after the opening time.',
      path: ['registrationDeadline'],
    });
  }
  if (drive.bondRequired && !drive.bondDetails.trim()) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Bond details are required when a bond is mandatory.',
      path: ['bondDetails'],
    });
  }
}

export const driveDetailsSchema = driveDetailsObjectSchema.superRefine(validateDriveDetails);
export const driveCreateSchema = driveDetailsObjectSchema.extend({
  status: z.enum(['draft', 'published']).default('draft'),
}).superRefine(validateDriveDetails);

export const driveRegistrationSchema = z.object({
  driveId: z.string().uuid(),
  answers: z.record(z.string(), z.union([
    z.string(),
    z.boolean(),
    z.number().finite(),
    z.array(z.string()),
  ])),
}).strict();

export const correctionSchema = z.object({
  fieldName: z.enum([
    'usn', 'fullName', 'collegeEmail', 'personalEmail', 'mobile', 'address',
    'cgpa', 'activeBacklogs', 'semester', 'mastersDegree', 'mastersSpecialization',
    'tenthPercentage', 'twelfthPercentage', 'ugDegree', 'careerSummary',
  ]),
  correctedValue: z.string().trim().min(1).max(2000),
  reason: z.string().trim().min(10).max(2000),
}).strict();

export const notificationPreferencesSchema = z.object({
  email: z.boolean(),
  whatsapp: z.boolean(),
  inApp: z.boolean(),
  push: z.boolean(),
}).strict();

export const reminderPolicySchema = z.object({
  driveId: z.string().uuid(),
  maxReminders: z.number().int().min(0).max(3),
  hours: z.array(z.union([z.literal(24), z.literal(6), z.literal(2)]))
    .max(3),
  enabled: z.boolean(),
}).strict();
