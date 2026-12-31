const $=id=>document.getElementById(id);
let sourceImage=null,originalImageBlob=null,timer=null,index=0,recognition=null,activeRecorder=null,activeStream=null,activeAudioPlayer=null,activeAudioUrl=null,activeAudioResolve=null,activeSpeechResolve=null,playbackToken=0,spokenCount=1,commandQueue=Promise.resolve(),colors=[{name:"سیاه",code:"1",hex:"#222222"},{name:"آبی",code:"2",hex:"#2878bd"},{name:"سفید",code:"3",hex:"#f4f2e9"},{name:"قرمز",code:"4",hex:"#d62828"},{name:"سبز",code:"5",hex:"#26934a"},{name:"زرد",code:"6",hex:"#f2d335"},{name:"نارنجی",code:"7",hex:"#ed861f"},{name:"بنفش",code:"8",hex:"#7847a8"},{name:"صورتی",code:"9",hex:"#e78bb2"},{name:"قهوه‌ای",code:"10",hex:"#79513a"},{name:"خاکستری",code:"11",hex:"#929292"},{name:"فیروزه‌ای",code:"12",hex:"#36b8b0"}];
const state={image:null,mapName:"",mapId:"map-"+Date.now().toString(36),rows:300,halfCols:100,sequence:"1,2,2,3",row:1,completedRows:[],gridCorners:[]};
let mapSaveQueue=Promise.resolve(),mapOpenToken=0,imageLoadToken=0,mapPersistTimer=null;
let gridImage=null,gridImageSource="",gridCorners=[],gridPickMode=false,gridRowOffsets=[],gridColOffsets=[],gridAnalysisStats=null;
function escapeHtml(value){return String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]))}
function notify(t){$("mapStatus").textContent=t}

const ACCESS_PRODUCT="naqshkhan",ACCESS_TRIAL_MS=72*60*60*1000,ACCESS_PUBLIC_KEY="MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEkViPWcU3XUh01hVS3YTEyLDq5DebdSs3ykn+zE81oaGDtxW0qgRUe+NripEwcOeITnOp1dA3b882kiADQyBGzQ==";
let accessLocked=false,accessMode="trial",accessExpiry=null,accessTick=null;
function base64UrlBytes(value){const s=value.replace(/-/g,"+").replace(/_/g,"/");const raw=atob(s+"=".repeat((4-s.length%4)%4));return Uint8Array.from(raw,c=>c.charCodeAt(0))}
function base64UrlText(value){return new TextDecoder().decode(base64UrlBytes(value))}
async function verifyAccessLicense(token){
 if(!token||typeof token!=="string")return null;
 const parts=token.trim().split(".");if(parts.length!==2)return null;
 try{
  const payload=JSON.parse(base64UrlText(parts[0]));
  if(payload.product!==ACCESS_PRODUCT||payload.version!==1||typeof payload.licenseId!=="string"||!payload.licenseId.trim()||!Number.isFinite(payload.issuedAt)||payload.issuedAt>Date.now()+86400000)return null;
  if(payload.expiresAt!==null&&(!Number.isFinite(payload.expiresAt)||payload.expiresAt<=Date.now()))return null;
  const keyBytes=Uint8Array.from(atob(ACCESS_PUBLIC_KEY),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey("spki",keyBytes,{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
  const ok=await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,base64UrlBytes(parts[1]),new TextEncoder().encode(parts[0]));
  return ok?payload:null;
 }catch(e){return null}
}
function accessRemainingText(ms){
 if(ms<=0)return "مهلت آزمایشی به پایان رسیده است.";
 const hours=Math.ceil(ms/3600000),days=Math.floor(hours/24),rest=hours%24;
 return days?days+" روز و "+rest+" ساعت باقی مانده":hours+" ساعت باقی مانده";
}
function setAccessLocked(locked){
 accessLocked=locked;
 const gate=$("accessGate"),main=document.querySelector("main");
 if(gate)gate.classList.toggle("hidden",!locked&&!gate.dataset.open);
 if(main)main.inert=locked;
 if(gate){$("closeLicenseGate").classList.toggle("hidden",locked);$("backupBeforeLock").classList.toggle("hidden",!locked)}
}
function openLicenseGate(){
 const gate=$("accessGate");gate.dataset.open="1";gate.classList.remove("hidden");
 $("closeLicenseGate").classList.toggle("hidden",accessLocked);
 $("backupBeforeLock").classList.toggle("hidden",!accessLocked);
 $("licenseKey").focus();
}
function closeLicenseGate(){
 if(accessLocked)return;
 const gate=$("accessGate");gate.dataset.open="";gate.classList.add("hidden");
}
async function refreshAccessControl(){
 const now=Date.now();let license=null;
 try{license=await verifyAccessLicense(localStorage.getItem("naqshkhan-license-v1"))}catch(e){}
 if(license){
  accessMode="licensed";accessExpiry=license.expiresAt||null;
  $("accessSummary").textContent=accessExpiry?"دسترسی دارای مجوز تا "+new Date(accessExpiry).toLocaleDateString("fa-IR"):"دسترسی با مجوز دائمی فعال است.";
  $("accessRemaining").textContent="کلید معتبر: "+license.licenseId;
  setAccessLocked(false);return;
 }
 accessMode="trial";
 let started=0,lastSeen=0,clockRollback=false;
 try{
  started=Number(localStorage.getItem("naqshkhan-trial-start-v1")||0);
  lastSeen=Number(localStorage.getItem("naqshkhan-last-seen-v1")||0);
  if(!Number.isFinite(started)||started<=0){started=now;localStorage.setItem("naqshkhan-trial-start-v1",String(started))}
  clockRollback=!!lastSeen&&now<lastSeen-300000;
  if(!clockRollback)localStorage.setItem("naqshkhan-last-seen-v1",String(Math.max(now,lastSeen)));
 }catch(e){if(!started)started=now}
 const remaining=clockRollback?0:ACCESS_TRIAL_MS-(now-started);
 $("accessSummary").textContent=remaining>0?"دسترسی آزمایشی کامل فعال است.":"برای ادامه استفاده، کلید معتبر لازم است.";
 $("accessRemaining").textContent=clockRollback?"تغییر غیرعادی ساعت دستگاه شناسایی شد.":accessRemainingText(remaining);
 $("licenseGateTitle").textContent=clockRollback?"بررسی زمان دستگاه":"مهلت آزمایشی به پایان رسیده است";
 $("licenseGateMessage").textContent=clockRollback?"ساعت دستگاه نسبت به آخرین استفاده به عقب برگشته است. برای ادامه، کلید معتبر وارد کن.":"۷۲ ساعت استفاده آزمایشی کامل به پایان رسیده است. برای ادامه کار، کلید دسترسی معتبر را وارد کن. اطلاعات ذخیره‌شده پاک نمی‌شوند.";
 setAccessLocked(remaining<=0);
}
async function submitAccessLicense(){
 const button=$("unlockLicense"),status=$("licenseStatus"),token=$("licenseKey").value.trim();
 button.disabled=true;status.textContent="در حال بررسی کلید…";
 try{
  const payload=await verifyAccessLicense(token);
  if(!payload){status.textContent="کلید معتبر نیست یا تاریخ اعتبار آن گذشته است.";return}
  localStorage.setItem("naqshkhan-license-v1",token);
  $("licenseKey").value="";$("accessGate").dataset.open="";
  status.textContent="کلید با موفقیت تأیید شد.";
  await refreshAccessControl();
  $("accessGate").classList.add("hidden");
  notify("دسترسی با موفقیت فعال شد.");
 }catch(e){status.textContent="ذخیره کلید انجام نشد؛ فضای ذخیره‌سازی مرورگر را بررسی کن."}
 finally{button.disabled=false}
}
function initAccessControl(){
 $("openLicenseGate").onclick=openLicenseGate;
 $("unlockLicense").onclick=submitAccessLicense;
 $("closeLicenseGate").onclick=closeLicenseGate;
 $("backupBeforeLock").onclick=()=>{const main=document.querySelector("main");main.inert=false;$("export").click();main.inert=accessLocked};
 $("licenseKey").addEventListener("keydown",e=>{if(e.key==="Enter")submitAccessLicense()});
 refreshAccessControl().catch(()=>{});
 if(accessTick)clearInterval(accessTick);
 accessTick=setInterval(()=>refreshAccessControl().catch(()=>{}),60000);
}

let deferredInstallPrompt=null;
window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();deferredInstallPrompt=event;$("installApp").textContent="نصب نقشه‌خوان روی گوشی";$("installStatus").textContent="برنامه آماده نصب است."});
$("installApp").onclick=async()=>{if(!deferredInstallPrompt){$("installStatus").textContent="در Chrome اندروید، منوی سه‌نقطه را باز کن و «افزودن به صفحه اصلی» یا «Install app» را بزن. برای نصب، صفحه باید از نشانی HTTPS باز شده باشد.";return}const promptEvent=deferredInstallPrompt;deferredInstallPrompt=null;try{await promptEvent.prompt();const choice=await promptEvent.userChoice;$("installStatus").textContent=choice?.outcome==="accepted"?"درخواست نصب پذیرفته شد؛ آیکون برنامه را در صفحه اصلی پیدا کن.":"نصب انجام نشد؛ هر زمان خواستی دوباره تلاش کن."}catch(e){$("installStatus").textContent="درخواست نصب از این مرورگر در دسترس نیست؛ از منوی Chrome گزینه افزودن به صفحه اصلی را انتخاب کن."}};
window.addEventListener("appinstalled",()=>{$("installStatus").textContent="نقشه‌خوان با موفقیت روی دستگاه نصب شد.";$("installApp").disabled=true;$("installApp").textContent="برنامه نصب شده است"});
$("runDiagnostics").onclick=async()=>{
 const button=$("runDiagnostics"),box=$("diagnosticResults");button.disabled=true;button.textContent="در حال بررسی…";box.innerHTML="";
 const results=[];
 const add=(label,ok,detail)=>results.push({label,ok,detail});
 add("اتصال امن HTTPS",!!window.isSecureContext,window.isSecureContext?"محیط امن فعال است.":"برای میکروفون و نصب برنامه، صفحه را از نشانی HTTPS باز کن.");
 add("ذخیره‌سازی IndexedDB",false,"در حال بررسی…");
 try{await audioDB;results[results.length-1]={label:"ذخیره‌سازی IndexedDB",ok:true,detail:"پایگاه محلی آماده است."}}catch(e){results[results.length-1]={label:"ذخیره‌سازی IndexedDB",ok:false,detail:"پایگاه داده در دسترس نیست؛ فضای دستگاه یا تنظیمات مرورگر را بررسی کن."}}
 add("پخش گفتار دستگاه","speechSynthesis"in window,"speechSynthesis"in window?"مرورگر قابلیت گفتار دارد.":"مرورگر API گفتار را پشتیبانی نمی‌کند.");
 const voices=("speechSynthesis"in window)?speechSynthesis.getVoices():[],faVoice=voices.some(v=>/^fa([_-]|$)/i.test(v.lang));
 add("صدای فارسی نصب‌شده",faVoice,faVoice?"صدای فارسی در فهرست دستگاه پیدا شد.":voices.length?"صدای فارسی پیدا نشد؛ ممکن است لازم باشد صدای فارسی را در تنظیمات گوشی نصب کنی.":"فهرست صداها هنوز بارگذاری نشده؛ چند ثانیه بعد دوباره بررسی کن.");
 const recognitionSupported=!!(window.SpeechRecognition||window.webkitSpeechRecognition);
 add("تشخیص فرمان با میکروفون",recognitionSupported,recognitionSupported?"مرورگر API تشخیص گفتار دارد؛ عملکرد آن ممکن است به اینترنت وابسته باشد.":"این مرورگر تشخیص گفتار را پشتیبانی نمی‌کند؛ Chrome به‌روز را امتحان کن.");
 const recorderSupported=!!(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder);
 add("ضبط صدای اختصاصی",recorderSupported,recorderSupported?"ضبط صدا از نظر مرورگر پشتیبانی می‌شود؛ مجوز فقط هنگام شروع ضبط درخواست می‌شود.":"ضبط صدا در این مرورگر یا محیط امن در دسترس نیست.");
 let permission="وضعیت مجوز بدون درخواست بررسی نشد.";
 try{if(navigator.permissions?.query){const p=await navigator.permissions.query({name:"microphone"});permission={granted:"مجوز میکروفون داده شده است.",denied:"مجوز میکروفون رد شده است؛ از تنظیمات سایت آن را فعال کن.",prompt:"هنوز مجوز میکروفون داده نشده؛ هنگام ضبط یا فرمان صوتی درخواست می‌شود."}[p.state]||permission}}catch(e){}
 add("مجوز میکروفون",!permission.startsWith("مجوز میکروفون رد"),permission);
 const swReady="serviceWorker"in navigator;let registration=null;if(swReady){try{registration=await navigator.serviceWorker.getRegistration()}catch(e){}}
 add("حالت آفلاین",!!registration,registration?"Service Worker برای این صفحه ثبت شده است.":swReady?"پشتیبانی وجود دارد اما Service Worker هنوز ثبت نشده؛ صفحه را با اینترنت و HTTPS یک بار باز و دوباره بررسی کن.":"مرورگر Service Worker را پشتیبانی نمی‌کند.");
 try{const estimate=await navigator.storage?.estimate?.();if(estimate?.quota){const used=Math.round((estimate.usage||0)/1024/1024),quota=Math.round(estimate.quota/1024/1024);add("فضای ذخیره مرورگر",true,"حدود "+used+" مگابایت استفاده شده از "+quota+" مگابایت سهمیه تخمینی.")}}catch(e){}
 const list=document.createElement("ul");list.className="diagnostic-list";
 results.forEach(r=>{const li=document.createElement("li"),title=document.createElement("b"),detail=document.createElement("span");title.textContent=(r.ok?"✓ ":"! ")+r.label;detail.textContent=r.detail;li.className=r.ok?"diagnostic-ok":"diagnostic-warn";li.append(title,detail);list.append(li)});
 box.replaceChildren(list);button.disabled=false;button.textContent="اجرای دوباره بررسی سازگاری";
};
function updateNet(){let online=navigator.onLine;$("net").textContent=online?"اتصال اینترنت برقرار":"بدون اتصال · حالت محلی";$("net").className="pill "+(online?"green":"")}
window.addEventListener("online",updateNet);window.addEventListener("offline",updateNet);document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")flushMapPersistence().catch(()=>{})});window.addEventListener("pagehide",()=>{flushMapPersistence().catch(()=>{})});updateNet();
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));["map","reader","settings"].forEach(id=>$(id).classList.toggle("hidden",id!==b.dataset.tab));if(b.dataset.tab==="reader")renderSequence()});
const audioDB=(function(){return new Promise((resolve,reject)=>{const req=indexedDB.open("naqshkhan-audio-v1",3);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains("clips"))req.result.createObjectStore("clips",{keyPath:"code"});if(!req.result.objectStoreNames.contains("images"))req.result.createObjectStore("images",{keyPath:"id"});if(!req.result.objectStoreNames.contains("maps"))req.result.createObjectStore("maps",{keyPath:"mapId"})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})})();
async function saveOriginalImage(blob,mapId=state.mapId){const id="original:"+mapId;const db=await audioDB;return new Promise((resolve,reject)=>{const tx=db.transaction("images","readwrite");tx.objectStore("images").put({id,blob,updated:Date.now()});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("ذخیره تصویر اصلی ناموفق بود"));tx.onabort=()=>reject(tx.error||Error("ذخیره تصویر اصلی لغو شد"))})}
async function getOriginalImage(mapId=state.mapId){const db=await audioDB;const id="original:"+mapId;return new Promise((resolve,reject)=>{const store=db.transaction("images").objectStore("images"),req=store.get(id);req.onsuccess=()=>{if(req.result?.blob){resolve(req.result.blob);return}if(state.mapId==="map-legacy"){resolve(null);return}const old=store.get("original");old.onsuccess=()=>{const blob=old.result?.blob||null;if(blob){try{const tx=db.transaction("images","readwrite");tx.objectStore("images").put({id,blob,updated:Date.now()})}catch(e){}}resolve(blob)};old.onerror=()=>reject(old.error)};req.onerror=()=>reject(req.error)})}
function showImageBlob(blob){return new Promise((resolve,reject)=>{const url=URL.createObjectURL(blob),im=new Image();im.onload=()=>{URL.revokeObjectURL(url);resolve(im)};im.onerror=()=>{URL.revokeObjectURL(url);reject(Error("تصویر اصلی باز نشد"))};im.src=url})}
let originalPreviewUrl=null;
function updateImageComparison(){const original=$("originalPreview"),processed=$("processedPreview");if(!sourceImage||!original||!processed)return;const temp=document.createElement("canvas"),scale=Math.min(1,1000/Math.max(sourceImage.naturalWidth,sourceImage.naturalHeight));temp.width=Math.max(1,Math.round(sourceImage.naturalWidth*scale));temp.height=Math.max(1,Math.round(sourceImage.naturalHeight*scale));temp.getContext("2d").drawImage(sourceImage,0,0,temp.width,temp.height);processed.src=temp.toDataURL("image/jpeg",.86);if(originalImageBlob){if(originalPreviewUrl)URL.revokeObjectURL(originalPreviewUrl);originalPreviewUrl=URL.createObjectURL(originalImageBlob);original.src=originalPreviewUrl;original.alt="تصویر اصلی نقشه"}else{original.removeAttribute("src");original.alt="نسخه اصلی در دسترس نیست"}$("imageCompare").classList.remove("hidden")}
function colorAudioKey(code,mapId=state.mapId){return String(mapId||"map-legacy")+"::"+String(code)}
async function saveColorAudio(code,blob,mapId=state.mapId){const key=colorAudioKey(code,mapId),db=await audioDB;return new Promise((resolve,reject)=>{const tx=db.transaction("clips","readwrite");tx.objectStore("clips").put({code:key,blob,disabled:false,updated:Date.now(),mapId,colorCode:String(code)});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("ذخیره صدای رنگ ناموفق بود"));tx.onabort=()=>reject(tx.error||Error("ذخیره صدای رنگ لغو شد"))})}
async function getColorAudio(code,mapId=state.mapId){const key=colorAudioKey(code,mapId),db=await audioDB;return new Promise((resolve,reject)=>{const store=db.transaction("clips").objectStore("clips"),r=store.get(key);r.onsuccess=()=>{if(r.result){resolve(r.result.disabled?null:(r.result.blob||null));return}const legacy=store.get(String(code));legacy.onsuccess=()=>resolve(legacy.result?.blob||null);legacy.onerror=()=>reject(legacy.error)};r.onerror=()=>reject(r.error)})}
async function deleteColorAudio(code,mapId=state.mapId){const key=colorAudioKey(code,mapId),db=await audioDB;return new Promise((resolve,reject)=>{const tx=db.transaction("clips","readwrite");tx.objectStore("clips").put({code:key,mapId,colorCode:String(code),disabled:true,updated:Date.now()});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("حذف صدای رنگ ناموفق بود"));tx.onabort=()=>reject(tx.error||Error("حذف صدای رنگ لغو شد"))})}
async function renameColorAudio(oldCode,newCode,mapId=state.mapId){
 oldCode=String(oldCode);newCode=String(newCode);if(oldCode===newCode)return;
 const db=await audioDB,oldKey=colorAudioKey(oldCode,mapId),newKey=colorAudioKey(newCode,mapId);
 return new Promise((resolve,reject)=>{
  const tx=db.transaction("clips","readwrite"),store=tx.objectStore("clips");let failure=null;
  const move=(source,removeOld)=>{
   if(!source)return;
   const target=store.get(newKey);
   target.onsuccess=()=>{
    if(target.result){failure=Error("برای کد جدید صدای دیگری ذخیره شده است؛ ابتدا صدای آن کد را حذف کن.");try{tx.abort()}catch(e){}return}
    store.put({...source,code:newKey,mapId,colorCode:newCode,updated:Date.now()});
    if(removeOld)store.put({code:oldKey,mapId,colorCode:oldCode,disabled:true,updated:Date.now()});
   };
   target.onerror=()=>{failure=target.error;try{tx.abort()}catch(e){}};
  };
  const old=store.get(oldKey);
  old.onsuccess=()=>{
   if(old.result){move(old.result,true);return}
   const legacy=store.get(oldCode);
   legacy.onsuccess=()=>{if(legacy.result?.blob)move(legacy.result,false)};
   legacy.onerror=()=>{failure=legacy.error;try{tx.abort()}catch(e){}};
  };
  old.onerror=()=>{failure=old.error;try{tx.abort()}catch(e){}};
  tx.oncomplete=resolve;tx.onerror=()=>reject(failure||tx.error||Error("انتقال صدای رنگ ناموفق بود"));tx.onabort=()=>reject(failure||tx.error||Error("انتقال صدای رنگ لغو شد"));
 });
}
function renderColors(){
 $("colors").innerHTML="";
 colors.forEach((c,i)=>{
  let d=document.createElement("div");d.className="color-row color-row-audio";
  d.innerHTML='<input type="color" aria-label="نمونه رنگ"><input aria-label="نام رنگ"><input aria-label="شماره رنگ"><button type="button" class="remove-color">×</button><div class="audio-tools"><button type="button" class="secondary record-color">● ضبط عبارت</button><button type="button" class="secondary stop-color" disabled>■ پایان ضبط</button><button type="button" class="secondary play-color">▶ پخش</button><button type="button" class="secondary upload-color">بارگذاری فایل</button><button type="button" class="secondary delete-audio">حذف صدا</button><input type="file" accept="audio/*" class="audio-file" hidden></div><small class="audio-state">عبارت پیشنهادی: '+escapeHtml(c.name)+'، شماره '+escapeHtml(c.code)+'</small>';
  let ins=d.querySelectorAll('input');ins[0].value=c.hex;ins[1].value=c.name;ins[2].value=c.code;
  ins[0].oninput=()=>{c.hex=ins[0].value;renderSequence()};
  ins[1].onchange=()=>{c.name=ins[1].value;d.querySelector(".audio-state").textContent="عبارت پیشنهادی: "+c.name+"، شماره "+c.code;persistReader()};
  ins[2].onchange=async()=>{const next=ins[2].value.trim(),old=c.code;if(!next||colors.some((x,j)=>j!==i&&x.code===next)){ins[2].value=old;notify("کد رنگ باید خالی نباشد و با کد رنگ دیگری تکرار نشود.");return}if(activeRecorder){ins[2].value=old;notify("هنگام ضبط صدا، کد رنگ را تغییر نده؛ ابتدا ضبط را متوقف کن.");return}try{await renameColorAudio(old,next,state.mapId);c.code=next;d.querySelector(".audio-state").textContent="عبارت پیشنهادی: "+c.name+"، شماره "+c.code;renderSequence();persistReader()}catch(e){ins[2].value=old;notify(e.message||"انتقال صدای رنگ انجام نشد.")}};
  d.querySelector(".remove-color").onclick=async()=>{if(activeRecorder){notify("هنگام ضبط صدا، رنگ را حذف نکن؛ ابتدا ضبط را متوقف کن.");return}if(colors.length<=1){notify("حداقل یک رنگ باید در نقشه باقی بماند.");return}if(!confirm("این رنگ و صدای ذخیره‌شده آن حذف شود؟"))return;const mapId=state.mapId,code=String(c.code),colorList=colors,button=d.querySelector(".remove-color");button.disabled=true;try{await deleteColorAudio(code,mapId);if(state.mapId!==mapId||colors!==colorList)return;const currentIndex=colorList.indexOf(c);if(currentIndex<0)return;colorList.splice(currentIndex,1);renderColors();renderSequence();persistReader();notify("رنگ و صدای اختصاصی آن حذف شد.")}catch(e){button.disabled=false;if(state.mapId===mapId)notify("حذف صدای این رنگ ذخیره نشد؛ رنگ حذف نشد. دوباره تلاش کن.")}};
  d.querySelector(".record-color").onclick=async()=>{
   const recordingMapId=state.mapId,recordingCode=String(c.code);
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){d.querySelector(".audio-state").textContent="ضبط صدا در این مرورگر پشتیبانی نمی‌شود؛ فایل صوتی را بارگذاری کن.";return}
   try{
    if(activeRecorder&&activeRecorder.state!=="inactive"){d.querySelector(".audio-state").textContent="ابتدا ضبط صدای قبلی را متوقف کن.";return}
    const stream=await navigator.mediaDevices.getUserMedia({audio:true}),chunks=[],recorder=new MediaRecorder(stream);activeStream=stream;activeRecorder=recorder;
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    recorder.onstop=async()=>{try{const blob=new Blob(chunks,{type:recorder.mimeType||"audio/webm"});await saveColorAudio(recordingCode,blob,recordingMapId);d.querySelector(".audio-state").textContent="صدای «"+c.name+"، شماره "+recordingCode+"» ذخیره شد."}catch(e){d.querySelector(".audio-state").textContent="ذخیره صدا انجام نشد."}stream.getTracks().forEach(t=>t.stop());if(activeRecorder===recorder){activeRecorder=null;activeStream=null}d.querySelector(".record-color").disabled=false;d.querySelector(".stop-color").disabled=true};
    recorder.onerror=()=>{stream.getTracks().forEach(t=>t.stop());if(activeRecorder===recorder){activeRecorder=null;activeStream=null}d.querySelector(".audio-state").textContent="ضبط صدا با خطا متوقف شد."};
    recorder.start();d.querySelector(".record-color").disabled=true;d.querySelector(".stop-color").disabled=false;d.querySelector(".audio-state").textContent="در حال ضبط: "+c.name+"، شماره "+recordingCode;
   }catch(e){d.querySelector(".audio-state").textContent="اجازه دسترسی به میکروفون داده نشد."}
  };
  d.querySelector(".stop-color").onclick=()=>{if(activeRecorder?.state==="recording")activeRecorder.stop()};
  d.querySelector(".upload-color").onclick=()=>d.querySelector(".audio-file").click();
  d.querySelector(".audio-file").onchange=async e=>{const f=e.target.files[0];if(!f)return;const uploadMapId=state.mapId,uploadCode=String(c.code);try{await saveColorAudio(uploadCode,f,uploadMapId);d.querySelector(".audio-state").textContent="فایل صدای "+c.name+" ذخیره شد."}catch(err){d.querySelector(".audio-state").textContent="ذخیره فایل انجام نشد."}e.target.value=""};
  d.querySelector(".play-color").onclick=async()=>{const playMapId=state.mapId,playCode=String(c.code);try{const blob=await getColorAudio(playCode,playMapId);if(!blob){d.querySelector(".audio-state").textContent="برای این رنگ هنوز صدایی ذخیره نشده است.";return}const url=URL.createObjectURL(blob),audio=new Audio(url),release=()=>{URL.revokeObjectURL(url);audio.onended=null;audio.onerror=null};audio.onended=release;audio.onerror=release;try{await audio.play()}catch(err){release();throw err}}catch(e){d.querySelector(".audio-state").textContent="پخش فایل صوتی ممکن نشد."}};
  d.querySelector(".delete-audio").onclick=async()=>{const deleteMapId=state.mapId,deleteCode=String(c.code);try{await deleteColorAudio(deleteCode,deleteMapId);d.querySelector(".audio-state").textContent="صدای اختصاصی این رنگ حذف شد."}catch(e){d.querySelector(".audio-state").textContent="حذف صدا ذخیره نشد."}};
  $("colors").append(d);
 });
}
renderColors();$("addColor").onclick=()=>{let code=1;while(colors.some(c=>c.code===String(code)))code++;colors.push({name:"رنگ جدید",code:String(code),hex:"#aa8877"});renderColors();renderSequence();persistReader()};
function loadSelectedImage(e){
 const f=e.target.files?.[0];if(!f)return;
 if(!f.type.startsWith("image/")){notify("لطفاً یک فایل تصویری انتخاب کن.");return}
 const loadToken=++imageLoadToken,mapId=state.mapId,pendingSave=flushMapPersistence();
 $("saveMap").disabled=true;
 pendingSave.then(()=>{
  if(loadToken!==imageLoadToken||state.mapId!==mapId)return;
  let imageUrl;
  try{imageUrl=URL.createObjectURL(f)}catch(err){$("saveMap").disabled=!sourceImage;notify("بازکردن فایل تصویری ممکن نشد.");return}
  const image=new Image();
  image.onload=()=>{
   URL.revokeObjectURL(imageUrl);
   if(loadToken!==imageLoadToken||state.mapId!==mapId)return;
   sourceImage=image;resetTransientMapTools();$("gridTool").classList.add("hidden");
   originalImageBlob=f;state.image=null;state.originalImageAvailable=false;
   $("empty").classList.add("hidden");$("imageArea").classList.remove("hidden");$("saveMap").disabled=false;
   ["cropX","cropY"].forEach(id=>$(id).value=0);["cropR","cropB"].forEach(id=>$(id).value=100);
   drawImage();updateImageComparison();
   notify("تصویر «"+f.name+"» آماده شد؛ با زدن «ذخیره نقشه»، عکس و نسخه اصلی آن ثبت می‌شوند.");
   $("file").value="";$("cameraFile").value="";
  };
  image.onerror=()=>{
   URL.revokeObjectURL(imageUrl);
   if(loadToken===imageLoadToken&&state.mapId===mapId){$("saveMap").disabled=!sourceImage;notify("خواندن تصویر ممکن نشد؛ یک عکس دیگر انتخاب کن.")}
  };
  image.src=imageUrl;
 },()=>{if(loadToken===imageLoadToken&&state.mapId===mapId){$("saveMap").disabled=!sourceImage;notify("به‌دلیل ناموفق بودن ذخیره تغییرات قبلی، تصویر جدید بارگذاری نشد تا اطلاعات نقشه از دست نرود.")}});
}
$("openCamera").onclick=()=>$("cameraFile").click();$("openGallery").onclick=()=>$("file").click();$("file").onchange=loadSelectedImage;$("cameraFile").onchange=loadSelectedImage;

let cornerMode=false,warpCorners=[];
function drawImage(){
 if(!sourceImage)return;
 const c=$("canvas"),ctx=c.getContext("2d"),w=sourceImage.naturalWidth,h=sourceImage.naturalHeight;
 c.width=w;c.height=h;ctx.drawImage(sourceImage,0,0,w,h);
 let x=+$("cropX").value/100*w,y=+$("cropY").value/100*h,r=+$("cropR").value/100*w,b=+$("cropB").value/100*h;
 ctx.fillStyle="rgba(20,25,20,.42)";ctx.fillRect(0,0,w,y);ctx.fillRect(0,y,x,h-y);ctx.fillRect(r,y,w-r,h-y);ctx.fillRect(x,b,r-x,h-b);
 ctx.strokeStyle="#e3b65e";ctx.lineWidth=Math.max(2,w/500);ctx.strokeRect(x,y,r-x,b-y);
 warpCorners.forEach((p,i)=>{ctx.fillStyle="#e33f32";ctx.beginPath();ctx.arc(p.x,p.y,Math.max(9,w/100),0,Math.PI*2);ctx.fill();ctx.fillStyle="#fff";ctx.font="bold "+Math.max(14,w/60)+"px sans-serif";ctx.fillText(String(i+1),p.x+12,p.y-12)});renderCornerFineTune();
}
function solveLinear(A,b){const n=b.length;for(let i=0;i<n;i++){let p=i;for(let j=i+1;j<n;j++)if(Math.abs(A[j][i])>Math.abs(A[p][i]))p=j;if(Math.abs(A[p][i])<1e-10)throw Error("نقاط انتخاب‌شده معتبر نیستند");[A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];let d=A[i][i];for(let k=i;k<n;k++)A[i][k]/=d;b[i]/=d;for(let j=0;j<n;j++)if(j!==i){let f=A[j][i];for(let k=i;k<n;k++)A[j][k]-=f*A[i][k];b[j]-=f*b[i]}}return b}
function rectifyPerspective(){
 if(warpCorners.length!==4)return;
 if(!quadIsValid(warpCorners,sourceImage.naturalWidth,sourceImage.naturalHeight)){$("rectifyStatus").textContent="چهار گوشه معتبر نیستند؛ آن‌ها را به‌ترتیب بالا-چپ، بالا-راست، پایین-راست و پایین-چپ انتخاب کن." ;return}
 try{
  const [p0,p1,p2,p3]=warpCorners,dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  let W=Math.round((dist(p0,p1)+dist(p3,p2))/2),H=Math.round((dist(p0,p3)+dist(p1,p2))/2),scale=Math.min(1,1300/Math.max(W,H));W=Math.max(2,Math.round(W*scale));H=Math.max(2,Math.round(H*scale));
  const dst=[{x:0,y:0},{x:W-1,y:0},{x:W-1,y:H-1},{x:0,y:H-1}],A=[],B=[];
  for(let i=0;i<4;i++){const {x,y}=dst[i],u=warpCorners[i].x,v=warpCorners[i].y;A.push([x,y,1,0,0,0,-u*x,-u*y]);B.push(u);A.push([0,0,0,x,y,1,-v*x,-v*y]);B.push(v)}
  const q=solveLinear(A,B),sc=document.createElement("canvas");sc.width=sourceImage.naturalWidth;sc.height=sourceImage.naturalHeight;const sx=sc.getContext("2d",{willReadFrequently:true});sx.drawImage(sourceImage,0,0);const input=sx.getImageData(0,0,sc.width,sc.height),out=document.createElement("canvas");out.width=W;out.height=H;const ox=out.getContext("2d"),od=ox.createImageData(W,H),d=od.data,s=input.data,sw=sc.width,sh=sc.height;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const z=q[6]*x+q[7]*y+1,rawU=(q[0]*x+q[1]*y+q[2])/z,rawV=(q[3]*x+q[4]*y+q[5])/z,u=Math.max(0,Math.min(sw-1,rawU)),v=Math.max(0,Math.min(sh-1,rawV)),x0=Math.floor(u),y0=Math.floor(v),x1=Math.min(sw-1,x0+1),y1=Math.min(sh-1,y0+1),fx=u-x0,fy=v-y0,i00=(y0*sw+x0)*4,i10=(y0*sw+x1)*4,i01=(y1*sw+x0)*4,i11=(y1*sw+x1)*4,di=(y*W+x)*4;for(let ch=0;ch<3;ch++){const top=s[i00+ch]*(1-fx)+s[i10+ch]*fx,bottom=s[i01+ch]*(1-fx)+s[i11+ch]*fx;d[di+ch]=Math.round(top*(1-fy)+bottom*fy)}d[di+3]=255}
  ox.putImageData(od,0,0);
  // جهت خروجی را با جهت عکس ورودی هماهنگ کن تا انتخاب گوشه‌های جابه‌جا، تصویر را ناخواسته ۹۰ درجه نچرخاند.
  const sourceLandscape=sourceImage.naturalWidth>=sourceImage.naturalHeight,outputLandscape=W>=H;
  let finalCanvas=out,wasRotated=false;
  if(sourceLandscape!==outputLandscape){
   const rotated=document.createElement("canvas");rotated.width=H;rotated.height=W;
   const rc=rotated.getContext("2d");rc.translate(rotated.width,0);rc.rotate(Math.PI/2);rc.drawImage(out,0,0);finalCanvas=rotated;wasRotated=true;
  }
  const im=new Image();im.onload=()=>{sourceImage=im;warpCorners=[];cornerMode=false;$("rectifyStatus").textContent=wasRotated?"جهت تصویر برای حفظ حالت افقی/عمودی عکس اصلی اصلاح شد. حالا نتیجه را بررسی کن؛ اگر محدوده اشتباه است، به تصویر اصلی برگرد و چهار گوشه را دوباره انتخاب کن.":"تصویر صاف شد. حالا محدوده برش و ذخیره را انجام بده.";drawImage();updateImageComparison()};im.onerror=()=>{$("rectifyStatus").textContent="ساخت پیش‌نمایش تصویر اصلاح‌شده انجام نشد."};im.src=finalCanvas.toDataURL("image/jpeg",.94);
 }catch(e){$("rectifyStatus").textContent="اصلاح تصویر انجام نشد: "+e.message}
}
$("rectifyImage").onclick=()=>{if(!sourceImage){notify("ابتدا عکس نقشه را وارد کن.");return}cornerMode=true;cornerFineTarget="warp";warpCorners=[];$("rectifyStatus").textContent="گوشه بالا-چپ را تقریبی لمس کن؛ سپس در ذره‌بین دقیق و تأیید کن.";drawImage()};
$("restoreOriginal").onclick=async()=>{try{const blob=originalImageBlob||await getOriginalImage();if(!blob){$("rectifyStatus").textContent="نسخه اصلی ذخیره‌شده‌ای پیدا نشد؛ عکس را دوباره از گالری وارد کن.";return}originalImageBlob=blob;sourceImage=await showImageBlob(blob);warpCorners=[];cornerMode=false;["cropX","cropY"].forEach(id=>$(id).value=0);["cropR","cropB"].forEach(id=>$(id).value=100);drawImage();updateImageComparison();$("rectifyStatus").textContent="به تصویر اصلی برگشتی؛ اصلاح قبلی روی آن اعمال نشده است."}catch(e){$("rectifyStatus").textContent="بازیابی تصویر اصلی ممکن نشد: "+e.message}};
let cornerFineIndex=-1,cornerFineTarget="warp";
function renderCornerFineTune(){
 const panel=$("cornerFineTune"),preview=$("cornerMagnifier");if(!panel||!preview)return;
 const list=cornerFineTarget==="grid"?gridCorners:warpCorners,img=cornerFineTarget==="grid"?gridImage:sourceImage;
 const active=(cornerFineTarget==="grid"?gridPickMode:cornerMode)&&list.length>0&&list.length<=4&&img&&img.naturalWidth;
 panel.classList.toggle("hidden",!active);if(!active)return;
 cornerFineIndex=list.length-1;const p=list[cornerFineIndex],ctx=preview.getContext("2d"),size=preview.width,zoom=8,sw=Math.max(8,size/zoom);
 ctx.clearRect(0,0,size,size);ctx.fillStyle="#eee";ctx.fillRect(0,0,size,size);
 const sx=Math.max(0,Math.min(img.naturalWidth-sw,p.x-sw/2)),sy=Math.max(0,Math.min(img.naturalHeight-sw,p.y-sw/2)),cw=Math.min(sw,img.naturalWidth-sx),ch=Math.min(sw,img.naturalHeight-sy);
 ctx.drawImage(img,sx,sy,cw,ch,0,0,size,size);
 const px=(p.x-sx)*size/sw,py=(p.y-sy)*size/sw;
 ctx.strokeStyle="#ff3d30";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(px-22,py);ctx.lineTo(px+22,py);ctx.moveTo(px,py-22);ctx.lineTo(px,py+22);ctx.stroke();
 ctx.beginPath();ctx.arc(px,py,6,0,Math.PI*2);ctx.stroke();
 $("cornerFineLabel").textContent=(cornerFineTarget==="grid"?"شبکه · ":"اصلاح کجی · ")+"گوشه "+(cornerFineIndex+1)+" از 4 · مختصات "+Math.round(p.x)+" ، "+Math.round(p.y);
}
function moveCorner(dx,dy){
 const list=cornerFineTarget==="grid"?gridCorners:warpCorners,img=cornerFineTarget==="grid"?gridImage:sourceImage;
 if(cornerFineIndex<0||!list[cornerFineIndex]||!img)return;
 const step=+$("cornerStep").value||1,p=list[cornerFineIndex];
 p.x=Math.max(0,Math.min(img.naturalWidth-1,p.x+dx*step));p.y=Math.max(0,Math.min(img.naturalHeight-1,p.y+dy*step));
 if(cornerFineTarget==="grid")drawGridOverlay();else drawImage();
}
$("cornerFineTune").querySelectorAll("[data-dx]").forEach(b=>b.onclick=()=>moveCorner(+b.dataset.dx,+b.dataset.dy));
$("confirmCorner").onclick=()=>{
 const grid=cornerFineTarget==="grid",list=grid?gridCorners:warpCorners,active=grid?gridPickMode:cornerMode;
 if(!active||list.length!==cornerFineIndex+1)return;
 $("cornerFineTune").classList.add("hidden");
 if(grid){
  if(list.length===4){
   if(!gridQuadIsValid(list)){gridCorners=[];drawGridOverlay();$("gridStatus").textContent="چهارگوشه معتبر نیست؛ نقاط را به‌ترتیب بالا-چپ، بالا-راست، پایین-راست و پایین-چپ دوباره انتخاب کن.";return}
   gridPickMode=false;persistGridCalibration();drawGridOverlay();$("gridStatus").textContent="چهار گوشه دقیق ثبت شد. خطوط راهنما را با مرز خانه‌ها مقایسه کن.";
  }else $("gridStatus").textContent="گوشه تأیید شد؛ نقطه بعدی را انتخاب کن.";
 }else if(list.length===4)rectifyPerspective();
 else $("rectifyStatus").textContent="گوشه تأیید شد؛ نقطه بعدی را انتخاب کن.";
};
$("undoCorner").onclick=()=>{
 const grid=cornerFineTarget==="grid",list=grid?gridCorners:warpCorners;if(!list.length)return;
 list.pop();$("cornerFineTune").classList.add("hidden");
 if(grid){gridPickMode=true;drawGridOverlay();$("gridStatus").textContent="نقطه قبلی حذف شد؛ دوباره انتخاب کن."}
 else{cornerMode=true;drawImage();$("rectifyStatus").textContent="نقطه قبلی حذف شد؛ دوباره انتخاب کن."}
};
function imagePointFromCanvas(canvas,img,e){
 const r=canvas.getBoundingClientRect(),scale=Math.min(r.width/img.naturalWidth,r.height/img.naturalHeight),dw=img.naturalWidth*scale,dh=img.naturalHeight*scale,left=r.left+(r.width-dw)/2,top=r.top+(r.height-dh)/2;
 return {x:Math.max(0,Math.min(img.naturalWidth-1,(e.clientX-left)/scale)),y:Math.max(0,Math.min(img.naturalHeight-1,(e.clientY-top)/scale))};
}
$("canvas").addEventListener("click",e=>{if(!cornerMode||warpCorners.length>=4)return;cornerFineTarget="warp";warpCorners.push(imagePointFromCanvas($("canvas"),sourceImage,e));drawImage();$("rectifyStatus").textContent="ذره‌بین را بررسی کن، با جهت‌ها نقطه را دقیق جابه‌جا کن و تأیید را بزن."});
["cropX","cropY","cropR","cropB"].forEach(id=>$(id).oninput=drawImage);
async function saveCurrentMap(){
 if(!sourceImage||!$("canvas").width){notify("ابتدا تصویر نقشه را آماده کن.");return false}
 try{
  await flushMapPersistence();
  const c=$("canvas"),x=+$("cropX").value/100*c.width,y=+$("cropY").value/100*c.height,r=+$("cropR").value/100*c.width,b=+$("cropB").value/100*c.height,cropW=Math.max(1,r-x),cropH=Math.max(1,b-y),scale=Math.min(1,2200/Math.max(cropW,cropH)),out=document.createElement("canvas");
  out.width=Math.max(1,Math.round(cropW*scale));out.height=Math.max(1,Math.round(cropH*scale));out.getContext("2d").drawImage(sourceImage,x,y,cropW,cropH,0,0,out.width,out.height);
  const previousMapImage=state.image;state.image=out.toDataURL("image/jpeg",.92);
  const gridWasReset=!!previousMapImage&&previousMapImage!==state.image;
  if(gridWasReset){gridCorners=[];gridRowOffsets=[];gridColOffsets=[];gridAnalysisStats=null;state.gridCorners=[];state.gridRowOffsets=[];state.gridColOffsets=[];state.gridAnalysisStats=null;gridImage=null;gridImageSource=""}
  state.originalImageAvailable=!!originalImageBlob;state.mapName=state.mapName||$("mapName").value.trim()||"نقشه بدون نام";state.rows=+$("rows").value;state.halfCols=+$("halfCols").value;
  await saveMapRecord(originalImageBlob);
  try{localStorage.setItem("naqshkhan-state",JSON.stringify(state))}catch(e){notify("نقشه در پایگاه اصلی ذخیره شد؛ اما حافظه سریع مرورگر برای نگهداری وضعیت کافی نیست.")}
  initGridTool();refreshMapList();
  notify(gridWasReset?"تصویر نقشه تغییر کرد و شبکه قبلی پاک شد؛ برای نمونه‌برداری دقیق، شبکه را دوباره تنظیم کن.":"نقشه «"+state.mapName+"» ذخیره شد.");
  return true;
 }catch(error){notify("ذخیره نقشه و تصویر اصلی انجام نشد؛ نسخه قبلی حفظ شده است. فضای دستگاه را بررسی کن.");return false}
}
$("saveMap").onclick=saveCurrentMap;


function updateGridAnalysisUi(){
 const analyze=$("analyzeGridEdges"),clear=$("clearGridAdjustments"),box=$("gridAnalysis");
 if(analyze)analyze.disabled=gridCorners.length!==4||!gridImage;
 const autoColorButton=$("autoDetectColors");if(autoColorButton)autoColorButton.disabled=gridCorners.length!==4||!gridImage;
 const autoGridButton=$("autoDetectGridSize");if(autoGridButton)autoGridButton.disabled=gridCorners.length!==4||!gridImage;
 if(clear)clear.disabled=gridCorners.length!==4||(!gridRowOffsets.length&&!gridColOffsets.length);
 const sampleButton=$("beginSampling");if(sampleButton)sampleButton.textContent=gridCorners.length===4?"تشخیص رنگ با شبکه تنظیم‌شده":"آماده‌سازی تصویر ردیف";
 if(box){
  box.className="grid-analysis"+(gridAnalysisStats?" good":"");
  box.innerHTML=gridAnalysisStats?"<b>پیشنهاد خطوط تصویری آماده شد</b><span>این تحلیل فقط جابه‌جایی محدود خطوط را پیشنهاد می‌کند؛ تعداد خطوط بررسی‌شده یا تغییر روشنایی، معیار تشخیص درست مرز قالی و خانه‌ها نیست. قبل از خواندن، محدوده و خطوط را با نقشه واقعی تطبیق بده.</span>":"<b>تحلیل تصویر هنوز انجام نشده است.</b><span>روش فعلی فقط اختلاف روشنایی اطراف خطوط را بررسی می‌کند و هنوز حاشیه کاغذ، محدوده واقعی خانه‌ها یا خمیدگی نقشه را به‌طور خودکار تشخیص نمی‌دهد.</span>";
 }
}
async function analyzeGridEdges(){
 if(gridCorners.length!==4||!gridImage){$("gridStatus").textContent="ابتدا چهار گوشه معتبر محدوده بافت را تعیین کن.";return}
 const rows=Math.max(1,Math.min(500,+$("rows").value||state.rows||1)),cols=gridColumnCount();
 const c=document.createElement("canvas");c.width=gridImage.naturalWidth;c.height=gridImage.naturalHeight;
 const ctx=c.getContext("2d",{willReadFrequently:true});ctx.drawImage(gridImage,0,0);
 const data=ctx.getImageData(0,0,c.width,c.height).data;
 const lum=(x,y)=>{x=Math.max(0,Math.min(c.width-1,Math.round(x)));y=Math.max(0,Math.min(c.height-1,Math.round(y)));const i=(y*c.width+x)*4;return .2126*data[i]+.7152*data[i+1]+.0722*data[i+2]};
 const yieldToUi=()=>new Promise(resolve=>setTimeout(resolve,0));
 const analyze=async(kind,count)=>{
  const out=[],quality=[],along=Math.min(28,Math.max(12,Math.floor((kind==="row"?c.width:c.height)/100)));
  for(let line=0;line<=count;line++){
   let best=0,bestScore=-1,base=0;
   for(let step=-5;step<=5;step++){
    const off=(line===0||line===count)?0:step*.04;let total=0,n=0;
    for(let k=1;k<along;k++){
     const t=k/along,u=kind==="row"?t:line/count,v=kind==="row"?line/count:t,p=gridBilinear(u,v);
     const pA=kind==="row"?gridBilinear(u,Math.max(0,v-.003)):gridBilinear(Math.max(0,u-.003),v);
     const pB=kind==="row"?gridBilinear(u,Math.min(1,v+.003)):gridBilinear(Math.min(1,u+.003),v);
     let nx=-(pB.y-pA.y),ny=pB.x-pA.x,len=Math.hypot(nx,ny)||1;nx/=len;ny/=len;
     const edgeA=kind==="row"?gridBilinear(u,0):gridBilinear(0,v),edgeB=kind==="row"?gridBilinear(u,1):gridBilinear(1,v),cell=Math.hypot(edgeB.x-edgeA.x,edgeB.y-edgeA.y)/Math.max(1,count),d=off*cell,delta=Math.max(1,cell*.07),x=p.x+nx*d,y=p.y+ny*d;
     total+=Math.abs(lum(x+nx*delta,y+ny*delta)-lum(x-nx*delta,y-ny*delta));n++;
    }
    const score=n?total/n:0;if(Math.abs(off)<.001)base=score;if(score>bestScore){bestScore=score;best=off}
   }
   out.push(best);quality.push({base,best:bestScore});
   if(line%3===0)await yieldToUi();
  }
  return {offsets:out,quality};
 };
 const rr=await analyze("row",rows),cc=await analyze("col",cols);
 gridRowOffsets=rr.offsets;gridColOffsets=cc.offsets;
 const all=[...rr.quality,...cc.quality],mean=all.reduce((s,q)=>s+q.best,0)/Math.max(1,all.length);
 const adjusted=all.filter((q,i)=>Math.abs((i<rr.quality.length?rr.offsets[i]:cc.offsets[i-rr.quality.length]))>.001).length;
 gridAnalysisStats={adjusted,mean};persistGridCalibration();drawGridOverlay();updateGridAnalysisUi();
 $("gridStatus").textContent="تحلیل کمکی تمام شد. خطوط پیشنهادی با جابه‌جایی محدود روی تصویر نمایش داده شدند؛ آن‌ها را با خطوط واقعی نقشه مقایسه کن.";
}
$("analyzeGridEdges").addEventListener("click",analyzeGridEdges);
$("clearGridAdjustments").addEventListener("click",()=>{
 gridRowOffsets=[];gridColOffsets=[];gridAnalysisStats=null;persistGridCalibration();drawGridOverlay();updateGridAnalysisUi();
 $("gridStatus").textContent="اصلاحات پیشنهادی پاک شدند و شبکه اولیه نمایش داده می‌شود.";
});

function gridColumnCount(){
 const half=Math.max(1,Math.min(500,+$("halfCols").value||state.halfCols||1));
 return $("readMode").value==="mirror"?Math.max(1,half*2-(half%2?1:0)):half;
}
function gridPoint(a,b,t){return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}}
function gridBilinear(u,v){
 const [tl,tr,br,bl]=gridCorners;
 const top=gridPoint(tl,tr,u),bottom=gridPoint(bl,br,u);
 return gridPoint(top,bottom,v);
}
function interpolateGridOffset(values,t){
 if(!values.length)return 0;
 const x=Math.max(0,Math.min(values.length-1,t*(values.length-1))),i=Math.floor(x),j=Math.min(values.length-1,i+1),f=x-i;
 return values[i]*(1-f)+values[j]*f;
}
function adjustedGridPoint(u,v){
 const rows=Math.max(1,Math.min(500,+$("rows").value||state.rows||1)),cols=gridColumnCount();
 const du=gridColOffsets.length?interpolateGridOffset(gridColOffsets,u)/cols:0;
 const dv=gridRowOffsets.length?interpolateGridOffset(gridRowOffsets,v)/rows:0;
 return gridBilinear(Math.max(0,Math.min(1,u+du)),Math.max(0,Math.min(1,v+dv)));
}


async function runAutoGridSizeDetection(){
 const button=$("autoDetectGridSize"),status=$("autoGridSizeStatus");if(!button||button.disabled)return;
 button.disabled=true;button.textContent="در حال تحلیل خطوط…";status.textContent="در حال بررسی تناوب خطوط شبکه؛ ممکن است چند ثانیه طول بکشد.";
 try{
  if(!window.NaqshKhanVision?.estimateGridSpacing)throw Error("موتور تشخیص شبکه بارگذاری نشده است؛ صفحه را تازه‌سازی کن.");
  if(gridCorners.length!==4)throw Error("ابتدا چهار گوشه محدوده خانه‌بندی‌شده را مشخص کن.");
  await waitForGridImage();
  const memory=Number(navigator.deviceMemory)||2,cores=Number(navigator.hardwareConcurrency)||2,maxSide=memory<=2||cores<=4?1200:1600;
  const result=await window.NaqshKhanVision.estimateGridSpacing(gridImage,{corners:gridCorners,maxSide});
  if(!result.rows||!result.cols||result.rows>500||result.cols>1000)throw Error("تعداد خانه‌ها از محدوده قابل پشتیبانی خارج است؛ چهار گوشه یا کیفیت تصویر را بررسی کن.");
  if(result.confidence<.12)throw Error("تناوب خطوط در چند ناحیه به اندازه کافی تکرارپذیر نبود؛ شبکه را دستی تنظیم کن یا محدوده را دقیق‌تر انتخاب کن.");
  const rows=Math.max(1,Math.min(500,result.rows)),cols=Math.max(1,Math.min(1000,result.cols));
  $("rows").value=rows;$("rows").dispatchEvent(new Event("change"));
  const half=$("readMode").value==="mirror"?Math.ceil(cols/2):cols;
  $("halfCols").value=Math.max(1,Math.min(500,half));$("halfCols").dispatchEvent(new Event("change"));
  $("rowNo").value=Math.min(Math.max(1,+$("rowNo").value||1),rows);
  gridRowOffsets=[];gridColOffsets=[];gridAnalysisStats=null;state.autoColorGrid=null;
  persistGridCalibration();drawGridOverlay();persistReader();
  const score=Math.round(result.confidence*100);
  status.textContent=(result.requiresReview?"نیازمند بازبینی دستی — ":"پیشنهاد اولیه — ")+"شبکه: "+rows+" ردیف و "+cols+" ستون؛ فاصله خطوط تقریباً "+result.pitchX.toFixed(1)+" × "+result.pitchY.toFixed(1)+" پیکسل. اطمینان و سازگاری خطوط "+score+"٪. تخمین از چند ناحیه مستقل انجام شده است؛ این عدد تضمین صحت نیست. خطوط را با خانه‌های واقعی مقایسه کن و در صورت انطباق، تشخیص رنگ را اجرا کن.";
  return {rows,cols,confidence:result.confidence,requiresReview:result.requiresReview};
  $("gridStatus").textContent="ابعاد پیشنهادی شبکه وارد شد. قبل از تشخیص رنگ، هم‌راستایی خطوط را بازبینی کن.";
 }catch(error){status.textContent="تشخیص خودکار شبکه ناموفق بود: "+(error?.message||"خطای ناشناخته")+". گوشه‌ها را دقیق‌تر انتخاب کن یا ابعاد را دستی تنظیم کن.";return false}
 finally{button.disabled=gridCorners.length!==4||!gridImage;button.textContent="تشخیص شبکه و تعداد خانه‌ها"}
}
$("autoDetectGridSize").addEventListener("click",runAutoGridSizeDetection);
async function renderAutoColorChart(){
 const data=state.autoColorGrid,canvas=$("colorChartCanvas"),button=$("exportColorChart");
 if(!canvas||!button||!data||!Array.isArray(data.cells)||!Array.isArray(data.paletteCodes)||data.cells.length!==data.rows*data.cols){if(button)button.disabled=true;return}
 const cellPx=Math.max(2,Math.min(8,Math.floor(1800/Math.max(data.rows,data.cols))));
 canvas.width=data.cols*cellPx;canvas.height=data.rows*cellPx;
 const ctx=canvas.getContext("2d",{alpha:false});ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
 const palette=data.paletteCodes.map(code=>colorByCode(code).hex);
 for(let row=0;row<data.rows;row++){
  for(let col=0;col<data.cols;col++){
   const k=data.cells[row*data.cols+col],hex=palette[k]||"#999999";
   ctx.fillStyle=hex;ctx.fillRect(col*cellPx,row*cellPx,cellPx,cellPx);
  }
  if(row%35===0)await new Promise(resolve=>setTimeout(resolve,0));
 }
 if(cellPx>=4){
  ctx.beginPath();ctx.strokeStyle="rgba(20,25,30,.32)";ctx.lineWidth=Math.max(.5,cellPx*.09);
  for(let x=0;x<=data.cols;x++){const px=x*cellPx+.5;ctx.moveTo(px,0);ctx.lineTo(px,canvas.height)}
  for(let y=0;y<=data.rows;y++){const py=y*cellPx+.5;ctx.moveTo(0,py);ctx.lineTo(canvas.width,py)}
  ctx.stroke();
 }
 button.disabled=false;
}
$("exportColorChart").addEventListener("click",()=>{
 const canvas=$("colorChartCanvas");if(!canvas.width||!canvas.height)return;
 canvas.toBlob(blob=>{if(!blob){$("autoColorStatus").textContent="ساخت فایل تصویر ممکن نشد؛ فضای آزاد دستگاه را بررسی کن.";return}
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=(state.mapName||"naqshkhan")+"-color-chart.png";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
 },"image/png");
});
function applyAutoGridRow(row){
 const data=state.autoColorGrid;if(!data||!Array.isArray(data.cells)||!Array.isArray(data.paletteCodes)||data.rows!==Math.max(1,Math.min(500,+$("rows").value||state.rows||1))||data.cols!==gridColumnCount())return false;
 const r=Math.max(1,Math.min(data.rows,Math.round(row||1)))-1,cols=data.cols;
 if(cols<1||data.cells.length!==data.rows*cols)return false;
 const direction=$("direction").value==="ltr"?"ltr":"rtl",mirror=$("readMode").value==="mirror",half=Math.max(1,Math.min(500,+$("halfCols").value||state.halfCols||1));
 let selected=[];
 if(mirror){
  const count=Math.min(half,cols);
  for(let i=0;i<count;i++){const col=direction==="rtl"?cols-1-i:i;selected.push(data.cells[r*cols+col])}
 }else{
  for(let i=0;i<cols;i++){const col=direction==="rtl"?cols-1-i:i;selected.push(data.cells[r*cols+col])}
 }
 const codes=selected.map(index=>data.paletteCodes[index]).filter(Boolean);
 if(!codes.length)return false;
 $("sequence").value=codes.join(",");sampledCodes=[...codes];sampleGeometry=[];sampleQuality=[];index=0;renderSequence();renderSampleReview();persistReader();
 return true;
}
async function runAutoColorDetection(){
 const button=$("autoDetectColors"),status=$("autoColorStatus"),preview=$("autoColorPreview");
 if(button.disabled)return;
 button.disabled=true;button.textContent="در حال تشخیص رنگ‌ها…";status.textContent="در حال خواندن خانه‌ها و تحلیل رنگ‌ها؛ بسته به اندازه نقشه ممکن است کمی زمان ببرد.";
 preview.innerHTML="";
 try{
  if(!window.NaqshKhanVision?.extractGridPalette)throw Error("موتور تشخیص رنگ بارگذاری نشده است؛ صفحه را تازه‌سازی کن.");
  if(gridCorners.length!==4)throw Error("ابتدا چهار گوشه محدوده بافت را تعیین کن.");
  await waitForGridImage();
  const rows=Math.max(1,Math.min(500,+$("rows").value||state.rows||1)),cols=gridColumnCount();
  const memory=Number(navigator.deviceMemory)||2,cores=Number(navigator.hardwareConcurrency)||2,maxSide=memory<=2||cores<=4?780:memory<=4?980:1250;
  const result=await window.NaqshKhanVision.extractGridPalette(gridImage,{rows,cols,maxSide,maxColors:18,pointAt:(u,v)=>adjustedGridPoint(u,v)});
  if(!result.cells.length||!result.palette.length)throw Error("از خانه‌های انتخاب‌شده رنگ قابل‌اعتمادی استخراج نشد.");
  const oldColors=colors.filter(color=>!color.autoGenerated),used=new Set(oldColors.map(color=>String(color.code)));colors=oldColors.slice();
  let nextCode=Math.max(0,...oldColors.map(color=>Number(color.code)).filter(Number.isFinite))+1;
  const paletteCodes=[];
  const lab=hex=>rgbArrayToLab(rgb(hex));
  for(let i=0;i<result.palette.length;i++){
   const item=result.palette[i],target=lab(item.hex);
   let nearest=null,best=Infinity;
   for(const color of oldColors){const d=Math.sqrt(target.reduce((sum,v,j)=>sum+(v-lab(color.hex)[j])**2,0));if(d<best){best=d;nearest=color}}
   if(nearest&&best<10){paletteCodes.push(String(nearest.code));continue}
   while(used.has(String(nextCode)))nextCode++;
   const code=String(nextCode++);used.add(code);
   colors.push({name:"رنگ قالی "+(i+1),code,hex:item.hex,autoGenerated:true});paletteCodes.push(code);
  }
  state.autoColorGrid={rows,cols,cells:result.cells,paletteCodes,meanDeltaE:result.meanDeltaE,uncertain:result.uncertain,updated:Date.now()};
  renderColors();applyAutoGridRow(+$("rowNo").value||1);
  const items=result.palette.map((p,i)=>'<span class="auto-color-chip"><i style="background:'+p.hex+'"></i><b>'+escapeHtml(colorByCode(paletteCodes[i]).name)+'</b><small>'+Math.round(p.share*1000)/10+'٪</small></span>');
  preview.innerHTML=items.join("");
  await renderAutoColorChart();
  status.textContent="تشخیص تمام شد: "+result.palette.length+" رنگ غالب، "+(rows*cols).toLocaleString("fa-IR")+" خانه بررسی شد. میانگین اختلاف رنگی "+result.meanDeltaE.toFixed(1)+" و خانه‌های نیازمند بازبینی "+result.uncertain.toLocaleString("fa-IR")+" مورد. پالت و توالی ردیف "+$("rowNo").value+" به بخش نقشه‌خوان اضافه شد؛ نتیجه را بررسی و ذخیره کن.";
  persistReader();
 }catch(error){status.textContent="تشخیص خودکار انجام نشد: "+(error?.message||"خطای ناشناخته")+". شبکه و تعداد خانه‌ها را بررسی کن."}
 finally{button.disabled=gridCorners.length!==4||!gridImage;button.textContent="✦ تشخیص و افزودن رنگ‌ها"}
}
$("autoDetectColors").addEventListener("click",runAutoColorDetection);

function quadIsValid(points,width,height){
 if(!Array.isArray(points)||points.length!==4||!width||!height||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>=width||p.y>=height))return false;
 const cross=(a,b,c)=>(b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x);
 const signs=points.map((p,i)=>cross(p,points[(i+1)%4],points[(i+2)%4]));
 if(signs.some(v=>Math.abs(v)<1))return false;
 if(!(signs.every(v=>v>0)||signs.every(v=>v<0)))return false;
 let area=0;for(let i=0;i<4;i++){const p=points[i],q=points[(i+1)%4];area+=p.x*q.y-q.x*p.y}
 return Math.abs(area)>width*height*.002;
}
function gridQuadIsValid(points){return !!gridImage&&quadIsValid(points,gridImage.naturalWidth,gridImage.naturalHeight)}
async function waitForGridImage(timeoutMs=15000){
 if(!state.image)throw Error("ابتدا تصویر نقشه را ذخیره کن.");
 if(!gridImage||gridImageSource!==state.image){
  gridImageSource=state.image;gridImage=new Image();const image=gridImage;
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error("آماده‌سازی تصویر شبکه بیش از حد طول کشید؛ دوباره تلاش کن.")),timeoutMs);
   image.onload=()=>{clearTimeout(timer);resolve()};
   image.onerror=()=>{clearTimeout(timer);reject(Error("تصویر ذخیره‌شده برای تحلیل باز نشد."))};
   image.src=state.image;
  });
 }
 if(!gridImage.complete||!gridImage.naturalWidth)throw Error("تصویر شبکه هنوز آماده نیست.");
 return gridImage;
}
let smartSetupRunning=false;
async function runSmartSetup(){
 const button=$("smartSetup"),status=$("smartSetupStatus");
 if(smartSetupRunning)return;
 if(!sourceImage||!sourceImage.naturalWidth){status.textContent="ابتدا عکس نقشه را از دوربین یا گالری انتخاب کن.";return}
 smartSetupRunning=true;button.setAttribute("aria-busy","true");button.classList.add("is-running");button.textContent="در حال تنظیم خودکار…";
 try{
  status.textContent="مرحله ۱ از ۴: تحلیل سبک تصویر و بهبود نور و وضوح…";
  if(!window.NaqshKhanVision)throw Error("موتور آفلاین تصویر بارگذاری نشده است؛ صفحه را یک بار تازه‌سازی کن.");
  const sourceW=sourceImage.naturalWidth,sourceH=sourceImage.naturalHeight;
  const deviceMemory=Number(navigator.deviceMemory)||2,logicalCores=Number(navigator.hardwareConcurrency)||2;
  const analysisSide=deviceMemory<=2||logicalCores<=4?780:deviceMemory<=4?980:1250;
  const vision=await window.NaqshKhanVision.analyze(sourceImage,{maxSide:analysisSide});
  // Apply enhancement only when it does not downscale the original; preserve full resolution on large photos.
  if(vision.enhancedDataUrl){
   const enhancedImage=new Image();
   await new Promise((resolve,reject)=>{enhancedImage.onload=resolve;enhancedImage.onerror=()=>reject(Error("پیش‌نمایش بهبود تصویر ساخته نشد."));enhancedImage.src=vision.enhancedDataUrl});
   sourceImage=enhancedImage;drawImage();updateImageComparison();
  }
  status.textContent="مرحله ۲ از ۴: ذخیره نسخه پردازش‌شده و حفظ تصویر اصلی…";
  const saved=await saveCurrentMap();
  if(!saved)throw Error("ذخیره تصویر انجام نشد؛ تصویر اصلی همچنان حفظ شده است.");
  status.textContent="مرحله ۳ از ۴: تعیین محدوده پیشنهادی نقشه…";
  await waitForGridImage();
  gridRowOffsets=[];gridColOffsets=[];gridAnalysisStats=null;gridPickMode=false;
  const sx=gridImage.naturalWidth/sourceW,sy=gridImage.naturalHeight/sourceH;
  const proposed=vision.corners?.map(p=>({x:p.x*sx,y:p.y*sy}))||[];
  const reliable=proposed.length===4&&vision.confidence>=.62&&gridQuadIsValid(proposed);
  // A low-confidence boundary detector must not stop grid analysis entirely.
  // Use a clearly labelled, editable full-image provisional rectangle as a fallback.
  const insetX=Math.max(0,gridImage.naturalWidth*.004),insetY=Math.max(0,gridImage.naturalHeight*.01);
  const fallback=[
   {x:insetX,y:insetY},
   {x:gridImage.naturalWidth-insetX,y:insetY},
   {x:gridImage.naturalWidth-insetX,y:gridImage.naturalHeight-insetY},
   {x:insetX,y:gridImage.naturalHeight-insetY}
  ];
  const usedFallback=!reliable;
  gridCorners=reliable?proposed:fallback;
  drawGridOverlay();updateGridAnalysisUi();
  persistGridCalibration();
  status.textContent=usedFallback
   ?"مرز بافت به‌صورت خودکار قطعی تشخیص داده نشد؛ برای اینکه فرایند متوقف نشود، کل محدوده عکس به‌عنوان کادر موقت انتخاب شد. خطوط پیشنهادی را حتماً بازبینی کن…"
   :"محدوده اولیه با اطمینان مناسب پیدا شد. اکنون فاصله خطوط شبکه بررسی می‌شود…";
  status.textContent+=" مرحله ۴ از ۴: تخمین تعداد ردیف و ستون از چند ناحیه مستقل…";
  const detected=await runAutoGridSizeDetection();
  if(detected){
   await analyzeGridEdges();persistGridCalibration();drawGridOverlay();
   status.textContent=(usedFallback?"کادر موقت کل عکس استفاده شد؛ ":"")+"تخمین شبکه انجام شد: "+detected.rows+" ردیف و "+detected.cols+" ستون. اطمینان "+Math.round(detected.confidence*100)+"٪. خطوط را با خانه‌های واقعی مقایسه کن؛ اگر حاشیه وارد کادر شده، چهار گوشه را اصلاح کن. سپس تشخیص رنگ را اجرا کن.";
  }else{
   status.textContent=(usedFallback?"کادر موقت کل عکس استفاده شد، اما ":"")+"تشخیص تعداد خانه‌ها به نتیجه قابل‌اعتماد نرسید. اکنون چهار گوشه و ابعاد دستی در دسترس هستند؛ کادر را اصلاح کن یا تعداد ردیف و ستون را دستی وارد کن.";
  }
 }catch(error){
  status.textContent="تنظیم هوشمند کامل نشد: "+(error?.message||"خطای ناشناخته")+". تصویر اصلی حفظ شده؛ دوباره تلاش کن یا از اصلاح دستی استفاده کن.";
 }finally{
  smartSetupRunning=false;button.removeAttribute("aria-busy");button.classList.remove("is-running");button.textContent="✦ تنظیم خودکار نقشه";
 }
}
function initGridTool(){
 const box=$("gridTool");if(!box)return;updateGridAnalysisUi();
 if(!state.image){box.classList.add("hidden");return}
 box.classList.remove("hidden");
 if(gridImageSource!==state.image){
  gridImageSource=state.image;gridImage=new Image();
  gridImage.onload=()=>{drawGridOverlay();updateGridAnalysisUi();};
  gridImage.onerror=()=>{$("gridStatus").textContent="تصویر شبکه باز نشد؛ نقشه را دوباره ذخیره کن.";};
  gridImage.src=state.image;
 }else drawGridOverlay();
}
function drawGridOverlay(){
 const c=$("gridCanvas");if(!c||!gridImage||!gridImage.complete||!gridImage.naturalWidth)return;
 c.width=gridImage.naturalWidth;c.height=gridImage.naturalHeight;
 const ctx=c.getContext("2d");ctx.drawImage(gridImage,0,0,c.width,c.height);
 if(gridCorners.length===4){
  const rows=Math.max(1,Math.min(500,+$("rows").value||state.rows||1)),cols=gridColumnCount();
  ctx.save();ctx.lineWidth=Math.max(1.2,c.width/1100);ctx.strokeStyle="rgba(215,151,78,.82)";
  for(let r=0;r<=rows;r++){
   const v=r/rows;ctx.beginPath();
   for(let k=0;k<=24;k++){const p=adjustedGridPoint(k/24,v);if(k===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y)}
   ctx.stroke();
  }
  ctx.strokeStyle=gridPickMode?"rgba(35,120,100,.18)":"rgba(35,120,100,.24)";ctx.lineWidth=Math.max(.55,c.width/2200);
  for(let col=0;col<=cols;col++){
   const u=col/cols;ctx.beginPath();
   for(let k=0;k<=24;k++){const p=adjustedGridPoint(u,k/24);if(k===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y)}
   ctx.stroke();
  }
  ctx.restore();
 }
 const radius=Math.max(8,Math.min(c.width,c.height)*.009);
 gridCorners.forEach((p,i)=>{
  ctx.beginPath();ctx.arc(p.x,p.y,radius,0,Math.PI*2);ctx.fillStyle="#a74638";ctx.fill();
  ctx.lineWidth=Math.max(2,radius*.2);ctx.strokeStyle="#fff";ctx.stroke();
  ctx.fillStyle="#fff";ctx.font="bold "+Math.max(13,radius*1.1)+"px sans-serif";ctx.fillText(String(i+1),p.x+radius*.8,p.y-radius*.8);
 });
 renderCornerFineTune();updateGridAnalysisUi();
}
function persistGridCalibration(){
 state.gridCorners=gridCorners.map(p=>({x:p.x,y:p.y}));state.gridRowOffsets=[...gridRowOffsets];state.gridColOffsets=[...gridColOffsets];state.gridAnalysisStats=gridAnalysisStats?({...gridAnalysisStats}):null;
 state.rows=+$("rows").value||state.rows;state.halfCols=+$("halfCols").value||state.halfCols;
 try{localStorage.setItem("naqshkhan-state",JSON.stringify(state))}catch(e){}
 if(state.image)saveMapRecord().catch(()=>{$("gridStatus").textContent="شبکه روی صفحه دیده می‌شود اما ذخیره پایدار آن انجام نشد."});
}
$("smartSetup").onclick=runSmartSetup;
$("pickGridCorners").onclick=()=>{
 if(!state.image){$("gridStatus").textContent="ابتدا نقشه را ذخیره کن.";return}
 gridPickMode=true;gridCorners=[];gridRowOffsets=[];gridColOffsets=[];gridAnalysisStats=null;state.gridCorners=[];state.gridRowOffsets=[];state.gridColOffsets=[];
 cornerFineTarget="grid";$("gridStatus").textContent="گوشه ۱ از ۴ را تقریبی لمس کن؛ سپس در ذره‌بین دقیق و تأیید کن.";
 drawGridOverlay();
};
$("resetGridCorners").onclick=()=>{
 gridPickMode=false;gridCorners=[];gridRowOffsets=[];gridColOffsets=[];gridAnalysisStats=null;state.gridCorners=[];state.gridRowOffsets=[];state.gridColOffsets=[];persistGridCalibration();drawGridOverlay();
 $("gridStatus").textContent="نقاط پاک شدند. برای ترسیم دوباره، تعیین چهار گوشه را بزن.";
};
$("gridCanvas").addEventListener("click",e=>{
 if(!gridPickMode||!gridImage||gridCorners.length>=4)return;
 cornerFineTarget="grid";gridCorners.push(imagePointFromCanvas($("gridCanvas"),gridImage,e));drawGridOverlay();
 $("gridStatus").textContent="گوشه "+gridCorners.length+" انتخاب شد؛ در ذره‌بین دقیقش کن و تأیید را بزن.";
});
$("rows").addEventListener("change",()=>{
 const value=Math.max(1,Math.min(500,Math.round(+$("rows").value||1)));$("rows").value=value;state.rows=value;if(state.autoColorGrid&&state.autoColorGrid.rows!==value){state.autoColorGrid=null;$("autoColorStatus").textContent="تعداد ردیف تغییر کرد؛ برای ساخت توالی دقیق، تشخیص رنگ را دوباره اجرا کن."}
 if(gridCorners.length===4){gridRowOffsets=[];gridAnalysisStats=null;persistGridCalibration();drawGridOverlay();$("gridStatus").textContent="تعداد ردیف تغییر کرد؛ خطوط افقی به حالت اولیه برگشتند. در صورت نیاز تحلیل را دوباره اجرا کن."}
 persistReader();
});
$("halfCols").addEventListener("change",()=>{
 const value=Math.max(1,Math.min(500,Math.round(+$("halfCols").value||1)));$("halfCols").value=value;state.halfCols=value;if(state.autoColorGrid){state.autoColorGrid=null;$("autoColorStatus").textContent="تعداد خانه‌ها تغییر کرد؛ برای ساخت توالی دقیق، تشخیص رنگ را دوباره اجرا کن."}
 if(gridCorners.length===4){gridColOffsets=[];gridAnalysisStats=null;persistGridCalibration();drawGridOverlay();$("gridStatus").textContent="تعداد خانه‌ها تغییر کرد؛ خطوط عمودی به حالت اولیه برگشتند. در صورت نیاز تحلیل را دوباره اجرا کن."}
 persistReader();
});
$("readMode").addEventListener("change",()=>{if(gridCorners.length===4){gridColOffsets=[];gridAnalysisStats=null;persistGridCalibration();drawGridOverlay();$("gridStatus").textContent="حالت قرینه‌سازی تغییر کرد؛ خطوط عمودی به حالت اولیه برگشتند."}});

function firstHalf(){return $("sequence").value.split(",").map(x=>x.trim()).filter(Boolean)}
function fullSequence(){let a=firstHalf();return $("readMode").value==="mirror"?a.concat([...a].reverse().slice(a.length%2?1:0)):a}
function colorByCode(code){return colors.find(c=>c.code===code)||{name:"رنگ تعریف‌نشده "+code,hex:"#999999"}}
function persistReader(){
 try{
  const totalRows=Math.max(1,+$("rows").value||state.rows||1);
  state.row=Math.max(1,Math.min(totalRows,+$("rowNo").value||1));$("rowNo").value=state.row;
  state.sequence=$("sequence").value;state.readMode=$("readMode").value;
  state.colors=colors.map(c=>({...c}));
  state.index=Math.max(0,Math.min(Math.max(0,fullSequence().length-1),index));index=state.index;
  state.groupMode=$("groupMode")?.value||"off";state.groupSize=+$("groupSize")?.value||4;
  state.completedRows=[...new Set((state.completedRows||[]).map(Number).filter(n=>Number.isInteger(n)&&n>=1&&n<=totalRows))].sort((a,b)=>a-b);
  if(mapPersistTimer)clearTimeout(mapPersistTimer);
  mapPersistTimer=setTimeout(()=>{
   mapPersistTimer=null;
   try{localStorage.setItem("naqshkhan-state",JSON.stringify(state))}catch(e){notify("ذخیره سریع وضعیت ممکن نشد؛ فضای مرورگر محدود است.")}
   if(state.image)saveMapRecord().catch(()=>notify("ذخیره موقعیت خواندن در پایگاه نقشه انجام نشد؛ فضای دستگاه را بررسی کن."));
  },1100);
 }catch(e){notify("ذخیره موقعیت خواندن انجام نشد؛ فضای ذخیره‌سازی دستگاه را بررسی کن.")}
}
async function flushMapPersistence(){
 if(mapPersistTimer){clearTimeout(mapPersistTimer);mapPersistTimer=null;
  try{localStorage.setItem("naqshkhan-state",JSON.stringify(state))}catch(e){notify("ذخیره سریع وضعیت در مرورگر ممکن نشد؛ نسخه پایگاه نقشه در حال ذخیره است.")}
  if(state.image)await saveMapRecord();
 }
 await mapSaveQueue;
}
function renderSequence(){let a=fullSequence();$("sequencePreview").innerHTML="";a.forEach((code,i)=>{let c=colorByCode(code),d=document.createElement("button");d.type="button";d.className="cell"+(i===index?" active-cell":"");d.style.background=c.hex;d.dataset.cellIndex=String(i);d.title="خانه "+(i+1)+": "+c.name+"؛ برای اصلاح لمس کن";d.setAttribute("aria-label","خانه "+(i+1)+"، "+c.name+"، شماره "+c.code+"؛ ویرایش");$("sequencePreview").append(d)});if(index>=a.length)index=Math.max(0,a.length-1);showCurrent()}
let selectedCellIndex=null,sequenceUndoStack=[];
function renderCellEditor(){
 const box=$("cellEditor"),palette=$("cellPalette"),undo=$("undoCellEdit");
 if(!box||!palette||!undo)return;
 palette.innerHTML="";
 if(selectedCellIndex===null){box.classList.add("hidden");undo.disabled=!sequenceUndoStack.length;return}
 const current=fullSequence()[selectedCellIndex];
 box.classList.remove("hidden");
 $("cellEditorTitle").textContent="اصلاح خانه "+(selectedCellIndex+1)+" · رنگ فعلی: "+colorByCode(current).name;
 colors.forEach(c=>{
  const b=document.createElement("button");b.type="button";b.className="palette-color"+(c.code===current?" selected":"");
  b.style.setProperty("--swatch",c.hex);b.textContent=c.name+" ("+c.code+")";
  b.setAttribute("aria-label","انتخاب رنگ "+c.name+" شماره "+c.code);
  b.onclick=()=>applyCellColor(c.code);palette.append(b);
 });
 undo.disabled=!sequenceUndoStack.length;
}
function applyCellColor(code){
 if(selectedCellIndex===null)return;
 const first=firstHalf(),n=first.length,mirror=$("readMode").value==="mirror",offset=selectedCellIndex-n;
 const target=mirror&&offset>=0?n-1-offset-(n%2?1:0):selectedCellIndex;
 if(target<0||target>=n)return;
 if(first[target]===code){renderCellEditor();return}
 sequenceUndoStack.push({sequence:$("sequence").value,index:index,sampledCodes:[...sampledCodes],sampleGeometry:sampleGeometry.map(g=>({...g})),sampleQuality:sampleQuality.map(q=>q?({...q,sample:[...q.sample]}):q)});
 if(sequenceUndoStack.length>30)sequenceUndoStack.shift();
 let autoCell=null;const auto=state.autoColorGrid;if(auto&&auto.rows&&auto.cols===gridColumnCount()){const row=Math.max(1,Math.min(auto.rows,+$("rowNo").value||1))-1,sourceCol=$("direction").value==="rtl"?auto.cols-1-target:target,cellIndex=row*auto.cols+sourceCol;if(cellIndex>=0&&cellIndex<auto.cells.length){autoCell={cellIndex,oldValue:auto.cells[cellIndex]};let paletteIndex=auto.paletteCodes.indexOf(code);if(paletteIndex<0){paletteIndex=auto.paletteCodes.length;auto.paletteCodes.push(code)}auto.cells[cellIndex]=paletteIndex}}
 first[target]=code;$("sequence").value=first.join(",");index=selectedCellIndex;
 renderSequence();renderCellEditor();persistReader();
 if(autoCell){sequenceUndoStack[sequenceUndoStack.length-1].autoCell=autoCell;renderAutoColorChart()}
 $("currentColor").textContent="خانه "+(selectedCellIndex+1)+" اصلاح شد: "+colorByCode(code).name;
}
$("sequencePreview").addEventListener("click",e=>{
 const cell=e.target.closest("[data-cell-index]");if(!cell)return;
 selectedCellIndex=+cell.dataset.cellIndex;index=selectedCellIndex;renderSequence();renderCellEditor();
});
$("resampleCellPoint").addEventListener("click",()=>{
 if(!sampleImageReady||!sampledCodes.length){$("sampleStatus").textContent="ابتدا تشخیص رنگ این ردیف را انجام بده تا بتوانی نقطه نمونه‌برداری را اصلاح کنی.";return}
 if(selectedCellIndex===null)return;
 const n=sampledCodes.length,offset=selectedCellIndex-n,target=offset>=0?n-1-offset-(n%2?1:0):selectedCellIndex;
 if(!sampleGeometry[target]){$("sampleStatus").textContent="اطلاعات هندسی خانه در دسترس نیست؛ ردیف را دوباره تشخیص بده.";return}
 resampleTargetIndex=selectedCellIndex;
 $("sampleStatus").textContent="حالا روی تصویر، داخل قسمت درستِ خانه "+(selectedCellIndex+1)+" لمس کن. رنگ از همان نقطه دوباره نمونه‌گیری می‌شود.";
 $("sampleCanvas").scrollIntoView({behavior:"smooth",block:"center"});
});
$("undoCellEdit").addEventListener("click",()=>{
 const previous=sequenceUndoStack.pop();if(!previous)return;
 if(previous.autoCell&&state.autoColorGrid){state.autoColorGrid.cells[previous.autoCell.cellIndex]=previous.autoCell.oldValue;}
 $("sequence").value=previous.sequence;index=previous.index;if(previous.sampledCodes)sampledCodes=[...previous.sampledCodes];if(previous.sampleGeometry)sampleGeometry=previous.sampleGeometry.map(g=>({...g}));if(previous.sampleQuality)sampleQuality=previous.sampleQuality.map(q=>q?({...q,sample:[...q.sample]}):q);renderSequence();renderCellEditor();renderSampleReview();drawSampleImage();renderAutoColorChart();persistReader();
 $("currentColor").textContent="آخرین اصلاح رنگ بازگردانده شد.";
});
function updateReaderMap(){let box=$("readerMap"),img=$("readerMapImage");if(!state.image){box.classList.add("hidden");return}if(img.dataset.loaded!=="yes"){img.src=state.image;img.dataset.loaded="yes"}box.classList.remove("hidden");let rows=Math.max(1,+state.rows||300),row=Math.min(rows,Math.max(1,+$("rowNo").value||1)),total=Math.max(1,fullSequence().length),cell=Math.min(total-1,Math.max(0,index));let band=$("rowBand"),marker=$("cellMarker");band.style.top=((row-1)/rows*100)+"%";band.style.height=(100/rows)+"%";let fromRight=$("direction").value!=="ltr";let cellWidth=100/total;marker.style.width=cellWidth+"%";marker.style.left=(fromRight?(100-(cell+1)*cellWidth):(cell*cellWidth))+"%";marker.style.top=((row-1)/rows*100)+"%";marker.style.height=(100/rows)+"%"}
function rowIsCompleted(row){return (state.completedRows||[]).includes(+row)}
function updateRowProgress(){const total=Math.max(1,+$("rows").value||state.rows||1),done=(state.completedRows||[]).filter(n=>n>=1&&n<=total).length,row=+$("rowNo").value||1;$("rowProgress").textContent="ردیف‌های تکمیل‌شده: "+done+" از "+total+" · ردیف فعلی: "+row+ (rowIsCompleted(row)?" · تکمیل‌شده":" · در حال کار");$("markRowDone").textContent=rowIsCompleted(row)?"لغو تکمیل این ردیف":"علامت‌گذاری ردیف به‌عنوان تکمیل‌شده";$("markRowDone").classList.toggle("completed",rowIsCompleted(row))}
function markRowCompleted(row,done=true){const total=Math.max(1,+$("rows").value||state.rows||1),n=+row;if(!Number.isInteger(n)||n<1||n>total)return;state.completedRows=state.completedRows||[];state.completedRows=done?[...new Set([...state.completedRows,n])].sort((a,b)=>a-b):state.completedRows.filter(x=>x!==n);persistReader();updateRowProgress()}
function showCurrent(){
 const a=fullSequence(),c=colorByCode(a[index]||""),next=a[index+1]?colorByCode(a[index+1]):null;
 const total=a.length,done=total?Math.min(total,index+1):0,percent=total?Math.round(done/total*100):0;
 updateRowProgress();
 $("currentColor").textContent=total?"ردیف "+($("rowNo").value||1)+" · خانه "+(index+1)+" از "+total+" · "+c.name+" · شماره "+c.code:"توالی را وارد کن";
 $("readState").textContent=timer?"در حال خواندن":"آماده";
 const step=$("readerStepState"),pct=$("readingProgressText"),fill=$("readingProgressFill"),swatch=$("activeColorSwatch"),name=$("activeColorName"),meta=$("activeColorMeta"),nextName=$("nextColorName");
 if(step)step.textContent=timer?"در حال خواندن":"آماده خواندن";
 if(pct)pct.textContent=percent.toLocaleString("fa-IR")+"٪";
 if(fill)fill.style.width=percent+"%";
 if(swatch){swatch.style.background=c.hex||"#778078";swatch.setAttribute("aria-label","رنگ "+(c.name||"تعریف‌نشده"))}
 if(name)name.textContent=total?c.name:"هنوز خانه‌ای انتخاب نشده";
 if(meta)meta.textContent=total?"خانه "+(index+1).toLocaleString("fa-IR")+" از "+total.toLocaleString("fa-IR")+" · کد نخ "+(c.code||"—"):"پس از واردکردن توالی نمایش داده می‌شود";
 if(nextName)nextName.textContent=next?next.name:"پایان توالی";
 [...$("sequencePreview").children].forEach((el,i)=>el.classList.toggle("active-cell",i===index));
 let active=$("sequencePreview").children[index];
 if(active)active.scrollIntoView({block:"nearest",inline:"center",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
 updateReaderMap();
 persistReader();
}
function countWord(n){const words={1:"یک",2:"دو",3:"سه",4:"چهار",5:"پنج",6:"شش",7:"هفت",8:"هشت",9:"نه",10:"ده"};return words[n]||String(n)}
function getSpeechChunk(){
 const a=fullSequence();if(!a.length)return {count:0,text:""};
 const grouping=$("groupMode").value==="repeat";
 const limit=grouping?Math.max(2,Math.min(10,+$("groupSize").value||4)):1;
 if(!grouping){const code=a[index];return {count:1,text:"یک "+colorByCode(code).name,first:colorByCode(code)}}
 const groups=[];let used=0,pos=index;
 while(pos<a.length){
  const code=a[pos];let run=1;
  while(pos+run<a.length&&a[pos+run]===code)run++;
  // Never split a consecutive run of the same color, even when it exceeds the selected group size.
  if(groups.length&&used+run>limit)break;
  groups.push({code,count:run});used+=run;pos+=run;
  if($("groupMode").value!=="repeat"||used>=limit)break;
 }
 const count=pos-index;
 const text=groups.map(g=>{const name=colorByCode(g.code).name;return g.count===1?"یک "+name:countWord(g.count)+" تا "+name}).join(" و ");
 return {count,text,first:colorByCode(a[index])};
}
async function speakCurrent(){
 const token=playbackToken,a=fullSequence();if(!a.length)return;const chunk=getSpeechChunk();spokenCount=Math.max(1,chunk.count);
 showCurrent();$("currentColor").textContent="ردیف "+($("rowNo").value||1)+" · خانه‌های "+(index+1)+" تا "+(index+spokenCount)+" · "+chunk.text;
 if(spokenCount===1){
  try{
   const clip=await getColorAudio(chunk.first.code);
   if(token!==playbackToken)return;
   if(clip){
    const url=URL.createObjectURL(clip),player=new Audio(url);activeAudioPlayer=player;activeAudioUrl=url;
    $("voiceStatus").textContent="صدای اختصاصی رنگ "+chunk.first.name+" در حال پخش است.";
    const played=await new Promise(resolve=>{
     let settled=false;
     const done=ok=>{if(settled)return;settled=true;player.onended=null;player.onerror=null;if(activeAudioPlayer===player){activeAudioPlayer=null;activeAudioUrl=null;activeAudioResolve=null}try{URL.revokeObjectURL(url)}catch(e){}resolve(ok)};
     activeAudioResolve=()=>done(false);player.onended=()=>done(true);player.onerror=()=>done(false);player.play().catch(()=>done(false));
    });
    if(token!==playbackToken)return;
    if(played)return;
   }
  }catch(e){if(token!==playbackToken)return}
 }
 if(token!==playbackToken)return;
 if("speechSynthesis"in window){
  speechSynthesis.cancel();speechSynthesis.resume();
  const u=new SpeechSynthesisUtterance(chunk.text);u.lang="fa-IR";u.rate=+$("speechRate").value||1;
  const voices=speechSynthesis.getVoices(),chosen=voices.find(v=>v.name===$("voiceSelect").value);if(chosen)u.voice=chosen;
  u.onstart=()=>$("voiceStatus").textContent="در حال خواندن: "+chunk.text;
  await new Promise(resolve=>{
   let settled=false;const done=()=>{if(settled)return;settled=true;if(activeSpeechResolve===done)activeSpeechResolve=null;resolve()};
   activeSpeechResolve=done;u.onend=done;u.onerror=()=>{$("voiceStatus").textContent="پخش صدا انجام نشد؛ صدای گوشی و پشتیبانی مرورگر را بررسی کن.";done()};
   if(token!==playbackToken){done();return}speechSynthesis.speak(u);
  });
 }else $("voiceStatus").textContent="این مرورگر قابلیت گفتار ندارد.";
}
function stop(){
 if(timer)clearTimeout(timer);timer=null;playbackToken++;
 const finishAudio=activeAudioResolve;activeAudioResolve=null;
 if(activeAudioPlayer){const player=activeAudioPlayer;activeAudioPlayer=null;try{player.pause();player.onended=null;player.onerror=null;player.removeAttribute("src");player.load()}catch(e){}}
 if(activeAudioUrl){try{URL.revokeObjectURL(activeAudioUrl)}catch(e){}activeAudioUrl=null}
 if(finishAudio)finishAudio();
 const finishSpeech=activeSpeechResolve;activeSpeechResolve=null;
 if("speechSynthesis"in window)speechSynthesis.cancel();
 if(finishSpeech)finishSpeech();
 showCurrent();
}


$("start").onclick=()=>{stop();const token=playbackToken,delay=Math.max(.3,+$("interval").value||1.2)*1000;const step=async()=>{if(token!==playbackToken)return;await speakCurrent();if(token!==playbackToken)return;timer=setTimeout(()=>{if(index+spokenCount<fullSequence().length){index+=spokenCount;showCurrent();step()}else if((+$("rowNo").value||1)<Math.max(1,+$("rows").value||state.rows||1)){markRowCompleted(+$("rowNo").value||1,true);$("rowNo").value=(+$("rowNo").value||1)+1;index=0;persistReader();showCurrent();step()}else{markRowCompleted(+$("rowNo").value||1,true);stop()}},delay)};timer=-1;step();showCurrent()};
$("pause").onclick=stop;
$("next").onclick=async()=>{stop();index=Math.min(fullSequence().length-1,index+spokenCount);await speakCurrent()};
$("prev").onclick=async()=>{stop();index=Math.max(0,index-1);await speakCurrent()};
$("repeat").onclick=()=>{stop();speakCurrent()};
$("markRowDone").onclick=()=>markRowCompleted(+$("rowNo").value||1,!rowIsCompleted(+$("rowNo").value||1));
$("prevRow").onclick=()=>{stop();$("rowNo").value=Math.max(1,(+$("rowNo").value||1)-1);index=0;if(!applyAutoGridRow(+$("rowNo").value))renderSequence()};
$("nextRow").onclick=()=>{stop();$("rowNo").value=Math.min(Math.max(1,+$("rows").value||state.rows||300),(+$("rowNo").value||1)+1);index=0;if(!applyAutoGridRow(+$("rowNo").value))renderSequence()};

function rgb(hex){let h=hex.replace("#","");return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)]}
function hexOf(r,g,b){return "#"+[r,g,b].map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,"0")).join("")}
function rgbArrayToLab(values){const linear=values.map(v=>{v=v/255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)}),r=linear[0],g=linear[1],b=linear[2],x=(r*.4124+g*.3576+b*.1805)/.95047,y=r*.2126+g*.7152+b*.0722,z=(r*.0193+g*.1192+b*.9505)/1.08883,f=t=>t>.008856?Math.cbrt(t):7.787*t+16/116,fx=f(x),fy=f(y),fz=f(z);return [116*fy-16,500*(fx-fy),200*(fy-fz)]}

// تشخیص کمکی رنگ یک ردیف با کالیبراسیون دو سر ردیف؛ بدون فرض اندازه ثابت تصویر
let sampledCodes=[],calibrationPoints=[],sampleImageReady=false,sampleGeometry=[],sampleQuality=[],resampleTargetIndex=null,sampleFocusPoint=null,gridSamplingPending=false;
function resetTransientMapTools(){
 cornerMode=false;warpCorners=[];cornerFineIndex=-1;
 gridPickMode=false;gridCorners=[];gridRowOffsets=[];gridColOffsets=[];gridAnalysisStats=null;gridImage=null;gridImageSource="";
 state.gridCorners=[];state.gridRowOffsets=[];state.gridColOffsets=[];state.gridAnalysisStats=null;
 sampledCodes=[];calibrationPoints=[];sampleImageReady=false;sampleGeometry=[];sampleQuality=[];resampleTargetIndex=null;sampleFocusPoint=null;gridSamplingPending=false;
 sequenceUndoStack=[];selectedCellIndex=null;
 $("cornerFineTune")?.classList.add("hidden");
 const canvas=$("sampleCanvas");if(canvas){const ctx=canvas.getContext("2d");ctx.clearRect(0,0,canvas.width,canvas.height)}
 renderSampleReview();renderCellEditor();
}
function drawSampleImage(){
 const c=$("sampleCanvas"); if(!c||!state.image)return;
 const im=new Image(); im.onload=()=>{c.width=im.naturalWidth;c.height=im.naturalHeight;const ctx=c.getContext("2d");ctx.drawImage(im,0,0);sampleImageReady=true;drawCalibrationMarkers();if(gridSamplingPending){gridSamplingPending=false;finishGridCalibratedRow()}else{$("sampleStatus").textContent="تصویر آماده است. مرکز اولین خانه را در جهت خواندن لمس کن."};};im.onerror=()=>$("sampleStatus").textContent="تصویر ذخیره‌شده باز نشد؛ دوباره نقشه را ذخیره کن.";im.src=state.image;
}
function drawCalibrationMarkers(){
 const c=$("sampleCanvas");if(!c||!sampleImageReady)return;const ctx=c.getContext("2d"),r=Math.max(7,Math.min(c.width,c.height)*.012);
 if(sampleGeometry.length){
  ctx.save();ctx.beginPath();sampleGeometry.forEach((g,i)=>{if(i===0)ctx.moveTo(g.x,g.y);else ctx.lineTo(g.x,g.y)});ctx.strokeStyle="rgba(34,116,82,.85)";ctx.lineWidth=Math.max(2,r*.28);ctx.setLineDash([r*.8,r*.55]);ctx.stroke();ctx.setLineDash([]);
  sampleGeometry.forEach((g,i)=>{const q=sampleQuality[i],bad=!q||q.distance>30||q.margin<8;ctx.beginPath();ctx.arc(g.x,g.y,Math.max(3,r*.48),0,Math.PI*2);ctx.fillStyle=bad?"#e34b3f":"#2d9c67";ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle="#fff";ctx.stroke();if(sampleGeometry.length<=60||i%5===0){ctx.fillStyle="#fff";ctx.font="bold "+Math.max(10,r*.9)+"px sans-serif";ctx.fillText(String(i+1),g.x+r*.55,g.y-r*.5)}});ctx.restore();
 }
 calibrationPoints.forEach((p,i)=>{ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fillStyle="#e33f32";ctx.fill();ctx.lineWidth=Math.max(2,r*.25);ctx.strokeStyle="#fff";ctx.stroke();ctx.fillStyle="#fff";ctx.font="bold "+Math.max(12,r*1.3)+"px sans-serif";ctx.fillText(String(i+1),p.x+r+2,p.y-r-2)});
 if(sampleFocusPoint){ctx.beginPath();ctx.arc(sampleFocusPoint.x,sampleFocusPoint.y,r*1.35,0,Math.PI*2);ctx.strokeStyle="#ffb52e";ctx.lineWidth=Math.max(3,r*.4);ctx.stroke();ctx.fillStyle="#ffb52e";ctx.font="bold "+Math.max(13,r*1.4)+"px sans-serif";ctx.fillText("نمونه",sampleFocusPoint.x+r*1.5,sampleFocusPoint.y-r*1.2)}

}
function sampleAt(x,y,spacing=12,nx=0,ny=1){
 if(!Array.isArray(colors)||!colors.length)throw Error("برای تشخیص رنگ، دست‌کم یک رنگ تعریف کن.");
 const c=$("sampleCanvas"),ctx=c.getContext("2d",{willReadFrequently:true}),rr=[],gg=[],bb=[];
 // سه ناحیه کوچک در عرض ردیف؛ با حذف اثر خطوط مرزی و نویز یک نقطه‌ای
 const offsets=[-.18,0,.18],strength=Math.max(20,Math.min(100,+$("sampleArea")?.value||45))/100,radius=Math.max(1,Math.min(12,Math.round(spacing*strength*.1)));
 for(const off of offsets){
  const sx=Math.max(0,Math.min(c.width-1,Math.round(x+nx*spacing*off))),sy=Math.max(0,Math.min(c.height-1,Math.round(y+ny*spacing*off)));
  const left=Math.max(0,sx-radius),top=Math.max(0,sy-radius),w=Math.min(radius*2+1,c.width-left),h=Math.min(radius*2+1,c.height-top),d=ctx.getImageData(left,top,w,h).data;
  for(let i=0;i<d.length;i+=4){rr.push(d[i]);gg.push(d[i+1]);bb.push(d[i+2])}
 }
 const mid=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)],sample=[mid(rr),mid(gg),mid(bb)],sampleLab=rgbArrayToLab(sample);
 // CIE Lab (D65) distance better follows perceived color difference than raw RGB distance.
 let best=null,dist=Infinity,second=Infinity;for(const color of colors){const q=rgbArrayToLab(rgb(color.hex)),v=(sampleLab[0]-q[0])**2+(sampleLab[1]-q[1])**2+(sampleLab[2]-q[2])**2;if(v<dist){second=dist;dist=v;best=color}else if(v<second)second=v}
 const distance=Math.sqrt(dist),secondDistance=Math.sqrt(second),margin=Number.isFinite(secondDistance)?secondDistance-distance:999;
 return {color:best,distance,secondDistance,margin,sample,sampleLab,metric:"CIE76"};
}
function renderSampleReview(){
 const summary=$("sampleReviewSummary"),list=$("sampleReviewList");if(!summary||!list)return;
 if(!sampledCodes.length){summary.textContent="هنوز نمونه‌ای ثبت نشده است.";list.innerHTML="";return}
 const bad=[];sampleQuality.forEach((q,i)=>{if(!q||q.distance>30||q.margin<8)bad.push(i)});
 summary.textContent="تعداد خانه‌ها: "+sampledCodes.length+" · نیازمند بازبینی: "+bad.length+" · سبز: اختلاف ادراکی رنگ کمتر، قرمز: اطمینان کمتر بر پایه Lab ΔE76 (تقریبی)";
 const show=bad.length?bad.slice(0,60):sampledCodes.map((_,i)=>i).slice(0,30);list.innerHTML="";
 show.forEach(i=>{const b=document.createElement("button");b.type="button";b.className="sample-review-cell"+((!sampleQuality[i]||sampleQuality[i].distance>30||sampleQuality[i].margin<8)?" needs-review":"");b.textContent="خانه "+(i+1)+" · "+colorByCode(sampledCodes[i]).name;b.dataset.sampleIndex=String(i);b.onclick=()=>{selectedCellIndex=i;index=i;renderSequence();renderCellEditor();$("sampleStatus").textContent="خانه "+(i+1)+" انتخاب شد؛ می‌توانی رنگ یا محل نمونه‌برداری را اصلاح کنی."};list.append(b)});
 if(bad.length>60){const note=document.createElement("small");note.textContent="فقط ۶۰ خانه اولِ نیازمند بازبینی نمایش داده شده‌اند؛ سایر خانه‌ها را از توالی رنگی انتخاب کن.";list.append(note)}
}
function pointFromEvent(e){const c=$("sampleCanvas"),r=c.getBoundingClientRect();return {x:(e.clientX-r.left)*c.width/r.width,y:(e.clientY-r.top)*c.height/r.height}}
function finishCalibratedRow(){
 const [a,m,b]=calibrationPoints,n=Math.max(1,Math.min(500,+$("halfCols").value||1));sampledCodes=[];
 const control={x:2*m.x-(a.x+b.x)/2,y:2*m.y-(a.y+b.y)/2};
 const uncertain=[];sampleGeometry=[];sampleQuality=[];
 for(let i=0;i<n;i++){
  const t=n===1?0:i/(n-1),u=1-t,x=u*u*a.x+2*u*t*control.x+t*t*b.x,y=u*u*a.y+2*u*t*control.y+t*t*b.y;
  const dx=2*u*(control.x-a.x)+2*t*(b.x-control.x),dy=2*u*(control.y-a.y)+2*t*(b.y-control.y),len=Math.hypot(dx,dy)||1;
  const spacing=Math.max(4,len/Math.max(1,n-1)),nx=-dy/len,ny=dx/len;
  const hit=sampleAt(x,y,spacing,nx,ny);sampledCodes.push(hit.color.code);sampleGeometry.push({x,y,spacing,nx,ny});sampleQuality.push({distance:hit.distance,margin:hit.margin,sample:hit.sample});if(hit.distance>30||hit.margin<8)uncertain.push(i+1);
 }
 $("sequence").value=sampledCodes.join(",");index=0;renderSequence();renderSampleReview();
 $("sampleStatus").textContent="نمونه‌برداری چندناحیه‌ای "+n+" خانه انجام شد. "+(uncertain.length?"خانه‌های مشکوک: "+uncertain.slice(0,30).join("، ")+(uncertain.length>30?" و "+(uncertain.length-30)+" مورد دیگر":"")+". رنگ این خانه‌ها را دستی بررسی کن.":"فاصله رنگ‌ها مناسب بود؛ با این حال نتیجه را با تصویر مقایسه کن.")+" فاصله رنگ با معیار تقریبی Lab ΔE76 محاسبه شده و آستانه آن به نور عکس، کیفیت دوربین و رنگ نخ وابسته است.";
 calibrationPoints=[];drawSampleImage();
}
$("sampleCanvas")?.addEventListener("click",e=>{
 if(!sampleImageReady){$("sampleStatus").textContent="ابتدا دکمه آماده‌سازی تصویر را بزن و صبر کن تا تصویر ظاهر شود.";return}
 const p=pointFromEvent(e);
 if(resampleTargetIndex!==null){
  const fullIndex=resampleTargetIndex,n=sampledCodes.length,offset=fullIndex-n;
  const target=offset>=0?n-1-offset-(n%2?1:0):fullIndex;
  if(target<0||target>=n||!sampleGeometry[target]){$("sampleStatus").textContent="اطلاعات نمونه این خانه موجود نیست؛ تشخیص ردیف را دوباره انجام بده.";resampleTargetIndex=null;return}
  const g=sampleGeometry[target],hit=sampleAt(p.x,p.y,g.spacing,g.nx,g.ny);
  sequenceUndoStack.push({sequence:$("sequence").value,index:index,sampledCodes:[...sampledCodes],sampleGeometry:sampleGeometry.map(g=>({...g})),sampleQuality:sampleQuality.map(q=>q?({...q,sample:[...q.sample]}):q)});if(sequenceUndoStack.length>30)sequenceUndoStack.shift();
  sampledCodes[target]=hit.color.code;sampleGeometry[target]={...g,x:p.x,y:p.y};sampleQuality[target]={distance:hit.distance,margin:hit.margin,sample:hit.sample};sampleFocusPoint={x:p.x,y:p.y};$("sequence").value=sampledCodes.join(",");selectedCellIndex=fullIndex;index=fullIndex;resampleTargetIndex=null;renderSequence();renderCellEditor();drawSampleImage();renderSampleReview();
  $("sampleStatus").textContent="خانه "+(fullIndex+1)+" از نقطه انتخاب‌شده دوباره نمونه‌گیری شد: "+hit.color.name+"، شماره "+hit.color.code+". اگر هنوز دقیق نیست، نقطه دیگری را امتحان کن.";
  return;
 }
 calibrationPoints.push(p);
 if(calibrationPoints.length===1){drawCalibrationMarkers();$("sampleStatus").textContent="نقطه ۱ ثبت شد. حالا مرکز خانه میانی همین ردیف را لمس کن."}
 else if(calibrationPoints.length===2){drawCalibrationMarkers();$("sampleStatus").textContent="نقطه ۲ ثبت شد. حالا مرکز آخرین خانه همان ردیف را لمس کن."}
 else finishCalibratedRow();
});
function resampleAllCells(){
 if(!sampleGeometry.length){$("sampleStatus").textContent="ابتدا تشخیص سه‌نقطه‌ای ردیف را انجام بده.";return}
 sequenceUndoStack.push({sequence:$("sequence").value,index:index,sampledCodes:[...sampledCodes],sampleGeometry:sampleGeometry.map(g=>({...g})),sampleQuality:sampleQuality.map(q=>q?({...q,sample:[...q.sample]}):q)});if(sequenceUndoStack.length>30)sequenceUndoStack.shift();
 sampleQuality=[];sampledCodes=sampleGeometry.map(g=>{const hit=sampleAt(g.x,g.y,g.spacing,g.nx,g.ny);sampleQuality.push({distance:hit.distance,margin:hit.margin,sample:hit.sample});return hit.color.code});
 $("sequence").value=sampledCodes.join(",");selectedCellIndex=0;index=0;renderSequence();renderCellEditor();renderSampleReview();drawSampleImage();
 $("sampleStatus").textContent="تمام "+sampledCodes.length+" خانه با اندازه نمونه‌برداری فعلی دوباره بررسی شدند. خانه‌های قرمز را در فهرست بازبینی کنترل کن؛ امتیازها تقریبی‌اند.";updateSampleAreaLabel();
}
function updateSampleAreaLabel(){const v=+$("sampleArea").value;$("sampleAreaValue").textContent=(v<=35?"کوچک":v<=65?"متوسط":"بزرگ")+" ("+v+"٪)";$("resampleAllCells").disabled=!sampleGeometry.length}$("sampleArea").addEventListener("input",updateSampleAreaLabel);$("resampleAllCells").addEventListener("click",resampleAllCells);updateSampleAreaLabel();
function finishGridCalibratedRow(){
 const rows=Math.max(1,Math.min(500,+$("rows").value||state.rows||1)),row=Math.max(1,Math.min(rows,+$("rowNo").value||1));
 const mirror=$("readMode").value==="mirror",fullCols=gridColumnCount(),n=mirror?Math.max(1,Math.min(500,+$("halfCols").value||state.halfCols||1)):fullCols;
 const v=(row-.5)/rows,rtl=$("direction").value!=="ltr",uncertain=[];
 sampledCodes=[];sampleGeometry=[];sampleQuality=[];calibrationPoints=[];
 for(let i=0;i<n;i++){
  const u=rtl?1-(i+.5)/fullCols:(i+.5)/fullCols;
  const p=adjustedGridPoint(u,v),du=.5/fullCols;
  const pA=adjustedGridPoint(Math.max(0,u-du),v),pB=adjustedGridPoint(Math.min(1,u+du),v);
  const dx=pB.x-pA.x,dy=pB.y-pA.y,len=Math.hypot(dx,dy)||1;
  const nx=-dy/len,ny=dx/len,spacing=Math.max(3,Math.hypot(dx,dy));
  const hit=sampleAt(p.x,p.y,spacing,nx,ny);
  sampledCodes.push(hit.color.code);sampleGeometry.push({x:p.x,y:p.y,spacing,nx,ny,u,v});
  sampleQuality.push({distance:hit.distance,margin:hit.margin,sample:hit.sample});
  if(hit.distance>30||hit.margin<8)uncertain.push(i+1);
 }
 $("sequence").value=sampledCodes.join(",");index=0;selectedCellIndex=null;resampleTargetIndex=null;renderSequence();renderSampleReview();drawCalibrationMarkers();
 $("sampleStatus").textContent="تشخیص شبکه‌ای ردیف "+row+" با استفاده از "+n+" مرکز خانه انجام شد. "+(mirror?"نیمه اول برای قرینه‌سازی ثبت شد. ":"")+" "+(uncertain.length?"خانه‌های مشکوک: "+uncertain.slice(0,30).join("، ")+(uncertain.length>30?" و "+(uncertain.length-30)+" مورد دیگر":"")+".":"فاصله رنگ‌های نمونه‌برداری‌شده مناسب بود؛ نتیجه را با تصویر مقایسه کن.")+" این روش از شبکه دستی/اصلاح‌شده استفاده می‌کند و تشخیص هوشمند رنگ نخ نیست.";
}
$("beginSampling").onclick=()=>{if(!state.image){$("sampleStatus").textContent="ابتدا عکس نقشه را در بخش نقشه ذخیره کن.";return}if(!colors.length){$("sampleStatus").textContent="ابتدا دست‌کم یک رنگ در بخش تعریف رنگ‌ها اضافه کن.";return}sampledCodes=[];sampleGeometry=[];sampleQuality=[];calibrationPoints=[];resampleTargetIndex=null;sampleFocusPoint=null;sampleImageReady=false;gridSamplingPending=gridCorners.length===4&&!!gridImage;renderSampleReview();$("sequence").value="";index=0;renderSequence();$("sampleStatus").textContent=gridSamplingPending?"در حال آماده‌سازی تصویر و تشخیص خانه‌ها با شبکه تنظیم‌شده…":"در حال آماده‌کردن تصویر…";drawSampleImage()};
$("undoSample").onclick=()=>{if(sampledCodes.length){sampledCodes.pop();sampleGeometry.pop();sampleQuality.pop();if(selectedCellIndex!==null&&selectedCellIndex>=sampledCodes.length)selectedCellIndex=sampledCodes.length?sampledCodes.length-1:null;index=Math.min(index,Math.max(0,sampledCodes.length-1));$("sequence").value=sampledCodes.join(",");renderSequence();renderCellEditor();renderSampleReview();drawSampleImage();$("sampleStatus").textContent="آخرین خانه از توالی و اطلاعات نمونه‌برداری آن حذف شد."}else $("sampleStatus").textContent="هنوز توالی‌ای برای حذف وجود ندارد."};
$("clearSamples").onclick=()=>{sampledCodes=[];sampleGeometry=[];sampleQuality=[];calibrationPoints=[];resampleTargetIndex=null;sampleFocusPoint=null;$("sequence").value="";renderSampleReview();index=0;renderSequence();$("sampleStatus").textContent="توالی پاک شد."};

function loadVoices(){if(!("speechSynthesis"in window)){$("voiceStatus").textContent="مرورگر این دستگاه قابلیت پخش گفتار را ندارد.";return}const list=speechSynthesis.getVoices(),sel=$("voiceSelect"),old=sel.value;sel.innerHTML='<option value="">انتخاب خودکار صدای دستگاه</option>';list.forEach(v=>{const o=document.createElement("option");o.value=v.name;o.textContent=v.name+" ("+v.lang+")";sel.append(o)});const fa=list.find(v=>/^fa([_-]|$)/i.test(v.lang));if(old&&list.some(v=>v.name===old))sel.value=old;else if(fa)sel.value=fa.name;$("voiceStatus").textContent=list.length?(fa?"صدای فارسی دستگاه آماده است.":"صدای فارسی پیدا نشد؛ صدای پیش‌فرض دستگاه امتحان می‌شود."):"فهرست صداها هنوز بارگذاری نشده؛ دوباره آزمایش کن."}
if("speechSynthesis"in window){loadVoices();speechSynthesis.onvoiceschanged=loadVoices}
function speakTest(){
 if(!("speechSynthesis"in window)){ $("voiceStatus").textContent="این محیط امکان پخش گفتار را ندارد. صفحه را در Google Chrome گوشی باز کن.";return}
 try{
  const synth=window.speechSynthesis;
  synth.cancel();synth.resume();
  $("voiceStatus").textContent="در حال آماده‌سازی صدای گوشی…";
  setTimeout(()=>{
   const voices=synth.getVoices(),selected=voices.find(v=>v.name===$("voiceSelect").value),fa=voices.find(v=>/^fa([_-]|$)/i.test(v.lang));
   const u=new SpeechSynthesisUtterance("سلام. این آزمایش صدای نقشه‌خوان قالی است. رنگ آبی، شماره دو.");
   u.lang="fa-IR";u.rate=+$("speechRate").value||1;if(selected||fa)u.voice=selected||fa;
   u.onstart=()=>{$("voiceStatus").textContent="صدا شروع شد. اگر چیزی نمی‌شنوی، صدای رسانه گوشی را زیاد کن."};
   u.onend=()=>{$("voiceStatus").textContent="آزمایش تمام شد. اگر صدایی نشنیدی، احتمالاً صدای فارسی روی گوشی نصب یا فعال نیست."};
   u.onerror=e=>{$("voiceStatus").textContent="پخش صدا از این محیط انجام نشد ("+(e.error||"خطای مرورگر")+"). لینک را در Google Chrome باز کن و دوباره آزمایش کن."};
   synth.speak(u);
  },250);
 }catch(e){$("voiceStatus").textContent="پخش صدا ممکن نشد. صفحه را در Google Chrome باز کن."}
}
$("testVoice").onclick=async()=>{let code=colors[0]?.code,mapId=state.mapId,colorName=colors[0]?.name;if(code){try{let clip=await getColorAudio(code,mapId);if(clip){const url=URL.createObjectURL(clip),a=new Audio(url),release=()=>{URL.revokeObjectURL(url);a.onended=null;a.onerror=null};a.onended=release;a.onerror=release;try{await a.play()}catch(err){release();throw err}$("voiceStatus").textContent="صدای اختصاصی رنگ "+colorName+" پخش شد.";return}}catch(e){}}speakTest()};
$("groupMode").onchange=()=>{index=0;renderSequence()};$("groupSize").onchange=()=>{index=0;renderSequence()};$("sequence").oninput=()=>{index=0;renderSequence()};$("readMode").onchange=()=>{index=0;if(!applyAutoGridRow(+$("rowNo").value||1))renderSequence()};$("rowNo").onchange=()=>{const total=Math.max(1,+$("rows").value||state.rows||1);$("rowNo").value=Math.max(1,Math.min(total,+$("rowNo").value||1));state.row=+$("rowNo").value;if(!applyAutoGridRow(state.row))showCurrent()};$("direction").onchange=()=>{state.direction=$("direction").value;if(!applyAutoGridRow(+$("rowNo").value||1))persistReader();updateReaderMap()};renderSequence();
let listening=false,recognitionStarting=false,recognitionRestartTimer=null,voiceCommandBusy=false,recognitionSession=0,voiceCommandEpoch=0,lastVoiceCommandText="",lastVoiceCommandAt=0,recognitionRetryDelay=900;
function normalizeVoiceText(value){
 return String(value||"").toLowerCase()
  .replace(/[ي]/g,"ی").replace(/[ك]/g,"ک").replace(/[ۀة]/g,"ه")
  .replace(/[\u064B-\u065F\u0670\u0640]/g,"")
  .replace(/[،,.؛؟!؟:؛«»"']/g," ")
  .replace(/[۰-۹]/g,d=>"۰۱۲۳۴۵۶۷۸۹".indexOf(d))
  .replace(/\u200c/g," ").replace(/\s+/g," ").trim();
}
function commandMatches(phrase){
 const t=normalizeVoiceText(phrase),hits=[];
 const patterns=[
  ["nextRow",/(?:ردیف\s*(?:بعدی|جلو|بعد)|برو\s*ردیف\s*بعد)/g],
  ["prevRow",/(?:ردیف\s*(?:قبلی|قبل)|برو\s*ردیف\s*قبل)/g],
  ["prev",/(?:خانه\s*قبلی|قبلی|برگرد|یک\s*خانه\s*عقب|عقب)/g],
  ["repeat",/(?:تکرار|دوباره|همین\s*خانه|از\s*اول\s*بخوان)/g],
  ["pause",/(?:توقف|ایست|صبر\s*کن|مکث|ساکت\s*شو|قطع\s*کن)/g],
  ["resume",/(?:ادامه|شروع\s*کن|راه\s*بیفت|ادامه\s*بده)/g],
  ["next",/(?:خانه\s*بعدی|بعدی|جلوتر|برو\s*جلو|بعد\s*برو)/g]
 ];
 for(const [type,re] of patterns){let m;while((m=re.exec(t))!==null)hits.push({type,index:m.index,length:m[0].length,score:m[0].length+(/[\s]/.test(m[0])?2:0)})}
 const custom=normalizeVoiceText($("nextWord").value);
 if(custom&&custom.length>=2){const escaped=custom.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),re=new RegExp("(?:^|\\s)"+escaped+"(?=\\s|$)","g");let m;while((m=re.exec(t))!==null)hits.push({type:"next",index:m.index,length:m[0].length,score:m[0].length})}
 hits.sort((a,b)=>a.index-b.index||b.length-a.length||b.score-a.score);
 const selected=[];
 for(const hit of hits){
  const start=hit.index,end=hit.index+hit.length;
  if(selected.some(item=>start<item.index+item.length&&end>item.index))continue;
  selected.push(hit);
 }
 return selected;
}
async function executeVoiceCommand(type){
 if(type==="next"){stop();index=Math.min(Math.max(0,fullSequence().length-1),index+Math.max(1,spokenCount));await speakCurrent()}
 else if(type==="prev"){stop();index=Math.max(0,index-1);await speakCurrent()}
 else if(type==="repeat"){await speakCurrent()}
 else if(type==="pause"){stop()}
 else if(type==="resume"){if(!timer)$("start").click()}
 else if(type==="nextRow")$("nextRow").click();
 else if(type==="prevRow")$("prevRow").click();
}
async function command(phrase,session){
 const hits=commandMatches(phrase);
 if(!hits.length){$("commandStatus").textContent="عبارت شنیده‌شده: «"+phrase+"»؛ فرمان شناخته‌شده‌ای پیدا نشد.";return}
 voiceCommandBusy=true;voiceCommandEpoch++;
 if(recognition&&recognitionStarting){try{recognition.stop()}catch(e){}}
 const labels={next:"خانه بعدی",prev:"خانه قبلی",repeat:"تکرار خانه",pause:"توقف خواندن",resume:"ادامه خواندن",nextRow:"ردیف بعدی",prevRow:"ردیف قبلی"};
 try{
  const completed=[];
  for(const hit of hits){
   if(!listening||session!==recognitionSession)break;
   await executeVoiceCommand(hit.type);
   completed.push(labels[hit.type]);
  }
  $("commandStatus").textContent=completed.length
   ?"شنیده شد: «"+phrase+"» · اجرا شد: "+completed.join("، ")
   :"فرمان به‌دلیل توقف میکروفون اجرا نشد.";
 }finally{
  voiceCommandBusy=false;
  if(listening&&session===recognitionSession&&!recognitionRestartTimer)recognitionRestartTimer=setTimeout(()=>{recognitionRestartTimer=null;if(listening&&session===recognitionSession&&!recognitionStarting){recognition=null;startRecognition()}},900);
 }
}
function stopRecognition(message){
 listening=false;recognitionStarting=false;recognitionSession++;voiceCommandEpoch++;lastVoiceCommandText="";lastVoiceCommandAt=0;
 if(recognitionRestartTimer){clearTimeout(recognitionRestartTimer);recognitionRestartTimer=null}
 if(recognition){const old=recognition;recognition=null;try{old.onend=null;old.stop()}catch(e){}}
 $("listen").textContent="فعال‌سازی میکروفون";
 if(message)$("commandStatus").textContent=message;
}
function startRecognition(){
 const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SR){stopRecognition("تشخیص گفتار فارسی در این مرورگر در دسترس نیست. از Chrome به‌روز استفاده کن.");return}
 if(!listening||recognitionStarting)return;
 try{
  const session=recognitionSession,rec=new SR();recognition=rec;rec.lang="fa-IR";rec.continuous=true;rec.interimResults=true;rec.maxAlternatives=5;
  rec.onstart=()=>{if(rec!==recognition)return;recognitionStarting=true;recognitionRetryDelay=900;$("listen").textContent="میکروفون فعال است · خاموش‌کردن";$("commandStatus").textContent="گوش می‌دهم؛ فرمان را کوتاه و واضح بگو."};
  rec.onresult=e=>{
   if(rec!==recognition||!listening||session!==recognitionSession)return;
   for(let i=e.resultIndex;i<e.results.length;i++){
    const result=e.results[i];if(!result.isFinal)continue;
    let best="",bestScore=-1;
    for(let j=0;j<result.length;j++){const phrase=result[j].transcript||"",hits=commandMatches(phrase),score=hits.reduce((sum,hit)=>sum+hit.score,0)+hits.length*4;if(score>bestScore){best=phrase;bestScore=score}}
    if(best.trim()){const normalized=normalizeVoiceText(best),now=Date.now();if(normalized&&normalized===lastVoiceCommandText&&now-lastVoiceCommandAt<1800)continue;lastVoiceCommandText=normalized;lastVoiceCommandAt=now;const commandEpoch=voiceCommandEpoch;commandQueue=commandQueue.then(()=>{if(!listening||session!==recognitionSession||commandEpoch!==voiceCommandEpoch)return;return command(best,session)}).catch(err=>{if(listening&&session===recognitionSession)$("commandStatus").textContent="اجرای فرمان با خطا روبه‌رو شد: "+(err?.message||"خطای نامشخص")})}
   }
  };
  rec.onerror=e=>{
   if(rec!==recognition)return;
   const messages={"not-allowed":"اجازه میکروفون داده نشده؛ مجوز میکروفون سایت را در تنظیمات مرورگر فعال کن.","service-not-allowed":"سرویس تشخیص گفتار اجازه اجرا ندارد؛ مجوز سایت و اتصال اینترنت را بررسی کن.","audio-capture":"میکروفون گوشی در دسترس نیست یا برنامه دیگری از آن استفاده می‌کند.","no-speech":"صدایی دریافت نشد؛ نزدیک‌تر و واضح‌تر صحبت کن.","network":"سرویس تشخیص گفتار به اینترنت وصل نشد.","aborted":"تشخیص گفتار متوقف شد."};
   if(e.error==="not-allowed"||e.error==="service-not-allowed"||e.error==="audio-capture"){stopRecognition(messages[e.error]);return}
   if(messages[e.error])$("commandStatus").textContent=messages[e.error];
   else $("commandStatus").textContent="اختلال تشخیص گفتار ("+e.error+")؛ در صورت امکان دوباره تلاش می‌کنم.";
   if(e.error==="network")recognitionRetryDelay=Math.min(8000,Math.max(1800,recognitionRetryDelay*2));
  };
  rec.onend=()=>{
   if(rec!==recognition)return;recognitionStarting=false;
   if(listening&&!voiceCommandBusy&&!recognitionRestartTimer)recognitionRestartTimer=setTimeout(()=>{recognitionRestartTimer=null;if(listening&&!voiceCommandBusy&&!recognitionStarting){recognition=null;startRecognition()}},recognitionRetryDelay);
   else if(!listening){recognition=null;$("listen").textContent="فعال‌سازی میکروفون"}
  };
  rec.start();
 }catch(e){recognitionStarting=false;recognition=null;if(listening){$("commandStatus").textContent="شروع میکروفون ممکن نشد؛ دوباره دکمه فعال‌سازی را بزن.";}}
}
$("listen").onclick=()=>{if(listening){stopRecognition("میکروفون خاموش شد.");return}listening=true;startRecognition()};
$("stopListen").onclick=()=>stopRecognition("میکروفون خاموش شد.");

function blobToDataURL(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob)})}
function dataURLToBlob(url){const [head,data]=url.split(",");const mime=(head.match(/data:([^;]+)/)||[])[1]||"application/octet-stream";const bin=atob(data);const bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return new Blob([bytes],{type:mime})}
async function readStore(name){const db=await audioDB;return new Promise((resolve,reject)=>{const r=db.transaction(name).objectStore(name).getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error)})}
async function writeStore(name,items){const db=await audioDB;return new Promise((resolve,reject)=>{const tx=db.transaction(name,"readwrite"),store=tx.objectStore(name);items.forEach(item=>store.put(item));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
async function readBackupStores(){const db=await audioDB;return new Promise((resolve,reject)=>{const tx=db.transaction(["maps","images","clips"],"readonly"),result={maps:[],images:[],clips:[]};for(const name of Object.keys(result)){const req=tx.objectStore(name).getAll();req.onsuccess=()=>{result[name]=req.result||[]};req.onerror=()=>{try{tx.abort()}catch(e){}reject(req.error)}}tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error||Error("خواندن اطلاعات پشتیبان ناموفق بود"));tx.onabort=()=>reject(tx.error||Error("خواندن پشتیبان لغو شد"))})}
async function makeBackup(){await flushMapPersistence();const {maps,images,clips}=await readBackupStores();const imageData=[];for(const item of images)if(item.blob)imageData.push({id:item.id,updated:item.updated||0,data:await blobToDataURL(item.blob)});const clipData=[];for(const item of clips){if(item.blob)clipData.push({code:item.code,mapId:item.mapId||null,colorCode:item.colorCode===undefined?null:String(item.colorCode),updated:item.updated||0,data:await blobToDataURL(item.blob)});else if(item.disabled)clipData.push({code:item.code,mapId:item.mapId||null,colorCode:item.colorCode===undefined?null:String(item.colorCode),updated:item.updated||0,deleted:true})}return {format:"naqshkhan-backup",version:2,created:new Date().toISOString(),currentState:JSON.parse(localStorage.getItem("naqshkhan-state")||"null"),maps,images:imageData,clips:clipData}}
$("export").onclick=async()=>{if(activeRecorder){notify("ابتدا ضبط فعال را متوقف کن و منتظر پیام ذخیره صدا بمان؛ سپس پشتیبان بگیر.");return}const btn=$("export");btn.disabled=true;btn.textContent="در حال آماده‌سازی پشتیبان…";try{const data=await makeBackup(),blob=new Blob([JSON.stringify(data)],{type:"application/json"}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="naqshkhan-full-backup.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1500);notify("پشتیبان کامل آماده شد؛ فایل شامل نقشه‌ها، تصویرهای اصلی و صداهای رنگ است.")}catch(e){notify("ساخت پشتیبان کامل انجام نشد: "+e.message)}finally{btn.disabled=false;btn.textContent="دریافت پشتیبان کامل همه نقشه‌ها و صداها"}};
$("importBackup").onclick=()=>$("backupFile").click();
async function restoreBackupAtomically(maps,images,clips){
 const db=await audioDB;
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(["maps","images","clips"],"readwrite");
  try{
   const stores={maps:tx.objectStore("maps"),images:tx.objectStore("images"),clips:tx.objectStore("clips")};
   maps.forEach(item=>stores.maps.put(item));
   images.forEach(item=>stores.images.put(item));
   clips.forEach(item=>stores.clips.put(item));
  }catch(error){try{tx.abort()}catch(e){}reject(error);return}
  tx.oncomplete=()=>resolve();
  tx.onerror=()=>reject(tx.error||Error("ذخیره اطلاعات پشتیبان ناموفق بود"));
  tx.onabort=()=>reject(tx.error||Error("بازیابی لغو شد؛ اطلاعات قبلی حفظ شدند"));
 });
}
$("backupFile").onchange=async e=>{
 const file=e.target.files?.[0];if(!file)return;
 const btn=$("importBackup");btn.disabled=true;
 try{
  const backup=JSON.parse(await file.text());
  if(backup.format!=="naqshkhan-backup"||backup.version!==2||!Array.isArray(backup.maps)||!Array.isArray(backup.images)||!Array.isArray(backup.clips))throw Error("ساختار یا نسخه فایل پشتیبان معتبر نیست.");
  const validDataUrl=v=>typeof v==="string"&&/^data:[^,]+;base64,[A-Za-z0-9+/]+=*$/i.test(v),unique=(arr,key)=>Array.isArray(arr)&&arr.every(x=>x&&typeof x==="object"&&!Array.isArray(x)&&x[key]!==undefined&&x[key]!==null)&&new Set(arr.map(x=>String(x[key]))).size===arr.length;
  const finiteIn=(v,min,max)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
  const validMap=m=>{
   if(!m||typeof m.mapId!=="string"||!m.mapId.trim()||(m.image!==null&&m.image!==undefined&&!validDataUrl(m.image)))return false;
   if(m.mapName!==undefined&&typeof m.mapName!=="string")return false;
   if(m.sequence!==undefined&&typeof m.sequence!=="string")return false;
   if(m.rows!==undefined&&(!finiteIn(m.rows,1,500)||!Number.isInteger(m.rows)))return false;
   if(m.halfCols!==undefined&&(!finiteIn(m.halfCols,1,500)||!Number.isInteger(m.halfCols)))return false;
   const rows=finiteIn(m.rows,1,500)?m.rows:500;
   if(m.row!==undefined&&(!finiteIn(m.row,1,rows)||!Number.isInteger(m.row)))return false;
   if(m.index!==undefined&&(!finiteIn(m.index,0,200000)||!Number.isInteger(m.index)))return false;
   if(m.completedRows!==undefined&&(!Array.isArray(m.completedRows)||m.completedRows.some(n=>!finiteIn(n,1,rows)||!Number.isInteger(n))))return false;
   if(m.colors!==undefined&&(!Array.isArray(m.colors)||!m.colors.length||!unique(m.colors,"code")||m.colors.some(c=>typeof c.name!=="string"||typeof c.code!=="string"||!c.code.trim()||typeof c.hex!=="string"||!/^#[0-9a-f]{6}$/i.test(c.hex))))return false;
   if(m.gridCorners!==undefined&&(!Array.isArray(m.gridCorners)||(m.gridCorners.length!==0&&m.gridCorners.length!==4)||m.gridCorners.some(p=>!p||!finiteIn(p.x,0,100000)||!finiteIn(p.y,0,100000))))return false;
   for(const [key,maxLength] of [["gridRowOffsets",501],["gridColOffsets",1001]])if(m[key]!==undefined&&(!Array.isArray(m[key])||m[key].length>maxLength||m[key].some(v=>!finiteIn(v,-1,1))))return false;
   if(m.gridAnalysisStats!==undefined&&m.gridAnalysisStats!==null&&(!m.gridAnalysisStats||typeof m.gridAnalysisStats!=="object"||!finiteIn(m.gridAnalysisStats.adjusted,0,2000)||!Number.isInteger(m.gridAnalysisStats.adjusted)||(m.gridAnalysisStats.mean!==undefined&&m.gridAnalysisStats.mean!==null&&!finiteIn(m.gridAnalysisStats.mean,0,100000))))return false;
   if(m.readMode!==undefined&&!["mirror","once"].includes(m.readMode))return false;
   if(m.direction!==undefined&&!["rtl","ltr"].includes(m.direction))return false;
   return true;
  };
  if(!unique(backup.maps,"mapId")||backup.maps.some(m=>!validMap(m)))throw Error("اطلاعات یکی از نقشه‌ها ناقص، خارج از محدوده یا تکراری است.");
  if(!unique(backup.images,"id")||backup.images.some(x=>!x||typeof x.id!=="string"||!x.id.trim()||!validDataUrl(x.data)))throw Error("اطلاعات یکی از تصویرهای پشتیبان ناقص یا تکراری است.");
  if(!unique(backup.clips,"code")||backup.clips.some(x=>!x||typeof x.code!=="string"||!x.code.trim()||(x.mapId!==undefined&&x.mapId!==null&&typeof x.mapId!=="string")||(x.deleted!==true&&!validDataUrl(x.data))))throw Error("اطلاعات یکی از صداهای پشتیبان ناقص یا تکراری است.");
  if(backup.currentState!==null&&backup.currentState!==undefined&&(typeof backup.currentState!=="object"||Array.isArray(backup.currentState)))throw Error("وضعیت جاری در فایل پشتیبان معتبر نیست.");
  if(!confirm("بازیابی "+backup.maps.length+" نقشه، "+backup.images.length+" تصویر و "+backup.clips.length+" فایل صوتی انجام شود؟ اطلاعات هم‌نام جایگزین می‌شوند."))return;
  const images=backup.images.map(x=>({id:x.id,updated:x.updated||Date.now(),blob:dataURLToBlob(x.data)}));
  const clips=backup.clips.map(x=>({code:String(x.code),...(x.mapId?{mapId:String(x.mapId)}:{}),...(x.colorCode!==undefined&&x.colorCode!==null?{colorCode:String(x.colorCode)}:{}),updated:x.updated||Date.now(),disabled:x.deleted===true,blob:x.deleted===true?null:dataURLToBlob(x.data)}));
  await flushMapPersistence();
  await restoreBackupAtomically(backup.maps,images,clips);
  if(backup.currentState){try{localStorage.setItem("naqshkhan-state",JSON.stringify(backup.currentState))}catch(e){notify("اطلاعات اصلی بازیابی شد، اما تنظیمات جاری در حافظه مرورگر جا نشد؛ نقشه را از فهرست باز کن.")}}
  await refreshMapList();
  if(backup.currentState?.mapId&&backup.maps.some(m=>m.mapId===backup.currentState.mapId))await openSavedMap(backup.currentState.mapId);
  notify("بازیابی پشتیبان کامل شد. همه اطلاعات در یک تراکنش ذخیره شدند.");
 }catch(err){notify("بازیابی انجام نشد: "+err.message)}
 finally{btn.disabled=false;e.target.value=""}
};

async function clearAllLocalData(){const db=await audioDB;return new Promise((resolve,reject)=>{const tx=db.transaction(["maps","images","clips"],"readwrite");["maps","images","clips"].forEach(name=>tx.objectStore(name).clear());tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("پاک‌سازی پایگاه داده انجام نشد"));tx.onabort=()=>reject(tx.error||Error("پاک‌سازی لغو شد"))})}
$("clear").onclick=async()=>{if(!confirm("تمام نقشه‌ها، تصویرهای اصلی، صداهای اختصاصی و تنظیمات این مرورگر برای همیشه پاک شوند؟ این کار بازگشت‌پذیر نیست؛ قبل از آن پشتیبان بگیر."))return;if(activeRecorder){notify("ابتدا ضبط فعال را متوقف کن و منتظر پیام ذخیره صدا بمان؛ سپس پاک‌سازی کن.");return}const btn=$("clear");btn.disabled=true;try{stop();await flushMapPersistence();await clearAllLocalData();localStorage.removeItem("naqshkhan-state");location.reload()}catch(e){btn.disabled=false;notify("پاک‌سازی کامل نشد: "+e.message)}};

async function saveMapRecord(originalBlob=null){
 const record={...state,colors:colors.map(c=>({...c})),completedRows:[...(state.completedRows||[])],gridCorners:(state.gridCorners||[]).map(p=>({...p})),gridRowOffsets:[...(state.gridRowOffsets||[])],gridColOffsets:[...(state.gridColOffsets||[])],sequence:$("sequence").value,readMode:$("readMode").value,direction:$("direction").value,row:+$("rowNo").value||1,updated:Date.now()};
 // Serialize writes so a slower earlier snapshot can never overwrite a newer reader position.
 const write=mapSaveQueue.catch(()=>{}).then(async()=>{
  const db=await audioDB;
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(originalBlob?["maps","images"]:"maps","readwrite");
   tx.objectStore("maps").put(record);
   if(originalBlob)tx.objectStore("images").put({id:"original:"+record.mapId,blob:originalBlob,updated:Date.now()});
   tx.oncomplete=resolve;
   tx.onerror=()=>reject(tx.error||Error("ذخیره نقشه ناموفق بود"));
   tx.onabort=()=>reject(tx.error||Error("ذخیره نقشه لغو شد"));
  });
 });
 mapSaveQueue=write;
 return write;
}
async function refreshMapList(){const db=await audioDB;const records=await new Promise((resolve,reject)=>{const req=db.transaction("maps").objectStore("maps").getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)});const sel=$("mapLibrary");sel.innerHTML='<option value="">انتخاب نقشه ذخیره‌شده…</option>';records.sort((x,y)=>(y.updated||0)-(x.updated||0)).forEach(m=>{const o=document.createElement("option");o.value=m.mapId;o.textContent=(m.mapName||"نقشه بدون نام")+" · "+new Date(m.updated||0).toLocaleDateString("fa-IR");sel.append(o)});sel.value=state.mapId}
async function openSavedMap(id){
 if(!id)return;
 const token=++mapOpenToken;++imageLoadToken;
 await flushMapPersistence();
 const db=await audioDB;
 const m=await new Promise((resolve,reject)=>{const r=db.transaction("maps").objectStore("maps").get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 if(token!==mapOpenToken||!m)return;
 stop();
 originalImageBlob=null;sourceImage=null;$("saveMap").disabled=true;
 Object.assign(state,m);
 resetTransientMapTools();
 gridCorners=Array.isArray(m.gridCorners)?m.gridCorners.map(p=>({x:p.x,y:p.y})):[];
 gridRowOffsets=Array.isArray(m.gridRowOffsets)?[...m.gridRowOffsets]:[];
 gridColOffsets=Array.isArray(m.gridColOffsets)?[...m.gridColOffsets]:[];
 state.gridCorners=gridCorners.map(p=>({...p}));state.gridRowOffsets=[...gridRowOffsets];state.gridColOffsets=[...gridColOffsets];state.gridAnalysisStats=m.gridAnalysisStats?({...m.gridAnalysisStats}):null;
 colors=Array.isArray(m.colors)?m.colors.map(c=>({...c})):colors;
 const totalRows=Math.max(1,+m.rows||300);
 state.completedRows=[...new Set((Array.isArray(m.completedRows)?m.completedRows:[]).map(Number).filter(n=>Number.isInteger(n)&&n>=1&&n<=totalRows))].sort((a,b)=>a-b);
 $("mapName").value=m.mapName||"";
 $("sequence").value=m.sequence||"";
 $("readMode").value=m.readMode||"mirror";
 $("direction").value=m.direction||"rtl";
 // Clamp the saved position only after the selected map's own sequence and mode are active.
 index=Math.max(0,Math.min(Math.max(0,fullSequence().length-1),Number.isFinite(+m.index)?+m.index:0));
 state.index=index;
 $("rows").value=totalRows;
 $("halfCols").value=m.halfCols||100;
 $("rowNo").value=Math.max(1,Math.min(totalRows,+m.row||1));
 if(m.groupMode)$("groupMode").value=m.groupMode;
 if(m.groupSize)$("groupSize").value=m.groupSize;
 renderColors();renderSequence();
 if(state.image){
  const imageForMap=m.image,mapIdForMap=m.mapId;
  sourceImage=new Image();
  sourceImage.onload=async()=>{
   if(token!==mapOpenToken||state.mapId!==mapIdForMap)return;
   $("empty").classList.add("hidden");$("imageArea").classList.remove("hidden");$("saveMap").disabled=true;
   drawImage();
   try{originalImageBlob=await getOriginalImage(mapIdForMap)}catch(e){originalImageBlob=null}
   if(token!==mapOpenToken||state.mapId!==mapIdForMap)return;
   $("saveMap").disabled=false;updateImageComparison();updateReaderMap();
   gridCorners=Array.isArray(state.gridCorners)?state.gridCorners.map(p=>({x:p.x,y:p.y})):[];
   gridRowOffsets=Array.isArray(state.gridRowOffsets)?[...state.gridRowOffsets]:[];
   gridColOffsets=Array.isArray(state.gridColOffsets)?[...state.gridColOffsets]:[];
   gridAnalysisStats=state.gridAnalysisStats?({...state.gridAnalysisStats}):gridRowOffsets.length||gridColOffsets.length?{adjusted:gridRowOffsets.filter(v=>Math.abs(v)>.001).length+gridColOffsets.filter(v=>Math.abs(v)>.001).length,mean:null}:null;
   updateGridAnalysisUi();initGridTool();renderAutoColorChart();
  };
  sourceImage.onerror=()=>{if(token===mapOpenToken)$("mapStatus").textContent="تصویر این نقشه باز نشد؛ ممکن است فایل پشتیبان ناقص باشد."};
  sourceImage.src=imageForMap;
 }else{
  sourceImage=null;originalImageBlob=null;
  $("empty").classList.remove("hidden");$("imageArea").classList.add("hidden");$("saveMap").disabled=true;
 }
 try{localStorage.setItem("naqshkhan-state",JSON.stringify(state))}catch(e){notify("نقشه باز شد؛ اما ذخیره سریع وضعیت در مرورگر به‌دلیل کمبود فضا ممکن نشد.")}
 notify("نقشه «"+(state.mapName||"بدون نام")+"» باز شد.");
}
$("newMap").onclick=async()=>{try{await flushMapPersistence()}catch(e){notify("نقشه جدید ساخته نشد؛ ذخیره نقشه قبلی ناموفق بود. ابتدا فضای ذخیره‌سازی دستگاه را بررسی کن.");return}++mapOpenToken;++imageLoadToken;stop();state.mapId="map-"+Date.now().toString(36);state.mapName="";state.image=null;state.originalImageAvailable=false;state.row=1;state.sequence="";state.index=0;state.completedRows=[];resetTransientMapTools();$("gridTool").classList.add("hidden");originalImageBlob=null;sourceImage=null;index=0;$("mapName").value="";$("sequence").value="";$("rowNo").value=1;$("empty").classList.remove("hidden");$("imageArea").classList.add("hidden");$("saveMap").disabled=true;renderSequence();refreshMapList();notify("نقشه جدید آماده است؛ تصویر را وارد کن.")};
$("mapLibrary").onchange=e=>openSavedMap(e.target.value).catch(()=>notify("بازکردن نقشه ذخیره‌شده ممکن نشد."));

try{let saved=JSON.parse(localStorage.getItem("naqshkhan-state")||"null");if(saved){Object.assign(state,saved);if(!saved.mapId)state.mapId="map-legacy";if(saved.colors){colors=saved.colors;renderColors()}if(saved.sequence)$("sequence").value=saved.sequence;if(saved.readMode)$("readMode").value=saved.readMode;if(saved.direction)$("direction").value=saved.direction;if(saved.index!==undefined)index=saved.index;if(Array.isArray(saved.completedRows))state.completedRows=saved.completedRows;if(saved.groupMode&&$("groupMode"))$("groupMode").value=saved.groupMode;if(saved.groupSize&&$("groupSize"))$("groupSize").value=saved.groupSize;if(saved.groupMode&&$("groupMode"))$("groupMode").value=saved.groupMode;if(saved.groupSize&&$("groupSize"))$("groupSize").value=saved.groupSize;$("rows").value=state.rows;$("halfCols").value=state.halfCols;$("rowNo").value=state.row||1;if(state.image){sourceImage=new Image();sourceImage.onload=async()=>{$("empty").classList.add("hidden");$("imageArea").classList.remove("hidden");$("saveMap").disabled=true;let c=$("canvas");c.width=sourceImage.naturalWidth;c.height=sourceImage.naturalHeight;c.getContext("2d").drawImage(sourceImage,0,0);updateReaderMap();try{originalImageBlob=await getOriginalImage(state.mapId)}catch(e){originalImageBlob=null}$("saveMap").disabled=false;updateImageComparison();gridCorners=Array.isArray(state.gridCorners)?state.gridCorners.map(p=>({x:p.x,y:p.y})):[];gridRowOffsets=Array.isArray(state.gridRowOffsets)?[...state.gridRowOffsets]:[];gridColOffsets=Array.isArray(state.gridColOffsets)?[...state.gridColOffsets]:[];updateGridAnalysisUi();initGridTool();renderAutoColorChart()};sourceImage.src=state.image};$("mapName").value=state.mapName||"";notify("اطلاعات ذخیره‌شده بازیابی شد.")}}catch(e){} refreshMapList().catch(()=>{});
if("serviceWorker"in navigator){window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js?v=86.016",{updateViaCache:"none"}).then(()=>$("offlineState").textContent="آماده").catch(()=>$("offlineState").textContent="نیازمند میزبانی HTTPS"))}

initAccessControl();
