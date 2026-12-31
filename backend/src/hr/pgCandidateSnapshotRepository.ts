import type { Pool } from 'pg';
import type {
  CandidateSnapshot,
  CandidateSnapshotRepository,
} from './types.js';

type CandidateSnapshotRow = {
  source_student_user_id: string;
  display_name: string;
  student_number: string;
  department: string;
  degree: string | null;
  semester: number | null;
  cgpa: string | number | null;
  skills: string[];
  internships: number;
  projects: Array<{ name: string; description: string; proofUrl: string }>;
  certifications: string[];
  resume_title: string | null;
  resume_summary: string | null;
};

const SNAPSHOT_QUERY = `
  SELECT p.user_id AS source_student_user_id,
         COALESCE(NULLIF(BTRIM(u.display_name), ''), p.full_name) AS display_name,
         p.usn AS student_number,
         p.department_code AS department,
         p.ug_degree AS degree,
         p.semester,
         p.cgpa,
         COALESCE((
           SELECT jsonb_agg(skill.skill_name ORDER BY skill.skill_name)
           FROM student_skills skill
           WHERE skill.user_id = p.user_id
         ), '[]'::jsonb) AS skills,
         (
           SELECT COUNT(*)::integer
           FROM student_internships internship
           WHERE internship.user_id = p.user_id
         ) AS internships,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object(
             'name', project.title,
             'description', COALESCE(project.description, ''),
             'proofUrl', COALESCE(project.proof_url, '')
           ) ORDER BY project.title)
           FROM student_projects project
           WHERE project.user_id = p.user_id
         ), '[]'::jsonb) AS projects,
         COALESCE((
           SELECT jsonb_agg(certification.title ORDER BY certification.title)
           FROM student_certifications certification
           WHERE certification.user_id = p.user_id
         ), '[]'::jsonb) AS certifications,
         resume.title AS resume_title,
         resume.summary AS resume_summary
  FROM student_profiles p
  JOIN users u ON u.id = p.user_id
  JOIN user_role_assignments assignment
    ON assignment.user_id = p.user_id AND assignment.role_code = 'student'
  LEFT JOIN LATERAL (
    SELECT r.title, r.summary
    FROM resumes r
    WHERE r.user_id = p.user_id
    ORDER BY r.is_primary DESC, r.updated_at DESC
    LIMIT 1
  ) resume ON TRUE
  WHERE p.verification_status = 'verified'
    AND u.account_status = 'active'
    AND ($1 = '' OR p.usn ILIKE '%' || $1 || '%' OR p.full_name ILIKE '%' || $1 || '%')
    AND ($2::uuid IS NULL OR p.user_id = $2::uuid)
`;

function toSnapshot(row: CandidateSnapshotRow): CandidateSnapshot {
  const resumeTitle = row.resume_title?.trim() ?? '';
  const resumeSummary = row.resume_summary?.trim() ?? '';
  return {
    sourceStudentUserId: row.source_student_user_id,
    displayName: row.display_name,
    studentNumber: row.student_number,
    department: row.department,
    degree: row.degree?.trim() || 'Not specified',
    semester: row.semester,
    cgpa: Number(row.cgpa ?? 0),
    skills: row.skills ?? [],
    internships: Number(row.internships ?? 0),
    projects: row.projects ?? [],
    certifications: row.certifications ?? [],
    resumeSnapshot: {
      filename: resumeTitle || 'No resume provided',
      status: resumeTitle ? 'profile_snapshot' : 'not_provided',
      content: resumeSummary ? [resumeSummary] : [],
    },
    snapshotAt: new Date().toISOString(),
  };
}

export class PgCandidateSnapshotRepository implements CandidateSnapshotRepository {
  constructor(private readonly pool: Pool) {}

  async listCandidateSources(search: string): Promise<CandidateSnapshot[]> {
    const result = await this.pool.query<CandidateSnapshotRow>(
      `${SNAPSHOT_QUERY}
       ORDER BY p.department_code, p.usn
       LIMIT 100`,
      [search.trim(), null],
    );
    return result.rows.map(toSnapshot);
  }

  async getCandidateSnapshot(userId: string): Promise<CandidateSnapshot | null> {
    const result = await this.pool.query<CandidateSnapshotRow>(
      `${SNAPSHOT_QUERY}
       LIMIT 1`,
      ['', userId],
    );
    return result.rows[0] ? toSnapshot(result.rows[0]) : null;
  }
}
