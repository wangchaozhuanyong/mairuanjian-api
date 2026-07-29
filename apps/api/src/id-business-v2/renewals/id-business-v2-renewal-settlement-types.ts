import type { IdBusinessV2AppleActionType, Prisma } from '@prisma/client';

export const OPERATION_DETAIL_INCLUDE = {
  sourceActivation: {
    include: {
      order: {
        select: {
          id: true,
          orderNo: true
        }
      },
      customer: {
        select: {
          id: true,
          name: true
        }
      },
      serviceOption: {
        select: {
          id: true,
          code: true,
          name: true
        }
      }
    }
  },
  targetOrder: {
    select: {
      id: true,
      orderNo: true,
      status: true,
      receivedAmount: true,
      platformFeeAmount: true,
      balanceAmount: true,
      balanceCostAmount: true,
      profitAmount: true,
      openedAt: true,
      dueAt: true,
      activation: {
        select: {
          id: true,
          status: true,
          autoRenewalStatus: true,
          autoRenewalChangedAt: true
        }
      }
    }
  },
  giftCard: {
    select: {
      id: true,
      codeMasked: true,
      faceValue: true,
      exchangeRate: true,
      costAmount: true,
      status: true
    }
  },
  account: {
    select: {
      id: true,
      appleIdMasked: true,
      currentBalance: true,
      balanceCostAmount: true
    }
  },
  evidence: true,
  failureResolvedBy: {
    select: {
      id: true,
      displayName: true
    }
  }
} satisfies Prisma.IdBusinessV2RenewalOperationInclude;

export type OperationDetailRecord = Prisma.IdBusinessV2RenewalOperationGetPayload<{
  include: typeof OPERATION_DETAIL_INCLUDE;
}>;

export interface NormalizedEvidence {
  actionType: IdBusinessV2AppleActionType;
  pageUrl: string;
  pageTitle: string | null;
  evidenceSummary: string;
  completedAt: Date;
  workerConfigFingerprint: string;
  payloadHash: string;
}
