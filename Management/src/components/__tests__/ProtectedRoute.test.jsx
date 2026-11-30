import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const { mockUseAuth } = vi.hoisted(() => ({ mockUseAuth: vi.fn() }));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: mockUseAuth }));

import ProtectedRoute from '../ProtectedRoute.tsx';

// Rendered under a real <Routes> (with a /login destination), matching how
// ProtectedRoute is actually used in App.jsx — otherwise a redirecting
// <Navigate> with no matching Route keeps re-rendering this same element on
// every navigation, looping forever.
function renderWithRouter(ui) {
  return render(
    <MemoryRouter initialEntries={['/protected']}>
      <Routes>
        <Route path="/protected" element={ui} />
        <Route path="/login" element={<div>Login Page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ProtectedRoute — role-gated access', () => {
  it('shows Access Denied instead of the guarded page when a salesRep lacks a required role', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true, loading: false, user: { role: 'salesRep' } });

    renderWithRouter(
      <ProtectedRoute requiredRoles={['admin', 'superAdmin']}>
        <div>User Management Page</div>
      </ProtectedRoute>
    );

    expect(screen.getByText('Access Denied')).toBeInTheDocument();
    expect(screen.queryByText('User Management Page')).not.toBeInTheDocument();
  });

  it('renders the guarded page for an admin user', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true, loading: false, user: { role: 'admin' } });

    renderWithRouter(
      <ProtectedRoute requiredRoles={['admin', 'superAdmin']}>
        <div>User Management Page</div>
      </ProtectedRoute>
    );

    expect(screen.getByText('User Management Page')).toBeInTheDocument();
    expect(screen.queryByText('Access Denied')).not.toBeInTheDocument();
  });

  it('denies an admin without the AI settings permission', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true, loading: false, user: { role: 'admin', permissions: [] } });

    renderWithRouter(
      <ProtectedRoute requiredRoles={['admin', 'superAdmin']} requiredPermission="manage_ai_settings">
        <div>AI Settings Page</div>
      </ProtectedRoute>
    );

    expect(screen.getByText('Access Denied')).toBeInTheDocument();
    expect(screen.queryByText('AI Settings Page')).not.toBeInTheDocument();
  });

  it('renders AI settings for an admin with the permission', () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      loading: false,
      user: { role: 'admin', permissions: ['manage_ai_settings'] },
    });

    renderWithRouter(
      <ProtectedRoute requiredRoles={['admin', 'superAdmin']} requiredPermission="manage_ai_settings">
        <div>AI Settings Page</div>
      </ProtectedRoute>
    );

    expect(screen.getByText('AI Settings Page')).toBeInTheDocument();
  });

  it('redirects to /login when the user is not authenticated, before checking role', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, loading: false, user: null });

    renderWithRouter(
      <ProtectedRoute requiredRoles={['admin']}>
        <div>User Management Page</div>
      </ProtectedRoute>
    );

    expect(screen.getByText('Login Page')).toBeInTheDocument();
    expect(screen.queryByText('User Management Page')).not.toBeInTheDocument();
    expect(screen.queryByText('Access Denied')).not.toBeInTheDocument();
  });
});

describe('ProtectedRoute — admin page permissions', () => {
  const renderFlights = (user) => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true, loading: false, user });
    return renderWithRouter(
      <ProtectedRoute adminPermission={['manage_flights']}>
        <div>Flights Page</div>
      </ProtectedRoute>
    );
  };

  it('shows Access Denied to an admin without the page permission', () => {
    renderFlights({ role: 'admin', permissions: ['manage_leads'] });

    expect(screen.getByText('Access Denied')).toBeInTheDocument();
    expect(screen.queryByText('Flights Page')).not.toBeInTheDocument();
  });

  it('renders the page for an admin with the page permission', () => {
    renderFlights({ role: 'admin', permissions: ['manage_flights'] });

    expect(screen.getByText('Flights Page')).toBeInTheDocument();
  });

  it('renders the page for a sales rep without the page permission', () => {
    renderFlights({ role: 'salesRep', permissions: [] });

    expect(screen.getByText('Flights Page')).toBeInTheDocument();
  });

  it('renders the page for a super admin without the page permission', () => {
    renderFlights({ role: 'superAdmin', isSuperAdmin: true, permissions: [] });

    expect(screen.getByText('Flights Page')).toBeInTheDocument();
  });

  it('renders Settings for an admin holding only one of the listed permissions', () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      loading: false,
      user: { role: 'admin', permissions: ['manage_settings'] },
    });

    renderWithRouter(
      <ProtectedRoute requiredRoles={['admin', 'superAdmin']} adminPermission={['manage_settings', 'manage_ai_settings']}>
        <div>Settings Page</div>
      </ProtectedRoute>
    );

    expect(screen.getByText('Settings Page')).toBeInTheDocument();
  });
});
