const $=id=>document.getElementById(id);
let sourceImage=null,timer=null,index=0,recognition=null,colors=[{name:"سیاه",code:"1",hex:"#222222"},{name:"آبی",code:"2",hex:"#2878bd"},{name:"سفید",code:"3",hex:"#f4f2e9"}];
const state={image:null,mapName:"",rows:300,halfCols:100,sequence:"1,2,2,3",row:1};
function notify(t){$("mapStatus").textContent=t}
function updateNet(){let online=navigator.onLine;$("net").textContent=online?"اتصال اینترنت برقرار":"بدون اتصال · حالت محلی";$("net").className="pill "+(online?"green":"")}
window.addEventListener("online",updateNet);window.addEventListener("offline",updateNet);updateNet();
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));["map","reader","settings"].forEach(id=>$(id).classList.toggle("hidden",id!==b.dataset.tab));if(b.dataset.tab==="reader")renderSequence()});
function renderColors(){$("colors").innerHTML="";colors.forEach((c,i)=>{let d=document.createElement("div");d.className="color-row";d.innerHTML='<input type="color" value="'+c.hex+'"><input value="'+c.name+'"><input value="'+c.code+'"><button type="button">×</button>';let ins=d.querySelectorAll("input");ins[0].oninput=()=>{c.hex=ins[0].value;renderSequence()};ins[1].onchange=()=>c.name=ins[1].value;ins[2].onchange=()=>{c.code=ins[2].value;renderSequence()};d.querySelector("button").onclick=()=>{colors.splice(i,1);renderColors();renderSequence()};$("colors").append(d)})}
renderColors();$("addColor").onclick=()=>{colors.push({name:"رنگ جدید",code:String(colors.length+1),hex:"#aa8877"});renderColors();renderSequence()};
function loadSelectedImage(e){let f=e.target.files[0];if(!f)return;if(!f.type.startsWith("image/")){notify("لطفاً یک فایل تصویری انتخاب کن.");return}let reader=new FileReader();reader.onload=()=>{sourceImage=new Image();sourceImage.onload=()=>{$("empty").classList.add("hidden");$("imageArea").classList.remove("hidden");$("saveMap").disabled=false;drawImage();notify("تصویر «"+f.name+"» بارگذاری شد. محدوده را بررسی و ذخیره کن.");$("file").value="";$("cameraFile").value=""};sourceImage.onerror=()=>notify("خواندن تصویر ممکن نشد؛ یک عکس دیگر انتخاب کن.");sourceImage.src=reader.result};reader.onerror=()=>notify("فایل تصویر خوانده نشد.");reader.readAsDataURL(f)}
$("openCamera").onclick=()=>$("cameraFile").click();$("openGallery").onclick=()=>$("file").click();$("file").onchange=loadSelectedImage;$("cameraFile").onchange=loadSelectedImage;
function drawImage(){if(!sourceImage)return;let c=$("canvas"),ctx=c.getContext("2d"),w=sourceImage.naturalWidth,h=sourceImage.naturalHeight;c.width=w;c.height=h;ctx.drawImage(sourceImage,0,0,w,h);let x=+$("cropX").value/100*w,y=+$("cropY").value/100*h,r=+$("cropR").value/100*w,b=+$("cropB").value/100*h;ctx.fillStyle="rgba(20,25,20,.42)";ctx.fillRect(0,0,w,y);ctx.fillRect(0,y,x,h-y);ctx.fillRect(r,y,w-r,h-y);ctx.fillRect(x,b,r-x,h-b);ctx.strokeStyle="#e3b65e";ctx.lineWidth=Math.max(2,w/500);ctx.strokeRect(x,y,r-x,b-y)}
["cropX","cropY","cropR","cropB"].forEach(id=>$(id).oninput=drawImage);
$("saveMap").onclick=()=>{let c=$("canvas"),x=+$("cropX").value/100*c.width,y=+$("cropY").value/100*c.height,r=+$("cropR").value/100*c.width,b=+$("cropB").value/100*c.height,out=document.createElement("canvas");out.width=Math.max(1,r-x);out.height=Math.max(1,b-y);out.getContext("2d").drawImage(sourceImage,x,y,out.width,out.height,0,0,out.width,out.height);state.image=out.toDataURL("image/jpeg",.92);state.rows=+$("rows").value;state.halfCols=+$("halfCols").value;localStorage.setItem("naqshkhan-state",JSON.stringify(state));notify("نقشه و تنظیمات روی همین دستگاه ذخیره شد.")};
function firstHalf(){return $("sequence").value.split(",").map(x=>x.trim()).filter(Boolean)}
function fullSequence(){let a=firstHalf();return $("readMode").value==="mirror"?a.concat([...a].reverse().slice(a.length%2?1:0)):a}
function colorByCode(code){return colors.find(c=>c.code===code)||{name:"رنگ تعریف‌نشده "+code,hex:"#999999"}}
function persistReader(){try{state.row=+$("rowNo").value||1;state.sequence=$("sequence").value;state.readMode=$("readMode").value;state.colors=colors;state.index=index;localStorage.setItem("naqshkhan-state",JSON.stringify(state))}catch(e){notify("فضای ذخیره‌سازی کافی نیست؛ تصویر کوچک‌تری انتخاب کن.")}}
function renderSequence(){let a=fullSequence();$("sequencePreview").innerHTML="";a.forEach((code,i)=>{let c=colorByCode(code),d=document.createElement("span");d.className="cell"+(i===index?" active-cell":"");d.style.background=c.hex;d.title="خانه "+(i+1)+": "+c.name;$("sequencePreview").append(d)});if(index>=a.length)index=Math.max(0,a.length-1);showCurrent();persistReader()}
function updateReaderMap(){let box=$("readerMap"),img=$("readerMapImage");if(!state.image){box.classList.add("hidden");return}if(img.dataset.loaded!=="yes"){img.src=state.image;img.dataset.loaded="yes"}box.classList.remove("hidden");let rows=Math.max(1,+state.rows||300),row=Math.min(rows,Math.max(1,+$("rowNo").value||1)),total=Math.max(1,fullSequence().length),cell=Math.min(total-1,Math.max(0,index));let band=$("rowBand"),marker=$("cellMarker");band.style.top=((row-1)/rows*100)+"%";band.style.height=(100/rows)+"%";let fromRight=$("direction").value!=="ltr";let cellWidth=100/total;marker.style.width=cellWidth+"%";marker.style.left=(fromRight?(100-(cell+1)*cellWidth):(cell*cellWidth))+"%";marker.style.top=((row-1)/rows*100)+"%";marker.style.height=(100/rows)+"%"}
function showCurrent(){let a=fullSequence(),c=colorByCode(a[index]||"");$("currentColor").textContent=a.length?"ردیف "+($("rowNo").value||1)+" · خانه "+(index+1)+" از "+a.length+" · "+c.name+" · شماره "+c.code:"توالی را وارد کن";$("readState").textContent=timer?"در حال خواندن":"آماده";[...$("sequencePreview").children].forEach((el,i)=>el.classList.toggle("active-cell",i===index));let active=$("sequencePreview").children[index];if(active)active.scrollIntoView({block:"nearest",inline:"center",behavior:"smooth"});updateReaderMap()}
function speakCurrent(){let a=fullSequence();if(!a.length)return;let c=colorByCode(a[index]);$("currentColor").textContent="ردیف "+($("rowNo").value||1)+" · خانه "+(index+1)+" از "+a.length+" · "+c.name+" · شماره "+c.code;showCurrent();persistReader();if("speechSynthesis"in window){speechSynthesis.cancel();let u=new SpeechSynthesisUtterance(c.name+"، شماره "+c.code);u.lang="fa-IR";u.rate=+$("speechRate").value||1;let voices=speechSynthesis.getVoices(),chosen=voices.find(v=>v.name===$("voiceSelect").value);if(chosen)u.voice=chosen;u.onstart=()=>$("voiceStatus").textContent="در حال پخش صدای راهنما…";u.onerror=()=>{$("voiceStatus").textContent="پخش صدا انجام نشد؛ صدای گوشی و پشتیبانی مرورگر را بررسی کن."};u.onend=()=>$("voiceStatus").textContent="آماده خواندن";speechSynthesis.speak(u)}else $("voiceStatus").textContent="این مرورگر قابلیت گفتار ندارد."}
function stop(){if(timer)clearInterval(timer);timer=null;showCurrent()}
$("start").onclick=()=>{stop();let delay=Math.max(.3,+$("interval").value||1.2)*1000;speakCurrent();timer=setInterval(()=>{if(index<fullSequence().length-1){index++;speakCurrent()}else if((+$("rowNo").value||1)<Math.max(1,+$("rows").value||state.rows||1)){$("rowNo").value=(+$("rowNo").value||1)+1;index=0;persistReader();speakCurrent()}else stop()},delay);showCurrent()};
$("pause").onclick=stop;$("next").onclick=()=>{index=Math.min(fullSequence().length-1,index+1);speakCurrent()};$("prev").onclick=()=>{index=Math.max(0,index-1);speakCurrent()};$("repeat").onclick=speakCurrent;

$("prevRow").onclick=()=>{stop();$("rowNo").value=Math.max(1,(+$("rowNo").value||1)-1);index=0;persistReader();renderSequence()};
$("nextRow").onclick=()=>{stop();$("rowNo").value=Math.min(Math.max(1,+$("rows").value||state.rows||300),(+$("rowNo").value||1)+1);index=0;persistReader();renderSequence()};
function rgb(hex){let h=hex.replace("#","");return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)]}
function hexOf(r,g,b){return "#"+[r,g,b].map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,"0")).join("")}
$("autoDetect").onclick=()=>{try{
if(!state.image){notify("ابتدا عکس نقشه را در بخش نقشه ذخیره کن.");return}
const im=new Image();
im.onload=()=>{
try{
const w=im.naturalWidth,h=im.naturalHeight;
const rows=Math.max(1,+$("rows").value||state.rows||1);
const row=Math.max(1,Math.min(rows,+$("rowNo").value||1));
const n=Math.max(1,Math.min(300,+$("halfCols").value||1));
const y=Math.max(0,Math.min(h-1,Math.round((row-.5)*h/rows)));
const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(im,0,0);
const found=[];
for(let i=0;i<n;i++){
const fraction=(i+.5)/n;
const x=$("direction").value==="rtl"?Math.round(w*(1-fraction/2)):Math.round(w*fraction/2);
const px=Math.max(0,Math.min(w-1,x)),py=y;
const sx=Math.max(0,Math.min(w-1,px-2)),sy=Math.max(0,Math.min(h-1,py-2));
const sw=Math.min(5,w-sx),sh=Math.min(5,h-sy);
const data=ctx.getImageData(sx,sy,sw,sh).data;
let rr=0,gg=0,bb=0,count=0;
for(let k=0;k<data.length;k+=4){if(data[k+3]>0){rr+=data[k];gg+=data[k+1];bb+=data[k+2];count++}}
if(!count)throw new Error("پیکسل قابل خواندن پیدا نشد");
const sample=[rr/count,gg/count,bb/count];
let best=null,bestDist=Infinity;
for(const c of colors){const q=rgb(c.hex);const d=(sample[0]-q[0])**2+(sample[1]-q[1])**2+(sample[2]-q[2])**2;if(d<bestDist){bestDist=d;best=c}}
if(!best||bestDist>85**2*3){
const hex=hexOf(...sample),code=String(Math.max(0,...colors.map(c=>Number(c.code)||0))+1);
best={name:"رنگ پیشنهادی "+code,code,hex};colors.push(best)
}
found.push(best.code)
}
$("sequence").value=found.join(",");
index=0;renderColors();renderSequence();persistReader();
notify("نمونه‌برداری تمام شد: "+found.length+" خانه برای ردیف "+row+" پیشنهاد شد. چون محل خانه‌ها خودکار شناسایی نشده، توالی را با نقشه تطبیق بده.");
}catch(err){console.error(err);notify("تشخیص انجام نشد: "+(err.message||"خطای خواندن تصویر"))}
};
im.onerror=()=>notify("تصویر ذخیره‌شده باز نشد؛ نقشه را دوباره ذخیره کن.");
im.src=state.image;
}catch(err){console.error(err);notify("خطا در تشخیص رنگ: "+(err.message||"خطای نامشخص"))}};
function loadVoices(){if(!("speechSynthesis"in window)){$("voiceStatus").textContent="مرورگر این دستگاه قابلیت پخش گفتار را ندارد.";return}const list=speechSynthesis.getVoices(),sel=$("voiceSelect"),old=sel.value;sel.innerHTML='<option value="">انتخاب خودکار صدای دستگاه</option>';list.forEach(v=>{const o=document.createElement("option");o.value=v.name;o.textContent=v.name+" ("+v.lang+")";sel.append(o)});const fa=list.find(v=>/^fa([_-]|$)/i.test(v.lang));if(old&&list.some(v=>v.name===old))sel.value=old;else if(fa)sel.value=fa.name;$("voiceStatus").textContent=list.length?(fa?"صدای فارسی دستگاه آماده است.":"صدای فارسی پیدا نشد؛ صدای پیش‌فرض دستگاه امتحان می‌شود."):"فهرست صداها هنوز بارگذاری نشده؛ دوباره آزمایش کن."}
if("speechSynthesis"in window){loadVoices();speechSynthesis.onvoiceschanged=loadVoices}
function speakTest(){if(!("speechSynthesis"in window)){$("voiceStatus").textContent="این مرورگر از پخش گفتار پشتیبانی نمی‌کند.";return}try{speechSynthesis.cancel();speechSynthesis.resume();const voices=speechSynthesis.getVoices();const selected=voices.find(v=>v.name===$("voiceSelect").value);const fa=voices.find(v=>/^fa([_-]|$)/i.test(v.lang));const u=new SpeechSynthesisUtterance("آزمایش صدای نقشه خوان قالی. رنگ آبی. شماره دو.");u.lang="fa-IR";u.rate=+$("speechRate").value||1;if(selected||fa)u.voice=selected||fa;u.onstart=()=>$("voiceStatus").textContent="صدای آزمایشی در حال پخش است.";u.onend=()=>$("voiceStatus").textContent="آزمایش صدا تمام شد.";u.onerror=e=>{$("voiceStatus").textContent="مرورگر نتوانست صدا را پخش کند ("+e.error+"). تنظیم صدای گفتار گوشی را بررسی کن.";};$("voiceStatus").textContent=voices.length?"درخواست پخش صدا ارسال شد…":"فهرست صداها خالی است؛ صدای گفتار فارسی را در تنظیمات گوشی نصب/فعال کن.";speechSynthesis.speak(u)}catch(e){$("voiceStatus").textContent="خطا در پخش صدا: "+e.message}}
$("testVoice").onclick=speakTest;
$("sequence").oninput=()=>{index=0;renderSequence()};$("readMode").onchange=()=>{index=0;renderSequence()};$("rowNo").onchange=()=>{state.row=+$("rowNo").value;persistReader();showCurrent()};$("direction").onchange=()=>{state.direction=$("direction").value;persistReader();updateReaderMap()};renderSequence();
function command(word){let w=word.trim().toLowerCase();if(w.includes(($("nextWord").value||"بعدی").toLowerCase()))$("next").click();else if(w.includes("قبلی"))$("prev").click();else if(w.includes("تکرار")||w.includes("دوباره"))$("repeat").click();else if(w.includes("توقف")||w.includes("صبر"))$("pause").click();else if(w.includes("ادامه"))$("start").click()}
$("listen").onclick=()=>{let SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){alert("تشخیص گفتار در این مرورگر پشتیبانی نمی‌شود.");return}recognition=new SR();recognition.lang="fa-IR";recognition.continuous=true;recognition.interimResults=false;recognition.onresult=e=>command(e.results[e.results.length-1][0].transcript);recognition.start();$("listen").textContent="میکروفون فعال است"};
$("stopListen").onclick=()=>{if(recognition)recognition.stop();$("listen").textContent="فعال‌سازی میکروفون"};
$("export").onclick=()=>{let data={...state,colors,sequence:$("sequence").value,readMode:$("readMode").value},blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="naqshkhan-backup.json";a.click();URL.revokeObjectURL(a.href)};
$("clear").onclick=()=>{if(confirm("تمام اطلاعات نقشه‌خوان از این مرورگر پاک شود؟")){localStorage.removeItem("naqshkhan-state");location.reload()}};
try{let saved=JSON.parse(localStorage.getItem("naqshkhan-state")||"null");if(saved){Object.assign(state,saved);if(saved.colors){colors=saved.colors;renderColors()}if(saved.sequence)$("sequence").value=saved.sequence;if(saved.readMode)$("readMode").value=saved.readMode;if(saved.direction)$("direction").value=saved.direction;if(saved.index!==undefined)index=saved.index;$("rows").value=state.rows;$("halfCols").value=state.halfCols;$("rowNo").value=state.row||1;if(state.image){sourceImage=new Image();sourceImage.onload=()=>{$("empty").classList.add("hidden");$("imageArea").classList.remove("hidden");$("saveMap").disabled=false;let c=$("canvas");c.width=sourceImage.naturalWidth;c.height=sourceImage.naturalHeight;c.getContext("2d").drawImage(sourceImage,0,0);updateReaderMap()}};notify("اطلاعات ذخیره‌شده بازیابی شد.")}}catch(e){}
if("serviceWorker"in navigator){window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").then(()=>$("offlineState").textContent="آماده").catch(()=>$("offlineState").textContent="نیازمند میزبانی HTTPS"))}
