import { apiClient } from '../api/client';
import type { PlacementDrive } from '../domain/placement';

export type ApiDrive = {
  id: string;
  companyName: string;
  roleTitle: string;
  ctcLpa: number;
  departments: string[];
  minCgpa: number;
  maxActiveBacklogs: number;
  opensAt: string;
  closesAt: string;
  status: 'draft' | 'open' | 'closed' | 'completed';
};

export const workflowApi = {
  async listDrives(accessToken: string): Promise<PlacementDrive[]> {
    const result = await apiClient.request<{ drives: ApiDrive[] }>('/api/v1/drives', { accessToken });
    return result.drives.map(drive => ({
      id: drive.id,
      company: drive.companyName,
      role: drive.roleTitle,
      ctc: drive.ctcLpa,
      date: drive.closesAt,
      deadline: drive.closesAt,
      opensAt: drive.opensAt,
      status: drive.status === 'draft' ? 'Draft' : drive.status === 'open' ? 'Open' : drive.status === 'completed' ? 'Completed' : 'Closed',
      departments: drive.departments as PlacementDrive['departments'],
      minCgpa: drive.minCgpa,
      maxBacklogs: drive.maxActiveBacklogs,
      registeredCount: 0,
    }));
  },
  registerForDrive(accessToken: string, driveId: string): Promise<{ registered: boolean; reason?: string }> {
    return apiClient.request<{ registered: boolean; reason?: string }>('/api/v1/drives/registrations', {
      method: 'POST', accessToken, body: { driveId, answers: {} },
    });
  },
  saveResume(accessToken: string, input: { title: string; templateCode: 'professional' | 'modern'; summary: string; githubUrl?: string; linkedinUrl?: string }): Promise<{ id: string; saved: boolean }> {
    return apiClient.request<{ id: string; saved: boolean }>('/api/v1/student/resumes', { method: 'POST', accessToken, body: input });
  },



  listCompanies(accessToken: string): Promise<Array<{ id: string; name: string; industry: string | null; website: string | null; tier: string | null }>> {
    return apiClient.request<{ companies: Array<{ id: string; name: string; industry: string | null; website: string | null; tier: string | null }> }>('/api/v1/companies', { accessToken }).then(result => result.companies);
  },
  async listVerificationQueue(accessToken: string): Promise<Array<{ userId: string; usn: string; fullName: string; departmentCode: string; cgpa: number; status: string; submittedAt: string }>> {
    const result = await apiClient.request<{ students: Array<{ userId: string; usn: string; fullName: string; departmentCode: string; cgpa: number; status: string; submittedAt: string }> }>('/api/v1/fpc/verification-queue', { accessToken });
    return result.students;
  },
  reviewStudentVerification(accessToken: string, userId: string, status: 'verified' | 'rejected', remarks?: string): Promise<{ reviewed: boolean; status: string }> {
    return apiClient.request<{ reviewed: boolean; status: string }>(`/api/v1/fpc/students/${encodeURIComponent(userId)}/verification`, { method: 'POST', accessToken, body: { status, remarks } });
  },
  submitOffCampusOffer(accessToken: string, input: { companyName: string; jobTitle: string; employmentType: 'full_time' | 'internship' | 'contract'; packageLpa: number; offerDate: string; proofUrl?: string }): Promise<{ id: string; status: string }> {
    return apiClient.request<{ id: string; status: string }>('/api/v1/student/off-campus-offers', { method: 'POST', accessToken, body: input });
  },
  saveNotificationPreferences(accessToken: string, input: { email: boolean; whatsapp: boolean; inApp: boolean; push: boolean }): Promise<{ saved: boolean }> {
    return apiClient.request<{ saved: boolean }>('/api/v1/student/notification-preferences', { method: 'PUT', accessToken, body: input });
  },
};
