import { z } from 'zod';

export const ItemCategorySchema = z.enum(['blankets', 'jackets', 'thermals']);

export const NeedStatusSchema = z.enum(['OPEN', 'PARTIAL', 'FULFILLED', 'CANCELLED']);

export const ClaimStatusSchema = z.enum([
  'CLAIMED',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'REALLOCATED',
  'RELEASED',
]);

export const CreateClaimInputSchema = z.object({
  cpId: z.string().trim().min(1).max(64),
  bundleId: z.string().trim().min(1).max(64),
  requestId: z.string().trim().min(1).max(64),
  qty: z.number().int().positive().max(500),
  expectedBundleVersion: z.number().int().positive(),
  volunteerId: z.string().trim().min(1).max(64),
  volunteerName: z.string().trim().min(1).max(80),
  idempotencyKey: z.string().trim().min(8).max(128),
});

export type CreateClaimInput = z.infer<typeof CreateClaimInputSchema>;

export const UpdateClaimStatusInputSchema = z.object({
  nextStatus: z.enum(['PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'RELEASED']),
  actorId: z.string().trim().min(1).max(64),
});

export type UpdateClaimStatusInput = z.infer<typeof UpdateClaimStatusInputSchema>;

export const UpdateShelterNeedInputSchema = z.object({
  newNeedQty: z.number().int().min(0).max(2000),
  cancel: z.boolean().optional(),
  actorId: z.string().trim().min(1).max(64),
});

export type UpdateShelterNeedInput = z.infer<typeof UpdateShelterNeedInputSchema>;

export const ReallocateClaimInputSchema = z.object({
  targetRequestId: z.string().trim().min(1).max(64),
  actorId: z.string().trim().min(1).max(64),
});

export type ReallocateClaimInput = z.infer<typeof ReallocateClaimInputSchema>;

export const RaceSimulationInputSchema = z.object({
  bundleId: z.string().trim().min(1).max(64),
  requestId: z.string().trim().min(1).max(64),
  qtyPerVolunteer: z.number().int().positive().max(50).default(1),
  competitorCount: z.number().int().min(2).max(10).default(5),
});

export type RaceSimulationInput = z.infer<typeof RaceSimulationInputSchema>;

export const CreateBundleInputSchema = z.object({
  cpId: z.string().trim().min(1).max(64),
  category: ItemCategorySchema,
  size: z.string().trim().min(1).max(48),
  label: z.string().trim().min(2).max(80),
  qty: z.number().int().positive().max(2000),
  actorId: z.string().trim().min(1).max(64),
});

export type CreateBundleInput = z.infer<typeof CreateBundleInputSchema>;

export const CreateShelterRequestInputSchema = z.object({
  shelterName: z.string().trim().min(2).max(80),
  address: z.string().trim().min(2).max(120),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  category: ItemCategorySchema,
  needQty: z.number().int().positive().max(2000),
  urgency: z.enum(['HIGH', 'MEDIUM', 'LOW']),
  actorId: z.string().trim().min(1).max(64),
});

export type CreateShelterRequestInput = z.infer<typeof CreateShelterRequestInputSchema>;
