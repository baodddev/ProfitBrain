import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errors';
import { renderApp } from '@/test/render';
import { uploadDatasetFile } from './upload';
import { UploadDropzone } from './UploadDropzone';

// File của jsdom gửi qua XHR + MSW bị treo (quyết định F14) — thay lời gọi mạng; apiUpload có test riêng.
vi.mock('./upload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./upload')>()),
  uploadDatasetFile: vi.fn(),
}));
const upload = vi.mocked(uploadDatasetFile);

// applyAccept: false để thử được file sai đuôi (mặc định user-event lọc theo thuộc tính accept).
const user = () => userEvent.setup({ applyAccept: false });

afterEach(() => upload.mockReset());

describe('UploadDropzone', () => {
  it('file sai đuôi bị chặn, không gọi API', async () => {
    const onUploaded = vi.fn();
    renderApp(<UploadDropzone datasetId="d1" onUploaded={onUploaded} />);
    await user().upload(screen.getByLabelText('Chọn file'), new File(['x'], 'bao-cao.xls'));
    expect(screen.getByRole('alert')).toHaveTextContent('Chỉ nhận file .csv (UTF-8) hoặc .xlsx.');
    expect(upload).not.toHaveBeenCalled();
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it('upload thành công gọi onUploaded(versionId)', async () => {
    upload.mockResolvedValue({ versionId: 'v7' });
    const onUploaded = vi.fn();
    renderApp(<UploadDropzone datasetId="d1" onUploaded={onUploaded} />);
    await user().upload(screen.getByLabelText('Chọn file'), new File(['ngay;doanh thu'], 'doanh-thu.csv'));
    await vi.waitFor(() => expect(onUploaded).toHaveBeenCalledWith('v7'));
    expect(upload.mock.calls[0][0]).toBe('d1');
  });

  it('đang upload: hiện tiến độ, bấm Hủy thì quay về ô chọn file', async () => {
    upload.mockImplementation(
      (_id, _file, opts) =>
        new Promise((_, reject) => {
          opts?.onProgress?.(0.4);
          opts?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Đã hủy upload', 'AbortError')),
          );
        }),
    );
    renderApp(<UploadDropzone datasetId="d1" onUploaded={() => {}} />);
    await user().upload(screen.getByLabelText('Chọn file'), new File(['x'], 'a.csv'));
    expect(await screen.findByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
    await user().click(screen.getByRole('button', { name: 'Hủy tải lên' }));
    expect(await screen.findByLabelText('Chọn file')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('409 (đang có file xử lý) → hiện thông báo của server', async () => {
    upload.mockRejectedValue(new ApiError(409, { title: 'Dataset đang xử lý file, vui lòng thử lại sau.' }));
    renderApp(<UploadDropzone datasetId="d1" onUploaded={() => {}} />);
    await user().upload(screen.getByLabelText('Chọn file'), new File(['x'], 'a.csv'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Dataset đang xử lý file, vui lòng thử lại sau.',
    );
  });
});
