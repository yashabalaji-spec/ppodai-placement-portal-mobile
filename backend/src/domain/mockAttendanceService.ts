import { randomUUID } from 'node:crypto';
import { createXlsxWorkbook } from './xlsx.js';

export type AttendanceStatus = 'pending' | 'yes' | 'no';

export type MockAttendanceDrive = {
  id: string;
  title: string;
  mockData: true;
};

export type MockAttendanceRecord = {
  id: string;
  driveId: string;
  driveTitle: string;
  barcode: string;
  studentNumber: string;
  displayName: string;
  department: string;
  status: AttendanceStatus;
  scannedAt: string | null;
  updatedAt: string;
  updatedBy: string;
  history: Array<{
    status: AttendanceStatus;
    at: string;
    actorId: string;
    reason: string;
  }>;
  mockData: true;
};

type MockAttendanceDriveState = {
  drive: MockAttendanceDrive;
  records: Map<string, MockAttendanceRecord>;
};

function fixtureRecord(
  drive: MockAttendanceDrive,
  barcode: string,
  studentNumber: string,
  displayName: string,
  department: string,
): MockAttendanceRecord {
  return {
    id: randomUUID(),
    driveId: drive.id,
    driveTitle: drive.title,
    barcode,
    studentNumber,
    displayName,
    department,
    status: 'pending',
    scannedAt: null,
    updatedAt: new Date(0).toISOString(),
    updatedBy: 'mock-seed',
    history: [],
    mockData: true,
  };
}

function cloneRecord(record: MockAttendanceRecord): MockAttendanceRecord {
  return structuredClone(record);
}

export class MockAttendanceService {
  private readonly drives = new Map<string, MockAttendanceDriveState>();

  constructor() {
    const drive: MockAttendanceDrive = {
      id: 'DEMO-DRIVE-001',
      title: 'Synthetic campus recruitment check-in',
      mockData: true,
    };
    const records = [
      fixtureRecord(drive, 'GAT-DEMO-CSE-001', 'DEMO-CSE-001', 'Demo Candidate One', 'CSE'),
      fixtureRecord(drive, 'GAT-DEMO-ISE-002', 'DEMO-ISE-002', 'Demo Candidate Two', 'ISE'),
      fixtureRecord(drive, 'GAT-DEMO-ECE-003', 'DEMO-ECE-003', 'Demo Candidate Three', 'ECE'),
    ];
    this.drives.set(drive.id, {
      drive,
      records: new Map(records.map((record) => [record.barcode, record])),
    });
  }

  listDrives(): MockAttendanceDrive[] {
    return [...this.drives.values()].map(({ drive }) => ({ ...drive }));
  }

  list(driveId: string, departmentCode?: string): MockAttendanceRecord[] {
    const state = this.drives.get(driveId);
    if (!state) throw new Error('Mock attendance drive not found.');
    return [...state.records.values()]
      .filter((record) => !departmentCode || record.department === departmentCode)
      .map(cloneRecord);
  }

  scan(driveId: string, barcode: string, actorId: string): MockAttendanceRecord {
    const state = this.drives.get(driveId);
    if (!state) throw new Error('Mock attendance drive not found.');
    const record = state.records.get(barcode.trim().toUpperCase());
    if (!record) throw new Error('Barcode does not match a mock participant for this drive.');
    if (record.status !== 'pending') {
      throw new Error('Attendance has already been recorded for this participant.');
    }
    this.update(record, 'yes', actorId, 'Mock barcode scan');
    return cloneRecord(record);
  }

  correct(
    recordId: string,
    status: Exclude<AttendanceStatus, 'pending'>,
    reason: string,
    actorId: string,
    departmentCode?: string,
  ): MockAttendanceRecord {
    const record = [...this.drives.values()]
      .flatMap(({ records }) => [...records.values()])
      .find((item) => item.id === recordId);
    if (!record) throw new Error('Mock attendance record not found.');
    if (departmentCode && record.department !== departmentCode) {
      throw new Error('HOD access is limited to the assigned department.');
    }
    if (status === record.status) {
      throw new Error('Attendance already has the requested status.');
    }
    const normalizedReason = reason.trim();
    if (normalizedReason.length < 5) {
      throw new Error('Enter a correction reason with at least five characters.');
    }
    this.update(record, status, actorId, normalizedReason);
    return cloneRecord(record);
  }

  export(driveId: string, departmentCode?: string): Buffer {
    const records = this.list(driveId, departmentCode);
    const rows: Array<Array<string | number>> = [[
      'Drive',
      'Student name',
      'USN',
      'Department',
      'Barcode identifier',
      'Attendance',
      'Last updated',
      'Correction / scan history',
    ]];
    records.forEach((record) => rows.push([
      record.driveTitle,
      record.displayName,
      record.studentNumber,
      record.department,
      record.barcode,
      record.status,
      record.updatedAt,
      record.history.map((item) => `${item.status}: ${item.reason}`).join('\n'),
    ]));
    return createXlsxWorkbook([{
      name: 'Mock attendance',
      rows,
      widths: [42, 26, 20, 16, 24, 16, 28, 48],
    }]);
  }

  private update(
    record: MockAttendanceRecord,
    status: AttendanceStatus,
    actorId: string,
    reason: string,
  ): void {
    const now = new Date().toISOString();
    record.status = status;
    record.updatedAt = now;
    record.updatedBy = actorId;
    record.scannedAt = status === 'yes' ? now : null;
    record.history.push({ status, at: now, actorId, reason });
  }
}
