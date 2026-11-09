import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Table, TBody, Td, Th, THead, Tr } from './Table';

describe('Table', () => {
  it('gắn class sticky header và giới hạn chiều cao khi bật stickyHeader', () => {
    render(
      <Table stickyHeader maxHeightClassName="max-h-96">
        <THead>
          <Tr>
            <Th>Cột A</Th>
          </Tr>
        </THead>
        <TBody>
          <Tr>
            <Td>Giá trị 1</Td>
          </Tr>
        </TBody>
      </Table>,
    );
    const wrapper = screen.getByRole('table').parentElement!;
    expect(wrapper.className).toContain('max-h-96');
    expect(wrapper.className).toContain('[&_thead_th]:sticky');
  });
});
