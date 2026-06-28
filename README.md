This repo is about how to upload a file (image/pdf/doc) to r2(cloudflare object storage ) 

upload type -> single file upload
            -> multi part file upload


-> single file upload 
    Upload a file directly to R2 in a single request. Suitable for small files.

-> multipart-upload (for larger files)
    <!-- flow -->

    ->Frontend (uploads file )
    -> Frontend sends a request with file metadata to backend so that we can generate presigned urls
    -> backend (starts multipart uploading and sends the presigned URL for each part to the frontend)
    -> Frontend using those presigned URLs uploads to the object store in this repo Cloudflare R2
    -> if one part fails, we have to write the logic to retry re-uploading only that part, not the entire file (this is discovered by ETags from object store)
    -> also have to stitch the file in the backend using CompleteMultipartUploadCommand after getting response with ETags from S3 (if not the file will stay some cached in R2 object store and we cannot access it)
