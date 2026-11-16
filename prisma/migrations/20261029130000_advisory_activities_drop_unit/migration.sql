-- Advisory activities are not tied to a branch, department or district.
ALTER TABLE "AdvisoryActivity" DROP COLUMN "branch",
DROP COLUMN "department",
DROP COLUMN "district",
DROP COLUMN "branchOrDepartment";
