import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

// Regression coverage for root cause #2 (see plan): handleSaveEditPackage used
// to filter `images` by `!img.isTemp && img.url && img.public_id` before
// building the save payload. Images loaded from the API (serializePackage)
// never carry `public_id`, so every pre-existing image silently dropped out
// of the payload on every edit-save. This test loads a package with two
// DB-persisted images (no public_id, only the new camelCase `publicId`) and
// asserts both survive an edit-save untouched.

vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', role: 'superAdmin' } }),
  useOptionalAuth: () => ({ user: { id: 'user-1', role: 'superAdmin' } }),
}));
vi.mock('../../../../contexts/PermissionContext', () => ({
  usePermission: () => ({ hasPermission: () => true }),
}));
vi.mock('sweetalert2', () => ({ default: { fire: vi.fn() } }));
vi.mock('../../../../services/cloudinaryService', () => ({
  uploadPackageImages: vi.fn(),
  deleteImage: vi.fn(),
}));

const {
  mockApiService,
  mockPickHotelsForDays,
  mockToAccommodation,
  mockIsAIEnabled,
  mockGeneratedPackage,
} = vi.hoisted(() => ({
  mockApiService: {
    getPackageStats: vi.fn(),
    getPackages: vi.fn(),
    getPackagesProtected: vi.fn(),
    getPackage: vi.fn(),
    updatePackage: vi.fn(),
    deletePackageImage: vi.fn(),
    setPackageCover: vi.fn(),
  },
  mockPickHotelsForDays: vi.fn(),
  mockToAccommodation: vi.fn(),
  mockIsAIEnabled: vi.fn(),
  mockGeneratedPackage: {
    id: 'pkg-ai-1',
    title: 'AI Bali Getaway',
    destination: 'Bali',
    itineraryDays: [{ dayNumber: 1, title: 'Arrival', places: [{ customName: 'Denpasar' }], activities: [], accommodation: {} }],
    images: [],
  },
}));
vi.mock('../../services/apiService', () => ({ default: mockApiService }));
vi.mock('../../components/ItineraryEditor', () => ({
  default: () => null,
  pickHotelsForDays: mockPickHotelsForDays,
  toAccommodation: mockToAccommodation,
}));
vi.mock('../../../../services/packageAIApi.js', () => ({ default: { isAIEnabled: mockIsAIEnabled } }));

vi.mock('../../components', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    PackageDetailsModal: () => null,
    PackagePDFPreviewDialog: () => null,
    AIPackageDialog: ({ isOpen, onPackageGenerated }) => isOpen ? (
      <button type="button" onClick={() => { void onPackageGenerated(mockGeneratedPackage); }}>Stub Generate AI</button>
    ) : null,
    // The regression is in the container's save-payload construction, not the
    // form UI — stub the (heavy) real form with a button that triggers the
    // container's own onSave the same way a real submit would. NewEditPackageForm
    // now owns its own Dialog/isOpen gating internally (previously provided by
    // the real PackageFormModal wrapper), so the stub must respect `isOpen`
    // itself — otherwise both the New and Edit package stubs would render
    // simultaneously and collide on the "Stub Save" role query.
    NewEditPackageForm: ({ isOpen, isLoading, title, onSave, formData }) => {
      if (!isOpen) return null;
      return (
        <div>
          <h2>{title}</h2>
          <span data-testid="stub-generated-hotel">{formData?.days?.[0]?.accommodation?.name || ''}</span>
          {isLoading ? <p>Stub Loading</p> : <button onClick={() => onSave()}>Stub Save</button>}
        </div>
      );
    },
  };
});

import ItineraryGenerationContainer from '../ItineraryGenerationContainer';

const persistedPackage = {
  id: 'pkg-1',
  title: 'Alps Adventure',
  destination: 'Switzerland',
  category: 'FAMILY',
  durationDays: 5,
  basePrice: 1000,
  sellPrice: 1200,
  isActive: true,
  isFeatured: false,
  coverImage: null,
  images: [
    { id: 'img-1', url: 'https://cdn/a.jpg', publicId: 'p-a', altText: null, orderIndex: 0 },
    { id: 'img-2', url: 'https://cdn/b.jpg', publicId: 'p-b', altText: null, orderIndex: 1 },
  ],
  itineraryDays: [],
};

describe('ItineraryGenerationContainer — edit-save image payload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiService.getPackageStats.mockResolvedValue({ success: true, data: { total: 1, active: 1, featured: 0, avgRating: 0 } });
    mockApiService.getPackages.mockResolvedValue({ success: true, data: [persistedPackage] });
    mockApiService.getPackagesProtected.mockResolvedValue({ success: true, data: [persistedPackage] });
    mockApiService.getPackage.mockResolvedValue({ success: true, data: persistedPackage });
    mockApiService.updatePackage.mockResolvedValue({ success: true, data: persistedPackage });
  });

  it('includes every DB-loaded image (no public_id) in the update payload, not just newly uploaded ones', async () => {
    render(
      <MemoryRouter>
        <ItineraryGenerationContainer />
      </MemoryRouter>,
    );

    const editButton = await screen.findByRole('button', { name: /^Edit$/i });
    await userEvent.click(editButton);

    const saveButton = await screen.findByRole('button', { name: 'Stub Save' });
    await userEvent.click(saveButton);

    await waitFor(() => expect(mockApiService.updatePackage).toHaveBeenCalled());

    const [calledPackageId, payload] = mockApiService.updatePackage.mock.calls[0];
    expect(calledPackageId).toBe('pkg-1');
    expect(payload.images).toEqual([
      { url: 'https://cdn/a.jpg', publicId: 'p-a', altText: null },
      { url: 'https://cdn/b.jpg', publicId: 'p-b', altText: null },
    ]);
  });
});

describe('ItineraryGenerationContainer — generated package hotels', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiService.getPackageStats.mockResolvedValue({ success: true, data: { total: 0, active: 0, featured: 0, avgRating: 0 } });
    mockApiService.getPackages.mockResolvedValue({ success: true, data: [] });
    mockApiService.getPackagesProtected.mockResolvedValue({ success: true, data: [] });
    mockIsAIEnabled.mockResolvedValue(true);
    const hotel = { hotelId: 'hotel-denpasar', name: 'Denpasar Hotel', cheapestRate: { totalAmount: 120 } };
    mockPickHotelsForDays.mockResolvedValue(new Map([[1, hotel]]));
    mockToAccommodation.mockReturnValue({ hotelId: hotel.hotelId, name: hotel.name, totalAmount: 120 });
    mockApiService.updatePackage.mockResolvedValue({
      success: true,
      data: { ...mockGeneratedPackage, itineraryDays: [{ dayNumber: 1, accommodation: { name: hotel.name } }] },
    });
  });

  it('finds and displays location-matched hotels before opening the generated package form', async () => {
    render(
      <MemoryRouter>
        <ItineraryGenerationContainer />
      </MemoryRouter>,
    );

    await userEvent.click(await screen.findByRole('button', { name: 'AI Generate' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Stub Generate AI' }));

    expect(await screen.findByTestId('stub-generated-hotel')).toHaveTextContent('Denpasar Hotel');
    expect(mockPickHotelsForDays).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ dayNumber: 1, locations: ['Denpasar'] })]),
      'Bali',
    );
    expect(mockApiService.updatePackage).toHaveBeenCalledWith('pkg-ai-1', expect.objectContaining({
      itineraryDays: expect.arrayContaining([expect.objectContaining({
        accommodation: expect.objectContaining({ name: 'Denpasar Hotel' }),
      })]),
    }));
  });
});

describe('ItineraryGenerationContainer — recommendation deep links', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiService.getPackageStats.mockResolvedValue({ success: true, data: { total: 1, active: 1, featured: 0, avgRating: 0 } });
    mockApiService.getPackages.mockResolvedValue({ success: true, data: [persistedPackage] });
    mockApiService.getPackagesProtected.mockResolvedValue({ success: true, data: [persistedPackage] });
  });

  it('requests only linked package IDs and replaces unrelated status tabs with the active filter', async () => {
    render(
      <MemoryRouter initialEntries={['/packages?ids=pkg-1&focus=recommendation']}>
        <ItineraryGenerationContainer />
      </MemoryRouter>,
    );

    await waitFor(() => expect(mockApiService.getPackagesProtected).toHaveBeenCalledWith(expect.objectContaining({
      ids: 'pkg-1',
      page: 1,
    })));
    expect(await screen.findByText(/Active filter: linked packages/)).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /All Packages/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear filter' })).toBeInTheDocument();
  });
});

describe('ItineraryGenerationContainer — package pagination', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiService.getPackageStats.mockResolvedValue({ success: true, data: { total: 13, active: 13, featured: 0, avgRating: 0 } });
    mockApiService.getPackagesProtected
      .mockResolvedValueOnce({
        success: true,
        data: Array.from({ length: 12 }, (_, index) => ({
          ...persistedPackage,
          id: `pkg-${index + 1}`,
          title: `Package ${index + 1}`,
        })),
        pagination: { page: 1, limit: 12, total: 13, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        success: true,
        data: [{ ...persistedPackage, id: 'pkg-13', title: 'Package 13' }],
        pagination: { page: 2, limit: 12, total: 13, totalPages: 2 },
      });
    mockApiService.getPackagesProtected.mockResolvedValue({ success: true, data: [] });
  });

  it('renders 12 packages per page and requests the next page when selected', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    render(
      <MemoryRouter>
        <ItineraryGenerationContainer />
      </MemoryRouter>,
    );

    const nextPage = await screen.findByRole('button', { name: '2' });
    expect(screen.getByText('13 packages found')).toBeInTheDocument();

    await user.click(nextPage);

    await waitFor(() => expect(mockApiService.getPackagesProtected).toHaveBeenCalledWith({
      page: 2,
      limit: 12,
      draftsLast: true,
    }));
    expect(await screen.findByText('Package 13')).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});

describe('ItineraryGenerationContainer — first load', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiService.getPackageStats.mockResolvedValue({ success: true, data: { total: 0, active: 0, featured: 0, avgRating: 0 } });
  });

  it('shows a loading spinner instead of placeholder package cards while packages load', () => {
    mockApiService.getPackagesProtected.mockReturnValue(new Promise(() => {}));

    render(
      <MemoryRouter>
        <ItineraryGenerationContainer />
      </MemoryRouter>,
    );

    expect(screen.getByText('Loading packages...')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit$/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Draft')).not.toBeInTheDocument();
  });

  it('shows the empty state once the API returns no packages', async () => {
    mockApiService.getPackagesProtected.mockResolvedValue({ success: true, data: [] });

    render(
      <MemoryRouter>
        <ItineraryGenerationContainer />
      </MemoryRouter>,
    );

    expect(await screen.findByText('No packages found')).toBeInTheDocument();
    expect(screen.queryByText('Loading packages...')).not.toBeInTheDocument();
  });
});

describe('ItineraryGenerationContainer — opening the edit popup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiService.getPackageStats.mockResolvedValue({ success: true, data: { total: 1, active: 1, featured: 0, avgRating: 0 } });
    mockApiService.getPackagesProtected.mockResolvedValue({ success: true, data: [persistedPackage] });
  });

  it('opens the edit popup immediately in its loading state while the full package is fetched', async () => {
    mockApiService.getPackage.mockReturnValue(new Promise(() => {}));
    render(
      <MemoryRouter>
        <ItineraryGenerationContainer />
      </MemoryRouter>,
    );

    await userEvent.click(await screen.findByRole('button', { name: /^Edit$/i }));

    expect(screen.getByText('Edit Travel Package')).toBeInTheDocument();
    expect(screen.getByText('Stub Loading')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stub Save' })).not.toBeInTheDocument();
  });

  it('switches the edit popup out of its loading state once the package arrives', async () => {
    mockApiService.getPackage.mockResolvedValue({ success: true, data: persistedPackage });
    render(
      <MemoryRouter>
        <ItineraryGenerationContainer />
      </MemoryRouter>,
    );

    await userEvent.click(await screen.findByRole('button', { name: /^Edit$/i }));

    expect(await screen.findByRole('button', { name: 'Stub Save' })).toBeInTheDocument();
    expect(screen.queryByText('Stub Loading')).not.toBeInTheDocument();
  });

  it('reuses the package fetched on hover instead of requesting it again on click', async () => {
    mockApiService.getPackage.mockResolvedValue({ success: true, data: persistedPackage });
    render(
      <MemoryRouter>
        <ItineraryGenerationContainer />
      </MemoryRouter>,
    );
    const editButton = await screen.findByRole('button', { name: /^Edit$/i });

    await userEvent.hover(editButton);
    await userEvent.click(editButton);

    await screen.findByRole('button', { name: 'Stub Save' });
    expect(mockApiService.getPackage).toHaveBeenCalledTimes(1);
  });
});

describe('ItineraryGenerationContainer — draft filtering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiService.getPackageStats.mockResolvedValue({ success: true, data: { total: 15, active: 9, featured: 4, avgRating: 0 } });
    mockApiService.getPackages.mockResolvedValue({
      success: true,
      data: [],
      pagination: { page: 1, limit: 12, total: 6, totalPages: 1 },
    });
    mockApiService.getPackagesProtected.mockResolvedValue({ success: true, data: [] });
  });

  it('requests only inactive packages when Drafts is selected', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ItineraryGenerationContainer />
      </MemoryRouter>,
    );

    const draftsTab = await screen.findByRole('tab', { name: 'Drafts 6' });
    expect(screen.queryByRole('tab', { name: /Featured/i })).not.toBeInTheDocument();

    await user.click(draftsTab);

    await waitFor(() => expect(mockApiService.getPackagesProtected).toHaveBeenLastCalledWith({
      page: 1,
      limit: 12,
      isActive: false,
    }));
  });

  it('requests both active and inactive packages when All Packages is selected', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ItineraryGenerationContainer />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('tab', { name: 'Drafts 6' }));
    await user.click(screen.getByRole('tab', { name: 'All Packages 15' }));

    await waitFor(() => expect(mockApiService.getPackagesProtected).toHaveBeenLastCalledWith({
      page: 1,
      limit: 12,
      draftsLast: true,
    }));
  });
});
