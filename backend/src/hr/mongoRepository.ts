import {
  MongoError,
  MongoServerError,
  ObjectId,
  type Db,
  type IndexDescription,
} from 'mongodb';
import { HttpError } from '../errors.js';
import { validateAtsTransition } from './policy.js';
import type {
  CandidateSnapshot,
  CandidateStageHistory,
  HrCandidate,
  HrEvaluation,
  HrJob,
  HrReport,
  HrRepository,
} from './types.js';
import type { HrMongoContext } from './mongo.js';

type CandidateDocument = CandidateSnapshot & {
  _id: ObjectId;
  stage: HrCandidate['stage'];
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  version: number;
};

type JobDocument = {
  _id: ObjectId;
  title: string;
  description: string;
  requiredSkills: string[];
  minimumCgpa: number;
  status: HrJob['status'];
  createdAt: Date;
  createdBy: string;
};

type EvaluationDocument = Omit<HrEvaluation, 'id' | 'jobDescriptionId' | 'evaluatedAt'> & {
  _id: ObjectId;
  candidateId: ObjectId;
  jobDescriptionId: ObjectId;
  evaluatedAt: Date;
};

type StageHistoryDocument = Omit<CandidateStageHistory, 'id' | 'changedAt'> & {
  _id: ObjectId;
  candidateId: ObjectId;
  changedAt: Date;
};

type ReportDocument = Omit<HrReport, 'id' | 'created_at'> & {
  _id: ObjectId;
  created_at: Date;
};

type ExportTokenDocument = {
  tokenHash: string;
  actorId: string;
  createdAt: Date;
  expiresAt: Date;
};

export const HR_INDEXES: Array<{
  collection: string;
  index: IndexDescription;
}> = [
  {
    collection: 'hr_candidates',
    index: { key: { sourceStudentUserId: 1 }, unique: true, name: 'hr_candidate_source_unique' },
  },
  {
    collection: 'hr_candidates',
    index: { key: { stage: 1, department: 1 }, name: 'hr_candidate_stage_department' },
  },
  {
    collection: 'hr_job_descriptions',
    index: { key: { status: 1, createdAt: -1 }, name: 'hr_jobs_status_created' },
  },
  {
    collection: 'hr_screening_evaluations',
    index: {
      key: { candidateId: 1, jobDescriptionId: 1, evaluatedAt: -1 },
      name: 'hr_evaluations_candidate_job_time',
    },
  },
  {
    collection: 'hr_candidate_stage_history',
    index: { key: { candidateId: 1, changedAt: -1 }, name: 'hr_stage_history_candidate_time' },
  },
  {
    collection: 'hr_screening_reports',
    index: { key: { created_by: 1, created_at: -1 }, name: 'hr_reports_creator_time' },
  },
  {
    collection: 'hr_export_download_tokens',
    index: { key: { tokenHash: 1 }, unique: true, name: 'hr_export_token_hash_unique' },
  },
  {
    collection: 'hr_export_download_tokens',
    index: {
      key: { expiresAt: 1 },
      expireAfterSeconds: 0,
      name: 'hr_export_token_expiry',
    },
  },
];

function objectId(value: string): ObjectId {
  if (!ObjectId.isValid(value)) {
    throw new HttpError(400, 'invalid_id', 'The requested HR record identifier is invalid.');
  }
  return new ObjectId(value);
}

function toJob(document: JobDocument): HrJob {
  return {
    id: document._id.toHexString(),
    title: document.title,
    description: document.description,
    requiredSkills: document.requiredSkills,
    minimumCgpa: document.minimumCgpa,
    status: document.status,
    createdAt: document.createdAt.toISOString(),
    createdBy: document.createdBy,
  };
}

function toEvaluation(document: EvaluationDocument): HrEvaluation {
  return {
    id: document._id.toHexString(),
    jobDescriptionId: document.jobDescriptionId.toHexString(),
    evaluatedAt: document.evaluatedAt.toISOString(),
    evaluatedBy: document.evaluatedBy,
    method: document.method,
    aiGenerated: document.aiGenerated,
    eligible: document.eligible,
    totalScore: document.totalScore,
    categoryScores: document.categoryScores,
    matchedSkills: document.matchedSkills,
    missingSkills: document.missingSkills,
  };
}

function toHistory(document: StageHistoryDocument): CandidateStageHistory {
  return {
    id: document._id.toHexString(),
    fromStage: document.fromStage,
    stage: document.stage,
    changedAt: document.changedAt.toISOString(),
    changedBy: document.changedBy,
  };
}

function toReport(document: ReportDocument): HrReport {
  return {
    id: document._id.toHexString(),
    title: document.title,
    created_at: document.created_at.toISOString(),
    created_by: document.created_by,
    input_summary: document.input_summary,
    results: document.results,
  };
}

function toCandidate(
  document: CandidateDocument,
  evaluations: EvaluationDocument[],
  history: StageHistoryDocument[],
): HrCandidate {
  return {
    sourceStudentUserId: document.sourceStudentUserId,
    displayName: document.displayName,
    studentNumber: document.studentNumber,
    department: document.department,
    degree: document.degree,
    semester: document.semester,
    cgpa: document.cgpa,
    skills: document.skills,
    internships: document.internships,
    projects: document.projects,
    certifications: document.certifications,
    resumeSnapshot: document.resumeSnapshot,
    id: document._id.toHexString(),
    snapshotAt: document.snapshotAt,
    stage: document.stage,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
    stageHistory: history.map(toHistory),
    evaluations: evaluations.map(toEvaluation),
  };
}

function mapMongoError(error: unknown): never {
  if (error instanceof HttpError) throw error;
  if (error instanceof MongoError) {
    throw new HttpError(
      503,
      'hr_database_unavailable',
      'HR data is temporarily unavailable.',
    );
  }
  throw error;
}

export class MongoHrRepository implements HrRepository {
  private indexesReady: Promise<void> | undefined;

  constructor(private readonly getContext: () => Promise<HrMongoContext>) {}

  private async context(): Promise<HrMongoContext> {
    const context = await this.getContext();
    if (!this.indexesReady) {
      this.indexesReady = Promise.all(HR_INDEXES.map(({ collection, index }) =>
        context.database.collection(collection).createIndex(index.key, index),
      )).then(() => undefined).catch(error => {
        this.indexesReady = undefined;
        return mapMongoError(error);
      });
    }
    await this.indexesReady;
    return context;
  }

  private async run<T>(operation: (context: HrMongoContext) => Promise<T>): Promise<T> {
    try {
      return await operation(await this.context());
    } catch (error) {
      return mapMongoError(error);
    }
  }

  private candidateCollection(database: Db) {
    return database.collection<CandidateDocument>('hr_candidates');
  }

  private evaluationCollection(database: Db) {
    return database.collection<EvaluationDocument>('hr_screening_evaluations');
  }

  private historyCollection(database: Db) {
    return database.collection<StageHistoryDocument>('hr_candidate_stage_history');
  }

  async listCandidateIds(): Promise<Set<string>> {
    return this.run(async ({ database }) => {
      const ids = await this.candidateCollection(database)
        .find({}, { projection: { sourceStudentUserId: 1 } })
        .toArray();
      return new Set(ids.map(candidate => candidate.sourceStudentUserId));
    });
  }

  async listCandidates(): Promise<HrCandidate[]> {
    return this.run(async ({ database }) => {
      const candidates = await this.candidateCollection(database)
        .find({})
        .sort({ createdAt: -1 })
        .limit(500)
        .toArray();
      if (!candidates.length) return [];
      const candidateIds = candidates.map(candidate => candidate._id);
      const [evaluations, history] = await Promise.all([
        this.evaluationCollection(database).find({ candidateId: { $in: candidateIds } })
          .sort({ evaluatedAt: -1, _id: -1 }).toArray(),
        this.historyCollection(database).find({ candidateId: { $in: candidateIds } })
          .sort({ changedAt: 1 }).toArray(),
      ]);
      return candidates.map(candidate => toCandidate(
        candidate,
        evaluations.filter(item => item.candidateId.equals(candidate._id)),
        history.filter(item => item.candidateId.equals(candidate._id)),
      ));
    });
  }

  async getCandidate(id: string): Promise<HrCandidate | null> {
    return this.run(async ({ database }) => {
      const candidateId = objectId(id);
      const candidate = await this.candidateCollection(database).findOne({ _id: candidateId });
      if (!candidate) return null;
      const [evaluations, history] = await Promise.all([
        this.evaluationCollection(database).find({ candidateId })
          .sort({ evaluatedAt: -1, _id: -1 }).toArray(),
        this.historyCollection(database).find({ candidateId }).sort({ changedAt: 1 }).toArray(),
      ]);
      return toCandidate(candidate, evaluations, history);
    });
  }

  async createCandidate(snapshot: CandidateSnapshot, actorId: string): Promise<HrCandidate> {
    return this.run(async ({ client, database }) => {
      const id = new ObjectId();
      const now = new Date();
      const candidate: CandidateDocument = {
        ...snapshot,
        _id: id,
        stage: 'application_received',
        createdAt: now,
        updatedAt: now,
        createdBy: actorId,
        version: 1,
      };
      const initialHistory: StageHistoryDocument = {
        _id: new ObjectId(),
        candidateId: id,
        fromStage: null,
        stage: 'application_received',
        changedAt: now,
        changedBy: actorId,
      };
      const session = client.startSession();
      try {
        await session.withTransaction(async () => {
          await this.candidateCollection(database).insertOne(candidate, { session });
          await this.historyCollection(database).insertOne(initialHistory, { session });
        });
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000) {
          throw new HttpError(
            409,
            'candidate_already_added',
            'This student already has an HR candidate record.',
          );
        }
        throw error;
      } finally {
        await session.endSession();
      }
      return toCandidate(candidate, [], [initialHistory]);
    });
  }

  async listJobs(): Promise<HrJob[]> {
    return this.run(async ({ database }) => {
      const documents = await database.collection<JobDocument>('hr_job_descriptions')
        .find({})
        .sort({ createdAt: -1 })
        .limit(500)
        .toArray();
      return documents.map(toJob);
    });
  }

  async getJob(id: string): Promise<HrJob | null> {
    return this.run(async ({ database }) => {
      const document = await database.collection<JobDocument>('hr_job_descriptions')
        .findOne({ _id: objectId(id) });
      return document ? toJob(document) : null;
    });
  }

  async createJob(
    input: Omit<HrJob, 'id' | 'status' | 'createdAt' | 'createdBy'>,
    actorId: string,
  ): Promise<HrJob> {
    return this.run(async ({ database }) => {
      const document: JobDocument = {
        ...input,
        _id: new ObjectId(),
        status: 'active',
        createdAt: new Date(),
        createdBy: actorId,
      };
      await database.collection<JobDocument>('hr_job_descriptions').insertOne(document);
      return toJob(document);
    });
  }

  async updateJobStatus(id: string, status: HrJob['status']): Promise<HrJob | null> {
    return this.run(async ({ database }) => {
      const document = await database.collection<JobDocument>('hr_job_descriptions')
        .findOneAndUpdate(
          { _id: objectId(id) },
          { $set: { status } },
          { returnDocument: 'after' },
        );
      return document ? toJob(document) : null;
    });
  }

  async createExportToken(
    tokenHash: string,
    expiresAt: Date,
    actorId: string,
  ): Promise<void> {
    await this.run(async ({ database }) => {
      await database.collection<ExportTokenDocument>('hr_export_download_tokens')
        .insertOne({
          tokenHash,
          actorId,
          createdAt: new Date(),
          expiresAt,
        });
    });
  }

  async consumeExportToken(tokenHash: string, now: Date): Promise<boolean> {
    return this.run(async ({ database }) => {
      const consumed = await database.collection<ExportTokenDocument>('hr_export_download_tokens')
        .findOneAndDelete({ tokenHash, expiresAt: { $gt: now } });
      return consumed !== null;
    });
  }

  async createEvaluation(
    candidateId: string,
    evaluation: Omit<HrEvaluation, 'id'>,
  ): Promise<HrEvaluation> {
    return this.run(async ({ database }) => {
      const document: EvaluationDocument = {
        ...evaluation,
        _id: new ObjectId(),
        candidateId: objectId(candidateId),
        jobDescriptionId: objectId(evaluation.jobDescriptionId),
        evaluatedAt: new Date(evaluation.evaluatedAt),
      };
      await this.evaluationCollection(database).insertOne(document);
      return toEvaluation(document);
    });
  }

  async transitionCandidate(
    id: string,
    stage: HrCandidate['stage'],
    actorId: string,
  ): Promise<HrCandidate> {
    return this.run(async ({ client, database }) => {
      const candidateId = objectId(id);
      const candidates = this.candidateCollection(database);
      const evaluations = this.evaluationCollection(database);
      const session = client.startSession();
      try {
        await session.withTransaction(async () => {
          const candidate = await candidates.findOne({ _id: candidateId }, { session });
          if (!candidate) {
            throw new HttpError(404, 'candidate_not_found', 'Candidate was not found.');
          }
          const latestEvaluation = await evaluations.find({ candidateId }, { session })
            .sort({ evaluatedAt: -1, _id: -1 }).limit(1).next();
          validateAtsTransition(
            candidate.stage,
            stage,
            latestEvaluation?.eligible === true,
          );
          const now = new Date();
          const updated = await candidates.updateOne(
            { _id: candidateId, stage: candidate.stage, version: candidate.version },
            { $set: { stage, updatedAt: now }, $inc: { version: 1 } },
            { session },
          );
          if (updated.modifiedCount !== 1) {
            throw new HttpError(409, 'candidate_changed', 'Candidate stage changed; reload and try again.');
          }
          await this.historyCollection(database).insertOne({
            _id: new ObjectId(),
            candidateId,
            fromStage: candidate.stage,
            stage,
            changedAt: now,
            changedBy: actorId,
          }, { session });
        });
      } finally {
        await session.endSession();
      }
      const updatedCandidate = await this.getCandidate(id);
      if (!updatedCandidate) {
        throw new HttpError(404, 'candidate_not_found', 'Candidate was not found.');
      }
      return updatedCandidate;
    });
  }

  async listReports(): Promise<HrReport[]> {
    return this.run(async ({ database }) => {
      const reports = await database.collection<ReportDocument>('hr_screening_reports')
        .find({})
        .sort({ created_at: -1 })
        .limit(100)
        .toArray();
      return reports.map(toReport);
    });
  }

  async createReport(
    input: Omit<HrReport, 'id' | 'created_at' | 'created_by'>,
    actorId: string,
  ): Promise<HrReport> {
    return this.run(async ({ database }) => {
      const document: ReportDocument = {
        ...input,
        _id: new ObjectId(),
        created_at: new Date(),
        created_by: actorId,
      };
      await database.collection<ReportDocument>('hr_screening_reports').insertOne(document);
      return toReport(document);
    });
  }
}
