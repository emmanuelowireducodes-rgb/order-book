const {test}=require('node:test');
const assert=require('node:assert/strict');
const root=require('node:path').resolve(__dirname,'..');
test('reminders business rules',()=>{
const M=require(root+'/model.js'), B=require(root+'/backup.js');
const ptime = (d,t)=>M.reminderTime(d,t);
assert(ptime('2026-12-20','06:00')>0);
assert.equal(ptime('2026-02-30','06:00'),null);
assert.equal(M.validReminders(),true);assert.equal(M.validReminders(null),false);
const row={id:'first',kind:'payment',at:ptime('2026-12-21','05:00'),note:'balance',done:false};
assert(M.validReminders([row]));assert(!M.validReminders([row,row]));assert(!M.validReminders([{...row,at:NaN}]));
assert(M.activeReminder({status:'completed',payments:[],total:10,sample:false},row));assert(!M.activeReminder({status:'completed',payments:[{amount:10}],total:10,sample:false},row));
assert(M.activeReminder({status:'completed',sample:false},{...row,kind:'followup'}));
});
