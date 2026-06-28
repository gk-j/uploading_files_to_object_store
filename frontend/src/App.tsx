

import axios from 'axios'
import './App.css'
import { useState } from 'react';

function App() {
  const [uploadStatus, setUploadStatus] = useState('');
  const [abortController, setAbortController] = useState<AbortController | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  
  let uploadId: string | null = null;
  let fileKey: string | null = null;
  let fileId: string | null = null;
  async function uploadLargeFile(file:File){
    const controller = new AbortController();
    setAbortController(controller);
    setUploadStatus('Initializing upload...');

    //initialize upload and create urls

    try {
      const initResponse = await axios.post("http://localhost:3000/getPresignedUrl",{
              fileName:file?.name,
              fileType: file?.type,
              fileSize: file?.size,
      })
      const { uploadId:uid, presignedUrls,id,key,chunkSize,finalUploadUrl } = initResponse.data;
      uploadId = uid; fileKey = key; fileId = id;
      
      const totalParts = Math.ceil(file.size / chunkSize);
      const completedParts:{PartNumber:number,ETag:String}[] = []
      const CONCURRENCY_LIMIT = 3; 
      const queue = [...presignedUrls]
  
      setUploadStatus(`Uploading 0/${totalParts} parts...`);
  
      async function worker(){
        while(queue.length>0){
          const item = queue.shift()!;
          if(!item){
            break
          }
          const {partNumber,url} = item
  
          const start = (partNumber-1)*chunkSize
          const end = Math.min(start+chunkSize,file.size)
          const fileChunk = file.slice(start,end)
  
          let uploadSuccess = false;
          let retryCount = 0;
          const MAX_RETRIES = 1; 
          while(!uploadSuccess){
              try {
                const response = await axios.put(url,fileChunk,{
                  headers:{'Content-Type': 'application/octet-stream'},
                  signal: controller.signal,
                })
                const rawEtag = response.headers['etag'];
                console.log("rawEtag",rawEtag)
                if (!rawEtag) {
                  throw new Error(`Part ${partNumber} failed: ETag header missing.`);
                }
                completedParts.push({ PartNumber: partNumber, ETag: rawEtag });
                
                setUploadStatus(`Uploading ${completedParts.length}/${totalParts} parts...`);
                uploadSuccess=true
            
              } catch (error) {
                if(retryCount<MAX_RETRIES){
                  retryCount++
                  console.warn(`Part ${partNumber} failed. Retrying (${retryCount}/${MAX_RETRIES})... Error: ${error}`);
                  await new Promise(resolve => setTimeout(resolve, 1000));
                }else{
                  throw new Error(`Part ${partNumber} failed permanently after ${MAX_RETRIES} retry.`);
                }
              }
          
          
        }
      }
      }
      const workers = Array(Math.min(totalParts,CONCURRENCY_LIMIT)).fill(null).map(worker)
  
      await Promise.all(workers)
      completedParts.sort((a, b) => a.PartNumber - b.PartNumber);
      // 3. CRITICAL FINAL STEP: Tell backend to finalize the upload in R2
      setUploadStatus('Finalizing upload on server...');
      const metadataResponse = await axios.post("http://localhost:3000/filmetadata",{
              id:id,
              name:file?.name,
              mimeType: file?.type,
              size: file?.size,
              s3_url:finalUploadUrl,
              uploadId:uploadId,
              parts:completedParts
      }) 
      if (metadataResponse.data?.message === "error with updating metadata") {
          throw new Error("Server failed to finalize the upload");
      }
      console.log(metadataResponse.data)
      setUploadStatus('Upload successful!');
    } catch (error) {
      if (axios.isCancel(error)) {
        setUploadStatus('Upload cancelled');
    } else {
        setUploadStatus(`Upload failed: ${error}`);
    }
    if (uploadId && fileKey && fileId) {
        await axios.post("http://localhost:3000/abortUpload", { uploadId, fileKey,fileId });
    }
    } finally{
      setAbortController(null)
    }
  }

  return (
    <div>
      <input type="file" disabled={isUploading} onChange={async(e)=>{
          try {
            const file = e.target?.files?.[0]
            if(!file){
              return
            }
            setIsUploading(true);
            await uploadLargeFile(file)
            setIsUploading(false);
          } catch (error) {
            console.error("Upload failed:", error);
            setUploadStatus(`Upload failed: ${error}`);
          }
      }}/>
      {uploadStatus && <p>{uploadStatus}</p>}
      {abortController && (
      <button onClick={() => abortController.abort()}>Cancel</button>
      )}
    </div>
  )

  // return (
  //   <div>
  //     <input type="file" onChange={async(e)=>{
  //       try {
  //         const file = e.target?.files?.[0] 
  //         console.log(file)
  //         console.log(file?.name)
  //         console.log(file?.type)
  //         console.log(file?.size)
  //         console.log("sending request to backend for presigend url")
  //         const response = await axios.post("http://localhost:3000/getPresignedUrl",{
  //           fileName:file?.name,
  //           fileType: file?.type,
  //           fileSize: file?.size,
  //         })
  //         console.log("response received from presigned url")
  //         const {putUrl,finalUploadUrl,id} = response.data
  //         console.log("id is ",id)
  
  //         await axios.put(putUrl, file, {
  //               headers: {
  //                 "Content-Type": file?.type,
  //               },
  //             });
  //         const metadataresponse = await axios.post("http://localhost:3000/filmetadata",{
  //           id:id,
  //           name:file?.name,
  //           mimeType: file?.type,
  //           size: file?.size,
  //           s3_url:finalUploadUrl
  //         })  
  //         console.log(metadataresponse.data)
  //         console.log("Upload successful")
  //         console.log("Final video URL:", finalUploadUrl);
            
  //       } catch (error) {
  //         console.log(error)
  //       }
  //     }}/>
  //   </div>
  // )
}

export default App
