import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PreviewTable } from './PreviewTable';

describe('PreviewTable', () => {
  it('định dạng ngày, số vi-VN, ẩn cột chuẩn trống và thêm cột của extra', () => {
    render(
      <PreviewTable
        rows={[
          {
            txnDate: '2026-03-05',
            revenue: 1500000,
            productCode: 'SP01',
            productName: 'Áo',
            category: null,
            region: 'Bắc',
            channel: null,
            customerSegment: null,
            quantity: 2.5,
            cost: null,
            discount: null,
            extra: { 'Ghi chú': 'VIP' },
          },
        ]}
      />,
    );
    expect(screen.getByText('05/03/2026')).toBeInTheDocument();
    expect(screen.getByText('1.500.000')).toBeInTheDocument();
    expect(screen.getByText('2,5')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Ghi chú' })).toBeInTheDocument();
    expect(screen.getByText('VIP')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Kênh' })).not.toBeInTheDocument();
  });

  it('lọc nhanh dòng xem trước khi có nhiều dòng', async () => {
    render(
      <PreviewTable
        rows={[
          {
            txnDate: '2026-03-05',
            revenue: 1500000,
            productCode: 'SP01',
            productName: 'Áo sơ mi',
            category: null,
            region: 'Miền Bắc',
            channel: null,
            customerSegment: null,
            quantity: 1,
            cost: null,
            discount: null,
            extra: null,
          },
          {
            txnDate: '2026-03-06',
            revenue: 2500000,
            productCode: 'SP02',
            productName: 'Quần âu',
            category: null,
            region: 'Miền Nam',
            channel: null,
            customerSegment: null,
            quantity: 2,
            cost: null,
            discount: null,
            extra: null,
          },
        ]}
      />,
    );
    await userEvent.type(screen.getByLabelText('Lọc dòng xem trước'), 'Quần âu');
    expect(screen.getByText('Quần âu')).toBeInTheDocument();
    expect(screen.queryByText('Áo sơ mi')).not.toBeInTheDocument();
    expect(screen.getByText(/Hiển thị 1\/2 dòng/)).toBeInTheDocument();
  });
});
