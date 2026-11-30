import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { generateXlsx } from '../src/services/excelExport.js';

describe('server Excel exports', () => {
  it('generates a valid workbook with headings and records', async () => {
    const bytes = await generateXlsx({
      sheetName: 'Registrations',
      title: 'PCC Drive Registration Export',
      columns: [
        { header: 'USN', value: row => row.usn },
        { header: 'Status', value: row => row.status },
      ],
      rows: [{ usn: '1GA21CS042', status: 'registered' }],
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
    const sheet = workbook.getWorksheet('Registrations');
    expect(sheet).toBeDefined();
    expect(sheet?.getRow(2).getCell(1).value).toBe('USN');
    expect(sheet?.getRow(3).getCell(1).value).toBe('1GA21CS042');
  });
});
