import { describe, expect, it } from 'vitest';
import {
  initialMappingValues,
  sampleValues,
  toDatasetSchema,
  unmappedHeaders,
  validateMapping,
  type MappingValues,
} from './mapping';
import type { DatasetField, DetectedColumns } from './types';

const fields: DatasetField[] = [
  { key: 'txn_date', type: 'Date', required: true, label: 'Ngày giao dịch' },
  { key: 'revenue', type: 'Decimal', required: true, label: 'Doanh thu' },
  { key: 'region', type: 'Text', required: false, label: 'Khu vực' },
];
const detected: DetectedColumns = {
  headers: ['Ngày', 'Doanh thu', 'Vùng', 'Ghi chú'],
  suggestedMapping: {
    culture: 'vi-VN',
    dateFormat: null,
    columns: { txn_date: 'Ngày', revenue: 'Doanh thu', region: 'Cột không có' },
    extraColumns: ['Ghi chú'],
  },
  sampleRows: [
    ['05/03/2026', '1.500.000', 'Bắc', null],
    ['06/03/2026', '2.000.000', 'Nam', 'x'],
  ],
};
const values = (over: Partial<MappingValues> = {}): MappingValues => ({
  culture: 'vi-VN',
  dateFormat: '',
  columns: { txn_date: 'Ngày', revenue: 'Doanh thu', region: '' },
  extraColumns: [],
  ...over,
});

describe('initialMappingValues', () => {
  it('lấy gợi ý của server, bỏ cột không có trong file', () => {
    expect(initialMappingValues(detected, fields)).toEqual({
      culture: 'vi-VN',
      dateFormat: '',
      columns: { txn_date: 'Ngày', revenue: 'Doanh thu', region: '' },
      extraColumns: ['Ghi chú'],
    });
  });
});

describe('validateMapping', () => {
  it('hợp lệ', () => {
    expect(validateMapping(values(), fields)).toEqual({});
  });
  it('thiếu trường bắt buộc', () => {
    expect(
      validateMapping(values({ columns: { txn_date: 'Ngày', revenue: '', region: '' } }), fields),
    ).toEqual({
      'columns.revenue': "Bắt buộc chọn cột cho 'Doanh thu'",
    });
  });
  it('một cột chọn cho hai trường (không phân biệt hoa thường)', () => {
    expect(
      validateMapping(
        values({ columns: { txn_date: 'Ngày', revenue: 'Doanh thu', region: 'doanh thu' } }),
        fields,
      ),
    ).toEqual({
      'columns.revenue': "Cột 'Doanh thu' được chọn nhiều lần",
      'columns.region': "Cột 'doanh thu' được chọn nhiều lần",
    });
  });
  it('dateFormat thiếu y/M/d', () => {
    expect(validateMapping(values({ dateFormat: 'dd/mm' }), fields)).toEqual({
      dateFormat: 'Định dạng ngày phải có năm (y), tháng (M) và ngày (d)',
    });
  });
});

describe('toDatasetSchema', () => {
  it('bỏ trường không chọn, dateFormat rỗng → null, cột bổ sung không trùng cột đã map', () => {
    expect(toDatasetSchema(values({ extraColumns: ['Ghi chú', 'Ngày'], dateFormat: ' ' }))).toEqual({
      culture: 'vi-VN',
      dateFormat: null,
      columns: { txn_date: 'Ngày', revenue: 'Doanh thu' },
      extraColumns: ['Ghi chú'],
    });
  });
});

describe('unmappedHeaders / sampleValues', () => {
  it('cột chưa map là ứng viên cột bổ sung', () => {
    expect(unmappedHeaders(detected.headers, values())).toEqual(['Vùng', 'Ghi chú']);
  });
  it('lấy giá trị mẫu khác rỗng theo tên cột', () => {
    expect(sampleValues(detected, 'Vùng')).toEqual(['Bắc', 'Nam']);
    expect(sampleValues(detected, 'Ghi chú')).toEqual(['x']);
  });
});
