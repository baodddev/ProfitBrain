import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  it('loading thì disabled và báo aria-busy', () => {
    render(<Button loading>Lưu</Button>);
    const button = screen.getByRole('button', { name: 'Lưu' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });
  it('mặc định type="button" để không submit form ngoài ý muốn', () => {
    render(<Button>Hủy</Button>);
    expect(screen.getByRole('button', { name: 'Hủy' })).toHaveAttribute('type', 'button');
  });
});
