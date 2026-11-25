import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CopyButton } from './CopyButton';

describe('CopyButton', () => {
  it('chép nội dung vào clipboard và đổi nhãn sang Đã chép', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    render(<CopyButton text="SELECT * FROM fact_sales" />);
    await userEvent.click(screen.getByRole('button', { name: 'Sao chép' }));
    expect(writeText).toHaveBeenCalledWith('SELECT * FROM fact_sales');
    expect(await screen.findByRole('button', { name: 'Đã chép' })).toBeInTheDocument();
  });
});
