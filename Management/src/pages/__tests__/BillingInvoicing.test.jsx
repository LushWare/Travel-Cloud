import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const {
  mockQuotationGetAll, mockQuotationDownloadPDF, mockQuotationSend,
  mockInvoiceGetAll, mockInvoiceGetStats, mockReceiptGetAll, mockVoucherGetAll, mockPaymentHistoryGetAll,
  mockDownloadBillingStatement, mockNavigate, router,
} = vi.hoisted(() => ({
  mockQuotationGetAll: vi.fn(),
  mockQuotationDownloadPDF: vi.fn(),
  mockQuotationSend: vi.fn(),
  mockInvoiceGetAll: vi.fn(),
  mockInvoiceGetStats: vi.fn(),
  mockReceiptGetAll: vi.fn(),
  mockVoucherGetAll: vi.fn(),
  mockPaymentHistoryGetAll: vi.fn(),
  mockDownloadBillingStatement: vi.fn(),
  mockNavigate: vi.fn(),
  router: { params: new URLSearchParams(), setParams: vi.fn() },
}));

vi.mock('../../services/api.js', () => ({
  quotationAPI: { getAll: mockQuotationGetAll, downloadPDF: mockQuotationDownloadPDF, send: mockQuotationSend },
  invoiceAPI: { getAll: mockInvoiceGetAll, getStats: mockInvoiceGetStats },
  receiptAPI: { getAll: mockReceiptGetAll },
  voucherAPI: { getAll: mockVoucherGetAll },
  paymentHistoryAPI: { getAll: mockPaymentHistoryGetAll },
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [router.params, router.setParams],
}));

vi.mock('@/lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('../BillingInvoicing/exportStatement', async (importOriginal) => ({
  ...(await importOriginal()),
  downloadBillingStatement: mockDownloadBillingStatement,
}));

import { toast } from '@/lib/toast';
import BillingInvoicing from '../BillingInvoicing';

const quotation = {
  id: 'quote-1',
  quotationNumber: 'QT-1001',
  status: 'draft',
  totalAmount: 1200,
  customer: { name: 'Alice Traveller', email: 'alice@test.com' },
  leadId: 'lead-1',
  createdAt: '2026-01-01T00:00:00.000Z',
};

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  router.params = new URLSearchParams();
  router.setParams.mockReset();
  mockNavigate.mockReset();
  mockQuotationGetAll.mockResolvedValue({ success: true, data: [quotation] });
  mockInvoiceGetAll.mockResolvedValue({ success: true, data: [] });
  mockInvoiceGetStats.mockResolvedValue({ success: true, data: { totalCollected: 0, totalOutstanding: 0 } });
  mockReceiptGetAll.mockResolvedValue({ success: true, data: [] });
  mockVoucherGetAll.mockResolvedValue({ success: true, data: [] });
  mockPaymentHistoryGetAll.mockResolvedValue({ success: true, data: [] });
  mockQuotationDownloadPDF.mockResolvedValue(undefined);
  mockQuotationSend.mockResolvedValue({ success: true });
});

describe('BillingInvoicing quotations tab', () => {

  it('loads revenue and outstanding totals before opening the invoices tab', async () => {
    mockInvoiceGetStats.mockResolvedValue({
      success: true,
      data: { totalCollected: 8765, totalOutstanding: 4321 },
    });
    render(<BillingInvoicing />);

    await waitFor(() => expect(mockInvoiceGetStats).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/8,765/)).toBeInTheDocument();
    expect(screen.getByText(/4,321/)).toBeInTheDocument();
    expect(mockInvoiceGetAll).not.toHaveBeenCalledWith(expect.objectContaining({ limit: 100 }));
  });

  it('opens quotation details when its table row is clicked by default', async () => {
    render(<BillingInvoicing />);

    const quotationNumber = await screen.findByText('QT-1001');
    const row = quotationNumber.closest('tr');
    expect(row).toHaveClass('cursor-pointer');
    await userEvent.click(row);

    expect(await screen.findByText('Total Amount')).toBeInTheDocument();
  });

  it('keeps loaded invoices visible when returning to the invoices tab', async () => {
    render(<BillingInvoicing />);

    await screen.findByText('QT-1001');
    await userEvent.click(screen.getByRole('tab', { name: /Invoices/ }));
    expect(await screen.findByText('No invoices found')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: /Quotes/ }));
    await userEvent.click(screen.getByRole('tab', { name: /Invoices/ }));

    expect(screen.queryByText('Loading invoices...')).not.toBeInTheDocument();
    expect(screen.getByText('No invoices found')).toBeInTheDocument();
  });

  it('opens the linked lead from the document detail popup', async () => {
    render(<BillingInvoicing />);

    const quotationNumber = await screen.findByText('QT-1001');
    await userEvent.click(quotationNumber.closest('tr'));
    await userEvent.click(screen.getByRole('button', { name: 'Open lead' }));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('/leads?ids=lead-1&leadId=lead-1&open=1');
  });

  it('opens the linked lead in a filtered Leads view', async () => {
    render(<BillingInvoicing />);
    await screen.findByText('QT-1001');

    await userEvent.click(screen.getByTitle('Open lead'));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('/leads?ids=lead-1&leadId=lead-1&open=1');
  });

  it('opens quotation details when a card is clicked', async () => {
    render(<BillingInvoicing />);
    await screen.findByText('QT-1001');
    await userEvent.click(screen.getByRole('button', { name: 'Grid view' }));

    await userEvent.click(screen.getByRole('button', { name: 'View quotation QT-1001' }));

    expect(await screen.findByText('Total Amount')).toBeInTheDocument();
  });

  it('paginates 12 quotations in both views and resets after search', async () => {
    const quotations = Array.from({ length: 17 }, (_, index) => ({
      ...quotation,
      id: `quote-${index + 1}`,
      quotationNumber: `QT-${String(index + 1).padStart(4, '0')}`,
    }));
    mockQuotationGetAll.mockResolvedValue({ success: true, data: quotations });
    render(<BillingInvoicing />);

    expect(await screen.findByText('QT-0001')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(13);
    expect(screen.getByText('Showing 1-12 of 17')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(screen.getAllByRole('row')).toHaveLength(6);
    expect(screen.getByText('QT-0013')).toBeInTheDocument();
    expect(screen.getByText('QT-0017')).toBeInTheDocument();
    expect(screen.getByText('Showing 13-17 of 17')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Grid view' }));
    expect(screen.getAllByRole('button', { name: /^View quotation QT-/ })).toHaveLength(5);
    await userEvent.click(screen.getByRole('button', { name: /Previous/ }));
    expect(screen.getAllByRole('button', { name: /^View quotation QT-/ })).toHaveLength(12);

    await userEvent.click(screen.getByRole('button', { name: /Next/ }));
    await userEvent.type(screen.getByPlaceholderText('Search quotations...'), 'QT-0001');
    expect(screen.getByText('Showing 1-1 of 1')).toBeInTheDocument();
  });

  it('fetches quotations with the expected params and renders a fetched quotation number', async () => {
    render(<BillingInvoicing />);

    await waitFor(() => expect(mockQuotationGetAll).toHaveBeenCalledWith(expect.objectContaining({ limit: 100, page: 1 })));
    expect(mockInvoiceGetAll).toHaveBeenCalledWith({ limit: 1, page: 1 });
    expect(mockReceiptGetAll).toHaveBeenCalledWith({ limit: 1, page: 1 });
    expect(mockVoucherGetAll).toHaveBeenCalledWith({ limit: 1, page: 1 });
    expect(mockPaymentHistoryGetAll).toHaveBeenCalledWith({ limit: 1, page: 1 });
    expect(mockInvoiceGetAll).not.toHaveBeenCalledWith(expect.objectContaining({ limit: 100 }));
    expect(await screen.findByText('QT-1001')).toBeInTheDocument();
  });

  it('sends the selected date field for every billing tab', async () => {
    const user = userEvent.setup();
    render(<BillingInvoicing />);
    await screen.findByText('QT-1001');

    await user.click(screen.getByRole('button', { name: 'Date filters' }));
    expect(screen.getByRole('combobox', { name: 'Date field' })).toHaveTextContent('Issue Date');
    expect(screen.getByText('From date')).toBeInTheDocument();
    expect(screen.getByText('Through date')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Date field' }), 'validUntil');
    fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2026-03-01' } });
    fireEvent.change(screen.getByLabelText('Through date'), { target: { value: '2026-03-31' } });

    await waitFor(() => expect(mockQuotationGetAll).toHaveBeenCalledWith(expect.objectContaining({
      startDate: '2026-03-01', endDate: '2026-03-31', dateField: 'validUntil',
    })));

    const tabFields = [
      ['Invoices', mockInvoiceGetAll, 'issueDate'],
      ['Receipts', mockReceiptGetAll, 'paymentDate'],
      ['Vouchers', mockVoucherGetAll, 'travelStartDate'],
      ['History', mockPaymentHistoryGetAll, 'paymentDate'],
    ];
    for (const [tabName, getAll, field] of tabFields) {
      await user.click(screen.getByRole('tab', { name: new RegExp(tabName) }));
      await waitFor(() => expect(getAll).toHaveBeenCalledWith(expect.objectContaining({
        startDate: '2026-03-01', endDate: '2026-03-31', dateField: field,
      })));
    }
  });

  it('limits the through date to the day after the from date', async () => {
    render(<BillingInvoicing />);
    await screen.findByText('QT-1001');
    await userEvent.click(screen.getByRole('button', { name: 'Date filters' }));

    const fromDate = screen.getByLabelText('From date');
    const throughDate = screen.getByLabelText('Through date');
    fireEvent.change(fromDate, { target: { value: '2026-03-01' } });
    expect(throughDate).toHaveAttribute('min', '2026-03-02');
    expect(throughDate).toHaveValue('2026-03-02');

    fireEvent.change(throughDate, { target: { value: '2026-03-05' } });
    fireEvent.change(fromDate, { target: { value: '2026-03-10' } });

    expect(throughDate).toHaveAttribute('min', '2026-03-11');
    expect(throughDate).toHaveValue('2026-03-11');
  });

  it('exports all selected-tab formats with the active date range and matching records', async () => {
    const user = userEvent.setup();
    const matchingQuotation = {
      ...quotation,
      customerName: 'Alice Traveller',
      customerEmail: 'alice@test.com',
      issueDate: '2026-03-01T00:00:00.000Z',
      validUntil: '2026-03-31T00:00:00.000Z',
    };
    mockQuotationGetAll.mockResolvedValue({ success: true, total: 1, data: [matchingQuotation] });
    render(<BillingInvoicing />);
    await screen.findByText('QT-1001');

    await user.click(screen.getByRole('button', { name: 'Date filters' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Date field' }), 'validUntil');
    fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2026-03-01' } });
    fireEvent.change(screen.getByLabelText('Through date'), { target: { value: '2026-03-31' } });
    await waitFor(() => expect(mockQuotationGetAll).toHaveBeenCalledWith(expect.objectContaining({
      startDate: '2026-03-01', endDate: '2026-03-31', dateField: 'validUntil',
    })));

    const formats = [
      ['CSV', 'csv'],
      ['Excel (.xlsx)', 'xlsx'],
      ['PDF', 'pdf'],
    ];
    for (const [label, format] of formats) {
      await user.click(screen.getByRole('button', { name: 'Export statement' }));
      await user.click(screen.getByRole('button', { name: label }));
      await waitFor(() => expect(mockDownloadBillingStatement).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Quotations',
          period: 'Mar 1, 2026 to Mar 31, 2026',
          dateFieldLabel: 'Valid Until',
          recordCount: 1,
          rows: expect.arrayContaining([expect.arrayContaining(['QT-1001', 'Alice Traveller'])]),
        }),
        format,
      ));
    }
  });

  it('loads another document type when selected while fetching its count in the background', async () => {
    render(<BillingInvoicing />);
    await screen.findByText('QT-1001');

    await waitFor(() => expect(mockInvoiceGetAll).toHaveBeenCalledWith({ limit: 1, page: 1 }));
    expect(mockInvoiceGetAll).not.toHaveBeenCalledWith(expect.objectContaining({ limit: 100 }));
    await userEvent.click(screen.getByRole('tab', { name: /Invoices/ }));

    await waitFor(() => expect(mockInvoiceGetAll).toHaveBeenCalledWith(expect.objectContaining({ limit: 100, page: 1 })));
  });

  it('shows server-reported counts for tabs before their records are opened', async () => {
    mockInvoiceGetAll.mockResolvedValue({ success: true, total: 26, data: [] });
    render(<BillingInvoicing />);

    const invoiceTab = screen.getByRole('tab', { name: /Invoices/ });
    await waitFor(() => expect(invoiceTab).toHaveTextContent('26'));
  });

  it('shows the shared loading state while the selected billing tab is fetching', async () => {
    let resolveInvoices;
    mockInvoiceGetAll.mockImplementation(({ limit }) => {
      if (limit === 1) return Promise.resolve({ success: true, total: 0, data: [] });
      return new Promise((resolve) => {
        resolveInvoices = resolve;
      });
    });
    render(<BillingInvoicing />);
    await screen.findByText('QT-1001');

    await userEvent.click(screen.getByRole('tab', { name: /Invoices/ }));

    expect(await screen.findByRole('status')).toHaveTextContent('Loading invoices...');
    resolveInvoices({ success: true, total: 0, data: [] });
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('loads every page of the selected document type', async () => {
    const invoices = Array.from({ length: 125 }, (_, index) => ({
      id: `invoice-${index + 1}`,
      invoiceNumber: `INV-${String(index + 1).padStart(4, '0')}`,
      status: 'draft',
      totalAmount: 100,
      paidAmount: 0,
      outstandingAmount: 100,
      customerName: 'Alice Traveller',
      customerEmail: 'alice@test.com',
      createdAt: '2026-01-01T00:00:00.000Z',
    }));
    mockInvoiceGetAll.mockImplementation(async ({ page, limit }) => ({
      success: true,
      total: invoices.length,
      data: invoices.slice((page - 1) * limit, page * limit),
    }));
    render(<BillingInvoicing />);

    await userEvent.click(screen.getByRole('tab', { name: /Invoices/ }));

    expect(await screen.findByText('Showing 1-12 of 125')).toBeInTheDocument();
    expect(mockInvoiceGetAll).toHaveBeenCalledWith({ limit: 100, page: 2 });
  });

  it('downloads the quotation PDF and shows a success toast', async () => {
    render(<BillingInvoicing />);
    await screen.findByText('QT-1001');

    await userEvent.click(screen.getByTitle('Download PDF'));

    await waitFor(() => expect(mockQuotationDownloadPDF).toHaveBeenCalledWith('quote-1'));
    expect(toast.success).toHaveBeenCalledWith('Quotation PDF downloaded');
  });

  it('shows an error toast when the quotation PDF download fails', async () => {
    mockQuotationDownloadPDF.mockRejectedValue(new Error('network error'));
    render(<BillingInvoicing />);
    await screen.findByText('QT-1001');

    await userEvent.click(screen.getByTitle('Download PDF'));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to download quotation PDF'));
    expect(screen.getByText('QT-1001')).toBeInTheDocument();
  });

  it('sends the quotation and shows a success toast', async () => {
    render(<BillingInvoicing />);
    await screen.findByText('QT-1001');

    await userEvent.click(screen.getByTitle('Send Email'));

    await waitFor(() => expect(mockQuotationSend).toHaveBeenCalledWith('quote-1'));
    expect(toast.success).toHaveBeenCalledWith('Quotation sent successfully');
  });

  it('shows an error toast when sending the quotation fails', async () => {
    mockQuotationSend.mockRejectedValue(new Error('network error'));
    render(<BillingInvoicing />);
    await screen.findByText('QT-1001');

    await userEvent.click(screen.getByTitle('Send Email'));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to send quotation'));
    expect(screen.getByText('QT-1001')).toBeInTheDocument();
  });
});

describe('BillingInvoicing notification deep links', () => {
  it('activates the requested document tab and forwards its id set', async () => {
    router.params = new URLSearchParams('tab=invoice&ids=invoice-1%2Cinvoice-2');

    render(<BillingInvoicing />);

    await waitFor(() => expect(mockInvoiceGetAll).toHaveBeenCalledWith(expect.objectContaining({
      ids: 'invoice-1,invoice-2',
      limit: 100,
      page: 1,
    })));
    expect(screen.getAllByText('Invoices').length).toBeGreaterThan(0);
    expect(screen.getByText(/Active filter: linked invoices/)).toBeInTheDocument();
  });
});
