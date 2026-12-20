const {test}=require('node:test');
const assert=require('node:assert/strict');
const root=require('node:path').resolve(__dirname,'..');
test('refunds business rules',()=>{
const M=require(root+'/model.js'), C=require(root+'/catalog.js');
const day='2026-12-20',before='2026-12-19';
const order=(id,o)=>({id,customer:id,description:'Example cake',due:before,status:'completed',
 completedOn:before,placedOn:before,fulfillment:'pickup',pickupTime:'15:00',deliveryTime:'',
 phone:'',note:'',paymentPromise:'',total:10000,currency:'GHS',sample:false,
 payments:[{amount:10000,date:before,method:'MoMo'}],...o});
const orders=[order('Abena',{cancelledOn:before}),order('Kojo',{}),order('Ama',{cancelledOn:before,currency:'USD'}),order('Esi',{cancelledOn:before,payments:[]})];
assert(orders.every(M.validateOrder));
});
