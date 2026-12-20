(function (root, factory) {
  const x = factory();
  if (typeof module === 'object' && module.exports) module.exports = x;
  else root.OrderModel = x;
})(globalThis, function () {
  'use strict';
  const METHODS = ['MoMo', 'Cash', 'Bank', 'Other'];
  const STATUS = ['open', 'ready', 'completed'];
  const CURRENCIES = Object.freeze({
    GHS:'Ghanaian cedi', USD:'US dollar', GBP:'British pound', EUR:'Euro',
    NGN:'Nigerian naira', KES:'Kenyan shilling', ZAR:'South African rand', CAD:'Canadian dollar',
    AUD:'Australian dollar', INR:'Indian rupee', XCD:'East Caribbean dollar'
  });
  const LEGACY_CURRENCY='GHS';
  const validCurrency=code=>typeof code==='string'&&Object.prototype.hasOwnProperty.call(CURRENCIES,code);
  const currency=order=>order.currency===undefined?LEGACY_CURRENCY:order.currency;
  const unit=code=>code===LEGACY_CURRENCY?'GH₵':code;
  function groupedBalances(orders) {
    const totals = new Map();
    for(const order of orders) {
      const code=currency(order), n=balance(order);
      if(n>0)totals.set(code,(totals.get(code)||0)+n);
    }
    return [...totals].sort(([a],[b])=>a.localeCompare(b));
  }
  const MAX = 9999999999;
  function amount(text) {
    const val = String(text ?? '').trim();
    if (val === '') return 0;
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(val)) return null;
    const [major, minor = ''] = val.split('.');
    const n = Number(major) * 100 + Number(minor.padEnd(2, '0'));
    return Number.isSafeInteger(n) && n <= MAX ? n : null;
  }
  const decimal = (v) => (v / 100).toFixed(2);
  const money = (v,code=LEGACY_CURRENCY) => unit(code)+(code===LEGACY_CURRENCY?'':' ') + decimal(v).replace(/\B(?=(\d{3})+\.)/g, ',');
  function dateKey(date) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(x => String(x).padStart(2, '0')).join('-');
  }
  function validDate(key) {
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(key || '')) return false;
    const [y, m, d] = key.split('-').map(Number);
    return dateKey(new Date(y, m - 1, d)) === key;
  }
  const validTime = v => /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v || '');
  const isPickup = o => o.fulfillment === 'pickup';
  const handoverTime = o => isPickup(o) ? o.pickupTime : o.deliveryTime;
  const formatTime = v => {
    if(!validTime(v)) return '';
    const [h,m]=v.split(':').map(Number);
    return (h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' a.m.':' p.m.');
  };
  function friendlyDate(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Intl.DateTimeFormat('en-GB', {day:'numeric',month:'short',year:'numeric'}).format(new Date(y,m-1,d));
  }
  const sum = o => o.payments.reduce((a, b) => a + b.amount, 0);
  const balance = o => o.cancelledOn ? 0 : o.total - sum(o);
  const returned = o => (o.refunds||[]).reduce((a,b)=>a+b.amount,0);
  function validShopFields(o) {
    if(o.stockTracked!==undefined&&(o.stockTracked!==true||!o.productId||!o.quantity))return false;
    if(o.stockTaken!==undefined&&(o.stockTaken!==true||o.stockTracked!==true||o.status!=='completed'))return false;
    if(o.costTotal!==undefined&&!safeInt(o.costTotal))return false;
    if(o.productId!==undefined&&(typeof o.productId!=='string'||!/^[a-z0-9-]{1,64}$/i.test(o.productId)))return false;
    if(o.quantity!==undefined&&(!Number.isSafeInteger(o.quantity)||o.quantity<1||o.quantity>999||!o.productId))return false;
    for(const name of ['placedOn','completedOn','cancelledOn']){
      if(o[name]!==undefined&&!validDate(o[name]))return false;
    }
    if(o.completedOn && (o.status!=='completed' || (o.placedOn && o.completedOn<o.placedOn)))return false;
    if(o.counter!==undefined && o.counter!==true)return false;
    if(o.counter&&(o.status!=='completed'||!o.placedOn||o.placedOn!==o.completedOn||o.due!==o.placedOn))return false;
    if(o.cancelledOn && (o.status!=='completed'||o.paymentPromise|| (o.placedOn&&o.cancelledOn<o.placedOn)))return false;
    if(o.refunds===undefined)return true;
    return o.cancelledOn && Array.isArray(o.refunds) && o.refunds.length<=200 &&
      o.refunds.every(x=>validPayment(x)&&!x.voided&&x.date>=o.cancelledOn) && returned(o)<=sum(o);
  }
  const safeInt = v => Number.isSafeInteger(v) && v >= 0 && v <= MAX;
  function validPayment(p) {
    return p && safeInt(p.amount) && METHODS.includes(p.method) && validDate(p.date) &&
      (p.amount===0 ? p.voided===true : (p.voided===undefined || p.voided===false));
  }
  function paymentEqual(a,b) {
    return a.amount===b.amount && a.method===b.method && a.date===b.date && !!a.voided===!!b.voided;
  }
  function snapshot(p) {
    return {amount:p.amount,method:p.method,date:p.date,...(p.voided?{voided:true}:{})};
  }
  function validStamp(at) {
    if(typeof at!=='string' || !/^20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/.test(at)) return false;
    try { return new Date(at).toISOString()===at; } catch(_) {return false;}
  }
  function validAudit(o) {
    if(o.paymentCorrections!==undefined && !Array.isArray(o.paymentCorrections)) return false;
    const entries=o.paymentCorrections||[], latest=new Map();
    if(entries.length>200) return false;
    for(const e of entries) {
      if(!e || !Number.isInteger(e.paymentIndex) || e.paymentIndex<0 || e.paymentIndex>=o.payments.length ||
          !validPayment(e.before) || !validPayment(e.after) || !validStamp(e.at) || paymentEqual(e.before,e.after)) return false;
      if(latest.has(e.paymentIndex) && !paymentEqual(latest.get(e.paymentIndex),e.before)) return false;
      latest.set(e.paymentIndex,e.after);
    }
    return o.payments.every((p,i)=>(!p.voided || latest.has(i)) && (!latest.has(i) || paymentEqual(p,latest.get(i))));
  }
  const REMINDER_KINDS=Object.freeze(['prepare','handover','payment','followup']);
  function validReminders(rows) {
    if(rows===undefined)return true;
    if(!Array.isArray(rows)||rows.length>12)return false;
    const seen=new Set();
    for(const x of rows){
      if(!x || typeof x.id!=='string' || !/^[a-z0-9-]{1,64}$/.test(x.id) || seen.has(x.id) ||
        !REMINDER_KINDS.includes(x.kind) || !Number.isSafeInteger(x.at) ||
        x.at<946684800000 || x.at>4102531200000 || typeof x.note!=='string' || x.note.length>100 ||
        typeof x.done!=='boolean')return false;
      seen.add(x.id);
    }
    return true;
  }
  function activeReminder(order,r) {
    if(order.sample||order.cancelledOn||r.done)return false;
    if(r.kind==='payment')return balance(order)>0;
    return r.kind==='followup'||order.status!=='completed';
  }
  function reminderTime(day,time) {
    if(!validDate(day)||!validTime(time))return null;
    const [y,m,d]=day.split('-').map(Number),[h,n]=time.split(':').map(Number);
    const local=new Date(y,m-1,d,h,n);
    return dateKey(local)===day&&local.getHours()===h&&local.getMinutes()===n?local.getTime():null;
  }
  function validateOrder(o) {
    return o && typeof o.id === 'string' && o.id.length <= 64 &&
      typeof o.customer === 'string' && o.customer.trim().length > 0 && o.customer.length <= 80 &&
      typeof o.description === 'string' && o.description.trim().length > 0 && o.description.length <= 180 &&
      typeof o.phone === 'string' && o.phone.length <= 32 &&
      typeof o.note === 'string' && o.note.length <= 500 &&
      (o.paymentPromise === undefined || o.paymentPromise === '' || validDate(o.paymentPromise)) &&
      (o.fulfillment === undefined || o.fulfillment === 'delivery' || o.fulfillment === 'pickup') &&
      (!isPickup(o) || validTime(o.pickupTime)) &&
      (o.deliveryTime===undefined || o.deliveryTime==='' || validTime(o.deliveryTime)) &&
      (o.currency===undefined || validCurrency(o.currency)) &&
      STATUS.includes(o.status) && validDate(o.due) && typeof o.sample === 'boolean' &&
      safeInt(o.total) && o.total > 0 &&
      Array.isArray(o.payments) && o.payments.length <= 200 &&
      o.payments.every(validPayment) &&
      sum(o) <= o.total && validAudit(o) && validReminders(o.reminders) && validShopFields(o);
  }
  function addPayment(o, value, method, date) {
    if (!validateOrder(o) || o.cancelledOn || !safeInt(value) || value < 1 || value > balance(o) ||
        !METHODS.includes(method) || !validDate(date) || o.payments.length >= 200) return null;
    return {...o, payments:[...o.payments, {amount:value, method, date}]};
  }
  function correctPayment(o,index,n,method,date,at) {
    if(!validateOrder(o) || !Number.isInteger(index) || index<0 || index>=o.payments.length ||
        !safeInt(n) || !METHODS.includes(method) || !validDate(date) || !validStamp(at) ||
        (o.paymentCorrections?.length||0)>=200) return null;
    const before=snapshot(o.payments[index]), after={amount:n,method,date,...(n===0?{voided:true}:{})};
    if(paymentEqual(before,after) || sum(o)-before.amount+n>o.total) return null;
    const payments=o.payments.slice();payments[index]=after;
    return {...o,payments,paymentCorrections:[...(o.paymentCorrections||[]),{paymentIndex:index,before,after,at}]};
  }

  function actionGroups(orders,today) {
    return {
      pickups:list(orders,'today',today).filter(isPickup),
      deliveries:list(orders,'today',today).filter(o=>!isPickup(o)),
      payments:list(orders,'unpaid',today).filter(o=>Boolean(o.paymentPromise) && o.paymentPromise<=today)
    };
  }

  const normalize = v => String(v??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  function search(orders,query) {
    const text=normalize(query);
    if(!text) return [];
    const words=text.split(/\s+/);
    const digits=text.replace(/[^0-9]/g,'');
    const phoneOnly=digits.length>0 && /^[+0-9() .-]+$/.test(text);
    const lookupDigits=digits.replace(/^(?:00)?233(?=\d)/,'0');
    return list(orders,'all','').filter(o=>{
      const hay=normalize(o.customer+' '+o.description+' '+o.phone);
      if(words.every(word=>hay.includes(word))) return true;
      if(!phoneOnly) return false;
      const phone=String(o.phone||'').replace(/[^0-9]/g,'');
      const local=phone.replace(/^(?:00)?233(?=\d)/,'0');
      return phone.includes(digits)||local.includes(lookupDigits);
    });
  }

  function list(orders, view, today) {
    return orders.filter(o => {
      if (view === 'today') return o.status !== 'completed' && o.due <= today;
      if (view === 'upcoming') return o.status !== 'completed' && o.due > today;
      if (view === 'delivery') return o.status !== 'completed';
      if (view === 'delivered') return o.status === 'completed' && !o.cancelledOn;
      if (view === 'unpaid') return balance(o) > 0;
      return true;
    }).sort((a,b) => {
      if (view==='unpaid') {
        const promiseOrder=(a.paymentPromise || '9999-12-31').localeCompare(b.paymentPromise || '9999-12-31');
        if (promiseOrder) return promiseOrder;
      }
      return a.due.localeCompare(b.due) || (handoverTime(a)||'').localeCompare(handoverTime(b)||'') || a.customer.localeCompare(b.customer);
    });
  }
  function summary(order, reminder) {
    const o = order;
    if (reminder) return (o.sample ? '[SAMPLE] ' : '') +
      'Hi ' + o.customer + ', a quick reminder: the remaining balance for your order (' + o.description +
      ') is ' + money(balance(o),currency(o)) + '. Thank you!';
    return (o.sample ? '[SAMPLE ORDER]\n' : '') + 'Order for ' + o.customer + '\n' + o.description +
      (o.counter?'\nCounter sale: '+friendlyDate(o.placedOn):isPickup(o) ? '\nPickup: ' + friendlyDate(o.due) + ' at ' + formatTime(o.pickupTime) : '\nDelivery: ' + friendlyDate(o.due) + (validTime(o.deliveryTime)?' at '+formatTime(o.deliveryTime):'')) + '\nTotal: ' + money(o.total,currency(o)) + '\nPaid: ' + money(sum(o),currency(o)) +
      '\nBalance: ' + money(balance(o),currency(o));
  }
  return { returned, REMINDER_KINDS, validReminders, activeReminder, reminderTime, METHODS, STATUS, CURRENCIES, LEGACY_CURRENCY, validCurrency, currency, unit, groupedBalances, amount, decimal, money, dateKey, validDate, validTime, isPickup, handoverTime, formatTime, friendlyDate, sum, balance, validateOrder, addPayment, correctPayment, actionGroups, search, list, summary };
});
