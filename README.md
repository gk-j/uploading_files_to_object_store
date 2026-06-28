This repo is about how to upload a file (image/pdf/doc) to r2(cloudflare object storage ) 

upload type -> single file upload
            -> multi part file upload


-> single file upload 
    Upload a file directly to R2 in a single request. Suitable for small files.

-> multipart-upload (for larger files)
    <!-- flow -->

    ->Frontend (uploads file )
    -> backend (starts multipart uploading and send the presigned url for each part)
    -> Frontend using those presigned urls upload to object store in this repo cloudflare r2
    -> if one part fails we have to write the logic to retry re-uploading only that part not the entire file (this is discovered by ETags from object store)
