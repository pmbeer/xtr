const origin='https://wiki.pvbd.ru';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function searchKnowledge(question,{token=process.env.OUTLINE_API_TOKEN,collectionId=process.env.OUTLINE_COLLECTION_ID,fetcher=fetch}={}){
  if(!token||!uuid.test(collectionId??''))return [];
  const response=await fetcher(origin+'/api/documents.search',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(4500),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({query:question,collectionId,limit:4})
  });
  if(!response.ok)throw Error('Outline HTTP '+response.status);
  const {data}=await response.json();
  if(!Array.isArray(data))throw Error('Некорректный ответ Outline');
  return data.flatMap(({document,context})=>{
    if(document?.collectionId!==collectionId||typeof context!=='string'||!context.trim())return [];
    if(typeof document.title!=='string'||!/^\/doc\/[a-zA-Z0-9_-]+$/.test(document.url??''))return [];
    return [{title:document.title.slice(0,200),url:origin+document.url,excerpt:context.slice(0,1600)}];
  }).slice(0,4);
}
