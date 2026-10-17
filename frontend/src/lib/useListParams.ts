import { useSearchParams } from 'react-router';

/** Trang và từ khóa lưu trên URL (?page=&q=) để nút Back và chia sẻ link giữ nguyên trạng thái danh sách. */
export function useListParams() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const search = params.get('q') ?? '';

  const update = (next: { page?: number; search?: string }) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next.search !== undefined) {
          if (next.search) p.set('q', next.search);
          else p.delete('q');
          p.delete('page');
        }
        if (next.page !== undefined) {
          if (next.page > 1) p.set('page', String(next.page));
          else p.delete('page');
        }
        return p;
      },
      { replace: true },
    );

  return {
    page,
    search,
    setPage: (n: number) => update({ page: n }),
    setSearch: (s: string) => update({ search: s }),
  };
}
