import ExcelJS from 'exceljs';

export type ExcelColumn<T> = {
  header: string;
  width?: number;
  value: (row: T) => string | number | boolean | null;
};

export async function generateXlsx<T>(input: {
  sheetName: string;
  title: string;
  columns: ExcelColumn<T>[];
  rows: T[];
}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GAT PPODAI';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet(input.sheetName.slice(0, 31));

  const titleRow = sheet.addRow([input.title]);
  sheet.mergeCells(titleRow.number, 1, titleRow.number, input.columns.length);
  titleRow.getCell(1).font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  titleRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2B5C' } };

  const headerRow = sheet.addRow(input.columns.map(column => column.header));
  headerRow.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2B5C' } };
  });

  input.columns.forEach((column, index) => {
    sheet.getColumn(index + 1).width = column.width ?? Math.max(12, column.header.length + 4);
  });

  input.rows.forEach(row => {
    sheet.addRow(input.columns.map(column => column.value(row) ?? ''));
  });

  sheet.views = [{ state: 'frozen', ySplit: 2 }];
  sheet.autoFilter = { from: 'A2', to: `${String.fromCharCode(64 + input.columns.length)}${input.rows.length + 2}` };
  const bytes = await workbook.xlsx.writeBuffer();
  return Buffer.from(bytes);
}
