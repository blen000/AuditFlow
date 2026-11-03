/**
 * "On the Spot" findings: gaps the auditor identified and rectified during the
 * audit itself. They are recorded for history and reporting, but never go
 * through the auditee response / rectification / follow-up workflow.
 */
export const ON_THE_SPOT_LABEL = 'On the Spot';
export const ON_THE_SPOT_AGREEMENT = 'Not Applicable';

/** Fields owned by the follow-up workflow; they are frozen on an On the Spot finding. */
export const FOLLOW_UP_WORKFLOW_FIELDS = [
  'status',
  'followUpStatus',
  'isClosed',
  'auditeeAgreement',
  'auditeeResponse',
  'auditeeId',
  'rectificationDate',
  'mitigationDueDate',
  'revalidationDate',
  'dateCommunicated',
  'progressUpdates',
  'followUpRecommendations',
  'verbalComm',
  'writtenComm',
  'esc1',
  'esc2',
  'forwardingHistory',
  'collaboratingWith',
] as const;

export const isOnTheSpot = (finding: { isOnTheSpot?: boolean | null } | null | undefined) =>
  !!finding?.isOnTheSpot;

/**
 * Workflow values stored when an On the Spot finding is created: already rectified and closed.
 * The rectification date is the one the auditor recorded, falling back to the finding date.
 */
export function onTheSpotWorkflowValues(findingDate: Date, rectificationDate: Date = findingDate, now = new Date()) {
  return {
    isOnTheSpot: true,
    status: ON_THE_SPOT_LABEL,
    followUpStatus: ON_THE_SPOT_LABEL,
    auditeeAgreement: ON_THE_SPOT_AGREEMENT,
    isClosed: true,
    rectificationDate,
    mitigationDueDate: null,
    finalizationDate: now,
  };
}

/** Drops workflow fields from an update so an On the Spot finding cannot re-enter follow-up. */
export function withoutWorkflowFields<T extends Record<string, any>>(data: T): Partial<T> {
  const copy: Record<string, any> = { ...data };
  for (const field of FOLLOW_UP_WORKFLOW_FIELDS) delete copy[field];
  return copy as Partial<T>;
}
