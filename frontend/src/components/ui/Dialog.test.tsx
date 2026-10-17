import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Dialog } from './Dialog';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Mở</button>
      <Dialog open={open} onOpenChange={setOpen} title="Hộp thoại">
        <input aria-label="Ô" />
      </Dialog>
    </>
  );
}

describe('Dialog', () => {
  it('đóng bằng Esc → focus quay lại nút đã mở (dialog điều khiển bằng state, không có Trigger)', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Mở' }));
    expect(await screen.findByRole('dialog', { name: 'Hộp thoại' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Mở' })).toHaveFocus();
  });
});
