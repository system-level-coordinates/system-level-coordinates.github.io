import {rolloutPolicy} from './policy-core.mjs';
let modelPromise;
self.onmessage=async event=>{
  const {id,starts,targets}=event.data;
  try{
    modelPromise??=fetch('assets/gnn-mad/policy-weights.json').then(response=>{
      if(!response.ok)throw new Error('The trained weights could not be loaded.');
      return response.json();
    });
    const model=await modelPromise;
    self.postMessage({id,result:rolloutPolicy(model,starts,targets)});
  }catch(error){self.postMessage({id,error:error.message||String(error)})}
};
