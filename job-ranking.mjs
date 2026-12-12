import {listingAtsMatch} from "/cv-assets/studio-core.js";

// Use a separate thread for ATS evaluation. A bad posting cannot stop the queue.
let resume,skills;
self.onmessage=({data})=>{
  if(data.resume){resume=data.resume;skills=data.skills;return;}
  const results=data.rows.map(({id,...job})=>{
    try{return {id,match:listingAtsMatch(job,resume,skills)};}
    catch{return {id,match:null};}
  });
  self.postMessage({results});
};
