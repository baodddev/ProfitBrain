import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Field } from './Field';
import { Input } from './Input';
import { Select } from './Select';

describe('Field', () => {
  it('required: tìm được input bằng đúng nhãn và vẫn hiện dấu *', () => {
    render(
      <Field label="Tên" htmlFor="name" required>
        <input id="name" />
      </Field>,
    );
    expect(screen.getByLabelText('Tên')).toBeInTheDocument();
    expect(screen.getByText('*')).toBeVisible();
  });

  it('lỗi: thẻ select thật được đánh dấu invalid và mô tả bằng câu lỗi', () => {
    render(
      <Field label="Vai trò" htmlFor="role" error="Bắt buộc">
        <Select id="role">
          <option>Viewer</option>
        </Select>
      </Field>,
    );
    const select = screen.getByLabelText('Vai trò');
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveAccessibleDescription('Bắt buộc');
  });

  it('hint: input được mô tả bằng hint, không bị đánh dấu invalid', () => {
    render(
      <Field label="Doanh thu" htmlFor="rev" hint="= 24 tỷ">
        <Input id="rev" />
      </Field>,
    );
    const input = screen.getByLabelText('Doanh thu');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).toHaveAccessibleDescription('= 24 tỷ');
  });
});
