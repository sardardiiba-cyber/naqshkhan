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
  const confidence=clamp(.24+Math.min(width,height)*.42+Math.min(coverage,.5)*.5-(width>.96||height>.96?.42:0),0,.88);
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

 function rgbToLab(r,g,b){
  const f=v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)};
  r=f(r);g=f(g);b=f(b);let x=(r*.4124+g*.3576+b*.1805)/.95047,y=r*.2126+g*.7152+b*.0722,z=(r*.0193+g*.1192+b*.9505)/1.08883;
  const t=v=>v>.008856?Math.cbrt(v):7.787*v+16/116;
  x=t(x);y=t(y);z=t(z);return [116*y-16,500*(x-y),200*(y-z)];
 }
 const labDist=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
 async function extractGridPalette(image,options){
  options=options||{};if(!image||!image.naturalWidth)throw Error("تصویر نقشه برای تشخیص رنگ آماده نیست.");
  const rows=clamp(Math.round(options.rows||1),1,500),cols=clamp(Math.round(options.cols||1),1,1000),pointAt=options.pointAt;
  if(typeof pointAt!=="function")throw Error("هندسه شبکه برای تشخیص رنگ معتبر نیست.");
  const maxSide=clamp(options.maxSide||1150,480,1500),scale=Math.min(1,maxSide/Math.max(image.naturalWidth,image.naturalHeight));
  const w=Math.max(1,Math.round(image.naturalWidth*scale)),h=Math.max(1,Math.round(image.naturalHeight*scale));
  const canvas=makeCanvas(w,h),ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(image,0,0,w,h);
  const data=ctx.getImageData(0,0,w,h).data,total=rows*cols,labs=new Float32Array(total*3),rgb=new Uint8Array(total*3);
  function median(a){a.sort((x,y)=>x-y);return a[4]||0}
  for(let row=0;row<rows;row++){
   for(let col=0;col<cols;col++){
    const cell=row*cols+col,px=[],py=[],pz=[];
    for(const oy of [-.22,0,.22])for(const ox of [-.22,0,.22]){
     const q=pointAt((col+.5+ox*.72)/cols,(row+.5+oy*.72)/rows),sx=clamp(Math.round(q.x*scale),0,w-1),sy=clamp(Math.round(q.y*scale),0,h-1),i=(sy*w+sx)*4;
     px.push(data[i]);py.push(data[i+1]);pz.push(data[i+2]);
    }
    const color=[median(px),median(py),median(pz)],lab=rgbToLab(...color);
    for(let j=0;j<3;j++){rgb[cell*3+j]=color[j];labs[cell*3+j]=lab[j]}
   }
   if(row%6===0)await yieldUI();
  }
  // Learn the palette from a bounded subset, then classify every cell.
  const learnStep=Math.max(1,Math.ceil(total/30000)),learn=[];
  for(let i=0;i<total;i+=learnStep)learn.push([labs[i*3],labs[i*3+1],labs[i*3+2]]);
  const centers=[learn[0]||[0,0,0]],maxColors=clamp(options.maxColors||18,2,24);
  while(centers.length<maxColors){
   let farthest=-1,best=-1;
   for(let i=0;i<learn.length;i++){
    let d=Infinity;for(const center of centers)d=Math.min(d,labDist(learn[i],center));
    if(d>best){best=d;farthest=i}
   }
   if(farthest<0||best<18*18)break;
   centers.push([...learn[farthest]]);
  }
  for(let iter=0;iter<6;iter++){
   const sums=centers.map(()=>[0,0,0,0]);
   for(let i=0;i<learn.length;i++){
    let bi=0,bd=Infinity;for(let k=0;k<centers.length;k++){const d=labDist(learn[i],centers[k]);if(d<bd){bd=d;bi=k}}
    const s=sums[bi];s[0]+=learn[i][0];s[1]+=learn[i][1];s[2]+=learn[i][2];s[3]++;
   }
   for(let k=0;k<centers.length;k++)if(sums[k][3])centers[k]=sums[k].slice(0,3).map(v=>v/sums[k][3]);
   if(iter===2)await yieldUI();
  }
  const assignment=new Uint8Array(total),counts=centers.map(()=>0),sumRgb=centers.map(()=>[0,0,0]);let sumDistance=0,uncertain=0;
  for(let i=0;i<total;i++){
   const lab=[labs[i*3],labs[i*3+1],labs[i*3+2]];let bi=0,bd=Infinity,second=Infinity;
   for(let k=0;k<centers.length;k++){const d=labDist(lab,centers[k]);if(d<bd){second=bd;bd=d;bi=k}else if(d<second)second=d}
   assignment[i]=bi;counts[bi]++;for(let j=0;j<3;j++)sumRgb[bi][j]+=rgb[i*3+j];
   const delta=Math.sqrt(bd);sumDistance+=delta;if(delta>18||Math.sqrt(second)-delta<3)uncertain++;
   if(i%12000===0&&i>0)await yieldUI();
  }
  const order=centers.map((_,i)=>i).filter(i=>counts[i]>0).sort((a,b)=>counts[b]-counts[a]),remap=new Uint8Array(centers.length);
  order.forEach((old,i)=>remap[old]=i);
  const palette=order.map((old,i)=>({index:i,hex:"#"+sumRgb[old].map(v=>Math.round(v/counts[old]).toString(16).padStart(2,"0")).join(""),count:counts[old],share:counts[old]/total}));
  const cells=Array.from(assignment,k=>remap[k]);
  return {rows,cols,palette,cells,meanDeltaE:sumDistance/Math.max(1,total),uncertain,scale,sourceWidth:image.naturalWidth,sourceHeight:image.naturalHeight};
 }
 root.NaqshKhanVision={version:"1.1.0",analyze,extractGridPalette};
})(window);
