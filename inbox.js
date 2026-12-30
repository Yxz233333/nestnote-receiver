'use strict';
function inboxDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('nest-inbox-'+new URL('./',self.location.href).pathname,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('mail',{keyPath:'id'});
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve(req.result);
  });
}
async function inbox(message){
  const db=await inboxDB();
  try{
    return await new Promise((ok,fail)=>{
      const tx=db.transaction('mail',message?'readwrite':'readonly');
      const store=tx.objectStore('mail');
      if(message)store.put(message);
      const all=store.getAll();
      let letters;
      all.onsuccess=()=>{
        letters=all.result.sort((a,b)=>b.sent-a.sent);
        if(message)for(const m of letters.slice(50))store.delete(m.id);
      };
      tx.oncomplete=()=>ok(letters.slice(0,50));
      tx.onabort=()=>fail(tx.error);
    });
  }finally{db.close()}
}
