import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const { mockDestroy, mockUpload } = vi.hoisted(() => ({ mockDestroy: vi.fn(), mockUpload: vi.fn() }));

vi.mock('../../utils/cloudinary.js', () => ({
  default: { uploader: { destroy: mockDestroy, upload: mockUpload } },
  configureCloudinary: vi.fn(),
}));

// app.js pulls in package.routes.js → db/client.js, which constructs a real
// PrismaClient at import time; mock it so this suite doesn't need DATABASE_URL.
vi.mock('../../db/client.js', () => ({ default: {} }));

const { default: app } = await import('../../app.js');

function authHeaders() {
  return {
    'x-user-id': 'agent-1',
    'x-user-role': 'admin',
    'x-user-email': 'agent@test.com',
    'x-user-name': 'Test Agent',
    'x-user-permissions': '[]',
    'x-user-is-super-admin': 'false',
  };
}

describe('DELETE /api/v1/upload/:publicId', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('destroys the Cloudinary asset identified by the path param', async () => {
    mockDestroy.mockResolvedValue({ result: 'ok' });

    const res = await request(app)
      .delete('/api/v1/upload/travel-crm%2Fpackages%2Fabc123')
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(mockDestroy).toHaveBeenCalledWith('travel-crm/packages/abc123');
  });

  it('returns 401 when unauthenticated', async () => {
    const res = await request(app).delete('/api/v1/upload/abc123');
    expect(res.status).toBe(401);
    expect(mockDestroy).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/upload/delete-multiple', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('destroys every publicId in the batch', async () => {
    mockDestroy.mockResolvedValue({ result: 'ok' });

    const res = await request(app)
      .post('/api/v1/upload/delete-multiple')
      .set(authHeaders())
      .send({ publicIds: ['a', 'b', 'c'] });

    expect(res.status).toBe(200);
    expect(mockDestroy).toHaveBeenCalledTimes(3);
  });

  it('rejects an empty publicIds array', async () => {
    const res = await request(app)
      .post('/api/v1/upload/delete-multiple')
      .set(authHeaders())
      .send({ publicIds: [] });

    expect(res.status).toBe(400);
    expect(mockDestroy).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/upload/package', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('CLOUDINARY_CLOUD_NAME', 'test-cloud');
    vi.stubEnv('CLOUDINARY_API_KEY', 'test-key');
    vi.stubEnv('CLOUDINARY_API_SECRET', 'test-secret');
  });

  it('returns uploaded package images under data.images', async () => {
    mockUpload.mockResolvedValue({ public_id: 'travel-crm/packages/image-1', secure_url: 'https://cdn.test/image-1.jpg' });

    const res = await request(app)
      .post('/api/v1/upload/package')
      .set(authHeaders())
      .attach('images', Buffer.from('test image'), { filename: 'image-1.jpg', contentType: 'image/jpeg' });

    expect(res.status).toBe(200);
    expect(res.body.data.images).toEqual([
      { publicId: 'travel-crm/packages/image-1', url: 'https://cdn.test/image-1.jpg' },
    ]);
  });
});

describe('POST /api/v1/upload/single', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('CLOUDINARY_CLOUD_NAME', 'test-cloud');
    vi.stubEnv('CLOUDINARY_API_KEY', 'test-key');
    vi.stubEnv('CLOUDINARY_API_SECRET', 'test-secret');
  });

  it('returns a clear service error when Cloudinary rejects upload authorization', async () => {
    mockUpload.mockRejectedValue(Object.assign(new Error('forbidden'), { http_code: 403 }));

    const res = await request(app)
      .post('/api/v1/upload/single')
      .set(authHeaders())
      .attach('image', Buffer.from('test image'), { filename: 'logo.png', contentType: 'image/png' });

    expect(res.status).toBe(503);
    expect(res.body.message).toContain('Check the Cloudinary cloud name, API key, and API secret');
  });

  it('does not contact Cloudinary when credentials are missing', async () => {
    vi.stubEnv('CLOUDINARY_API_SECRET', '');

    const res = await request(app)
      .post('/api/v1/upload/single')
      .set(authHeaders())
      .attach('image', Buffer.from('test image'), { filename: 'logo.png', contentType: 'image/png' });

    expect(res.status).toBe(503);
    expect(res.body.message).toContain('CLOUDINARY_API_SECRET');
    expect(mockUpload).not.toHaveBeenCalled();
  });
});
