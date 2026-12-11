import {parseArgs} from 'node:util';
import {connectPVBD} from './pvbd.mjs';
import {syncPVBD,latestClosedDay,listMcpCoverage} from './pvbd-sync.mjs';

const {values}=parseArgs({options:{end:{type:'string'},force:{type:'boolean'},'list-stores':{type:'boolean'},coverage:{type:'boolean'}}});
if(values['list-stores']){
  const conn=await connectPVBD();
  try{
    const stores=[];
    let cursor;
    do{
      const payload=await conn.tool('list_stores',{page_size:200,...(cursor?{cursor}:{})});
      stores.push(...payload.rows.filter(x=>x.enabled!==false).map(({id,source_code,name,city})=>({store_id:id,source_code,name,city})));
      cursor=payload.next_cursor;
    }while(cursor);
    console.log(JSON.stringify(stores,null,2));
  }finally{await conn.close();}
}else if(values.coverage){
  console.log(JSON.stringify(listMcpCoverage(),null,2));
}else{
  const result=await syncPVBD({end:values.end??latestClosedDay(),force:values.force});
  console.log(JSON.stringify(result,null,2));
  if(result.some(x=>x.state==='error'||x.state==='failed'))process.exitCode=1;
}
