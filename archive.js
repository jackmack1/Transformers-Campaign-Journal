function compileArchive(rows, kind) {
  const lists = new Map([5,3,6,1].map(i=>[i,new Map()]));
  const clean = value => typeof value==='string' ? value.trim().replace(/\s+/g,' ') : '';
  for(const row of rows){
    const section=kind(row), list=lists.get(section);
    if(!list) continue;
    const first=row.body.replace(/^\[[^\n\]]+\] /,'').split('\n')[0];
    const name=clean(row.fields?.[0])||clean(first).slice(0,100)||'Untitled';
    const location=section===6?clean(row.fields?.[2]):'';
    const key=JSON.stringify([name.toLowerCase(),location.toLowerCase(),section===6 && !!row.gm_only]);
    if(!list.has(key))list.set(key,{name,location,history:[],quantity:''});
    const item=list.get(key);
    item.history.push(row);
    if(section===6 && row.inventory_changed_at && (!item.status || row.inventory_changed_at>item.status.inventory_changed_at)){
      item.status=row;
      item.lost=row.inventory_lost;
    }
    if(section===6 && !item.quantity)item.quantity=clean(row.fields?.[1]);
  }
  return lists;
}
if(typeof module!=='undefined')module.exports=compileArchive;
