(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory(require('./model.js'));
  else root.ShopModel=factory(root.OrderModel);
})(globalThis,function(M){
  'use strict';
  const from=key=>{const [y,m,d]=key.split('-').map(Number);return new Date(y,m-1,d,12);};
  const move=(key,n)=>{const d=from(key);d.setDate(d.getDate()+n);return M.dateKey(d);};
  const days=(a,b)=>Math.round((from(b)-from(a))/86400000);
  function newRange(day,unit) {
    const d=from(day),y=d.getFullYear(),m=d.getMonth();
    const key=(a,b,c)=>M.dateKey(new Date(a,b,c,12));
    const start=unit==='year'?key(y,0,1):unit==='month'?key(y,m,1):move(day,-((d.getDay()+6)%7));
    const previous=unit==='year'?key(y-1,0,1):unit==='month'?key(y,m-1,1):move(start,-7);
    const previousEnd=[move(previous,days(start,day)),move(start,-1)].sort()[0];
    return {start,end:day,previous,previousEnd,comparisonEnd:move(start,days(previous,previousEnd))};
  }
  function listFor(orders,code,start,end,asOf,kind) {
    const rows=[], inRange=d=>Boolean(d&&d>=start&&d<=end);
    const include=(o,value,when)=>rows.push({id:o.id,label:o.description,value,when});
    for(const o of orders){
      if(o.sample||M.currency(o)!==code)continue;
      if(kind==='cash')for(const p of o.payments){if(p.amount>0&&inRange(p.date))include(o,p.amount,p.date);}
      if(kind==='refunds')for(const p of o.refunds||[]){if(inRange(p.date))include(o,p.amount,p.date);}
      if(kind==='placed'&&inRange(o.placedOn))include(o,1,o.placedOn);
      if(kind==='booked'&&!o.cancelledOn&&inRange(o.placedOn))include(o,o.total,o.placedOn);
      if(kind==='handed'&&!o.cancelledOn&&o.status==='completed'&&inRange(o.completedOn))include(o,1,o.completedOn);
      const completed=!o.cancelledOn&&o.status==='completed'&&inRange(o.completedOn);
      if(kind==='missingCost'&&completed&&o.costTotal===undefined)include(o,1,o.completedOn);
      if(completed&&o.costTotal!==undefined){
        if(kind==='gross')include(o,o.total-o.costTotal,o.completedOn);
        const collected=o.payments.filter(x=>x.date<=asOf).reduce((a,b)=>a+b.amount,0);
        if(kind==='grossCash')include(o,collected-o.costTotal,o.completedOn);
        if(kind==='grossOwed'&&o.total>collected)include(o,o.total-collected,o.completedOn);
      }
      if(kind==='cancelled'&&inRange(o.cancelledOn))include(o,1,o.cancelledOn);
      if(kind==='owed'&&M.balance(o)>0)include(o,M.balance(o),o.paymentPromise||'');
      if(kind==='next'&&o.status!=='completed')include(o,1,o.due);
    }
    return rows.sort((a,b)=>kind==='next'?a.when.localeCompare(b.when):b.when.localeCompare(a.when));
  }
  function recentItems(orders,code){
    const result=[],seen=new Set();
    for(const o of [...orders].reverse()){
      const k=o.description.toLowerCase().trim();
      if(o.sample||o.cancelledOn||M.currency(o)!==code||seen.has(k))continue;
      seen.add(k);result.push(o);
      if(result.length===8)break;
    }
    return result;
  }
  function groups(start,end,unit) {
    const result=[];
    for(let a=start;a<=end;){
      const d=from(a);
      const next=unit==='year'?M.dateKey(new Date(d.getFullYear(),d.getMonth()+1,1,12)):move(a,unit==='week'?1:7);
      const b=[move(next,-1),end].sort()[0];
      const label=unit==='year'?d.toLocaleString('en-GB',{month:'short'}):unit==='week'?d.toLocaleString('en-GB',{weekday:'short'}):String(d.getDate());
      result.push({start:a,end:b,label});a=next;
    }
    return result;
  }
  return {newRange,listFor,recentItems,groups};
});
