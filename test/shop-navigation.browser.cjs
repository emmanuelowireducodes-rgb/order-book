const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const {resolve, extname}=require('node:path'),assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {readFile}=require('node:fs/promises');
const base=resolve(process.argv[2]||resolve(__dirname,'..'));
const day='2026-12-20';
const order=(id,o)=>({id,customer:id,description:'Example cake',due:day,status:'completed',completedOn:day,placedOn:day,fulfillment:'pickup',pickupTime:'15:00',deliveryTime:'',phone:'',note:'',paymentPromise:'',total:10000,currency:'GHS',sample:false,payments:[{amount:10000,date:day,method:'MoMo'}],...o});
const orders=[order('Abena',{}),order('Kojo',{currency:'USD',cancelledOn:day}),order('Ama',{currency:'USD'})];
(async()=>{
 const host=createServer(async (req,res)=>{
  const asset=req.url==='/'?'index.html':req.url.slice(1);
  const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.png':'image/png'};
  if(!/^[a-z0-9.-]+$/.test(asset)||!types[extname(asset)]){res.writeHead(404).end();return;}
  try{const content=await readFile(resolve(base,asset));res.writeHead(200,{'Content-Type':types[extname(asset)]}).end(content);}
  catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>host.listen(0,'127.0.0.1',ok));
 let browser;
 try{
 const executablePath=process.env.PLAYWRIGHT_CHROMIUM_PATH;
 browser=await chromium.launch(executablePath?{executablePath}:{});
 const origin='http://127.0.0.1:'+host.address().port;
 const c=await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true,timezoneId:'Africa/Accra',reducedMotion:'reduce'});
 const p=await c.newPage();p.setDefaultTimeout(4500);let errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 await p.addInitScript(data=>{window.OrderBookAndroid={readOrders:()=>JSON.stringify(data),writeOrders:()=>true,reminderState:()=> 'on'};},orders);
 await p.clock.setFixedTime(new Date(day+'T14:00:00Z'));await p.goto(origin+'/');
 await p.locator('#launch-splash').waitFor({state:'detached'});
 const panel=p.locator('#panel-body'), b=t=>p.getByRole('button',{name:t,exact:true});
 const label=rx=>panel.locator('label').filter({hasText:rx}).locator('input,select');
 const h=t=>p.getByRole('heading',{name:t,exact:true});
 const native=()=>p.evaluate(()=>window.orderBookBack());
 const shop=async()=>{
   await h('My Shop').waitFor();assert.equal(await label(/^Report period/).inputValue(),'month');
   assert.equal(await label(/^Report currency/).inputValue(),'USD');assert.equal(await label(/^Chart metric/).inputValue(),'placed');
 };
 await b('My Shop').click();await label(/^Report period/).selectOption('month');
 await label(/^Report currency/).selectOption('USD');await label(/^Chart metric/).selectOption('placed');
 await b('Products').click();await h('Products').waitFor();
 if(process.env.EVIDENCE_PREFIX)await p.screenshot({path:process.env.EVIDENCE_PREFIX+'-before-back.png'});
 assert.equal(await native(),true,'Bridge should handle Back while a panel is open');
 const observed=await p.locator('#overlay').isHidden()?'Home (overlay dismissed)':await p.locator('#panel-title').textContent();
 if(process.env.EVIDENCE_PREFIX)await p.screenshot({path:process.env.EVIDENCE_PREFIX+'-after-back.png'});
 console.log('My Shop → Products → Back callback: '+observed);
 assert.equal(observed,'My Shop','Back from Products should return to My Shop, not dismiss the panel');
 await shop();await b('Products').click();await h('Products').waitFor();
 await b('Add product').click();assert.equal(await native(),true);await h('Products').waitFor();
 await b('Back').click();await shop();
 await b('Stock').click();await h('Stock').waitFor();await p.keyboard.press('Escape');await shop();
 await b('Expenses').click();await h('Expenses').waitFor();
 await b('Daily close').click();await h('Daily close').waitFor();assert(await native());
 await h('Expenses').waitFor();assert(await native());await shop();
 await b('Daily close').click();await label(/^Close currency/).selectOption('USD');
 await b('Record a refund').click();await h('Choose an order to refund').waitFor();
 await panel.locator('.refund-orders button').filter({hasText:'Kojo'}).click();await h('Record refund').waitFor();
 assert(await native());await h('Choose an order to refund').waitFor();assert(await native());await h('Daily close').waitFor();
 assert.equal(await label(/^Close currency/).inputValue(),'USD');await b('Back').click();await shop();
 const hovers=panel.locator('[data-shop-focus="metric-handed"]');
 await hovers.evaluate(el=>{el.scrollIntoView({block:'center'});el.focus({preventScroll:true});});
 const offset=await p.locator('.dialog').evaluate(e=>e.scrollTop);
 assert(offset>100);await hovers.click();await h('Orders handed over').waitFor();
 await panel.locator('.shop-record').first().click();await h('Ama').waitFor();
 await b('Back').click();await h('Orders handed over').waitFor();assert(await native());await shop();
 assert.equal(await p.locator('.dialog').evaluate(e=>e.scrollTop),offset);
 assert.equal(await p.evaluate(()=>document.activeElement.dataset.shopFocus),'metric-handed');
 assert(await native());assert.equal(await p.locator('#overlay').isHidden(),true);
 assert.equal(await p.evaluate(()=>document.activeElement.id),'my-shop');assert.equal(await native(),false);
 await b('My Shop').click();await b('Stock').click();
 await p.evaluate(()=>window.orderBookShowReminders());await h('Reminders').waitFor();
 assert(await native());assert.equal(await p.locator('#overlay').isHidden(),true);
 await b('Add order').click();assert(await native());assert(await p.locator('#overlay').isHidden());
 assert.deepEqual(errors,[]);
 console.log('PASS: Android bridge, onscreen Back, and Escape return through My Shop; month, currency, metric, scroll, and focus preserved; nested product/refund/expense/report and ordinary home flows.');
 }finally{await browser?.close();host.close();}
})().catch(e=>{console.error(e);process.exit(1)});
