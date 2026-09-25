import { describe, expect, it } from 'vitest';
import { Permissions } from '@/auth/permissions';
import { initialsOf, PERMISSION_GROUPS } from './permissionGroups';

describe('PERMISSION_GROUPS', () => {
  it('có đủ và không trùng 11 mã quyền', () => {
    const codes = PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.code));
    expect(new Set(codes).size).toBe(codes.length);
    expect([...codes].sort()).toEqual(Object.values(Permissions).sort());
  });
});

describe('initialsOf', () => {
  it.each([
    ['Nguyễn Văn An', 'NA'],
    ['Quản Trị', 'QT'],
    ['  đặng  ', 'Đ'],
    ['', '?'],
  ])('%j → %s', (name, expected) => {
    expect(initialsOf(name)).toBe(expected);
  });
});
