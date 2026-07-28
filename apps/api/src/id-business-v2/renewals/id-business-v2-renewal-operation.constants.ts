import type { IdBusinessV2RenewalOperationStatus } from '@prisma/client';

export const ACTIVE_RENEWAL_OPERATION_STATUSES: IdBusinessV2RenewalOperationStatus[] = [
  'waiting_worker',
  'processing',
  'waiting_verification',
  'waiting_manual',
  'external_succeeded_pending_settlement'
];
