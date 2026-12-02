import { z } from 'zod';
import AppError from './appError.js';

const dateSchema = z.iso.date();

function parseDate(value, endOfDay = false) {
  const parsed = dateSchema.safeParse(value);
  if (!parsed.success) throw new AppError('Dates must use the YYYY-MM-DD format', 400);
  return new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
}

export function buildBillingDateWhere(query, allowedFields, defaultField) {
  const { dateField, startDate, endDate } = query;
  if (!startDate && !endDate) return {};

  const field = dateField || defaultField;
  if (!allowedFields.includes(field)) throw new AppError('Invalid billing date field', 400);

  const start = startDate ? parseDate(startDate) : undefined;
  const end = endDate ? parseDate(endDate, true) : undefined;
  if (start && end && start > end) throw new AppError('Start date must be on or before end date', 400);

  return {
    [field]: {
      ...(start && { gte: start }),
      ...(end && { lte: end }),
    },
  };
}