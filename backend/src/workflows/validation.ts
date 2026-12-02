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
  address: z.string().trim().max(500).optional(),
  cgpa: z.number().min(0).max(10),
  activeBacklogs: z.number().int().min(0).max(20),
}).strict();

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

export const driveRegistrationSchema = z.object({
  driveId: z.string().uuid(),
  answers: z.record(z.string(), z.union([z.string(), z.boolean()])),
}).strict();

export const correctionSchema = z.object({
  fieldName: z.string().trim().min(2).max(100),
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
