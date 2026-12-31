/* NaqshKhan offline vision engine — dependency-free, bounded-memory browser CV. */
(function (root) {
 "use strict";
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const yieldUI=()=>new Promise(r=>setTimeout(r,0));
 function makeCanvas(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;return c}
 function enhancePixels(src,w,h){
  const out=new Uint8ClampedArray(src.length),gray=new Float32Array(w*h);
  for(let i=0,p=0;i<src.length;i+=4,p++)gray[p]=.2126*src[i]+.7152*src[i+1]+.0722*src[i+2];
  // Estimate robust tonal range from a compact histogram.
  const hist=new Uint32Array(256);for(let i=0;i<gray.length;i++)hist[clamp(gray[i]|0,0,255)]++;
  const pick=q=>{let target=gray.length*q,acc=0;for(let i=0;i<256;i++){acc+=hist[i];if(acc>=target)return i}return 255};
  const lo=pick(.025),hi=pick(.975),range=Math.max(32,hi-lo);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const p=y*w+x,i=p*4, l=gray[p], stretched=clamp((l-lo)*255/range,0,255);
   // Gentle local sharpening of luminance only; hue/chroma are retained.
   let blur=0,n=0;for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1);yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++){blur+=gray[yy*w+xx];n++}
   const sharp=clamp(stretched+(l-blur/n)*.28,0,255),factor=l>2?sharp/l:1;
   out[i]=clamp(src[i]*factor,0,255);out[i+1]=clamp(src[i+1]*factor,0,255);out[i+2]=clamp(src[i+2]*factor,0,255);out[i+3]=src[i+3];
  }
  return {pixels:out,contrastBefore:hi-lo,contrastAfter:Math.min(255,range*255/range)};
 }
 function detectBounds(data,w,h){
  const row=new Float32Array(h),col=new Float32Array(w);
  // Score visible structure: chroma + luminance edges, excluding isolated noise.
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
   const p=(y*w+x)*4, l=.2126*data[p]+.7152*data[p+1]+.0722*data[p+2];
   const sat=Math.max(data[p],data[p+1],data[p+2])-Math.min(data[p],data[p+1],data[p+2]);
   const q=p+4, r=p+w*4, lr=.2126*data[q]+.7152*data[q+1]+.0722*data[q+2], ld=.2126*data[r]+.7152*data[r+1]+.0722*data[r+2];
   const edge=Math.abs(l-lr)+Math.abs(l-ld);
   const v=(sat>20?Math.min(1,sat/90)*.55:0)+(edge>18?Math.min(1,edge/75)*.45:0);
   row[y]+=v;col[x]+=v;
  }
  for(let y=0;y<h;y++)row[y]/=Math.max(1,w-2);
  for(let x=0;x<w;x++)col[x]/=Math.max(1,h-2);
  function activeRange(a,n){
   const sorted=Array.from(a).sort((x,y)=>x-y),median=sorted[Math.floor(n*.5)]||0,max=sorted[Math.floor(n*.92)]||0;
   const threshold=Math.max(.045,median*.9,max*.16);let first=-1,last=-1,active=0;
   for(let i=0;i<n;i++)if(a[i]>=threshold){if(first<0)first=i;last=i;active++}
   return {first,last,ratio:active/n,threshold};
  }
  const ry=activeRange(row,h),cx=activeRange(col,w);
  if(ry.first<0||cx.first<0)return {corners:null,confidence:0,reason:"ساختار قابل اتکایی برای تعیین خودکار مرز پیدا نشد."};
  const padX=Math.max(2,Math.round(w*.006)),padY=Math.max(2,Math.round(h*.006));
  const x0=clamp(cx.first-padX,0,w-1),x1=clamp(cx.last+padX,0,w-1),y0=clamp(ry.first-padY,0,h-1),y1=clamp(ry.last+padY,0,h-1);
  const width=(x1-x0)/w,height=(y1-y0)/h,coverage=ry.ratio*cx.ratio;
  const confidence=clamp(.24+Math.min(width,height)*.42+Math.min(coverage,.5)*.5-(width>.985||height>.985?.18:0),0,.88);
  return {corners:[{x:x0,y:y0},{x:x1,y:y0},{x:x1,y:y1},{x:x0,y:y1}],confidence,coverage,width,height};
 }
 async function analyze(image,options){
  options=options||{};if(!image||!image.naturalWidth)throw Error("تصویر برای تحلیل آماده نیست.");
  const maxSide=clamp(options.maxSide||1150,480,1500),scale=Math.min(1,maxSide/Math.max(image.naturalWidth,image.naturalHeight));
  const w=Math.max(1,Math.round(image.naturalWidth*scale)),h=Math.max(1,Math.round(image.naturalHeight*scale));
  const canvas=makeCanvas(w,h),ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(image,0,0,w,h);
  const input=ctx.getImageData(0,0,w,h),enhanced=enhancePixels(input.data,w,h);
  const bounds=detectBounds(enhanced.pixels,w,h);
  ctx.putImageData(new ImageData(enhanced.pixels,w,h),0,0);
  const enhancedDataUrl=canvas.toDataURL("image/jpeg",.94);
  const factor=1/scale;
  if(bounds.corners)bounds.corners=bounds.corners.map(p=>({x:p.x*factor,y:p.y*factor}));
  await yieldUI();
  return {enhancedDataUrl:scale>=.999?enhancedDataUrl:null,corners:bounds.corners,confidence:bounds.confidence,metrics:{sourceWidth:image.naturalWidth,sourceHeight:image.naturalHeight,analysisWidth:w,analysisHeight:h,contrastRange:enhanced.contrastBefore,coverage:bounds.coverage||0},requiresManual:bounds.confidence<.62};
 }
 root.NaqshKhanVision={version:"1.0.0",analyze};
})(window);
