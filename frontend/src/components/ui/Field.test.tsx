import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Field } from './Field';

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
});
