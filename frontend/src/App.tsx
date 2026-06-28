

import axios from 'axios'
import './App.css'

function App() {


  return (
    <div>
      <input type="file" onChange={async(e)=>{
        try {
          const file = e.target?.files?.[0] 
          console.log(file)
  
          const response = await axios.post("http://localhost:3000/getPresignedUrl",{
            fileName:file?.name,
            fileType: file?.type,
            fileSize: file?.size,
          })
          const {putUrl,finalVideoUrl} = response.data
  
  
          await axios.put(putUrl, file, {
                headers: {
                  "Content-Type": file?.type,
                },
              });
            
          console.log("Upload successful")
          console.log("Final video URL:", finalVideoUrl);
            
        } catch (error) {
          
        }
      }}/>
    </div>
  )
}

export default App
