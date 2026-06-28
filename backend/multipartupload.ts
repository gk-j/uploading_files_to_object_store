import express from "express"
import { S3Client, CreateMultipartUploadCommand, UploadPartCommand, CompleteMultipartUploadCommand, AbortMultipartUploadCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import cors from "cors"
import { prisma } from "./db";
const app = express()

app.use(express.json())
app.use(cors())

const R2_URL = process.env.R2_URL

const R2_ACCESS_KEY_ID=process.env.R2_ACCESS_KEY_ID!
const R2_ACCESS_KEY=process.env.R2_ACCESS_KEY!
const BUCKET_NAME = process.env.BUCKET_NAME

const S3 = new S3Client({
  region: "auto", // Required by SDK but not used by R2
  // Provide your Cloudflare account ID
  endpoint: R2_URL,
  // Retrieve your S3 API credentials for your R2 bucket via API tokens (see: https://developers.cloudflare.com/r2/api/tokens)
  credentials: {
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_ACCESS_KEY,
  }
});

const ALLOWED_TYPES=[
    "image/jpeg",
    "image/png",
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
]
function calculateUploadStructure(fileSize:number) {
  const MIN_CHUNK_SIZE = 5 * 1024 * 1024; // 5 MiB absolute minimum
  const MAX_PARTS = 10000;                // Cloudflare ceiling

  // Step 1: Try using 10 MiB as a starting preference
  let chunkSize = 10 * 1024 * 1024; 

  // Step 2: Scale chunk size up if the file is too large for MAX_PARTS
  if ((fileSize / chunkSize) > MAX_PARTS) {
    chunkSize = Math.ceil(fileSize / MAX_PARTS);
  }

  // Step 3: Ensure it doesn't fall below the 5 MiB minimum limit
  chunkSize = Math.max(chunkSize, MIN_CHUNK_SIZE);

  const totalParts = Math.ceil(fileSize / chunkSize);

  return { chunkSize, totalParts };
}

// Example usage for a 250 GiB file:
const uploadPlan = calculateUploadStructure(268435456000); 
// Returns: { chunkSize: 26843546, totalParts: 10000 }

app.post("/getPresignedUrl",async(req,res)=>{
    try {
        const {fileName,fileType,fileSize} = req.body

        if(!fileName || !fileType || !fileSize){
            return res.json({message:"no request body"})
        }

        if (!ALLOWED_TYPES.includes(fileType)){
            return res.json({message:`file not supported ${ALLOWED_TYPES}`})
        }

        const filePath = `files/${Date.now()}-${fileName}`
        
        const response = await prisma.file.create({
            data:{
                size:fileSize,
                mimeType:fileType,
                name:fileName,
                key:filePath
            },
            select:{
                id:true
            }
        })
        if(!response.id){
            return res.json({message:"db down"})
        }
        const  {chunkSize, totalParts } = calculateUploadStructure(fileSize)
        
       // 1. Create Multipart Upload
        const createResponse = await S3.send(new CreateMultipartUploadCommand({
            Bucket: BUCKET_NAME,
            Key: filePath
        }));
        const uploadId = createResponse.UploadId;
        const presignedUrls = [];

        // 2. Loop to generate a unique presigned URL for each part
        for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
            const url = await getSignedUrl(S3, new UploadPartCommand({
                Bucket: BUCKET_NAME,
                Key: filePath,
                UploadId: uploadId,
                PartNumber: partNumber,
            }), { expiresIn: 3600 }); // Valid for 1 hour
            presignedUrls.push({ partNumber, url });
        }
        console.log(presignedUrls)
        // 3. Send the session data and all URLs back to the frontend
        res.json({ id:response.id,key:filePath,chunkSize,uploadId, presignedUrls ,finalUploadUrl:"https://pub-5770814ad3d84d35af9edb69aba111b7.r2.dev/"+filePath});
    } catch (error) {
        console.log(error)
        return res.json({message:"error generating presignedurl"})
    }
})




app.post("/filmetadata",async(req,res)=>{
    try {
        console.log(req.body)
        const {id,parts,uploadId,name,size,mimeType,s3_url} = req.body
        if(!id || !name || !size || !mimeType || !s3_url || !uploadId || !parts){
            return res.json({message:"request body is missing"})
        }
        console.log(req.body)
        const fileMetadata = await prisma.file.findFirst({
            where:{
                id
            }
        })
        if(!fileMetadata){
            return res.json({message:"please try gain uploading"})
        }
        if(fileMetadata?.status!=="PENDING" &&  fileMetadata?.s3_url !== undefined ){
            return res.json({message:"file already uploaded"})
        }

        await S3.send(new CompleteMultipartUploadCommand({
            Bucket: BUCKET_NAME,
            Key: fileMetadata.key, // Retrieve the path saved during initialization
            UploadId: uploadId,
            MultipartUpload: {
                Parts: parts // Array of checked [{ PartNumber, ETag }] from frontend
            }
        }));
        const response = await prisma.file.update({
            where:{
                id
            },
            data:{
                status:"DONE",
                s3_url
            },
            select:{
                id :true
            }
        })
        return res.json({message:response.id})
    } catch (error) {
        console.log(error)
        return res.json({message:"error with updating metadata"})
        
    }
})

app.post("/abortUpload", async (req, res) => {
    const { uploadId, key, id } = req.body;
    if (!uploadId || !key || !id) return res.status(400).json({ message: "missing fields" });

    await S3.send(new AbortMultipartUploadCommand({
        Bucket: BUCKET_NAME,
        Key: key,
        UploadId: uploadId,
    }));

    await prisma.file.delete({ where: { id } });

    return res.json({ message: "upload aborted" });
});


app.listen(3000,()=>{
    console.log("server running at 3000")
})