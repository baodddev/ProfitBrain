import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Markdown } from './Markdown';

describe('Markdown', () => {
  it('render tiêu đề, link an toàn và chặn thẻ img', () => {
    render(
      <Markdown>{'## Tóm tắt\nXem [báo cáo](https://example.com) ![ảnh](https://evil.test/a.png)'}</Markdown>,
    );
    expect(screen.getByRole('heading', { name: 'Tóm tắt' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'báo cáo' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(document.querySelector('img')).toBeNull();
  });

  it('render bảng GFM dạng pipe thành thẻ table HTML thực sự', () => {
    render(
      <Markdown>
        {
          'Kết quả theo vùng:\n\n| Khu vực | Doanh thu | Biên LN |\n| --- | ---: | :---: |\n| **Miền Nam** | 128,4 tỷ | 29,6% |\n| Miền Bắc | 86,2 tỷ | 27,8% |'
        }
      </Markdown>,
    );
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Khu vực' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Doanh thu' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Miền Nam' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '128,4 tỷ' })).toBeInTheDocument();
  });
});
