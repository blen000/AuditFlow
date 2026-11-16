-- AlterTable
-- Findings identified and rectified during the audit itself. They are kept for
-- reporting but never enter the auditee response / follow-up workflow.
ALTER TABLE "AuditFinding" ADD COLUMN "isOnTheSpot" BOOLEAN NOT NULL DEFAULT false;
