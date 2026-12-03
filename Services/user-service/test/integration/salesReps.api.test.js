import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { buildUserRow, authHeaders } from '../factories/user.factory.js';

const { mockPrisma, mockSendInvitation } = vi.hoisted(() => ({
  mockPrisma: {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
  mockSendInvitation: vi.fn(),
}));

vi.mock('../../src/db/client.js', () => ({ default: mockPrisma }));
vi.mock('../../src/utils/staffInvitationEmail.js', () => ({ sendStaffInvitationSafely: mockSendInvitation }));

const { default: app } = await import('../../src/app.js');

const ID = 'a0000000-0000-4000-8000-000000000001';

describe('Sales Rep API — /api/v1/sales-reps', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSendInvitation.mockResolvedValue(true);
  });

  it('returns 401 without auth headers', async () => {
    const res = await request(app).get('/api/v1/sales-reps');
    expect(res.status).toBe(401);
  });

  it('returns 403 for a non-admin role', async () => {
    const res = await request(app)
      .get('/api/v1/sales-reps')
      .set(authHeaders({ role: 'salesRep' }));
    expect(res.status).toBe(403);
  });

  it('GET / returns a flat array with top-level pagination', async () => {
    mockPrisma.user.findMany.mockResolvedValue([buildUserRow({ role: 'salesRep' })]);
    mockPrisma.user.count.mockResolvedValue(1);

    const res = await request(app)
      .get('/api/v1/sales-reps')
      .set(authHeaders({ role: 'admin' }));

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.pagination).toEqual({ total: 1, page: 1, limit: 10, pages: 1 });
  });

  it('POST / creates a sales rep', async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockPrisma.user.create.mockResolvedValue(buildUserRow({ role: 'salesRep' }));

    const res = await request(app)
      .post('/api/v1/sales-reps')
      .set(authHeaders({ role: 'admin' }))
      .send({ name: 'Priya Nair', email: 'priya@test.com' });

    expect(res.status).toBe(201);
    expect(res.body.data.tempPassword).toBeTruthy();
    expect(res.body.data.invitationSent).toBe(true);
    expect(Number(mockPrisma.user.create.mock.calls[0][0].data.commissionRate)).toBe(10);
  });

  it('POST / persists a custom commission rate', async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockPrisma.user.create.mockResolvedValue(buildUserRow({ role: 'salesRep', commissionRate: 23.5 }));

    const res = await request(app)
      .post('/api/v1/sales-reps')
      .set(authHeaders({ role: 'admin' }))
      .send({ name: 'Priya Nair', email: 'priya@test.com', commissionRate: 23.5 });

    expect(res.status).toBe(201);
    expect(Number(mockPrisma.user.create.mock.calls[0][0].data.commissionRate)).toBe(23.5);
  });

  it('POST / rejects a payload with an unknown field (role is not client-settable)', async () => {
    const res = await request(app)
      .post('/api/v1/sales-reps')
      .set(authHeaders({ role: 'admin' }))
      .send({ name: 'Priya Nair', email: 'priya@test.com', role: 'admin' });

    expect(res.status).toBe(400);
    expect(mockPrisma.user.create).not.toHaveBeenCalled();
  });

  it('GET /online-status returns reps active within the last 5 minutes', async () => {
    mockPrisma.user.findMany.mockResolvedValue([]);

    const res = await request(app)
      .get('/api/v1/sales-reps/online-status')
      .set(authHeaders({ role: 'admin' }));

    expect(res.status).toBe(200);
  });

  it('GET /:id/performance returns the documented stub shape', async () => {
    mockPrisma.user.findFirst.mockResolvedValue(buildUserRow({ id: ID, role: 'salesRep', name: 'Priya Nair' }));

    const res = await request(app)
      .get(`/api/v1/sales-reps/${ID}/performance`)
      .set(authHeaders({ role: 'admin' }));

    expect(res.status).toBe(200);
    expect(res.body.data.metrics.note).toMatch(/analytics-service/);
  });

  it('PATCH /:id/commission persists the selected rate', async () => {
    mockPrisma.user.findFirst.mockResolvedValue(buildUserRow({ id: ID, role: 'salesRep' }));
    mockPrisma.user.update.mockResolvedValue(buildUserRow({ id: ID, role: 'salesRep', commissionRate: 20 }));
    const res = await request(app)
      .patch(`/api/v1/sales-reps/${ID}/commission`)
      .set(authHeaders({ role: 'admin' }))
      .send({ commissionRate: 20 });

    expect(res.status).toBe(200);
    expect(mockPrisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: ID } }));
    expect(Number(mockPrisma.user.update.mock.calls[0][0].data.commissionRate)).toBe(20);
    expect(res.body.data.salesRep.commissionRate).toBe(20);
  });

  it('DELETE /:id returns 404 when the rep does not exist', async () => {
    mockPrisma.user.findFirst.mockResolvedValue(null);

    const res = await request(app)
      .delete(`/api/v1/sales-reps/${ID}`)
      .set(authHeaders({ role: 'admin' }));

    expect(res.status).toBe(404);
  });
});
