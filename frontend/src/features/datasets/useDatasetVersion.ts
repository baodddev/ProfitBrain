import { useQuery } from '@tanstack/react-query';
import { datasetKeys, getVersion } from './api';
import { VERSION_POLL_MS } from './polling';
import { isBusy } from './types';

/** Poll khi Worker còn xử lý; dừng khi AwaitingMapping/Ready/Failed hoặc lỗi (vd. 404). Tab ẩn thì tạm dừng (mặc định của TanStack). */
export function useDatasetVersion(datasetId: string, versionId: string) {
  return useQuery({
    queryKey: datasetKeys.version(datasetId, versionId),
    queryFn: ({ signal }) => getVersion(datasetId, versionId, signal),
    refetchInterval: (q) =>
      q.state.status !== 'error' && isBusy(q.state.data?.status) ? VERSION_POLL_MS : false,
  });
}
