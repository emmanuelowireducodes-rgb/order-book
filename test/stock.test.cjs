const {test}=require('node:test');
const assert=require('node:assert/strict');
const root=require('node:path').resolve(__dirname,'..');
test('stock business rules',()=>{
const M=require(root+'/model.js'), C=require(root+'/catalog.js'), E=require(root+'/ledger.js');
const day='2026-12-20';
const operating={id:'shipping-1',type:'delivery',currency:'GHS',amount:1200,method:'MoMo',day,note:'Delivery'};
const stock={id:'supplier-1',type:'stock',currency:'GHS',amount:2000,method:'Cash',day,note:''};
const counter={id:'sale-1',counter:true,customer:'Walk-in customer',description:'Notebook',due:day,status:'completed',
 placedOn:day,completedOn:day,phone:'',note:'',paymentPromise:'',total:6000,costTotal:3000,currency:'GHS',sample:false,
 payments:[{amount:6000,date:day,method:'MoMo'}]};
const returned={...counter,id:'return-1',total:1000,cancelledOn:day,payments:[{amount:1000,date:day,method:'Cash'}],refunds:[{amount:1000,date:day,method:'Cash'}]};
assert(M.validateOrder(returned));
assert.deepEqual(E.closeDay([counter,returned,{...counter,currency:'USD'}],[operating,stock,{...operating,voidedOn:day}],'GHS',day).sums,{received:7000,refunds:1000,operating:1200,stock:2000,net:2800});
assert.deepEqual(C.unpack(C.pack([],[],[operating])).expenses,[operating]);
assert(!E.validExpense({...operating,method:'wrong'}));
assert.equal(C.unpack([counter]).expenses.length,0);
});
