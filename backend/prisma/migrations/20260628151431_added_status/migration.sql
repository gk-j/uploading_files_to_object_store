-- CreateEnum
CREATE TYPE "UploadStatus" AS ENUM ('PENDING', 'DONE');

-- AlterTable
ALTER TABLE "File" ADD COLUMN     "status" "UploadStatus" NOT NULL DEFAULT 'PENDING',
ALTER COLUMN "s3_url" DROP NOT NULL;
