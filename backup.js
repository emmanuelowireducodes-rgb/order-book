(function(root,factory){
  const exported=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=exported;
  else root.OrderBookBackup=exported;
})(globalThis,function(root){
  'use strict';
  const max=1024*1024;
  function merge(current,incoming,validate){
    if(!Array.isArray(current)||!Array.isArray(incoming))return null;
    const ids=new Set(current.map(o=>o.id)), seen=new Set(), newItems=[];
    let existing=0;
    for(const item of incoming){
      if(!validate(item)||seen.has(item.id))return null;
      seen.add(item.id);
      if(ids.has(item.id))existing++;
      else newItems.push(item);
    }
    const combined=[...current,...newItems];
    if(JSON.stringify(combined).length>max)return null;
    return {combined,added:newItems.length,existing};
  }
  const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
  const button=(txt,cls,action)=>{const e=el('button',cls,txt);e.type='button';e.onclick=action;return e};
  const input=(caption,autocomplete)=>{
    const l=el('label','field'), t=el('span',null,caption), p=el('input');
    p.type='password';p.autocomplete=autocomplete;p.maxLength=256;l.append(t,p);return [l,p];
  };
  let ui=null;
  function mount(body, app, hooks) {
    const pane=el('section','metrics');pane.id='backup-restore-section';pane.tabIndex=-1;pane.setAttribute('aria-label','Backup & restore');pane.append(el('h3',null,'Backup & restore'));
    pane.append(el('p','hint','Moving phones? Save an encrypted backup of orders, products, stock and expenses somewhere you can access from your new phone. Then restore it with the same passphrase on this version or newer. No account required.'));
    const available=Boolean(app && typeof app.backupSupported==='function' && app.backupSupported());
    if(!available){pane.append(el('p','hint','Backup is available in the Android app on Android 8 or newer.'));body.append(pane);return}
    const actions=el('div','actions'), stage=el('div'), status=el('p','hint');
    status.setAttribute('role','status');status.hidden=true;
    const say=(message)=>{status.textContent=message;status.hidden=!message};
    let busy=false;
    const fields=(mode)=>{
      if(busy)return;
      say('');stage.replaceChildren();
      const form=el('form','backup-form');form.noValidate=true;
      const [wrap,pass]=input('Backup passphrase',mode==='save'?'new-password':'current-password');form.append(wrap);
      let confirm=null;
      if(mode==='save'){
        const [repeat,repeated]=input('Repeat passphrase','new-password');confirm=repeated;form.append(repeat);
        form.append(el('p','hint','Use at least 12 characters. Keep the passphrase safe. Nobody can recover it for you.'));
      }else form.append(el('p','hint','Use the passphrase you chose when you saved this file. You’ll review the orders before adding any.'));
      const bar=el('div','actions'), go=el('button','primary',mode==='save'?'Choose where to save':'Choose backup file');
      go.type='submit';
      bar.append(go,button('Cancel','secondary',()=>{pass.value='';if(confirm)confirm.value='';stage.replaceChildren();say('')}));
      form.append(bar);
      form.addEventListener('submit',e=>{
        e.preventDefault();
        const secret=pass.value;
        if(secret.length<12||secret.length>256){say('Enter a passphrase of at least 12 characters.');return}
        if(confirm&&secret!==confirm.value){say('Those passphrases don’t match.');return}
        pass.value='';if(confirm)confirm.value='';
        stage.replaceChildren();busy=true;say(mode==='save'?'Preparing encrypted backup…':'Choose an Order Book backup.');
        try{if(mode==='save')app.exportBackup(secret);else app.openBackup(secret)}
        catch{busy=false;say('Couldn’t open the file picker. Please try again.')}
      });
      stage.append(form);pass.focus();
    };
    actions.append(button('Back up orders','secondary',()=>fields('save')),
                   button('Restore orders','secondary',()=>fields('restore')));
    pane.append(actions,stage,status);body.append(pane);
    ui={pane,onNative(kind,msg){
      busy=false;
      if(kind!=='preview'){say(msg);return}
      let incoming;
      try{incoming=JSON.parse(msg)}catch{say('This backup cannot be read. No orders were changed.');return}
      let imported;
      try{imported=root.OrderCatalog.unpack(incoming);}catch{say('This backup is invalid. No records were changed.');return;}
      const realOrders=imported.orders.filter(o=>o.sample!==true);
      const check=()=>{
        const orders=merge(hooks.getOrders(),realOrders,root.OrderModel.validateOrder);
        const current=hooks.getProducts();
        const products=root.OrderCatalog.merge(current,imported.products);
        const currentExpenses=hooks.getExpenses();
        const expenses=root.ExpenseLedger.merge(currentExpenses,imported.expenses);
        return !orders||!products||!expenses?null:{...orders,products,productsAdded:products.length-current.length,expenses,expensesAdded:expenses.length-currentExpenses.length};
      };
      const first=check();
      if(!first){say('This backup is invalid, or it would exceed this phone’s data limit. No records were changed.');return}
      stage.replaceChildren();say('');
      if(!first.added&&!first.productsAdded&&!first.expensesAdded){say('No new orders, products or expenses in this backup. Existing records were not changed.');return}
      stage.append(el('p','hint',first.added+' new '+(first.added===1?'order':'orders')+' and '+first.productsAdded+' new '+(first.productsAdded===1?'product':'products')+' and '+first.expensesAdded+' '+(first.expensesAdded===1?'expense':'expenses')+' to restore. Existing records stay as they are. If you merge into a phone with tracked stock, check the counts afterwards.'));
      const controls=el('div','actions');
      controls.append(button(first.expensesAdded?'Restore backup':first.productsAdded?'Restore orders and products':'Restore new orders','primary',()=>{
        const result=check();
        if(!result||!hooks.saveOrders(result.combined,result.products,result.expenses)){say('Couldn’t restore these records. Nothing was changed.');return}
        stage.replaceChildren();
        const orderMessage=result.added+' '+(result.added===1?'order':'orders')+' restored.';
        say(orderMessage+(result.productsAdded?' '+result.productsAdded+' '+(result.productsAdded===1?'product':'products')+' restored.':'')+(result.expensesAdded?' '+result.expensesAdded+' '+(result.expensesAdded===1?'expense':'expenses')+' restored.':''));
        if(hooks.changed)hooks.changed();
      }),button('Cancel','secondary',()=>{stage.replaceChildren();say('No records were changed.')}));
      stage.append(controls);
    }};
  }
  return {merge,mount,onNative(kind,msg){if(ui?.pane?.isConnected)ui.onNative(kind,msg);if(kind==='exported')root.orderBookBackupSaved?.();}};
});
