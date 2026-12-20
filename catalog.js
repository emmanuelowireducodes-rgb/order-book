(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./model.js'),require('./ledger.js'));
  else root.OrderCatalog=factory(root.OrderModel,root.ExpenseLedger);
})(globalThis,function(M,E){
  'use strict';
  const KEY='__orderbook_catalog_v1__', LIMIT=300, MAX=9999999999;
  const cents=n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX;
  const stockTypes={opening:'Starting stock',restock:'Stock added',return:'Returned to shelf',remove:'Stock removed',count:'Physical count adjustment',history:'Previously sold'};
  const MAX_STOCK=100000;
  function validMove(x){
    return x&&typeof x.id==='string'&&/^[a-z0-9-]{1,64}$/i.test(x.id)&&Number.isSafeInteger(x.delta)&&
      Math.abs(x.delta)<=MAX_STOCK&&Object.prototype.hasOwnProperty.call(stockTypes,x.type)&&M.validDate(x.day);
  }
  function validStock(p){
    if(p.trackStock===undefined&&p.stockMoves===undefined&&p.lowAt===undefined)return true;
    return typeof p.trackStock==='boolean'&&Number.isSafeInteger(p.lowAt)&&p.lowAt>=0&&p.lowAt<=MAX_STOCK&&
      Array.isArray(p.stockMoves)&&p.stockMoves.length<=500&&p.stockMoves.every(validMove)&&
      new Set(p.stockMoves.map(x=>x.id)).size===p.stockMoves.length;
  }
  function stock(p,orders){
    let onHand=(p.stockMoves||[]).reduce((a,b)=>a+b.delta,0),reserved=0;
    for(const o of orders){
      if(o.sample||o.productId!==p.id||o.stockTracked!==true)continue;
      if(o.stockTaken===true)onHand-=o.quantity;
      else if(o.status!=='completed'&&!o.cancelledOn)reserved+=o.quantity;
    }
    return {onHand,reserved,available:onHand-reserved};
  }
  function valid(p){
    return p&&typeof p.id==='string'&&/^[a-z0-9-]{1,64}$/i.test(p.id)&&
      typeof p.name==='string'&&p.name.trim().length>0&&p.name.length<=80&&M.validCurrency(p.currency)&&
      cents(p.cost)&&cents(p.price)&&p.price>0&&typeof p.archived==='boolean'&&validStock(p);
  }
  function validCatalog(rows){
    return Array.isArray(rows)&&rows.length<=LIMIT&&rows.every(valid)&&new Set(rows.map(x=>x.id)).size===rows.length;
  }
  // A reserved, non-order metadata row travels through the existing encrypted array backup.
  // sample:true keeps this row out of older app versions' order views and native alerts.
  function pack(orders,products,expenses=[]){
    if(!validCatalog(products))throw Error('Invalid catalogue');
    if(!E.validRows(expenses))throw Error('Invalid expenses');
    if(!products.length&&!expenses.length)return orders;
    return [...orders,{id:KEY,customer:'Order Book metadata',description:'Saved product catalogue',
      phone:'',note:'',due:'2000-01-01',status:'completed',total:1,payments:[],sample:true,catalogue:products,expenses}];
  }
  function unpack(rows){
    if(!Array.isArray(rows)||new Set(rows.map(o=>o?.id)).size!==rows.length)throw Error('Invalid orders');
    let orders=[],products=[],expenses=[];
    for(const row of rows){
      if(!M.validateOrder(row))throw Error('Invalid order');
      if(row.id===KEY){
        if(row.sample!==true||row.status!=='completed'||!validCatalog(row.catalogue))throw Error('Invalid products');
        products=row.catalogue;
        if(row.expenses!==undefined){if(!E.validRows(row.expenses))throw Error('Invalid expenses');expenses=row.expenses;}
      }else orders.push(row);
    }
    return {orders,products,expenses};
  }
  function merge(current,incoming){
    const ids=new Set(current.map(x=>x.id));
    const products=current.concat(incoming.filter(p=>!ids.has(p.id)));
    return validCatalog(products)?products:null;
  }
  return {LIMIT,MAX_STOCK,cents,valid,validCatalog,pack,unpack,merge,stockTypes,stock};
});
