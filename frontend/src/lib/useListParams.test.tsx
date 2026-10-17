import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render';
import { useListParams } from './useListParams';

function Probe() {
  const { page, search, setPage, setSearch } = useListParams();
  return (
    <>
      <p>
        page={page} search={search}
      </p>
      <button onClick={() => setPage(3)}>p3</button>
      <button onClick={() => setSearch('an')}>s</button>
    </>
  );
}

describe('useListParams', () => {
  it('page mặc định 1, giá trị rác cũng về 1', () => {
    renderApp(<Probe />, { route: '/?page=abc' });
    expect(screen.getByText('page=1 search=')).toBeInTheDocument();
  });
  it('đổi từ khóa tìm kiếm thì quay về trang 1', async () => {
    const { router } = renderApp(<Probe />, { route: '/?page=2' });
    await userEvent.click(screen.getByRole('button', { name: 'p3' }));
    expect(router.state.location.search).toBe('?page=3');
    await userEvent.click(screen.getByRole('button', { name: 's' }));
    expect(router.state.location.search).toBe('?q=an');
  });
});
