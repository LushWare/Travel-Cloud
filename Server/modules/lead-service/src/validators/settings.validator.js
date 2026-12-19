import { z } from 'zod-v3';

export const updateSettingsSchema = z.object({
  assignmentMode: z.enum(['manual', 'auto']).optional(),
  autoStrategy: z.enum(['round_robin', 'load_based']).optional(),
  enabledSalesRepIds: z.array(z.string()).optional(),
  maxOpenLeadsPerRep: z.number().int().min(1).optional(),
  skipInactive: z.boolean().optional(),
  requireActiveLogin48h: z.boolean().optional(),
});
