-- CreateTable
CREATE TABLE "AdvisoryActivity" (
    "id" TEXT NOT NULL,
    "branch" TEXT,
    "department" TEXT,
    "district" TEXT,
    "branchOrDepartment" TEXT NOT NULL,
    "activityDate" TIMESTAMP(3) NOT NULL,
    "findings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recommendation" TEXT NOT NULL,
    "actionPlan" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdvisoryActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdvisoryActivity_activityDate_idx" ON "AdvisoryActivity"("activityDate");

-- AddForeignKey
ALTER TABLE "AdvisoryActivity" ADD CONSTRAINT "AdvisoryActivity_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
