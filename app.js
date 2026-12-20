'use strict';
(() => {
  const M = OrderModel, $ = id => document.getElementById(id);
  const app = window.OrderBookAndroid;
  const storage = 'order-book-portfolio-v1';
  const currencyOptions=Object.entries(M.CURRENCIES).map(([code,name])=>[code,code+' · '+name]);
  function getDefaultCurrency() {
    try {
      const code=app?.readCurrency ? app.readCurrency() : localStorage.getItem(storage+'-currency');
      if(M.validCurrency(code))return code;
    } catch(_) {}
    return M.LEGACY_CURRENCY;
  }
  function saveDefaultCurrency(code) {
    if(!M.validCurrency(code))return false;
    try {
      if(app?.writeCurrency)return app.writeCurrency(code);
      localStorage.setItem(storage+'-currency',code);return true;
    } catch(_) {return false;}
  }
  const orderMoney=(o,n)=>M.money(n,M.currency(o));

  const names = {today:'Due now',upcoming:'Orders due later',delivery:'Open orders',delivered:'Delivered orders',unpaid:'Orders with a balance',all:'All orders'};
  const statuses = {open:'Pending delivery',ready:'Ready to deliver',completed:'Delivered'};
  const pickupStatuses = {open:'Pending pickup',ready:'Ready for pickup',completed:'Picked up'};
  const statusLabel = o => o.cancelledOn?'Cancelled':o.counter?'Counter sale':(M.isPickup(o)?pickupStatuses:statuses)[o.status];
  let orders, products, expenses, filter = 'today', failedRead = false, trigger = null, timer, nudgeVisible=false;
  let day = M.dateKey(new Date());
  const dayLabel = () => new Intl.DateTimeFormat('en-GH',{weekday:'long',month:'short',day:'numeric'}).format(new Date());
  function unlockDay() { if (M.dateKey(new Date()) !== day) {day = M.dateKey(new Date()); render();} }
  function warning(text) { $('storage-warning').textContent = text; $('storage-warning').hidden = false; }
  try {
    const raw=JSON.parse(app ? app.readOrders() : localStorage.getItem(storage) || '[]');
    ({orders,products,expenses}=OrderCatalog.unpack(raw));
  } catch(e) {
    orders = [];products=[];expenses=[];
    failedRead = true;
    warning('Couldn’t read saved orders. Reopen the app before adding or changing anything.');
  }
  function save(next, realNewOrder=false, nextProducts=products, nextExpenses=expenses) {
    if (failedRead) return false;
    try {
      const data = JSON.stringify(OrderCatalog.pack(next,nextProducts,nextExpenses));
      if(data.length>980000)return false;
      if (app ? !app.writeOrders(data,realNewOrder===true) : (localStorage.setItem(storage, data), false)) return false;
      orders = next;products=nextProducts;expenses=nextExpenses;
      render();
      return true;
    } catch(e) {return false;}
  }
  // No order fields cross the analytics bridge. The name is a constant.
  function usage(name) {
    try { app?.recordUsage?.(name); } catch (_) { /* analytics must never interrupt order work */ }
  }
  function el(tag, cls, txt) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  }
  function btn(label, cls, fn) {
    const b = el('button',cls,label); b.type = 'button'; b.addEventListener('click',fn);return b;
  }
  function toast(s) {
    clearTimeout(timer); const t = $('toast'); t.textContent = s; t.hidden = false;
    timer=setTimeout(()=>{t.hidden=true},2500);
  }
  function empty(list, title, copy) {
    const box = el('div','empty');
    box.append(el('span','empty-icon','▤'),el('strong',null,title),el('p',null,copy));
    list.append(box);
  }
  function paymentTone(o){
    if(o.cancelledOn)return 'neutral';
    if(M.balance(o)===0)return 'in';
    if(o.paymentPromise&&o.paymentPromise<day)return 'out';
    return M.sum(o)>0?'low':'stock';
  }
  function paymentLabel(o){
    if(o.cancelledOn)return 'Cancelled';
    if(M.balance(o)===0)return 'Paid in full';
    return (M.sum(o)>0?'Part paid':'Unpaid')+' · '+orderMoney(o,M.balance(o))+' left';
  }
  function orderBadges(o, showSample=false, showPayment=false) {
    const badges=el('div','order-badges');
    badges.append(el('span','flag '+(o.cancelledOn?'cancelled':o.status),(showSample && o.sample ? 'Sample · ' : '')+statusLabel(o)));
    if(o.due<day && o.status!=='completed') badges.append(el('span','flag late','Handover overdue'));
    if(showPayment&&!o.cancelledOn)badges.append(tone(M.balance(o)===0?'Paid in full':M.sum(o)>0?'Part paid':'Unpaid',paymentTone(o)));
    return badges;
  }
  function makeCard(o, showPromise) {
    const card=btn('','order-card',()=>detail(o.id));
    const top=el('div','card-top'), bottom=el('div','card-bottom');
    top.append(el('strong',null,o.customer),orderBadges(o,true));
    bottom.append(el('span',null,o.counter?'Sold · '+M.friendlyDate(o.placedOn):M.isPickup(o)?'Pickup · '+M.friendlyDate(o.due)+' · '+M.formatTime(o.pickupTime):M.friendlyDate(o.due)+(M.validTime(o.deliveryTime)?' · '+M.formatTime(o.deliveryTime):'')),tone(paymentLabel(o),paymentTone(o)));
    card.append(top,el('p','desc',o.description+(o.quantity>1?' × '+o.quantity:'')),bottom);
    if((showPromise || o.paymentPromise<=day) && o.paymentPromise && M.balance(o)>0) {
      const due=o.paymentPromise <= day;
      const label=o.paymentPromise===day?'Payment due today':due?'Payment overdue':'Payment promised';
      card.append(el('p','promise-line tone-'+(o.paymentPromise<day?'out':due?'low':'stock'),label+' · '+M.friendlyDate(o.paymentPromise)));
    }
    return card;
  }
  function render() {
    $('day').textContent = dayLabel();
    const active = orders.filter(o=>o.status !== 'completed');
    $('today-count').textContent=active.filter(o=>o.due===day).length;
    const overdue=active.filter(o=>o.due<day).length;
    $('overdue-count').textContent=overdue ? overdue + ' overdue' : 'None overdue';
    $('overdue-count').classList.toggle('overdue-highlight',overdue>0);
    const owing=orders.filter(o=>M.balance(o)>0);
    const grouped=M.groupedBalances(owing);
    $('balance').replaceChildren(...(grouped.length?grouped:[[getDefaultCurrency(),0]]).map(([code,value])=>{
      const unit=M.unit(code),formatted=M.money(value,code),number=formatted.slice(unit.length).trim();
      const line=el('span','balance-line'+(number.length>10?' long':''));
      line.append(el('small','balance-unit',unit),document.createTextNode(code==='GHS'?'':' '),el('b','balance-number',number));
      return line;
    }));
    $('balance').classList.toggle('mixed',grouped.length>1);
    $('balance').classList.toggle('has-balance',grouped.length>0);
    $('unpaid-count').textContent=owing.length + (owing.length===1 ? ' order' : ' orders');
    const query=$('order-search').value.trim();
    renderBackupStatus(!query && filter==='today');
    const due=orders.reduce((n,o)=>n+(o.reminders||[]).filter(r=>M.activeReminder(o,r)&&r.at<=Date.now()).length,0);
    $('reminders-count').hidden=!due;
    $('reminders-count').textContent=due+' due';
    $('clear-search').hidden=!query;
    document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(!query&&b.dataset.filter===filter)));
    $('list-title').textContent=query?'Search results':filter==='today'?'Today’s work':names[filter];
    const list=$('orders'); list.replaceChildren();
    if(!query && filter==='today') {
      const groups=M.actionGroups(orders,day);
      const dueIds=new Set([...groups.pickups,...groups.deliveries,...groups.payments].map(o=>o.id));
      $('result-count').textContent=dueIds.size + (dueIds.size===1?' order':' orders');
      if(!dueIds.size) {
        if(!orders.length) empty(list,'Your book is empty','Add an order to track its deadline, deposit and balance.');
        else empty(list,'You’re all caught up','Pickups, deliveries and promised payments will show up here when due.');
        return;
      }
      if(dueIds.size<groups.pickups.length+groups.deliveries.length+groups.payments.length)
        list.append(el('p','action-note','An order can appear once for handover and again for payment.'));
      for(const [title, rows, payment] of [['Pickups',groups.pickups,false],['Deliveries',groups.deliveries,false],['Promised payments',groups.payments,true]]) {
        if(!rows.length) continue;
        const group=el('section','action-group');
        const heading=el('div','action-heading');
        heading.append(el('h3',null,title),el('span',null,rows.length+' due'));
        group.append(heading);
        rows.forEach(o=>group.append(makeCard(o,payment)));
        list.append(group);
      }
      return;
    }
    const rows=query?M.search(orders,query):M.list(orders,filter,day);
    $('result-count').textContent=rows.length + (rows.length === 1 ? ' order' : ' orders');
    if (!rows.length) {
      if(query) empty(list,'No matching orders','Try a different customer, phone number or item.');
      else if(!orders.length) empty(list,'Your book is empty','Add an order to track its deadline, deposit and balance.');
      else if(filter==='delivery') empty(list,'Nothing left to hand over','New orders appear here until they are completed.');
      else if(filter==='delivered') empty(list,'No delivered orders yet','Mark an order delivered or picked up to find it here.');
      else if(filter==='unpaid') empty(list,'Nothing left to collect','New balances will show here.');
      else empty(list,'You’re all caught up','Orders that match this tab will show here.');
      return;
    }
    for (const o of rows) list.append(makeCard(o,Boolean(query)||filter==='unpaid'));
  }
  function renderBackupStatus(today) {
    const status=$('backup-status'), prompt=$('backup-nudge');
    status.hidden=true;prompt.hidden=true;
    if(!today) return;
    try {
      if(!app?.backupSupported?.() || !app.backupNudgeStatus) return;
      const info=JSON.parse(app.backupNudgeStatus());
      const when=Number(info.lastBackupAt || 0);
      const date=when>0?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium'}).format(new Date(when)):info.legacyUnknown?'Not recorded':'Never';
      $('last-backup').textContent='Last backup: '+date;
      $('last-backup').classList.toggle('backup-saved',when>0&&!info.newerChanges);
      $('backup-newer').hidden=!info.newerChanges;
      status.hidden=false;
      if(!nudgeVisible && document.visibilityState!=='hidden' && $('overlay').hidden && !failedRead)
        nudgeVisible=Boolean(app.claimBackupNudge?.());
      prompt.hidden=!nudgeVisible;
    } catch(_) { /* backup metadata never blocks Today */ }
  }
  window.orderBookBackupSaved=()=>{nudgeVisible=false;render();};
  let shopReturn=null,panelParent=null,shopScroll=0,shopFocus='';
  function returnToShop(){if(shopReturn)shopReturn();else myShop();}
  function open(title, fill, fullScreen=false, parent=null) {
    const overlay=$('overlay');
    if (overlay.hidden) trigger = document.activeElement;
    else if(!fullScreen&&overlay.classList.contains('shop-fullscreen')){
      shopScroll=overlay.querySelector('.dialog').scrollTop;
      shopFocus=document.activeElement?.dataset?.shopFocus||'';
    }
    panelParent=!fullScreen&&shopReturn?(parent||returnToShop):null;
    overlay.classList.toggle('shop-fullscreen',fullScreen);
    $('close-panel').setAttribute('aria-label',panelParent?'Back':'Close');
    $('close-panel').textContent=panelParent?'‹':'×';
    $('panel-title').textContent=title;
    const body=$('panel-body');body.replaceChildren();
    fill(body); $('overlay').hidden=false;
    document.querySelector('.shell').inert = true;
    $('overlay').querySelector('.dialog').scrollTop=0;
    $('close-panel').focus({preventScroll:true});
    document.body.style.overflow='hidden';
  }
  let activeLegalPage=null;
  function close() {
    activeLegalPage=null;
    shopReturn=null;panelParent=null;shopScroll=0;shopFocus='';
    $('overlay').hidden=true;
    $('overlay').classList.remove('shop-fullscreen');
    document.querySelector('.shell').inert=false;
    document.body.style.overflow='';
    if(trigger?.isConnected) trigger.focus({preventScroll:true}); else $('new-order').focus({preventScroll:true});
    renderBackupStatus(!$('order-search').value.trim() && filter==='today');
  }
  function backFromPanel() {
    if ($('overlay').hidden) return false;
    if(activeLegalPage) returnToAbout();
    else if(panelParent) panelParent();
    else close();
    return true;
  }
  window.orderBookBack=backFromPanel;
  $('close-panel').addEventListener('click',()=>panelParent?backFromPanel():close());
  $('overlay').addEventListener('click',e=>{if(e.target===$('overlay')) panelParent?backFromPanel():close()});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && backFromPanel()) e.preventDefault();
    if(e.key==='Tab' && !$('overlay').hidden) {
      const nodes=Array.from($('overlay').querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])'));
      if(!nodes.length)return;
      if(e.shiftKey&&(document.activeElement===nodes[0] || document.activeElement===$('panel-title'))) {e.preventDefault();nodes[nodes.length-1].focus();}
      else if(!e.shiftKey&&document.activeElement===nodes[nodes.length-1]) {e.preventDefault();nodes[0].focus();}
    }
  });
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) {unlockDay();renderBackupStatus(!$('order-search').value.trim() && filter==='today');}});
  setInterval(unlockDay,60000);
  $('order-search').addEventListener('input',render);
  $('clear-search').addEventListener('click',()=>{$('order-search').value='';render();$('order-search').focus();});
  document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{$('order-search').value='';filter=b.dataset.filter;render();}));
  $('new-order').addEventListener('click',()=>edit(null));
  $('quick-sale').addEventListener('click',()=>edit(null,null,true));
  $('my-shop').addEventListener('click',()=>myShop());
  $('reminders-hub').addEventListener('click',remindersHub);
  window.orderBookShowReminders=()=>{shopReturn=null;panelParent=null;remindersHub();};
  window.addEventListener('hashchange',()=>{if(location.hash==='#reminders')window.orderBookShowReminders();});
  $('about').addEventListener('click',()=>about());
  $('dismiss-counts-notice').addEventListener('click',()=>{
    try {
      if(app.dismissAutomaticCountsNotice()){
        $('automatic-counts-notice').hidden=true;
        $('new-order').focus({preventScroll:true});
      } else toast('Couldn’t dismiss the note.');
    } catch(_) {toast('Couldn’t dismiss the note.');}
  });
  $('notice-privacy').addEventListener('click',()=>showLegal('privacy'));
  try {
    if(app?.automaticCountsNoticePending?.()){
      $('automatic-counts-notice').hidden=false;
      $('notice-privacy').hidden=!window.OrderBookLegal?.privacy;
    }
  } catch(_) {}
  $('last-backup').addEventListener('click',()=>about(true));
  $('backup-now').addEventListener('click',()=>about(true));
  $('backup-dismiss').addEventListener('click',()=>{
    nudgeVisible=false;
    try { app?.dismissBackupNudge?.(); } catch(_) {}
    $('backup-nudge').hidden=true;
  });
  function readAnalyticsState() {
    try {
      const value=app?.analyticsState?.();
      return value==='off'||value==='on'?value:'unavailable';
    } catch(_) { return 'unavailable'; }
  }
  function readReminderState() {
    try {
      const s=app?.reminderState?.();
      return ['off','on','blocked'].includes(s)?s:'unavailable';
    } catch(_) { return 'unavailable'; }
  }
  function readReminderPreferences() {
    try {
      const p=JSON.parse(app?.reminderPreferences?.() || '{}');
      return {dailyTime:M.validTime(p.dailyTime)?p.dailyTime:'08:00',
        leadMinutes:[15,30,60,120].includes(p.leadMinutes)?p.leadMinutes:60};
    } catch(_) { return {dailyTime:'08:00',leadMinutes:60}; }
  }
  window.orderBookReminderChanged=(announced)=>{
    if(!$('overlay').hidden && $('panel-title').textContent==='About Order Book') about();
    if(announced) {
      const s=readReminderState();
      toast(s==='on'?'Order reminders are on':s==='blocked'?'Allow notifications in Android Settings':'Order reminders are off');
    }
  };
  window.orderBookReminderError=()=>toast('Couldn’t update the reminder setting.');
  function returnToAbout() {
    const key=activeLegalPage;
    activeLegalPage=null;
    about();
    const target=$('legal-'+key);
    if(target) {
      target.scrollIntoView({block:'nearest'});
      target.focus({preventScroll:true});
    }
  }
  function showLegal(key) {
    const doc=window.OrderBookLegal?.[key];
    if(!doc || !Array.isArray(doc.sections)) return;
    activeLegalPage=key;
    open(doc.title, body=>{
      body.append(btn('Back to About','secondary legal-back',returnToAbout));
      const article=el('article','legal-copy');
      for(const part of doc.sections) {
        const section=el('section');
        if (part.title) section.append(el('h3',null,part.title));
        for(const line of Array.isArray(part.body)?part.body:[])
          if(typeof line==='string') section.append(el('p',null,line));
        article.append(section);
      }
      body.append(article);
    });
    $('panel-title').focus({preventScroll:true});
  }
  function about(jumpToBackup=false,jumpToReminders=false) {
    activeLegalPage=null;
    open('About Order Book',body=>{
      body.append(el('p','detail-copy','An order book for sellers. This portfolio demo stores records in this browser and sends no usage data. Use fictional information only.'));
      const currencySettings=el('section','metrics');
      currencySettings.append(el('h3',null,'Currency'));
      currencySettings.append(el('p','hint','Choose the currency for new orders. Existing amounts and their currencies stay the same. No exchange-rate conversion.'));
      const [currencyWrap,defaultSelect]=field('Default currency',{tag:'select',value:getDefaultCurrency(),options:currencyOptions});
      currencySettings.append(currencyWrap,btn('Save default currency','secondary',()=>{
        if(!saveDefaultCurrency(defaultSelect.value)){toast('Couldn’t save the currency.');return;}
        render();toast('Default currency saved');
      }));
      body.append(currencySettings);
      const legal=el('section','metrics');
      legal.append(el('h3',null,'Privacy & terms'));
      const legalButtons=el('div','legal-buttons');
      for(const [key,label] of [['privacy','Privacy policy'],['terms','Terms of use']]) {
        if(!window.OrderBookLegal?.[key]) continue;
        const link=btn(label,'secondary',()=>showLegal(key));
        link.id='legal-'+key;
        legalButtons.append(link);
      }
      if(legalButtons.childElementCount){
        legal.append(legalButtons);
        body.append(legal);
      }
      window.OrderBookBackup?.mount(body, app, { getOrders:()=>orders, getProducts:()=>products, getExpenses:()=>expenses, saveOrders:(next,stock,outflows)=>save(next,false,stock,outflows), changed:()=>{render();toast('Backup restored')} });
      const reminders=el('section','metrics');reminders.id='order-reminders-settings';
      reminders.append(el('h3',null,'Order reminders'));
      const reminder=readReminderState();
      reminders.append(tone(reminder==='on'?'Notifications on':reminder==='blocked'?'Blocked in Android':reminder==='off'?'Notifications off':'Not available',reminder==='on'?'in':reminder==='blocked'?'out':'neutral'));
      reminders.append(el('p','hint','Enable notifications for individual order and payment reminders. You can also set a daily summary time and how early to be reminded of timed deliveries and pickups. Android may deliver alerts later. The app never messages customers.'));
      if(reminder==='unavailable') {
        reminders.append(el('p','hint','Available in the Android app.'));
      } else {
        if(reminder==='blocked') {
          reminders.append(el('p','hint','Android is blocking notifications. You can allow them in Settings.'));
          reminders.append(btn('Android notification settings','secondary',()=>app.openReminderSettings()));
        }
        const toggle=btn(reminder==='off'?'Turn on order reminders':'Turn off order reminders','secondary',()=>{
          try { app.setReminderEnabled(reminder==='off'); }
          catch(_) {toast('Couldn’t update the reminder setting.');}
        });
        toggle.setAttribute('aria-pressed',String(reminder!=='off'));
        reminders.append(toggle);
        if(reminder==='on' && app?.testOrderReminder) reminders.append(btn('Send a test notification','secondary',()=>{
          try{toast(app.testOrderReminder()?'Test notification sent':'Couldn’t show a notification. Check Android settings.');}
          catch(_){toast('Couldn’t show a notification. Check Android settings.');}
        }));
        if(typeof app?.saveReminderPreferences==='function'){
          const options=readReminderPreferences(), form=el('form','reminder-preferences');
          form.noValidate=true;
          const [summaryWrap,summary]=field('Daily summary time',{type:'time',value:options.dailyTime});
          const [leadWrap,lead]=field('Remind me before',{tag:'select',value:String(options.leadMinutes),
            options:[['15','15 minutes'],['30','30 minutes'],['60','1 hour'],['120','2 hours']]});
          form.append(row(summaryWrap,leadWrap));
          const fail=error(form);
          const saveBtn=submit('Save reminder times');saveBtn.className='secondary';form.append(saveBtn);
          form.addEventListener('submit',e=>{
            e.preventDefault();
            const n=Number(lead.value);
            if(!M.validTime(summary.value)||![15,30,60,120].includes(n)) {fail('Choose a valid summary time and lead time.');return;}
            if(!app.saveReminderPreferences(summary.value,n)){fail('Couldn’t save the reminder times.');return;}
            toast('Reminder times saved');
          });
          reminders.append(form);
        }
      }
      body.append(reminders,el('p','hint','Version 0.9.19'));
      if(orders.some(o=>o.sample===true)) body.append(btn('Remove sample orders','secondary',()=>{
        if(save(orders.filter(o=>o.sample!==true))) {close();toast('Sample orders removed');}
        else toast('Could not update saved orders');
      }));
    });
    if(jumpToReminders)$('order-reminders-settings')?.scrollIntoView({block:'start'});
    if(jumpToBackup){
      const backup=$('backup-restore-section');
      if(backup){backup.focus({preventScroll:true});backup.scrollIntoView({block:'start'});}
    }
  }
  function uid() {
    if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
    return 'o'+Date.now().toString(36)+Math.random().toString(36).slice(2);
  }
  function field(label, opts={}) {
    const wrap=el('label',null,label);
    const input=el(opts.tag||'input');
    for(const [key,val] of Object.entries(opts)) if(key!=='tag'&&key!=='options') input[key]=val;
    if (opts.options) for(const [val,l] of opts.options) {const option=el('option',null,l);option.value=val;input.append(option);}
    if (opts.options && opts.value!==undefined) input.value=opts.value;
    wrap.append(input);return [wrap,input];
  }
  function row(a,b) {const r=el('div','fields-two');r.append(a,b);return r;}
  function error(form) { const e=el('p','form-error');e.setAttribute('role','alert');e.hidden=true;form.append(e);
    return msg=>{e.textContent=msg;e.hidden=false;e.scrollIntoView({block:'nearest'})}; }
  function submit(label){const b=el('button','primary',label);b.type='submit';return b;}
  function edit(old,repeatFrom=null,quick=false) {
    const isCounter=Boolean(quick||old?.counter||repeatFrom?.counter);
    open(old?(isCounter?'Edit counter sale':'Edit order'):isCounter?'Quick sale':repeatFrom?'Repeat order':'New order',body=>{
      const form=el('form'); form.noValidate=true; body.append(form);
      const [cw,customer]=field('Customer name',{value:old?.customer||repeatFrom?.customer||'',maxLength:80,placeholder:'e.g. Ama'});
      const [dw,desc]=field('Order details',{value:old?.description||repeatFrom?.description||'',maxLength:180,placeholder:isCounter?'e.g. Birthday cake':'e.g. Birthday cake · pickup at 3 pm'});
      const [pw,phone]=field('Phone (optional)',{value:old?.phone||repeatFrom?.phone||'',maxLength:32,type:'tel',placeholder:'e.g. 024 123 4567'});
      const [kindw,kind]=field('Delivery or pickup?',{tag:'select',value:M.isPickup(old||repeatFrom||{})?'pickup':'delivery',
        options:[['delivery','Delivery'],['pickup','Pickup']]});
      const [datew,date]=field('Due date',{type:'date',value:old?.due||day,min:'2000-01-01',max:'2099-12-31'});
      const draftedTimes={pickup:old?.pickupTime||'',delivery:old?.deliveryTime||''};
      let timeKind=kind.value;
      const [timew,time]=field('Pickup time',{type:'time',value:draftedTimes[timeKind]});
      const when=row(datew,timew);when.classList.add('handover-fields');
      const refreshKind=()=>{
        const pickup=kind.value==='pickup';
        datew.firstChild.textContent=pickup?'Pickup date':'Due date';
        timew.firstChild.textContent=pickup?'Pickup time':'Delivery time (optional)';
        time.required=pickup;
        time.value=draftedTimes[kind.value];
      };
      kind.addEventListener('change',()=>{
        draftedTimes[timeKind]=time.value;timeKind=kind.value;refreshKind();
      });
      refreshKind();
      const startCurrency=old||repeatFrom ? M.currency(old||repeatFrom) : getDefaultCurrency();
      const [curw,cur]=field('Order currency',{tag:'select',value:startCurrency,options:currencyOptions});
      const current=()=>old?startCurrency:cur.value;
      const [tw,total]=field('Total ('+M.unit(current())+')',{inputMode:'decimal',value:old?M.decimal(old.total):'',maxLength:11,placeholder:'0.00'});
      const [nw,note]=field('Private note (optional)',{tag:'textarea',value:old?.note||repeatFrom?.note||'',maxLength:500,placeholder:'Delivery area, sizes or preferences'});
      const [ow,placed]=field(isCounter?'Sale date':'Order placed on',{type:'date',value:old?old.placedOn||'':day,min:'2000-01-01',max:day,readOnly:Boolean(old?.counter)});
      if(isCounter){
        dw.firstChild.textContent='Item sold';
        form.append(el('p','hint','For a customer who takes the item now and pays in full.'));
        const saleInfo=el('p','smallcap');
        const paintSale=()=>{saleInfo.textContent=(M.validDate(placed.value)?M.friendlyDate(placed.value):'Choose sale date')+' · '+current();};
        paintSale();placed.addEventListener('change',paintSale);cur.addEventListener('change',paintSale);
        form.append(saleInfo);
      }
      const [costw,cost]=field('Product cost for this order (optional)',{inputMode:'decimal',maxLength:11,placeholder:'Leave blank if unknown',value:old?.costTotal===undefined?'':M.decimal(old.costTotal)});
      let productPicker, quantity, quantityWrap, refreshRecent=()=>{}, refreshCatalogue=()=>{};
      if(!old){
        const [productWrap,productInput]=field('Saved product',{tag:'select',options:[['','Choose a product or enter an item']]});
        productPicker=productInput;
        [quantityWrap,quantity]=field('Quantity',{type:'number',value:'1',min:1,max:999,step:1,inputMode:'numeric'});
        quantityWrap.hidden=true;
        const [rw,recent]=field('Recent item',{tag:'select',options:[['','Type a new item or choose one']]});
        const applyProduct=()=>{
          const item=products.find(x=>x.id===productPicker.value&&!x.archived&&x.currency===current());
          if(!item)return;
          const q=Number(quantity.value);
          if(!Number.isSafeInteger(q)||q<1||q>999)return;
          desc.value=item.name;recent.value='';
          total.value=OrderCatalog.cents(item.price*q)?M.decimal(item.price*q):'';
          cost.value=OrderCatalog.cents(item.cost*q)?M.decimal(item.cost*q):'';
        };
        productPicker.addEventListener('change',()=>{
          quantityWrap.hidden=!productPicker.value;
          quantity.value='1';
          if(productPicker.value)applyProduct();
          else {cost.value='';desc.value='';total.value='';}
        });
        quantity.addEventListener('input',applyProduct);
        desc.addEventListener('input',()=>{
          if(productPicker.value){productPicker.value='';quantityWrap.hidden=true;quantity.value='1';cost.value='';}
        });
        recent.addEventListener('change',()=>{
          const pick=orders.find(x=>x.id===recent.value);
          if(!pick||M.currency(pick)!==current())return;
          productPicker.value='';quantityWrap.hidden=true;quantity.value='1';cost.value='';
          desc.value=pick.description;total.value=M.decimal(pick.total);
        });
        refreshRecent=()=>{
          const activeNames=new Set(products.filter(x=>x.trackStock&&!x.archived&&x.currency===current()).map(x=>x.name.trim().toLowerCase()));
          const items=ShopModel.recentItems(orders,current()).filter(o=>!activeNames.has(o.description.trim().toLowerCase()));
          recent.replaceChildren();
          for(const [value,title] of [['','Type a new item or choose one'],...items.map(o=>[o.id,o.description+' · '+orderMoney(o,o.total)])]){
            const op=el('option',null,title);op.value=value;recent.append(op);
          }
          rw.hidden=!items.length;
        };
        refreshCatalogue=()=>{
          const list=products.filter(x=>!x.archived&&x.currency===current()).sort((a,b)=>a.name.localeCompare(b.name));
          productPicker.replaceChildren();
          for(const [value,title] of [['','Choose a product or enter an item'],...list.map(x=>[x.id,x.name+' · '+M.money(x.price,x.currency)])]){
            const op=el('option',null,title);op.value=value;productPicker.append(op);
          }
          quantityWrap.hidden=true;quantity.value='1';productWrap.hidden=!list.length;
        };
        refreshCatalogue();refreshRecent();form.append(productWrap,quantityWrap,rw);
      }
      if(!isCounter)form.append(cw);
      form.append(dw);
      if(!isCounter)form.append(kindw,when);
      if(old) form.append(el('p','hint','Currency: '+M.CURRENCIES[startCurrency]+' ('+startCurrency+'). It can’t be changed on a saved order.'));
      else if(!isCounter)form.append(curw);
      form.append(tw);
      let dep,method,payState,payDate;
      if(!old) {
        const [sw,st]=field('Payment status',{tag:'select',value:isCounter?'full':'unpaid',options:[['unpaid','Unpaid'],['part','Part paid'],['full','Paid in full']]});
        payState=st;
        const [vw,v]=field('Amount already paid ('+M.unit(current())+')',{inputMode:'decimal',maxLength:11,placeholder:'0.00'});
        const [mw,m]=field('Payment method',{tag:'select',options:[['','Choose method'],...M.METHODS.map(x=>[x,x])]});
        const [pdw,pd]=field('Payment date',{type:'date',value:day,min:'2000-01-01',max:day});
        dep=v;method=m;payDate=pd;
        const paint=()=>{st.dataset.tone={full:'in',part:'low',unpaid:'stock'}[st.value];vw.hidden=st.value!=='part';mw.hidden=st.value==='unpaid';pdw.hidden=st.value==='unpaid'||isCounter;};
        st.addEventListener('change',paint);paint();
        if(!isCounter)form.append(sw);
        form.append(vw,mw,pdw);
        cur.addEventListener('change',()=>{
          tw.firstChild.textContent='Total ('+M.unit(current())+')';
          vw.firstChild.textContent='Amount already paid ('+M.unit(current())+')';
          total.value='';v.value='';cost.value='';refreshRecent();refreshCatalogue();
        });
      } else if(M.sum(old)>0) form.append(el('p','hint',orderMoney(old,M.sum(old))+' already recorded as paid.'));
      const more=el('details','more-fields'); more.open=Boolean(old?.phone||old?.note);
      more.append(el('summary',null,isCounter?'Add customer details (optional)':'Date, contact details or product cost (optional)'));
      if(isCounter){more.firstChild.textContent='Customer, date, currency or cost (optional)';more.append(cw,ow);if(!old)more.append(curw);}
      else more.append(ow);
      more.append(pw,nw,costw);form.append(more);
      const jump=el('input');jump.type='checkbox';
      if(!old&&!isCounter){const jumpLabel=el('label','reminder-checkbox');jumpLabel.append(jump,el('span',null,'Set a reminder after saving'));form.append(jumpLabel);}
      const fail=error(form);form.append(submit(isCounter?(old?'Save changes':'Save paid sale'):'Save order'));
      form.addEventListener('submit',e=>{
        e.preventDefault();unlockDay();
        const amt=M.amount(total.value), name=customer.value.trim()||(isCounter?'Walk-in customer':''), details=desc.value.trim();
        const deposit=old?0:payState.value==='full'?amt:payState.value==='part'?M.amount(dep.value):0;
        if(!name||!details) {fail(isCounter?'Enter the item sold.':'Enter a customer name and the order details.');return}
        if(amt===null||amt<=0) {fail('Enter a total greater than zero, with no more than two decimal places.');return}
        if((!old||placed.value) && (!M.validDate(placed.value)||placed.value>day)){fail('Choose an order date no later than today.');return}
        if(old?.completedOn&&placed.value&&placed.value>old.completedOn&&!isCounter){fail('Order date can’t be after the handover date.');return;}
        if(!isCounter && !M.validDate(date.value)) {fail('Choose a valid handover date.');return}
        if(!isCounter && kind.value==='pickup' && !M.validTime(time.value)) {fail('Choose the expected pickup time.');return;}
        if(!isCounter && kind.value==='delivery' && time.value && !M.validTime(time.value)) {fail('Choose a valid delivery time or leave it blank.');return;}
        if(!old&&payState.value==='part'&&(deposit===null||deposit<=0||deposit>=amt)){fail('Enter a part payment smaller than the total.');return;}
        if(!old&&deposit>0&&(!M.METHODS.includes(method.value)||(!isCounter&&(!M.validDate(payDate.value)||payDate.value>day)))){fail('Choose how and when the customer paid.');return;}
        if(old&&amt<M.sum(old)) {fail('The total can’t be less than what’s already paid.');return}
        if(old&&isCounter&&placed.value!==old.placedOn){fail('The date on a saved counter sale stays fixed. Correct the payment date separately if needed.');return;}
        const record={...old,id:old?.id||uid(),customer:name,description:details,phone:phone.value.trim(),
          note:note.value.trim(),due:isCounter?placed.value:date.value,status:isCounter?'completed':old?.status||'open',total:amt,currency:current(),paymentPromise:old?.paymentPromise||'',
          fulfillment:isCounter?'delivery':kind.value,pickupTime:!isCounter&&kind.value==='pickup'?time.value:'',deliveryTime:!isCounter&&kind.value==='delivery'?time.value:'',
          payments:old?.payments||(deposit?[{amount:deposit,method:method.value,date:isCounter?placed.value:payDate.value}]:[]),
          ...(isCounter?{counter:true,completedOn:placed.value}:{}),sample:old?.sample??repeatFrom?.sample??false};
        const costValue=M.amount(cost.value);
        if(cost.value.trim()&&costValue===null){fail('Enter a valid product cost or leave it blank.');return;}
        if(cost.value.trim())record.costTotal=costValue;else delete record.costTotal;
        if(!old&&productPicker?.value){
          const picked=products.find(x=>x.id===productPicker.value&&!x.archived&&x.currency===current());
          const q=Number(quantity.value);
          if(!picked||!Number.isSafeInteger(q)||q<1||q>999||!OrderCatalog.cents(picked.cost*q)){fail('Choose a valid quantity from 1 to 999.');return;}
          record.productId=picked.id;record.quantity=q;
          if(picked.trackStock&&!record.sample){
            const level=OrderCatalog.stock(picked,orders);
            if(q>level.available){fail('Only '+Math.max(0,level.available)+' available. Change the quantity or update Stock.');return;}
            record.stockTracked=true;
            if(isCounter)record.stockTaken=true;
          }
        }
        if(placed.value)record.placedOn=placed.value;else delete record.placedOn;
        if(!old&&!productPicker?.value&&products.some(p=>p.trackStock&&!p.archived&&p.currency===current()&&p.name.trim().toLowerCase()===details.toLowerCase())){
          fail('Choose this item under Saved product so its stock updates.');return;
        }
        if(!M.validateOrder(record)) {fail('Check the details and try again.');return}
        if(!save(old?orders.map(x=>x.id===old.id?record:x):[...orders,record],!old&&!record.sample)) {
          fail('Couldn’t save on this phone. Your saved orders weren’t changed.');return;}
        if(!old) {
          if(!record.sample) {
            usage('order_added');
            try { app?.recordOrderCurrency?.(M.currency(record)); } catch(_) { /* counts never interrupt orders */ }
          }
          $('order-search').value=''; filter=isCounter?'delivered':record.due>day?'upcoming':'today'; render();
        }
        if(!old && jump.checked)editReminder(record);else close();
        toast(old?'Order updated':isCounter?'Paid sale recorded':'Order saved');
      });
    });
  }
  function detail(id, parent=null) {
    const o=orders.find(x=>x.id===id);if(!o)return;
    open(o.customer,body=>{
      if(o.sample) body.append(el('p','hint','Sample order · not a real customer'));
      body.append(orderBadges(o,false,true));
      body.append(el('p','detail-copy',o.description+(o.counter?'\nSold at counter · '+M.friendlyDate(o.placedOn):M.isPickup(o)?'\nPickup '+M.friendlyDate(o.due)+' at '+M.formatTime(o.pickupTime):'\nDelivery by '+M.friendlyDate(o.due)+(M.validTime(o.deliveryTime)?' at '+M.formatTime(o.deliveryTime):''))+
        (o.phone?'\nPhone: '+o.phone:'')+(o.note?'\nPrivate note: '+o.note:'')));
      const amounts=el('div','amounts');for(const [name,n] of [['Total',o.total],['Paid',M.sum(o)],['Balance',M.balance(o)]]){
        const color=name==='Paid'?(n>0?'in':'neutral'):name==='Balance'?paymentTone(o):'neutral';
        const p=el('div','tone-'+color);p.append(el('span',null,name),el('strong',null,orderMoney(o,n)));amounts.append(p);}
      body.append(amounts);
      if(o.costTotal!==undefined)body.append(el('p','hint','Product cost: '+orderMoney(o,o.costTotal)+(o.status==='completed'&&!o.cancelledOn?' · Gross profit: '+orderMoney(o,o.total-o.costTotal):'')+(o.quantity>1?' · '+o.quantity+' items':'')));
      if(o.cancelledOn)body.append(el('p','hint','Cancelled '+M.friendlyDate(o.cancelledOn)+' · No balance to collect.'));
      else if(o.status==='completed'&&!o.counter)body.append(btn(o.completedOn?'Handover: '+M.friendlyDate(o.completedOn):'Add actual handover date','link-btn',()=>editCompletion(o)));
      if(M.balance(o)>0) {
        const promise=el('section','promise-detail');
        promise.append(el('h3',null,'Promised payment date'));
        if(o.paymentPromise) {
          const dateText=o.paymentPromise===day?'Due today':o.paymentPromise<day?'Overdue':'Promised';
          promise.append(tone('Payment '+dateText.toLowerCase()+' · '+M.friendlyDate(o.paymentPromise),o.paymentPromise<day?'out':o.paymentPromise===day?'low':'stock'));
        } else promise.append(el('p','hint','No payment date set.'));
        const payActions=el('div','actions');
        payActions.append(btn(o.paymentPromise?'Change payment date':'Set payment date','secondary',()=>editPromise(o)));
        payActions.append(btn('Add payment reminder','secondary',()=>editReminder(o,null,'payment')));
        promise.append(payActions);
        body.append(promise);
      }
      const next=el('div','actions');
      const pay=btn('Record payment','primary',()=>payOrder(o));pay.disabled=M.balance(o)<=0;
      if(!o.cancelledOn)next.append(pay,btn('Edit order','secondary',()=>edit(o)));
      body.append(next);
      const status=el('div','actions');
      if(o.status==='open') status.append(btn(M.isPickup(o)?'Mark ready for pickup':'Mark ready to deliver','secondary',()=>state(o,'ready')));
      if(o.status!=='completed')status.append(btn(M.isPickup(o)?'Mark picked up':'Mark delivered','secondary',()=>state(o,'completed')));
      if(!o.cancelledOn&&!o.counter&&(o.status==='completed'||o.status==='ready'))status.append(btn('Reopen order','secondary',()=>o.stockTaken?open('Reopen this order?',pane=>{
        pane.append(el('p','detail-copy','Only reopen if this handover was marked by mistake or the items are back. Reopening moves the items back to reserved stock.'));
        pane.append(btn('Reopen and reserve stock','primary',()=>state(o,'open')),btn('Go back','secondary',()=>detail(o.id)));
      }):state(o,'open')));
      body.append(status);
      if(!o.cancelledOn&&!o.counter)mountOrderReminders(body,o);
      const action=el('div','actions');
      const rem=btn('Share balance reminder','secondary',()=>share(o,true));rem.disabled=M.balance(o)<=0;
      action.append(btn('Share order summary','secondary',()=>share(o,false)),rem);
      body.append(action,el('p','hint','Sharing opens your phone’s chooser. You pick WhatsApp or another app and decide whether to send.'));
      if (o.payments.length) {
        body.append(el('h3',null,'Payments'));
        const history=el('ul','pay-history');
        for (let i=o.payments.length-1;i>=0;i--) {
          const p=o.payments[i], l=el('li'), info=el('div','payment-info');
          info.append(tone(p.voided?'Voided · not counted':orderMoney(o,p.amount),p.voided?'neutral':'in'),el('span',null,p.method+' · '+M.friendlyDate(p.date)));
          const correct=btn('Correct','secondary',()=>fixPayment(o,i));
          correct.setAttribute('aria-label','Correct payment '+(i+1)+' · '+(p.voided?'voided':orderMoney(o,p.amount)));
          l.append(info,correct);history.append(l);
        }
        body.append(history);
      }
      if(o.paymentCorrections?.length) {
        const audit=el('details','audit');
        audit.append(el('summary',null,'Payment correction history ('+o.paymentCorrections.length+')'));
        const dt=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short'});
        for(const e of [...o.paymentCorrections].reverse()) {
          const item=el('div','audit-item');
          item.append(el('strong',null,'Payment '+(e.paymentIndex+1)+' · '+dt.format(new Date(e.at))),
            el('span',null,'Before: '+paymentText(o,e.before)),el('span',null,'After: '+paymentText(o,e.after)));
          audit.append(item);
        }
        body.append(audit);
      }
      if(o.cancelledOn){
        if((o.refunds||[]).length){
          body.append(el('h3',null,'Refunds'));
          for(const r of o.refunds)body.append(el('p','hint',orderMoney(o,r.amount)+' · '+r.method+' · '+M.friendlyDate(r.date)));
        }
        if(M.sum(o)>M.returned(o))body.append(btn('Record refund','secondary',()=>recordRefund(o)));
      } else if(!o.sample){
        body.append(btn('Cancel order','secondary',()=>cancelOrder(o)));
        if(M.sum(o)>0)body.append(el('p','hint','If the whole order was cancelled and you returned money, cancel the order here, then choose Record refund. Refunds on active orders are not supported in this build.'));
      }
      body.append(btn('Repeat order','link-btn',()=>edit(null,o)),btn('Delete order','link-btn delete',()=>confirmDelete(o)));
    },false,parent);
  }
  function state(o,next) {
    unlockDay();
    const updated={...o,status:next};
    if(next==='completed'){
      updated.completedOn=day;
      if(o.stockTracked&&!o.stockTaken){
        const p=products.find(x=>x.id===o.productId);
        if(!p||OrderCatalog.stock(p,orders).onHand<o.quantity){toast('Not enough physical stock. Count or restock it first.');return;}
        updated.stockTaken=true;
      }
    }else{delete updated.completedOn;delete updated.stockTaken;}
    if(!M.validateOrder(updated)||!save(orders.map(x=>x.id===o.id?updated:x))) {toast('Could not save status');return;}
    if(next==='completed') {
      if(!o.sample && o.status!=='completed') usage('order_delivered');
      $('order-search').value='';
      filter='delivered';
      close();
      render();
      window.scrollTo(0, 0);
      document.querySelector('[data-filter="delivered"]').focus({preventScroll:true});
      toast(M.isPickup(o)?'Order marked picked up':'Order marked delivered');
      return;
    }
    detail(o.id);toast('Status updated');
  }
  function kindLabel(o,k) {
    return k==='prepare'?'Preparation':k==='handover'?(M.isPickup(o)?'Pickup':'Delivery'):
      k==='payment'?'Payment':'Follow-up';
  }
  const whenReminder=at=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short'}).format(new Date(at));
  const timeKey=d=>String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
  function replaceReminders(o, reminders) {
    const updated={...o,reminders};
    return M.validateOrder(updated)&&save(orders.map(x=>x.id===o.id?updated:x));
  }
  function mountOrderReminders(body,o) {
    const box=el('section','metrics order-reminders-list');
    box.append(el('h3',null,'Reminders'));
    const all=(o.reminders||[]).slice().sort((a,b)=>a.at-b.at);
    if(!all.length)box.append(el('p','hint','Set a time for preparation, a handover, a payment, or a follow-up.'));
    for(const r of all){
      const line=el('div','reminder-record reminder-kind-'+r.kind);
      line.append(el('b',null,kindLabel(o,r.kind)+(r.note?' · '+r.note:'')));
      const state=r.done?'Done':!M.activeReminder(o,r)?'Stopped':r.at<=Date.now()?'Due':'Scheduled';
      const timing=el('div','reminder-time-and-state');
      timing.append(el('small',null,whenReminder(r.at)),tone(state,state==='Done'?'in':state==='Due'?'low':state==='Stopped'?'neutral':'reserved'));
      line.append(timing);
      const bar=el('div','actions');
      bar.append(btn('Edit reminder','secondary',()=>editReminder(o,r)));
      if(M.activeReminder(o,r))bar.append(btn('Mark done','secondary',()=>{
        if(replaceReminders(o,o.reminders.map(x=>x.id===r.id?{...x,done:true}:x))){detail(o.id);toast('Reminder marked done');}
        else toast('Could not save reminder');
      }));
      line.append(bar);box.append(line);
    }
    const add=btn('Add reminder','secondary',()=>editReminder(o));add.disabled=all.length>=12||o.sample;
    if(all.length>=12)box.append(el('p','hint','This order has 12 reminders. Remove an old one to add another.'));
    box.append(add);body.append(box);
  }
  function remindersHub(){
    open('Reminders',body=>{
      if(readReminderState()!=='on'){
        const row=el('section','metrics');
        row.append(el('p','hint','Reminders are saved here. Turn on notifications to get alerts on your phone.'));
        row.append(btn('Notification settings','secondary',()=>about(false,true)));body.append(row);
      }
      let rows=orders.flatMap(o=>(o.reminders||[]).filter(r=>M.activeReminder(o,r)).map(r=>({o,r}))).sort((a,b)=>a.r.at-b.r.at);
      if(!rows.length){body.append(el('p','detail-copy','Nothing scheduled. Open any order to add a reminder.'));return;}
      const now=Date.now();
      for(const [heading,group] of [['Due now',rows.filter(x=>x.r.at<=now)],['Coming up',rows.filter(x=>x.r.at>now)]]){
        if(!group.length)continue;
        const block=el('section','metrics reminder-group-'+(heading==='Due now'?'due':'scheduled'));block.append(el('h3',null,heading));
        for(const {o,r} of group){
          const entry=el('div','reminder-record reminder-kind-'+r.kind);
          const openOrder=btn(o.customer+' · '+kindLabel(o,r.kind),'reminder-open',()=>detail(o.id));
          entry.append(openOrder,el('small',null,whenReminder(r.at)+(r.note?' · '+r.note:'')));block.append(entry);
        }
        body.append(block);
      }
    });
  }
  function editReminder(o,r=null,preset=null){
    if(o.sample||o.cancelledOn)return;
    open(r?'Edit reminder':'Add reminder',body=>{
      body.append(el('p','detail-copy',o.customer+' · '+o.description));
      const form=el('form');form.noValidate=true;
      const initial=r?.kind||preset||(o.status==='completed'?(M.balance(o)>0?'payment':'followup'):'handover');
      const nextHour=new Date();nextHour.setMinutes(0,0,0);nextHour.setHours(nextHour.getHours()+1);
      const preferred=r?new Date(r.at):nextHour;
      const [kw,kind]=field('Remind me about',{tag:'select',options:M.REMINDER_KINDS.map(k=>[k,kindLabel(o,k)]),value:initial});
      const [dw,date]=field('Reminder date',{type:'date',value:!r&&preset==='payment'&&o.paymentPromise>=M.dateKey(preferred)?o.paymentPromise:M.dateKey(preferred),min:'2000-01-01',max:'2099-12-31'});
      const [tw,time]=field('Reminder time',{type:'time',value:timeKey(preferred)});
      const [nw,note]=field('Private reminder note (optional)',{value:r?.note||'',maxLength:100,placeholder:'Example: buy icing or follow up on deposit'});
      const noteBox=el('details','more-fields reminder-note');noteBox.open=Boolean(r?.note);
      noteBox.append(el('summary',null,'Add a private note (optional)'),nw);
      const dayPicks=el('div','reminder-picks');
      dayPicks.setAttribute('role','group');dayPicks.setAttribute('aria-label','Quick dates');
      const timePicks=el('div','reminder-picks');
      timePicks.setAttribute('role','group');timePicks.setAttribute('aria-label','Quick times');
      const summary=el('p','reminder-selection');summary.setAttribute('aria-live','polite');
      const shortDate=key=>M.friendlyDate(key);
      const dateAfter=days=>{
        const d=new Date();d.setDate(d.getDate()+days);return M.dateKey(d);
      };
      const choice=(label,onClick)=>{
        const c=btn(label,'reminder-choice',onClick);c.setAttribute('aria-pressed','false');return c;
      };
      const todayButton=choice('Today',()=>setPick(dateAfter(0)));
      const tomorrowButton=choice('Tomorrow',()=>setPick(dateAfter(1)));
      const linkedButton=choice('',()=>{const link=linkedDay();if(link)setPick(link.key);});
      dayPicks.append(todayButton,tomorrowButton,linkedButton);
      const hours=[['6 am','06:00'],['9 am','09:00'],['12 noon','12:00'],['6 pm','18:00']];
      const timeButtons=hours.map(([label,value])=>{
        const c=choice(label,()=>setPick(null,value));timePicks.append(c);return [c,value];
      });
      const advanceButton=choice('',()=>{
        const candidate=advance();
        if(candidate && candidate.getTime()>Date.now()+1500)setPick(M.dateKey(candidate),timeKey(candidate));
      });
      timePicks.append(advanceButton);
      const handover=M.isPickup(o)?'pickup':'delivery';
      function linkedDay(){
        const related = kind.value==='payment'
          ? {label:'Promised payment day',key:o.paymentPromise}
          : ['prepare','handover'].includes(kind.value)
            ? {label:M.isPickup(o)?'Pickup day':'Delivery day',key:o.due}
            : null;
        return related && M.validDate(related.key) && related.key>=dateAfter(0)?related:null;
      }
      function advance(){
        if(!['prepare','handover'].includes(kind.value)||o.status==='completed')return null;
        const at=M.reminderTime(o.due,M.isPickup(o)?o.pickupTime:o.deliveryTime);
        return at===null?null:new Date(at-60*60*1000);
      }
      function setPick(dayValue,timeValue){
        if(dayValue)date.value=dayValue;
        if(timeValue)time.value=timeValue;
        updatePicks();
      }
      function updatePicks(){
        for(const [button,key] of [[todayButton,dateAfter(0)],[tomorrowButton,dateAfter(1)]]){
          button.setAttribute('aria-pressed',String(date.value===key));
        }
        const related=linkedDay();
        linkedButton.hidden=!related;
        if(related){
          linkedButton.textContent=related.label;
          linkedButton.title=shortDate(related.key);
          linkedButton.setAttribute('aria-pressed',String(date.value===related.key));
        }
        const candidate=advance();
        advanceButton.hidden=!candidate||candidate.getTime()<=Date.now()+1500;
        if(!advanceButton.hidden){
          advanceButton.textContent='1 hour before '+handover;
          advanceButton.setAttribute('aria-pressed',String(date.value===M.dateKey(candidate)&&time.value===timeKey(candidate)));
        }
        for(const [button,value] of timeButtons){
          const stamp=M.reminderTime(date.value,value);
          button.disabled=stamp!==null&&stamp<=Date.now()+1500;
          button.setAttribute('aria-pressed',String(time.value===value));
        }
        const at=M.reminderTime(date.value,time.value);
        const text=at===null?'Choose a date and time.':at<=Date.now()+1500
          ? 'That time has passed. Pick a later time.'
          : 'Remind me '+ new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).format(new Date(at))+'.';
        if(summary.textContent!==text)summary.textContent=text;
      }
      const override=el('p','hint','A custom pickup or delivery reminder replaces the standard alert for this order. Its time does not move when you edit the order.');
      const update=()=>{override.hidden=kind.value!=='handover';kind.dataset.tone={prepare:'reserved',handover:'complete',payment:'stock',followup:'neutral'}[kind.value];updatePicks();};
      kind.addEventListener('change',update);date.addEventListener('input',update);time.addEventListener('input',update);
      date.addEventListener('change',update);time.addEventListener('change',update);
      form.append(kw,el('p','reminder-pick-label','Pick a day'),dayPicks,dw,
        el('p','reminder-pick-label','Pick a time'),timePicks,tw,summary);
      if(readReminderState()!=='on')form.append(el('p','hint','Turn on notifications in About → Order reminders to get phone alerts.'));
      update();
      const fail=error(form);form.append(submit('Save reminder'),noteBox,override);
      if(r){
        form.append(btn('Remove reminder','secondary',()=>{
          if(replaceReminders(o,o.reminders.filter(x=>x.id!==r.id))){detail(o.id);toast('Reminder removed');}
          else fail('Could not remove this reminder.');
        }));
      }
      form.append(btn('Back to order','link-btn',()=>detail(o.id)));body.append(form);
      form.addEventListener('submit',e=>{
        e.preventDefault();
        const at=M.reminderTime(date.value,time.value);
        if(at===null||at<=Date.now()+1500){fail('Choose a future date and time.');return;}
        if(kind.value==='payment'&&M.balance(o)<=0){fail('This order is fully paid. Try a follow-up reminder instead.');return;}
        if(['prepare','handover'].includes(kind.value)&&o.status==='completed'){fail('This order is already handed over. Try a follow-up reminder instead.');return;}
        if(!r&&(o.reminders||[]).length>=12){fail('Remove an old reminder before adding another.');return;}
        const reminder={id:r?.id||uid(),kind:kind.value,at,note:note.value.trim(),done:false};
        const rows=r?o.reminders.map(x=>x.id===r.id?reminder:x):[...(o.reminders||[]),reminder];
        if(replaceReminders(o,rows)){detail(o.id);toast('Reminder saved');}
        else fail('Could not save this reminder.');
      });
    });
  }
  function updateRecord(o,updated){
    return M.validateOrder(updated)&&save(orders.map(x=>x.id===o.id?updated:x));
  }
  function editCompletion(o){
    open('Actual handover date',body=>{
      const f=el('form');f.noValidate=true;
      const [w,d]=field('Actual handover date',{type:'date',value:o.completedOn||'',min:o.placedOn||'2000-01-01',max:day});
      f.append(w);const fail=error(f);f.append(submit('Save handover date'));body.append(f);
      f.addEventListener('submit',e=>{e.preventDefault();unlockDay();
        if(!M.validDate(d.value)||d.value>day||(o.placedOn&&d.value<o.placedOn)){fail('Choose a date between the order date and today.');return;}
        if(updateRecord(o,{...o,completedOn:d.value})){detail(o.id);toast('Handover date saved');}else fail('Couldn’t save the handover date.');
      });
    });
  }
  function cancelOrder(o){
    open('Cancel this order?',body=>{
      body.append(el('p','detail-copy','This stops order and payment reminders. It keeps the order and any money already recorded. Record a refund separately if you returned money.'));
      body.append(btn('Keep order','secondary',()=>detail(o.id)),btn('Confirm cancellation','primary',()=>{
        unlockDay();
        const updated={...o,status:'completed',cancelledOn:day,paymentPromise:'',reminders:(o.reminders||[]).map(x=>({...x,done:true}))};
        if(updateRecord(o,updated)){detail(o.id);toast('Order cancelled');}else toast('Couldn’t cancel this order.');
      }));
    });
  }
  function chooseRefundOrder(currency,onDay,back){
    open('Choose an order to refund',body=>{
      body.append(el('p','detail-copy','Choose a cancelled order with a payment already recorded. Only log a refund after you’ve returned the money yourself.'));
      const find=el('input');find.type='search';find.placeholder='Search customer or item';find.setAttribute('aria-label','Search refundable orders');find.maxLength=100;
      const matches=el('div','refund-orders');
      const rows=orders.filter(o=>!o.sample&&o.cancelledOn&&M.sum(o)>M.returned(o)&&M.currency(o)===currency)
        .sort((a,b)=>b.cancelledOn.localeCompare(a.cancelledOn));
      body.append(btn('Go back','link-btn',()=>back()),find,matches);
      const draw=()=>{
        matches.replaceChildren();
        const q=find.value.trim().toLowerCase(),found=rows.filter(o=>(o.customer+' '+o.description).toLowerCase().includes(q));
        if(!found.length){
          empty(matches,q?'No matching orders':'No refundable orders',
            q?'Try a different customer or item.':'Refunds can be recorded on cancelled orders with a payment, in '+currency+'. To qualify, open the order and cancel it only if the sale really was cancelled.');
          return;
        }
        for(const o of found){
          const option=btn('','shop-record',()=>recordRefund(o,onDay,back,()=>chooseRefundOrder(currency,onDay,back)));
          option.append(el('strong',null,o.customer+' · '+o.description),
            el('span',null,orderMoney(o,M.sum(o)-M.returned(o))+' can still be refunded · Cancelled '+M.friendlyDate(o.cancelledOn)));
          matches.append(option);
        }
      };
      find.addEventListener('input',draw);draw();
    },false,()=>back());
  }
  function recordRefund(o,onDay=day,after=null,back=null){
    unlockDay();
    const fresh=orders.find(x=>x.id===o.id);
    if(!fresh||!fresh.cancelledOn||M.sum(fresh)<=M.returned(fresh)){toast('There’s no remaining payment to refund.');return;}
    o=fresh;
    open('Record refund',body=>{
      body.append(el('p','detail-copy',o.customer+' · '+o.description));
      if(back)body.append(btn('Back to refundable orders','link-btn',back));
      const f=el('form');f.noValidate=true;
      const remaining=M.sum(o)-M.returned(o);
      f.append(el('p','hint','Record money you already returned. The app doesn’t transfer money. Amount still available to refund: '+orderMoney(o,remaining)+'.'));
      const [aw,a]=field('Refund amount ('+M.unit(M.currency(o))+')',{inputMode:'decimal',maxLength:11});
      const [mw,m]=field('Refund method',{tag:'select',options:[['','Choose method'],...M.METHODS.map(x=>[x,x])]});
      const [dw,d]=field('Refund date',{type:'date',value:M.validDate(onDay)&&onDay>=o.cancelledOn&&onDay<=day?onDay:day,min:o.cancelledOn,max:day});
      f.append(aw,mw,dw);const fail=error(f);f.append(submit('Save refund'));body.append(f);
      f.addEventListener('submit',e=>{e.preventDefault();unlockDay();
        const n=M.amount(a.value);
        if(n===null||n<=0||n>remaining){fail('Refund amount must be between zero and '+orderMoney(o,remaining)+'.');return;}
        if(!M.METHODS.includes(m.value)||!M.validDate(d.value)||d.value<o.cancelledOn||d.value>day){fail('Choose the method and a date between cancellation and today.');return;}
        if(updateRecord(o,{...o,refunds:[...(o.refunds||[]),{amount:n,method:m.value,date:d.value}]})){if(after)after(d.value,M.currency(o));else detail(o.id);toast('Refund recorded');}
        else fail('Couldn’t save the refund.');
      });
    },false,back||(()=>detail(o.id)));
  }
  function tone(text,key){return el('span','shop-tone tone-'+key,text);}
  function stockBadges(data){
    const tags=el('div','stock-tags');
    tags.append(tone(data.onHand+' on hand','neutral'),tone(data.reserved+' reserved','reserved'),
      tone(Math.max(0,data.available)+' available',data.available>0?'in':'out'));
    return tags;
  }
  function showStock(){
    open('Stock',body=>{
      body.append(el('p','hint','On hand is what you physically have. Reserved items are for open orders. Available is what you can still sell.'));
      body.append(btn('Back to My Shop','link-btn',returnToShop),btn('Manage products','link-btn',()=>showProducts()));
      const list=products.filter(p=>p.trackStock&&!p.archived).map(p=>({p,data:OrderCatalog.stock(p,orders)}))
        .sort((a,b)=>a.data.available-b.data.available||a.p.name.localeCompare(b.p.name));
      if(!list.length){empty(body,'No stock tracked yet','Open a product and turn on Track stock. Leave it off for products you only make to order.');return;}
      for(const {p,data} of list){
        const card=btn('','shop-record stock-record',()=>stockDetail(p.id));
        card.append(el('strong',null,p.name),stockBadges(data));
        if(data.available<0)card.append(tone(Math.abs(data.available)+' short for existing orders','out'));
        else if(data.available===0)card.append(tone('No stock available','out'));
        else if(data.available<=p.lowAt)card.append(tone('Low stock','low'));
        body.append(card);
      }
    });
  }
  function stockDetail(id) {
    const item=products.find(p=>p.id===id);if(!item)return;
    const data=OrderCatalog.stock(item,orders);
    open('Stock: '+item.name,body=>{
      body.append(btn('Back to Stock','link-btn',showStock),stockBadges(data));
      if(data.available<0)body.append(tone(Math.abs(data.available)+' short for existing orders','out'));
      body.append(btn('Adjust stock','primary',()=>stockAdjust(id)));
      const held=orders.filter(o=>o.stockTracked&&o.productId===id&&o.status!=='completed'&&!o.cancelledOn);
      if(held.length){
        body.append(el('h3',null,'Reserved for orders'));
        for(const o of held){
          const link=btn('','shop-record',()=>detail(o.id));
          link.append(el('strong',null,o.customer),el('span',null,o.quantity+' reserved · Due '+M.friendlyDate(o.due)));body.append(link);
        }
      }
      body.append(el('h3',null,'Recent manual changes'));
      if(!item.stockMoves?.length)body.append(el('p','hint','No manual adjustments yet.'));
      for(const m of [...(item.stockMoves||[])].reverse().slice(0,12)){
        const row=el('div','profit-line');
        row.append(el('span',null,OrderCatalog.stockTypes[m.type]+' · '+M.friendlyDate(m.day)),tone((m.delta>0?'+':'')+m.delta,m.delta<0?'out':'in'));body.append(row);
      }
      body.append(el('p','hint','Sales come out of stock automatically once handed over. Cancel before handover to release a reservation. Add a return only when the item is physically back.'));
    },false,showStock);
  }
  function stockAdjust(id){
    const item=products.find(p=>p.id===id);if(!item)return;
    open('Adjust stock',body=>{
      body.append(el('p','detail-copy',item.name));
      const form=el('form');form.noValidate=true;
      const [tw,type]=field('Stock change',{tag:'select',options:[
        ['restock','Add new stock'],['return','Return an item to stock'],['remove','Remove lost or damaged stock'],['count','Set actual counted quantity']]});
      const [qw,qty]=field('Quantity',{type:'number',inputMode:'numeric',min:0,max:OrderCatalog.MAX_STOCK,step:1});
      function paint(){qw.firstChild.textContent=type.value==='count'?'Physical count':'Quantity';}
      type.addEventListener('change',paint);paint();
      form.append(tw,qw);const fail=error(form);form.append(submit('Save stock change'));body.append(form);
      form.addEventListener('submit',e=>{
        e.preventDefault();unlockDay();
        const n=Number(qty.value);
        if(!qty.value.trim()||!Number.isSafeInteger(n)||n<(type.value==='count'?0:1)||n>OrderCatalog.MAX_STOCK){fail('Enter a valid whole number.');return;}
        const current=OrderCatalog.stock(item,orders);
        const delta=type.value==='count'?n-current.onHand:type.value==='remove'?-n:n;
        if(delta===0){stockDetail(id);return;}
        if(current.onHand+delta<0||current.onHand+delta>OrderCatalog.MAX_STOCK||Math.abs(delta)>OrderCatalog.MAX_STOCK){fail('This change is outside the supported stock range.');return;}
        const updated={...item,stockMoves:[...item.stockMoves,{id:uid(),day,delta,type:type.value}]};
        if(save(orders,false,products.map(p=>p.id===id?updated:p))){stockDetail(id);toast('Stock updated');}
        else fail('Couldn’t save the stock change. Check the available storage.');
      });
    },false,()=>stockDetail(id));
  }
  function showProducts(includeArchived=false){
    open('Products',body=>{
      body.append(el('p','hint','Save your usual prices here. Choose a product in Quick sale or Add order to fill in its prices.'));
      body.append(btn('Back to My Shop','link-btn',returnToShop));
      const actions=el('div','actions');
      actions.append(btn('Add product','primary',()=>editProduct()),btn('Stock','secondary',showStock),btn(includeArchived?'Hide archived':'Show archived','secondary',()=>showProducts(!includeArchived)));body.append(actions);
      const items=products.filter(x=>includeArchived||!x.archived).sort((a,b)=>a.name.localeCompare(b.name));
      if(!items.length){empty(body,'No products here yet','Add a product and enter what it costs you and what customers pay.');return;}
      for(const item of items){
        const card=btn('','shop-record',()=>editProduct(item));
        card.append(el('strong',null,item.name+(item.archived?' · Archived':'')),
          el('span',null,'Cost '+M.money(item.cost,item.currency)+' · Sell '+M.money(item.price,item.currency)),
          el('span',null,'Gross profit per item: '+M.money(item.price-item.cost,item.currency)));
        if(item.trackStock&&!item.archived)card.append(stockBadges(OrderCatalog.stock(item,orders)));
        body.append(card);
      }
    });
  }
  function editProduct(old=null){
    open(old?'Edit product':'Add product',body=>{
      const f=el('form');f.noValidate=true;
      const [nw,n]=field('Product name',{value:old?.name||'',maxLength:80});
      const [cw,c]=field('Currency',{tag:'select',value:old?.currency||getDefaultCurrency(),options:currencyOptions});
      const [bw,b]=field('Cost price per item',{inputMode:'decimal',value:old?M.decimal(old.cost):'',placeholder:'0.00',maxLength:11});
      const [sw,s]=field('Selling price per item',{inputMode:'decimal',value:old?M.decimal(old.price):'',placeholder:'0.00',maxLength:11});
      const info=el('p','hint');
      const preview=()=>{
        const cost=M.amount(b.value),price=M.amount(s.value);
        info.textContent=b.value.trim()&&s.value.trim()&&cost!==null&&price!==null
          ?'Gross profit per item: '+M.money(price-cost,c.value)+'. Other business expenses aren’t included.'
          :'Enter what one item costs you and what you sell it for. Use 0 only if it really costs nothing.';
      };
      for(const x of [b,s,c])x.addEventListener('input',preview);preview();
      const trackBox=el('label','stock-toggle','Track stock for this product');
      const track=el('input');track.type='checkbox';track.checked=old?.trackStock===true;trackBox.prepend(track);
      const [iw,initial]=field('Starting quantity',{type:'number',inputMode:'numeric',min:0,max:OrderCatalog.MAX_STOCK,step:1,value:'0'});
      const [lw,low]=field('Show low stock at this quantity',{type:'number',inputMode:'numeric',min:0,max:OrderCatalog.MAX_STOCK,step:1,value:String(old?.lowAt??3)});
      const showStockFields=()=>{iw.hidden=!track.checked||old?.stockMoves!==undefined;lw.hidden=!track.checked;};
      track.addEventListener('change',showStockFields);showStockFields();
      f.append(nw,cw,bw,sw,info,trackBox,iw,lw);const fail=error(f);f.append(submit('Save product'));body.append(f);
      if(old?.trackStock)body.append(btn('View stock and reservations','secondary',()=>stockDetail(old.id)));
      if(old)body.append(btn(old.archived?'Restore product':'Archive product','secondary',()=>{
        if(!old.archived&&OrderCatalog.stock(old,orders).reserved>0){toast('Complete or cancel this product’s open orders first.');return;}
        if(save(orders,false,products.map(x=>x.id===old.id?{...x,archived:!x.archived}:x))){
          showProducts();toast(old.archived?'Product restored':'Product archived');
        }else toast('Could not change product.');
      }));
      body.append(btn('Back to Products','link-btn',()=>showProducts()));
      f.addEventListener('submit',e=>{
        e.preventDefault();
        unlockDay();
        const product={...old,id:old?.id||uid(),name:n.value.trim(),currency:c.value,cost:M.amount(b.value),price:M.amount(s.value),archived:old?.archived||false};
        if(old?.trackStock&&!track.checked&&OrderCatalog.stock(old,orders).reserved>0){fail('Complete or cancel the reserved orders before turning off tracking.');return;}
        if(track.checked){
          const min=Number(low.value), amount=Number(initial.value);
          if(!low.value.trim()||!Number.isSafeInteger(min)||min<0||min>OrderCatalog.MAX_STOCK||
            (old?.stockMoves===undefined&&(!initial.value.trim()||!Number.isSafeInteger(amount)||amount<0||amount>OrderCatalog.MAX_STOCK))){
            fail('Enter whole numbers for the starting stock and low stock level.');return;
          }
          product.trackStock=true;product.lowAt=min;product.stockMoves=old?.stockMoves??[{id:uid(),day,delta:amount,type:'opening'}];
        }else if(old?.stockMoves!==undefined)product.trackStock=false;
        if(!b.value.trim()||!s.value.trim()||!OrderCatalog.valid(product)){fail('Enter a name, cost price and a selling price above zero.');return;}
        if(products.some(x=>x.id!==product.id&&!x.archived&&x.currency===product.currency&&x.name.toLowerCase()===product.name.toLowerCase())){fail('There is already an active product with that name and currency.');return;}
        if(!old&&products.length>=OrderCatalog.LIMIT){fail('This phone has reached the product limit.');return;}
        if(save(orders,false,old?products.map(x=>x.id===old.id?product:x):[...products,product])){showProducts();toast('Product saved');}
        else fail('Couldn’t save the product. Your records weren’t changed.');
      });
    },false,()=>showProducts(Boolean(old?.archived)));
  }
  function shopCurrencies(){
    const codes=[...new Set([getDefaultCurrency(),...orders.filter(o=>!o.sample).map(M.currency),...expenses.map(e=>e.currency)])].sort();
    return codes.map(x=>[x,x]);
  }
  function showExpenses(showVoided=false){
    open('Expenses',body=>{
      body.append(el('p','hint','Record money already paid out. Use Stock purchase for goods you’ll sell, and operating expenses for running the shop.'));
      body.append(btn('Back to My Shop','link-btn',returnToShop));
      const actions=el('div','actions');
      actions.append(btn('Add expense','primary',()=>editExpense()),btn('Daily close','secondary',()=>dailyClose(day,getDefaultCurrency(),()=>showExpenses(showVoided))),btn(showVoided?'Hide voided':'Show voided','secondary',()=>showExpenses(!showVoided)));
      body.append(actions);
      const list=expenses.filter(x=>showVoided||!x.voidedOn).slice().reverse().sort((a,b)=>b.day.localeCompare(a.day));
      if(!list.length){empty(body,'No expenses here yet','Start with a payment you made for the shop.');return;}
      for(const x of list){
        const card=btn('','shop-record expense-record',()=>expenseDetail(x));
        card.append(el('strong',null,ExpenseLedger.types[x.type]+' · '+M.money(x.amount,x.currency)),
          el('span',null,M.friendlyDate(x.day)+' · '+x.method+(x.note?' · '+x.note:'')),
          tone(x.voidedOn?'Voided':x.type==='stock'?'Stock purchase':'Operating expense',x.voidedOn?'neutral':x.type==='stock'?'stock':'out'));
        body.append(card);
      }
    });
  }
  function editExpense(preferred=getDefaultCurrency(),onDay=day,back=()=>showExpenses()){
    unlockDay();
    open('Add expense',body=>{
      const f=el('form');f.noValidate=true;
      const [kw,k]=field('Expense type',{tag:'select',options:[['','Choose a category'],...Object.entries(ExpenseLedger.types)]});
      const [cw,c]=field('Currency',{tag:'select',value:preferred,options:currencyOptions});
      const [aw,a]=field('Amount paid',{inputMode:'decimal',maxLength:11,placeholder:'0.00'});
      const [dw,d]=field('Date paid',{type:'date',value:onDay,min:'2000-01-01',max:day});
      const [mw,m]=field('Paid with',{tag:'select',options:[['','Choose method'],...M.METHODS.map(x=>[x,x])]});
      const [nw,n]=field('Note (optional)',{value:'',maxLength:140,placeholder:'E.g. delivery charge'});
      const help=el('p','hint','This only records what was paid. It doesn’t move money.');
      const repaint=()=>{
        help.textContent=k.value==='stock'?'Stock purchases appear as money out at Daily close, not as operating expenses. Adjust product quantities separately under Stock.':'This only records what was paid. It doesn’t move money.';
      };
      k.addEventListener('change',repaint);f.append(kw,help,row(aw,cw),dw,mw,nw);
      const fail=error(f);f.append(submit('Save expense'));body.append(f);
      f.addEventListener('submit',e=>{
        e.preventDefault();unlockDay();
        const record={id:uid(),type:k.value,currency:c.value,amount:M.amount(a.value),method:m.value,day:d.value,note:n.value.trim()};
        if(!ExpenseLedger.validExpense(record)||record.day>day){fail('Choose a category, amount, payment method, and a date no later than today.');return;}
        if(expenses.length>=ExpenseLedger.LIMIT){fail('This phone has reached the expense limit.');return;}
        if(save(orders,false,products,[...expenses,record])){back();toast('Expense recorded');}
        else fail('Couldn’t save this expense.');
      });
    },false,back);
  }
  function expenseDetail(x){
    open(ExpenseLedger.types[x.type],body=>{
      body.append(tone(x.voidedOn?'Voided':x.type==='stock'?'Stock purchase':'Operating expense',x.voidedOn?'neutral':x.type==='stock'?'stock':'out'),
        el('p','detail-copy',M.money(x.amount,x.currency)+' · '+x.method+'\nPaid '+M.friendlyDate(x.day)+(x.note?'\n'+x.note:'')));
      if(x.voidedOn)body.append(el('p','hint','Voided '+M.friendlyDate(x.voidedOn)+'. This amount is not counted.'));
      else body.append(btn('Void this entry','secondary',()=>open('Void this expense?',pane=>{
        pane.append(el('p','detail-copy','Only void an incorrect entry. It’ll stay in your history but won’t count in reports.'));
        pane.append(btn('Confirm void','primary',()=>{
          unlockDay();
          if(save(orders,false,products,expenses.map(y=>y.id===x.id?{...y,voidedOn:day}:y))){showExpenses();toast('Expense voided');}
          else toast('Couldn’t void that expense.');
        }),btn('Keep entry','secondary',()=>expenseDetail(x)));
      })));
      body.append(btn('Back to Expenses','link-btn',()=>showExpenses()));
    },false,()=>showExpenses());
  }
  function dailyClose(onDay=day,currency=getDefaultCurrency(),parent=null){
    unlockDay();
    open('Daily close',body=>{
      body.append(el('p','hint','Check what came in and went out on the date you choose. This is recorded money movement, not your cash drawer or bank balance.'));
      body.append(btn('Back to My Shop','link-btn',returnToShop));
      const [dw,d]=field('Close date',{type:'date',value:M.validDate(onDay)&&onDay<=day?onDay:day,min:'2000-01-01',max:day});
      const [cw,c]=field('Close currency',{tag:'select',value:currency,options:shopCurrencies()});
      const pane=el('div','daily-close');body.append(row(dw,cw),pane);
      function redraw(){
        pane.replaceChildren();
        if(!M.validDate(d.value)||d.value>day){pane.append(el('p','hint','Choose a date no later than today.'));return;}
        const money=n=>M.money(n,c.value);
        const {rows,sums}=ExpenseLedger.closeDay(orders,expenses,c.value,d.value);
        const totals=el('div','close-totals');
        for(const [text,value,key] of [
          ['Money received',sums.received,'in'],['Refunds recorded',sums.refunds,'refund'],
          ['Operating expenses',sums.operating,'out'],['Stock bought',sums.stock,'stock'],
          ['Net movement',sums.net,sums.net<0?'out':'neutral']
        ]){
          const item=el('div','close-card tone-'+key);item.append(el('span',null,text),el('strong',null,money(value)));totals.append(item);
        }
        const refund=btn('Record a refund','secondary refund-entry',()=>{
          const selectedDate=d.value, selectedCurrency=c.value;
          chooseRefundOrder(selectedCurrency,selectedDate,(date=selectedDate,code=selectedCurrency)=>dailyClose(date,code,parent));
        });
        pane.append(totals,refund,el('p','hint','Log money you already returned for a cancelled order. No money is sent by Order Book.'),el('h3',null,'By payment method'));
        for(const r of rows){
          const item=el('section','metrics close-method');
          item.append(el('h3',null,r.method));
          for(const [label,value,key] of [['Money in',r.received,'in'],['Money out',r.refunds+r.operating+r.stock,'out'],['Net movement',r.net,r.net<0?'out':'neutral']]){
            const line=el('div','profit-line');line.append(el('span',null,label),tone(money(value),key));item.append(line);
          }
          pane.append(item);
        }
        pane.append(btn('Add an expense for this date','secondary',()=>editExpense(c.value,d.value,()=>dailyClose(d.value,c.value,parent))));
      }
      d.addEventListener('input',redraw);c.addEventListener('change',redraw);redraw();
    },false,parent);
  }
  function directionPlot(data){
    const W=360,H=114,P=11,values=data.map(x=>x.value);
    const high=Math.max(0,...values),low=Math.min(0,...values),span=Math.max(1,high-low);
    if(!values.some(n=>n!==0))return el('p','hint','No nonzero values in this period.');
    const y=n=>P+(high-n)*(H-2*P-14)/span;
    const zero=y(0),step=(W-2*P)/data.length;
    const ns='http://www.w3.org/2000/svg',shape=(name,attrs)=>{
      const out=document.createElementNS(ns,name);for(const [k,v] of Object.entries(attrs))out.setAttribute(k,v);return out;
    };
    const svg=shape('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':'Current-period bars. Exact figures are listed below.'});
    svg.classList.add('direction-plot');
    svg.append(shape('line',{x1:P,x2:W-P,y1:zero,y2:zero,class:'chart-axis'}));
    for(const [i,d] of data.entries()){
      const x=P+i*step, barW=Math.min(24,step*.63);
      if(d.value)svg.append(shape('rect',{x:x+(step-barW)/2,y:Math.min(zero,y(d.value)),width:barW,height:Math.max(1,Math.abs(zero-y(d.value))),rx:2,class:d.value<0?'bar-down':'bar-up'}));
      const label=shape('text',{x:x+step/2,y:H-3,'text-anchor':'middle',class:'chart-label'});
      label.textContent=d.label;svg.append(label);
    }
    return svg;
  }
  function shopShortcut(label,key,action){
    const paths={
      products:'<path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
      stock:'<path d="M4 5h16M6 5v14h12V5M9 9h6M9 13h6"/>',
      expenses:'<path d="M6 3v18l3-2 3 2 3-2 3 2V3l-3 2-3-2-3 2-3-2zM9 10h6M9 14h4"/>',
      close:'<path d="M4 19h16M7 15v-4m5 4V6m5 9V9"/>'
    };
    const button=btn('','shop-shortcut',action);button.dataset.shopFocus='tool-'+key;
    const icon=el('span','shop-shortcut-icon shortcut-'+key);
    icon.innerHTML='<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+paths[key]+'</svg>';
    button.append(icon,el('span',null,label));return button;
  }
  function jumpToShop(selector){
    const panel=$('overlay').querySelector('.dialog'), query=panel.querySelector(selector);
    if(!query)return;
    const top=panel.scrollTop+query.getBoundingClientRect().top-panel.getBoundingClientRect().top-panel.querySelector('header').offsetHeight-10;
    panel.scrollTo({top,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  }
  function myShop(unit='week',preferred=getDefaultCurrency(),direction='cash',restoreTop=0,restoreFocus='') {
    unlockDay();
    const available=[...new Set([...orders.filter(o=>!o.sample).map(M.currency),...expenses.map(e=>e.currency)])].sort();
    const codes=available.length?available:[getDefaultCurrency()];
    let code=codes.includes(preferred)?preferred:codes[0];
    let period=unit;
    shopReturn=()=>myShop(period,code,direction,shopScroll,shopFocus);
    open('My Shop',body=>{
      const tools=el('nav','shop-shortcuts');tools.setAttribute('aria-label','Shop tools');
      tools.append(shopShortcut('Products','products',()=>showProducts()),shopShortcut('Stock','stock',showStock),
        shopShortcut('Expenses','expenses',()=>showExpenses()),shopShortcut('Daily close','close',()=>dailyClose()));
      const [pw,picker]=field('Report period',{tag:'select',value:period,options:[['week','This week'],['month','This month'],['year','This year']]});
      const [cw,cur]=field('Report currency',{tag:'select',value:code,options:codes.map(x=>[x,x])});
      const view=el('div','shop-report'),controls=row(pw,cw);
      controls.classList.add('shop-controls');body.append(controls,view);
      function redraw(){
        view.replaceChildren();
        period=picker.value;code=cur.value;
        const {start,end,previous,previousEnd,comparisonEnd}=ShopModel.newRange(day,period);
        const label=(a,b)=>M.friendlyDate(a)+' to '+M.friendlyDate(b);
        const money=v=>M.money(v,code);
        const get=(kind,a=start,b=end)=>ShopModel.listFor(orders,code,a,b,day,kind);
        const total=list=>list.reduce((n,x)=>n+x.value,0);
        const shopOrders=orders.filter(o=>!o.sample&&M.currency(o)===code);
        const dates=el('p','shop-date-line',label(start,end)+' · '+code);view.append(dates);
        const outflows=ExpenseLedger.inPeriod(expenses,code,start,end);
        if(!shopOrders.length&&!outflows.length){view.append(tools);empty(view,'Your shop starts here','Add an order, quick sale or expense to see your numbers.');return;}
        const cash=total(get('cash')), refunds=total(get('refunds'));
        const cards=el('section','shop-ledger');cards.setAttribute('aria-label','Order and cash breakdown');cards.append(el('h3',null,'Order and cash breakdown'));
        let hero;
        const rowsFor=(kind)=>kind==='cash'?get('cash'):get(kind);
        const parts=[
          ['Money received','cash',true],['New order value','booked',true],['Orders placed','placed',false],
          ['Orders handed over','handed',false],['Refunds recorded','refunds',true],['Cancellations','cancelled',false],
          ['Still owed now','owed',true],['Open orders now','next',false]
        ];
        for(const [name,key,amount] of parts){
          const records=rowsFor(key);
          const n=total(records);
          const cardTone={cash:'in',booked:'reserved',placed:'reserved',handed:'complete',refunds:'low',cancelled:'neutral',owed:'stock',next:'reserved'}[key];
          const showMetric=()=>open(name,pane=>{
            pane.append(btn('Back to My Shop','link-btn',returnToShop));
            pane.append(el('p','hint',['owed','next'].includes(key)?'Current records · '+code:label(start,end)+' · '+code));
            if(key==='refunds')pane.append(btn('Record a refund','secondary refund-entry',()=>chooseRefundOrder(code,day,()=>myShop(period,code,direction))));
            if(!records.length){empty(pane,'Nothing recorded here','No matching records for this view.');return;}
            for(const r of records){
              const line=btn('','shop-record',()=>detail(r.id,showMetric));
              line.append(el('strong',null,r.label),
                el('span',null,(r.when?M.friendlyDate(r.when):'No date set')+(amount?' · '+money(r.value):'')));
              pane.append(line);
            }
          });
          const card=btn('','shop-card tone-'+cardTone,showMetric);card.dataset.shopFocus='metric-'+key;
          const labelBox=el('span','shop-line-label');
          labelBox.append(el('span',null,name));
          if(key==='booked')labelBox.append(el('small',null,'Full price of new orders, not what was paid.'));
          card.append(labelBox,el('strong',null,amount?money(n):String(n)));
          if(key==='cash'){
            hero=card;hero.classList.add('shop-hero');
            const tail=el('small','shop-hero-note',refunds>0?'After refunds: '+money(cash-refunds):'Before costs and expenses');
            hero.append(tail);
          }else cards.append(card);
        }
        const overview=el('div','shop-overview');
        overview.append(hero,tools);
        view.append(overview);
        const expenseBox=el('section','metrics shop-expenses');
        expenseBox.append(el('h3',null,'Money spent in this period'));
        for(const [label,list,key] of [
          ['Operating expenses',outflows.filter(x=>x.type!=='stock'),'out'],
          ['Stock purchases',outflows.filter(x=>x.type==='stock'),'stock']
        ]){
          const line=el('div','profit-line');line.append(el('span',null,label),tone(money(list.reduce((a,x)=>a+x.amount,0)),key));expenseBox.append(line);
        }
        expenseBox.append(el('p','hint','Stock purchases are cash outflows. They aren’t counted twice as an operating expense.'));

        const profit=el('section','metrics shop-profit');
        const grossRows=get('gross'), cashRows=get('grossCash'), owedRows=get('grossOwed'), missing=get('missingCost').length;
        profit.append(el('h3',null,'Gross profit and cash'));
        profit.append(el('p','hint','For completed, non-cancelled orders in this period that have a recorded product cost.'));
        if(grossRows.length){
          for(const [name,records] of [['Gross profit on those sales',grossRows],['Still to collect on those sales',owedRows],['Cash collected after product costs',cashRows]]){
            const card=el('div','profit-line');const amount=total(records);card.append(el('span',null,name),tone(money(amount),name.startsWith('Still')?'stock':amount<0?'out':amount>0?'in':'neutral'));profit.append(card);
          }
          profit.append(el('p','hint','Cash uses payments actually recorded on those orders through today. Product costs are deducted; rent, fees and other business expenses are not.'));
        }else profit.append(el('p','hint','No completed sales with a recorded cost in this period. Add costs from Products or on the order.'));
        if(missing)profit.append(el('p','hint',missing+' completed '+(missing===1?'order has':'orders have')+' no cost recorded and '+(missing===1?'is':'are')+' excluded from these profit figures.'));


        const trend=el('section','metrics shop-trend');
        trend.append(el('h3',null,'Performance'));
        const [choice,tr]=field('Chart metric',{tag:'select',value:direction,options:[['cash','Money received'],['booked','New order value'],['placed','Orders placed'],['gross','Gross profit']]});
        const graph=el('div','shop-chart');choice.classList.add('shop-metric-control');trend.append(choice,graph);
        function plot(){
          graph.replaceChildren();
          const key=tr.value;direction=key;
          const display=v=>key==='placed'?String(v):money(v);
          const current=total(get(key,start,comparisonEnd)), old=total(get(key,previous,previousEnd));
          const precise=key==='cash'?shopOrders.flatMap(o=>o.payments.filter(x=>x.amount>0).map(x=>x.date))
            :key==='gross'?shopOrders.filter(o=>!o.cancelledOn&&o.costTotal!==undefined).map(o=>o.completedOn)
            :shopOrders.map(o=>o.placedOn);
          const first=precise.filter(Boolean).sort()[0];
          const gaps=key==='gross'&&(missing>0||get('missingCost',previous,previousEnd).length>0);
          const undated=key==='gross'?shopOrders.some(o=>!o.cancelledOn&&o.status==='completed'&&!o.completedOn)
            :['booked','placed'].includes(key)&&shopOrders.some(o=>!o.placedOn);
          if(gaps||undated||!first||first>previous){
            graph.append(el('p','hint',gaps||undated?'Some costs or dates are missing. No up/down comparison yet.':'Not enough recorded history for an up/down comparison yet.'));
          }else{
            for(const [title,value] of [[comparisonEnd===end?'This period':'Same part of this period',current],['Same part of last period',old]]){
              const line=el('div','profit-line');line.append(el('span',null,title),el('strong',null,display(value)));graph.append(line);
            }
            graph.append(el('p','hint',comparisonEnd===end?'Compared with '+label(previous,previousEnd)+'.':'Equal-length comparison: '+label(start,comparisonEnd)+' vs '+label(previous,previousEnd)+'.'));
            const delta=current-old;
            if(delta===0)graph.append(el('p','direction-flat','→ No change'));
            else graph.append(el('p',delta>0?'direction-up':'direction-down',
              (delta>0?'↑ ':'↓ ')+display(Math.abs(delta))+(delta>0?' higher':' lower')+
              (old>0?' ('+Math.abs(Math.round(100*delta/old))+'%)':'')+' than the same part of last period.'));
          }
          const data=ShopModel.groups(start,end,period).map(g=>({...g,value:total(get(key,g.start,g.end))}));
          const chart=directionPlot(data);
          graph.append(chart);
          if(chart.tagName.toLowerCase()==='svg'){
            const exact=el('details','chart-exact');exact.append(el('summary',null,'See the numbers in these bars'));
            for(const d of data){const line=el('div','profit-line');line.append(el('span',null,label(d.start,d.end)),el('strong',null,display(d.value)));exact.append(line);}
            graph.append(exact);
          }
        }
        const profitLink=btn('See profit and cash','link-btn shop-profit-link',()=>jumpToShop('.shop-profit'));
        tr.addEventListener('change',plot);plot();view.append(trend,profitLink,cards,profit,expenseBox);
        view.append(el('p','shop-local-note','Reports use the records on this phone.'));
        const missingPlaced=shopOrders.filter(o=>!o.placedOn).length;
        const missingDone=shopOrders.filter(o=>o.status==='completed'&&!o.cancelledOn&&!o.completedOn).length;
        if(missingPlaced||missingDone)view.append(el('p','hint','Older records without dates aren’t guessed: '+missingPlaced+' without an order date · '+missingDone+' without a handover date. Dated payments are included.'));
        view.append(el('p','hint','New order value uses non-cancelled orders by order date. Money received uses payment dates. Currencies are never added together.'));
      }
      picker.addEventListener('change',redraw);cur.addEventListener('change',redraw);redraw();
    },true);
    const dialog=$('overlay').querySelector('.dialog');
    dialog.scrollTop=restoreTop;
    if(restoreFocus){
      const button=[...dialog.querySelectorAll('[data-shop-focus]')].find(b=>b.dataset.shopFocus===restoreFocus);
      button?.focus({preventScroll:true});
    }
  }
  function confirmDelete(o) {
    open('Delete this order?',body=>{
      body.append(el('p','detail-copy','This permanently removes the order for '+o.customer+' and its payments and refunds from shop reports on this phone. Use Cancel order instead if you need to keep its financial history.'));
      const pair=el('div','actions');
      pair.append(btn('Keep order','secondary',()=>detail(o.id)),btn('Delete order','primary',()=>{
        let nextProducts=products;
        if(o.stockTaken){
          unlockDay();
          const p=products.find(x=>x.id===o.productId);
          if(p){
            const updated={...p,stockMoves:[...(p.stockMoves||[]),{id:uid(),day,delta:-o.quantity,type:'history'}]};
            nextProducts=products.map(x=>x.id===p.id?updated:x);
          }
        }
        if(!save(orders.filter(x=>x.id!==o.id),false,nextProducts)) {toast('Could not delete this order');return;}
        close();toast('Order deleted');
      }));
      body.append(pair);
    });
  }
  function editPromise(o) {
    if(M.balance(o)<=0) return;
    open('Promised payment date',body=>{
      body.append(el('p','hint','When does the customer plan to pay the balance? This is separate from delivery. It never sends a message to the customer.'));
      const form=el('form');form.noValidate=true;body.append(form);
      const [wrap,date]=field('Payment date',{type:'date',value:o.paymentPromise||day,min:'2000-01-01',max:'2099-12-31'});
      form.append(wrap);
      const fail=error(form);
      form.append(submit('Save payment date'));
      const update=(value)=>{
        if(!save(orders.map(x=>x.id===o.id?{...x,paymentPromise:value}:x))) {fail('Couldn’t save the payment date.');return;}
        detail(o.id);toast(value?'Payment date saved':'Payment date removed');
      };
      form.addEventListener('submit',e=>{
        e.preventDefault();
        if(!M.validDate(date.value)) {fail('Choose a valid payment date.');return;}
        update(date.value);
      });
      if(o.paymentPromise) body.append(btn('Remove payment date','link-btn',()=>update('')));
      body.append(btn('Back to order','link-btn',()=>detail(o.id)));
    });
  }
  function paymentText(o,p) {
    return (p.voided?'Voided ('+orderMoney(o,0)+')':orderMoney(o,p.amount))+' · '+p.method+' · '+M.friendlyDate(p.date);
  }
  function fixPayment(o,index) {
    const original=o.payments[index], max=o.total-M.sum(o)+original.amount;
    open('Correct payment',body=>{
      body.append(el('p','hint','Original: '+paymentText(o,original)+'. Enter 0.00 to void it. The before and after stay in the correction history.'));
      const form=el('form');form.noValidate=true;body.append(form);
      const [aw,value]=field('Corrected amount ('+M.unit(M.currency(o))+')',{inputMode:'decimal',maxLength:11,value:M.decimal(original.amount)});
      const [mw,method]=field('Payment method',{tag:'select',options:M.METHODS.map(x=>[x,x]),value:original.method});
      const [dw,date]=field('Payment date',{type:'date',min:'2000-01-01',max:'2099-12-31',value:original.date});
      form.append(aw,row(mw,dw));const fail=error(form);form.append(submit('Save correction'));
      form.addEventListener('submit',e=>{
        e.preventDefault();
        const n=M.amount(value.value);
        if(!value.value.trim()||n===null||n>max) {fail('Enter an amount between '+orderMoney(o,0)+' and '+orderMoney(o,max)+'.');return;}
        if(!M.validDate(date.value)) {fail('Choose a valid payment date.');return;}
        if((o.paymentCorrections?.length||0)>=200) {fail('This order has reached its correction history limit.');return;}
        const updated=M.correctPayment(o,index,n,method.value,date.value,new Date().toISOString());
        if(!updated) {fail('Change the amount, method or date to save a correction.');return;}
        if(!save(orders.map(x=>x.id===o.id?updated:x))) {fail('Couldn’t save this correction. Your order wasn’t changed.');return;}
        detail(o.id);toast('Payment correction saved');
      });
    });
  }
  function payOrder(o) {
    open('Record payment',body=>{
      body.append(el('p','hint','Balance left: '+orderMoney(o,M.balance(o))));
      const form=el('form');form.noValidate=true;body.append(form);
      const [aw,amt]=field('Amount ('+M.unit(M.currency(o))+')',{inputMode:'decimal',maxLength:11,placeholder:'0.00'});
      const [mw,method]=field('Payment method',{tag:'select',options:M.METHODS.map(x=>[x,x])});
      form.append(aw,mw);
      const [dw,date]=field('Payment date',{type:'date',value:day,min:'2000-01-01',max:day});form.append(dw);
      const fail=error(form);form.append(submit('Save payment'));
      form.addEventListener('submit',e=>{
        e.preventDefault();unlockDay();
        const n=M.amount(amt.value);
        if(n===null||n<=0||n>M.balance(o)){fail('Enter an amount above zero and no greater than '+orderMoney(o,M.balance(o))+'.');return;}
        if(!M.validDate(date.value)||date.value>day){fail('Choose a payment date no later than today.');return;}
        const updated=M.addPayment(o,n,method.value,date.value);
        if(!updated||!save(orders.map(x=>x.id===o.id?updated:x))) {fail('Couldn’t save this payment. Your order wasn’t changed.');return;}
        if(!o.sample) usage('payment_recorded');
        detail(o.id);toast('Payment saved');
      });
    });
  }
  function share(o,reminder) {
    const text=M.summary(o,reminder);
    if(app) { app.share(text, reminder && !o.sample);return; }
    if(navigator.share) navigator.share({text}).catch(()=>{});
    else {
      open(reminder?'Balance reminder':'Order summary',body=>{
        const [w,input]=field('Copy this text',{tag:'textarea',value:text,readOnly:true});body.append(w);input.rows=7;
      });
    }
  }
  // Purge only validated, explicitly flagged demo rows. Failed commits
  // keep the original book and leave Remove sample orders available.
  const realOrders=orders.filter(o=>o.sample!==true);
  if(realOrders.length===orders.length || !save(realOrders,false)) render();
  if(location.hash==='#reminders')remindersHub();
})();
