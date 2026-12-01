import assert from 'node:assert/strict';
import test from 'node:test';
import { createXlsxWorkbook } from '../domain/xlsx.js';

function readStoredEntries(workbook: Buffer): Map<string, string> {
  const entries = new Map<string, string>();
  let offset = 0;
  while (offset + 4 <= workbook.length && workbook.readUInt32LE(offset) === 0x04034b50) {
    const nameLength = workbook.readUInt16LE(offset + 26);
    const extraLength = workbook.readUInt16LE(offset + 28);
    const size = workbook.readUInt32LE(offset + 18);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = workbook.toString('utf8', nameStart, nameStart + nameLength);
    entries.set(name, workbook.toString('utf8', dataStart, dataStart + size));
    offset = dataStart + size;
  }
  return entries;
}

test('creates a valid OOXML package with styled headers, filters, and escaped cell values', () => {
  const workbook = createXlsxWorkbook([{
    name: 'Registered students',
    rows: [
      ['USN', 'Name', 'CGPA'],
      ['1GA23CS001', 'A & B <Student>', 8.75],
    ],
    widths: [18, 28, 10],
  }]);
  const entries = readStoredEntries(workbook);

  assert.equal(workbook.subarray(0, 2).toString('hex'), '504b');
  assert.ok(entries.has('[Content_Types].xml'));
  assert.match(entries.get('xl/workbook.xml') ?? '', /Registered students/);
  assert.match(entries.get('xl/worksheets/sheet1.xml') ?? '', /autoFilter ref="A1:C2"/);
  assert.match(entries.get('xl/worksheets/sheet1.xml') ?? '', /A &amp; B &lt;Student&gt;/);
  assert.match(entries.get('xl/worksheets/sheet1.xml') ?? '', /<v>8\.75<\/v>/);
  assert.match(entries.get('xl/worksheets/sheet1.xml') ?? '', /<c r="A1" t="inlineStr" s="1">/);
});

test('rejects invalid worksheets and creates a readable empty state', () => {
  assert.throws(() => createXlsxWorkbook([]), /between 1 and 50/);
  assert.throws(() => createXlsxWorkbook([
    { name: 'Report', rows: [] },
    { name: 'report', rows: [] },
  ]), /Worksheet names must be unique/);
  const empty = readStoredEntries(createXlsxWorkbook([{ name: 'Empty', rows: [] }]));
  assert.match(empty.get('xl/worksheets/sheet1.xml') ?? '', /No records/);
});
