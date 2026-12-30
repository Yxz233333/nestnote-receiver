'use strict';
const $=id=>document.getElementById(id);
const statusText=(title,message)=>{ $('headline').textContent=title; $('status').textContent=message };
const standalone=navigator.standalone||matchMedia('(display-mode: standalone)').matches;
const from64=raw=>{
  const s=raw.trim().replace(/-/g,'+').replace(/_/g,'/');
  return Uint8Array.from(atob(s.padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
};
function parseCode(raw){
  try{
    const code=raw.trim().split('#').pop();
    if(!code||code.length>1300)return;
    const json=JSON.parse(new TextDecoder().decode(from64(code)));
    if(!/^[a-zA-Z0-9_-]{20,64}$/.test(json.channel))return;
    const key=from64(json.key),pub=from64(json.pub);
    if(key.length===32&&pub.length===65&&pub[0]===4)return {channel:json.channel,key,pub,code};
  }catch{}
}
function formatDate(n){
  return new Date(n*(n<1e12?1000:1)).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
}
let selected='';
function display(m){
  selected=m.id;
  $('letter').hidden=false;
  $('title').textContent=m.title;
  $('body').textContent=m.detail||m.body;
  $('stamp').textContent=formatDate(m.sent);
  $('open').href='nestnote://inbox?id='+encodeURIComponent(m.id);
}
async function refresh(id){
  const letters=await inbox();
  if(!letters.length)return;
  $('history').hidden=false;
  $('list').replaceChildren();
  for(const m of letters){
    const item=document.createElement('button');
    const date=document.createElement('time');
    item.textContent=m.title;date.textContent=formatDate(m.sent);item.append(date);
    item.onclick=()=>{display(m);$('letter').scrollIntoView({block:'start'})};
    $('list').append(item);
  }
  display(letters.find(l=>l.id===(id||selected))||letters[0]);
}
async function registerPair(profile,sub){
  const key=await crypto.subtle.importKey('raw',profile.key,'AES-GCM',false,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const clear=new TextEncoder().encode(JSON.stringify(sub.toJSON()));
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,clear);
  const body=btoa(String.fromCharCode(...iv,...new Uint8Array(cipher)));
  const result=await fetch('https://ntfy.sh/'+profile.channel,{method:'POST',headers:{'Content-Type':'text/plain'},body,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
  if(!result.ok)throw Error();
}
async function init(){
  const fragment=location.hash.slice(1);
  let profile=parseCode(fragment);
  if(!standalone){
    $('install').hidden=false;
    $('copyStep').hidden=!profile;
    statusText('在锁屏上接收来信',profile?'请先复制配对码，再将此页添加到主屏幕。':'请用 iPhone 扫描自己电脑生成的配对码。');
    $('copy').onclick=async()=>{
      try{await navigator.clipboard.writeText(profile.code);$('copy').textContent='已复制，请添加到主屏幕'}
      catch{$('backup').hidden=false;$('backup').value=profile.code;$('backup').select();$('copy').textContent='请长按文本，手动复制'}
    };
    return;
  }
  const openId=fragment.startsWith('mail=')?decodeURIComponent(fragment.slice(5)):'';
  refresh(openId).catch(()=>{});
  if(profile){
    sessionStorage.setItem('pending',profile.code);
    history.replaceState(null,'',location.pathname);
  }
  profile=profile||parseCode(sessionStorage.getItem('pending')||'');
  if(!('serviceWorker' in navigator)||!('Notification' in window)){
    statusText('暂不支持通知','请通过 Safari 添加到主屏幕，再从主屏幕打开。');return;
  }
  navigator.serviceWorker.onmessage=e=>{refresh(e.data?.id).catch(()=>{})};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh().catch(()=>{})});
  await navigator.serviceWorker.register('./sw.js',{scope:'./'});
  const reg=await navigator.serviceWorker.ready;
  const existing=await reg.pushManager.getSubscription();
  const paired=existing&&Notification.permission==='granted'&&localStorage.getItem('linked')==='1';
  const btn=$('allow');
  $('pair').hidden=false;
  $('manual').hidden=!!profile||paired;
  if(paired){
    statusText('通知已开启','收到锁屏通知后，点开即可阅读。');
    btn.textContent=profile?'重新发送配对信息':'重新配对';
  }else{
    statusText('让来信出现在锁屏上',profile?'请确认这是你自己电脑生成的配对码。':'请先粘贴之前复制的配对码，或完整配对链接。');
  }
  btn.disabled=false;
  btn.onclick=async()=>{
    profile=profile||parseCode($('code').value);
    if(!profile){
      $('manual').hidden=false;$('code').focus();
      statusText('输入配对码','从 Safari 配对页复制完整配对码后粘贴到这里。');
      btn.textContent='开启通知并配对';return;
    }
    btn.disabled=true;
    try{
      const perm=await Notification.requestPermission();
      if(perm!=='granted'){statusText('通知未开启','请在 iPhone 设置里允许「栖信速递」发送通知。');return}
      statusText('正在配对','正在加密并发送这台设备的订阅信息。');
      let sub=await reg.pushManager.getSubscription();
      if(sub&&sub.options.applicationServerKey){
        const old=new Uint8Array(sub.options.applicationServerKey);
        if(!profile.pub.every((v,i)=>old[i]===v)){
          statusText('配对码与已绑定的电脑不一致','原来的通知通道已保留。要换电脑，请移除网页 App 并重新添加。');
          profile=null;$('manual').hidden=false;return;
        }
      }
      if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:profile.pub});
      await registerPair(profile,sub);
      localStorage.setItem('linked','1');
      sessionStorage.removeItem('pending');
      $('code').value='';$('manual').hidden=true;
      statusText('配对信息已发出','请让电脑发送一封测试信，确认锁屏可以收到。');
      btn.textContent='重新发送配对信息';
    }catch{statusText('未能完成配对','请检查网络，稍后再点一次按钮。')}
    finally{btn.disabled=false}
  };
}
init().catch(()=>statusText('无法启动收信箱','请检查网络，然后从主屏幕重新打开。'));
const switchLetter=()=>{
  if(location.hash.startsWith('#mail='))refresh(decodeURIComponent(location.hash.slice(6))).catch(()=>{});
};
window.addEventListener('hashchange',switchLetter);
