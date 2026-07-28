import type { AppleAccountStatus, AppleAccountStatusCheckType } from '@prisma/client';

export interface AppleAccountStatusCheckPageEvidenceDto {
  pageUrl?: string | null;
  url?: string | null;
  pageTitle?: string | null;
  pageSummary?: string | null;
  evidenceSummary?: string | null;
  summary?: string | null;
  checkedAt?: string | null;
  completedAt?: string | null;
  finishedAt?: string | null;
}

export interface CreateAppleAccountStatusCheckDto {
  checkType?: AppleAccountStatusCheckType;
  resultStatus: AppleAccountStatus;
  balanceSnapshot?: string | number | null;
  remark?: string | null;
  evidenceAttachmentId?: string | null;
  applePageEvidence?: AppleAccountStatusCheckPageEvidenceDto | null;
}
