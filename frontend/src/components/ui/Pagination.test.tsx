import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Pagination } from './Pagination';

describe('Pagination', () => {
  it('hiện số trang, tổng số mục và khóa nút ở biên', async () => {
    const onPageChange = vi.fn();
    render(<Pagination page={1} pageSize={20} totalCount={45} onPageChange={onPageChange} />);
    expect(screen.getByText('Trang 1/3 · 45 mục')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trước' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Sau' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
  it('danh sách rỗng vẫn là 1 trang', () => {
    render(<Pagination page={1} pageSize={20} totalCount={0} onPageChange={() => {}} />);
    expect(screen.getByText('Trang 1/1 · 0 mục')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sau' })).toBeDisabled();
  });
});
