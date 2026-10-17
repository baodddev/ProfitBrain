import { describe, expect, it } from 'vitest';
import { MAX_UPLOAD_BYTES, validateUploadFile } from './upload';

const file = (name: string, size: number) => {
  const f = new File(['x'], name);
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

describe('validateUploadFile', () => {
  it('nhận .csv và .xlsx, không phân biệt hoa thường, tên có dấu', () => {
    expect(validateUploadFile(file('Doanh thu tháng 3.CSV', 100))).toBeNull();
    expect(validateUploadFile(file('bán-hàng.xlsx', 100))).toBeNull();
  });
  it.each(['a.xls', 'a.txt', 'a.csv.exe', 'xlsx', '.csv'])('từ chối %s', (name) => {
    expect(validateUploadFile(file(name, 100))).toBe('Chỉ nhận file .csv (UTF-8) hoặc .xlsx.');
  });
  it('từ chối file rỗng', () => {
    expect(validateUploadFile(file('a.csv', 0))).toBe('File rỗng.');
  });
  it('đúng 50 MB được, lớn hơn thì từ chối kèm dung lượng', () => {
    expect(validateUploadFile(file('a.csv', MAX_UPLOAD_BYTES))).toBeNull();
    expect(validateUploadFile(file('a.csv', 60 * 1024 * 1024))).toBe('File 60 MB vượt quá giới hạn 50 MB.');
  });
});
