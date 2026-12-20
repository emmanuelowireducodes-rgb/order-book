(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./model.js'));
  else root.ExpenseLedger=factory(root.OrderModel);
})(globalThis,function(M){
  'use strict';
  const types={'delivery':'Delivery','packaging':'Packaging','rent':'Rent','utilities':'Utilities','wages':'Wages','supplies':'Shop supplies','other':'Other expense','stock':'Stock purchase'};
  const LIMIT=2000;
  function validExpense(e){
    return e&&typeof e.id==='string'&&/^[a-z0-9-]{1,64}$/i.test(e.id)&&
      Object.prototype.hasOwnProperty.call(types,e.type)&&M.validCurrency(e.currency)&&
      Number.isSafeInteger(e.amount)&&e.amount>0&&e.amount<=9999999999&&M.METHODS.includes(e.method)&&
      M.validDate(e.day)&&typeof e.note==='string'&&e.note.length<=140&&
      (e.voidedOn===undefined||(M.validDate(e.voidedOn)&&e.voidedOn>=e.day));
  }
  const validRows=rows=>Array.isArray(rows)&&rows.length<=LIMIT&&rows.every(validExpense)&&new Set(rows.map(e=>e.id)).size===rows.length;
  function merge(current,incoming){
    const ids=new Set(current.map(x=>x.id));
    const rows=current.concat(incoming.filter(e=>!ids.has(e.id)));
    return validRows(rows)?rows:null;
  }
  function inPeriod(rows,currency,a,b) {
    return rows.filter(x=>!x.voidedOn && x.currency===currency && x.day>=a && x.day<=b);
  }
  function closeDay(orders,expenses,currency,day){
    const rows=M.METHODS.map(method=>({method,received:0,refunds:0,operating:0,stock:0}));
    const by=Object.fromEntries(rows.map(r=>[r.method,r]));
    for(const o of orders){
      if(o.sample||M.currency(o)!==currency)continue;
      for(const p of o.payments)if(p.date===day&&!p.voided)by[p.method].received+=p.amount;
      for(const r of o.refunds||[])if(r.date===day&&!r.voided)by[r.method].refunds+=r.amount;
    }
    for(const x of inPeriod(expenses,currency,day,day))by[x.method][x.type==='stock'?'stock':'operating']+=x.amount;
    const sums={received:0,refunds:0,operating:0,stock:0,net:0};
    for(const r of rows){
      r.net=r.received-r.refunds-r.operating-r.stock;
      for(const k of Object.keys(sums))sums[k]+=r[k];
    }
    return {rows,sums};
  }
  return {types,LIMIT,validExpense,validRows,merge,inPeriod,closeDay};
});
