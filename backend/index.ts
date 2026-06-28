import express from "express"
import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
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

app.post("/getPresignedUrl",async(req,res)=>{
    try {
       
        // Generate presigned URL for reading (GET)
        // This is to create a presigned url  to fetch the data (as our s3 is public this is notr necessary)
        // const getUrl = await getSignedUrl(
        //     S3,
        //     new GetObjectCommand({ Bucket: "my-bucket", Key: "image.png" }),
        //     { expiresIn: 3600 }, // Valid for 1 hour
        // );
        // https://my-bucket.<ACCOUNT_ID>.r2.cloudflarestorage.com/image.png?X-Amz-Algorithm=...

        // Generate presigned URL for writing (PUT)
        // Specify ContentType to restrict uploads to a specific file type
        // This is to create a presigned url to upload the files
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
       
        const putUrl = await getSignedUrl(
            S3,
            new PutObjectCommand({
                Bucket: BUCKET_NAME,
                Key: filePath,
                ContentType: fileType,
            }),
            { expiresIn: 3600 },
        );
        console.log(filePath)
        console.log("https://pub-5770814ad3d84d35af9edb69aba111b7.r2.dev/"+filePath)
        return res.json({
            id:response.id,
            putUrl,
            finalUploadUrl:"https://pub-5770814ad3d84d35af9edb69aba111b7.r2.dev/"+filePath
        })
    } catch (error) {
        console.log(error)
        return res.json({message:"error generateing presignedurl"})
    }
})



app.post("/filmetadata",async(req,res)=>{
    try {
        console.log(req.body)
        const {id,name,size,mimeType,s3_url} = req.body
        if(!id || !name || !size || !mimeType || !s3_url){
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
        return res.json({message:"error with updating metadata"})
        console.log(error)
    }
})


app.listen(3000,()=>{
    console.log("server running at 3000")
})