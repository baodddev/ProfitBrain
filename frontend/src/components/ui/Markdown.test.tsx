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
});
