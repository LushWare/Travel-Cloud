import multer from 'multer';
import path from 'path';
import os from 'os';
import AppError from '../utils/appError.js';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const IMAGE_TYPES = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, os.tmpdir()),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
});

export const fileFilter = (req, file, cb) => {
  const expectedMimeType = IMAGE_TYPES.get(path.extname(file.originalname).toLowerCase());
  if (expectedMimeType && expectedMimeType === file.mimetype) return cb(null, true);
  cb(new AppError('Please upload a JPEG, PNG, GIF, or WebP image.', 400));
};

const handleUploadErrors = (middleware) => (req, res, next) => {
  middleware(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return next(new AppError('Images must be 10 MB or smaller.', 413));
    }
    next(err);
  });
};

export const uploadSingle = (fieldName) =>
  handleUploadErrors(multer({ storage, fileFilter, limits: { fileSize: MAX_FILE_SIZE } }).single(fieldName));

export const uploadMultiple = (fieldName, maxCount = 10) =>
  handleUploadErrors(multer({ storage, fileFilter, limits: { fileSize: MAX_FILE_SIZE } }).array(fieldName, maxCount));
