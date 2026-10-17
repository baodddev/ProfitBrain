import { describe, expect, it } from 'vitest';
import { groupPermissions } from './permissionGroups';

describe('groupPermissions', () => {
  it('nhóm theo tiền tố, giữ thứ tự nhóm cố định, nhóm lạ xếp cuối', () => {
    const groups = groupPermissions([
      { code: 'kpi.read', description: 'Xem KPI' },
      { code: 'dataset.write', description: 'Ghi dữ liệu' },
      { code: 'dataset.read', description: 'Xem dữ liệu' },
      { code: 'future.x', description: 'Mới' },
    ]);
    expect(groups.map((g) => [g.label, g.items.map((i) => i.code)])).toEqual([
      ['Dữ liệu', ['dataset.read', 'dataset.write']],
      ['KPI', ['kpi.read']],
      ['future', ['future.x']],
    ]);
  });
});
