import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExistingDocumentPills from '../shared/ExistingDocumentPills';

const receipts = [
  { id: 'r1', receiptNumber: 'RCP-001', receiptStatus: 'partial_payment', emailSent: true },
  { id: 'r2', receiptNumber: 'RCP-002', receiptStatus: 'paid_in_full' },
];

const renderPills = (props = {}) => render(
  <ExistingDocumentPills
    title="Receipts for this lead"
    type="receipt"
    documents={receipts}
    activeId={null}
    onSelect={vi.fn()}
    onNew={vi.fn()}
    newLabel="New receipt"
    getNumber={(r) => r.receiptNumber}
    {...props}
  />,
);

describe('ExistingDocumentPills', () => {
  it('renders nothing when the lead has no documents', () => {
    const { container } = renderPills({ documents: [] });
    expect(container.innerHTML).toBe('');
  });

  it('shows Sent on a receipt that was emailed', () => {
    renderPills();
    expect(screen.getByRole('button', { name: /RCP-001/ }).textContent).toContain('Sent');
  });

  it('shows Not sent on a receipt that was never sent', () => {
    renderPills();
    expect(screen.getByRole('button', { name: /RCP-002/ }).textContent).toContain('Not sent');
  });

  it('passes the clicked document to onSelect', async () => {
    const onSelect = vi.fn();
    renderPills({ onSelect });
    await userEvent.click(screen.getByRole('button', { name: /RCP-002/ }));
    expect(onSelect).toHaveBeenCalledWith(receipts[1]);
  });

  it('calls onNew when the new pill is clicked', async () => {
    const onNew = vi.fn();
    renderPills({ onNew });
    await userEvent.click(screen.getByRole('button', { name: /New receipt/ }));
    expect(onNew).toHaveBeenCalledTimes(1);
  });
});
