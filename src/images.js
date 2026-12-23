export const $ = id => document.getElementById(id);
export const clamp = (n,low,high) => Math.min(high,Math.max(low,n));
export function canvas(w,h){
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(w)); c.height=Math.max(1,Math.round(h));
  return c;
}
function fragment(c,x,y,w,h){
  const cut=canvas(w,h);
  cut.getContext('2d').drawImage(c,x,y,w,h,0,0,w,h);
  return cut;
}
function clipped(c){
  const {width:w,height:h}=c;
  const data=c.getContext('2d').getImageData(0,0,w,h).data;
  let l=w,t=h,r=-1,b=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(data[(y*w+x)*4+3]<14)continue;
    if(x<l)l=x; if(x>r)r=x; if(y<t)t=y; if(y>b)b=y;
  }
  if(r<l || b<t)return null;
  l=Math.max(0,l-3); t=Math.max(0,t-3);
  return fragment(c,l,t,Math.min(w,r+4)-l,Math.min(h,b+4)-t);
}
// Sample the paper in each neighbourhood. A local maximum suppresses narrow
// ink strokes, a low-resolution blur keeps soft gradients from becoming ink.
function paperModel(src){
  const {width:w,height:h}=src;
  const k=Math.min(1,150/Math.max(w,h)),small=canvas(w*k,h*k);
  const a=small.getContext('2d',{willReadFrequently:true});
  a.fillStyle='white';a.fillRect(0,0,small.width,small.height);
  a.drawImage(src,0,0,small.width,small.height);
  const patch=a.getImageData(0,0,small.width,small.height),p=patch.data;
  const prev=p.slice();
  for(let y=0;y<small.height;y++)for(let x=0;x<small.width;x++){
    const i=4*(y*small.width+x);
    for(let v=Math.max(0,y-3);v<=Math.min(y+3,small.height-1);v++){
      for(let u=Math.max(0,x-3);u<=Math.min(x+3,small.width-1);u++){
        const j=4*(v*small.width+u);
        for(let z=0;z<3;z++)p[i+z]=Math.max(p[i+z],prev[j+z]);
      }
    }
  }
  a.putImageData(patch,0,0);
  const out=canvas(w,h).getContext('2d',{willReadFrequently:true});
  out.imageSmoothingQuality='high';out.drawImage(small,0,0,w,h);
  return out.getImageData(0,0,w,h).data;
}
export function removePaper(src,level,tint,background=null){
  const {width:w,height:h}=src;
  const photo=src.getContext('2d').getImageData(0,0,w,h),p=photo.data;
  const bg=background||paperModel(src);
  const cutoff=level*1.15+1;
  for(let i=0;i<p.length;i+=4){
    if(!p[i+3])continue;
    const r=p[i]*255/Math.max(32,bg[i]),g=p[i+1]*255/Math.max(32,bg[i+1]),b=p[i+2]*255/Math.max(32,bg[i+2]);
    const d=255-Math.min(r,g,b);
    if(d<=cutoff){p[i+3]=0;continue}
    const a=clamp((d-cutoff)/(204-cutoff),0,1);
    // Unmix the white paper so fine edges also work over printed lines.
    const blend=Math.max(a,d/255);
    p[i]=tint?tint[0]:255-(255-r)/blend;
    p[i+1]=tint?tint[1]:255-(255-g)/blend;
    p[i+2]=tint?tint[2]:255-(255-b)/blend;
    p[i+3]*=a;
  }
  const out=canvas(w,h);out.getContext('2d').putImageData(photo,0,0);
  return out;
}
function swatches(id,initial,change){
  const items=Array.from($(id).querySelectorAll('button'));
  items.forEach(el=>{
    el.style.background=el.dataset.ink;
    el.onclick=()=>{
      items.forEach(item=>item.classList.toggle('active',el===item));
      change(el.dataset.ink);
    };
  });
  items[initial].click();
}
export function imageTools(insert,alertUser){
  let original,photo,model,tint,cut,start,frame;
  const box=$('cropBox'),preview=$('preview'),dialog=$('importer');
  function fit(){
    if(!photo)return;
    const area=box.parentElement;
    const ratio=Math.min(area.clientWidth/photo.width,area.clientHeight/photo.height);
    box.style.width=photo.width*ratio+'px';box.style.height=photo.height*ratio+'px';
  }
  new ResizeObserver(fit).observe(box.parentElement);
  function update(){
    if(!photo)return;
    const clean=$('clean').checked;
    $('cleanPanel').style.opacity=clean?1:.45;
    $('threshold').disabled=!clean;
    $('tints').hidden=!clean;
    $('percent').textContent=$('threshold').value+'%';
    if(clean && !model)model=paperModel(photo);
    const result=clean?removePaper(photo,Number($('threshold').value),tint,model):photo;
    preview.width=result.width;preview.height=result.height;
    preview.getContext('2d',{willReadFrequently:true}).drawImage(result,0,0);
    $('importOk').disabled=!clipped(preview);
    $('photoHint').textContent=$('importOk').disabled?
      'Штрихов не видно. Уменьшите очистку или отключите удаление фона.':
      'Клетки показывают прозрачность. Пустые края обрежутся автоматически.';
  }
  function reset(newPhoto){
    photo=newPhoto;model=null;start=null;cut=null;
    $('selection').hidden=true;$('uncrop').disabled=photo===original;
    fit();update();
  }
  $('turn').onclick=()=>{
    const c=canvas(photo.height,photo.width),ctx=c.getContext('2d');
    ctx.translate(c.width,0);ctx.rotate(Math.PI/2);ctx.drawImage(photo,0,0);
    reset(c);
  };
  $('uncrop').onclick=()=>reset(original);
  $('clean').onchange=update;
  $('threshold').oninput=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update)};
  swatches('tints',0,hex=>{tint=hex?hex.slice(1).match(/../g).map(s=>parseInt(s,16)):null;update()});
  const local=e=>{
    const b=box.getBoundingClientRect();
    return [clamp((e.clientX-b.left)/b.width,0,1),clamp((e.clientY-b.top)/b.height,0,1)];
  };
  box.onpointerdown=e=>{
    if(e.button!==0||start)return;
    box.setPointerCapture(e.pointerId);start=local(e);
  };
  box.onpointermove=e=>{
    if(!start||!box.hasPointerCapture(e.pointerId))return;
    const [x,y]=local(e),[sx,sy]=start;
    cut=[Math.min(sx,x),Math.min(sy,y),Math.abs(sx-x),Math.abs(sy-y)];
    const [left,top,width,height]=cut.map(n=>n*100+'%');
    $('selection').hidden=false;
    Object.assign($('selection').style,{left,top,width,height});
  };
  box.onpointerup=e=>{
    if(!start||!box.hasPointerCapture(e.pointerId))return;
    if(cut && cut[2]*box.clientWidth>=8 && cut[3]*box.clientHeight>=8){
      const [x,y,w,h]=cut.map((n,i)=>Math.round(n*(i%2?photo.height:photo.width)));
      reset(fragment(photo,x,y,w,h));
    }
    start=cut=null;$('selection').hidden=true;
  };
  box.onpointercancel=()=>{start=cut=null;$('selection').hidden=true};
  $('importOk').onclick=()=>{
    update(); const ready=clipped(preview);
    if(ready){dialog.close();insert(ready)}
  };
  dialog.onclose=()=>{photo=original=model=null;preview.width=1;preview.height=1};
  const pad=$('pad'),ctx=pad.getContext('2d');
  let ink,strokes=[],current=null;
  swatches('pens',0,color=>{ink=color});
  const coords=e=>{
    const rect=pad.getBoundingClientRect();
    return [(e.clientX-rect.left)*pad.width/rect.width,(e.clientY-rect.top)*pad.height/rect.height];
  };
  function redraw(){
    ctx.clearRect(0,0,pad.width,pad.height);
    ctx.lineJoin=ctx.lineCap='round';
    for(const {color,width,points} of strokes){
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
      ctx.moveTo(...points[0]);
      for(let i=1;i<points.length-1;i++){
        const [x,y]=points[i],[u,v]=points[i+1];
        ctx.quadraticCurveTo(x,y,(x+u)/2,(y+v)/2);
      }
      const [x,y]=points.at(-1);ctx.lineTo(x+.01,y);ctx.stroke();
    }
    $('drawOk').disabled=$('erase').disabled=$('undraw').disabled=!strokes.length;
  }
  function clear(){strokes=[];current=null;redraw()}
  pad.onpointerdown=e=>{
    if(e.button!==0||current)return;
    pad.setPointerCapture(e.pointerId);
    current={color:ink,width:$('penWidth').value*pad.width/pad.clientWidth,points:[coords(e)]};
    strokes.push(current);redraw();
  };
  pad.onpointermove=e=>{
    if(!current||!pad.hasPointerCapture(e.pointerId))return;
    current.points.push(coords(e));redraw();
  };
  pad.onpointerup=pad.onpointercancel=()=>current=null;
  $('undraw').onclick=()=>{strokes.pop();redraw()};
  $('erase').onclick=clear;
  $('draw').onclick=()=>{clear();$('drawing').showModal()};
  $('drawing').onclose=clear;
  $('drawOk').onclick=()=>{
    const ready=clipped(pad);
    if(ready){$('drawing').close();insert(ready)}
  };
  return async file=>{
    let img;
    try{
      if(!['image/jpeg','image/webp','image/png','image/bmp'].includes(file.type)&&!/[.](png|jpe?g|bmp|webp)$/i.test(file.name))throw Error();
      img=await createImageBitmap(file,{imageOrientation:'from-image'});
      const k=Math.min(1,2200/Math.max(img.width,img.height));
      original=canvas(k*img.width,k*img.height);
      const ctx=original.getContext('2d',{willReadFrequently:true});
      ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,original.width,original.height);
      const pixels=ctx.getImageData(0,0,original.width,original.height).data;
      let alpha=0;
      for(let i=3;i<pixels.length;i+=4)if(pixels[i]<245)alpha++;
      $('clean').checked=alpha < original.width*original.height*.01;
      $('threshold').value=26;
      $('tints').firstElementChild.click();
      dialog.showModal();reset(original);
    }catch(error){
      if(dialog.open)dialog.close();
      await alertUser('Не удалось открыть фото','Выберите изображение в формате JPG, PNG, WebP или BMP.');
    }finally{img?.close()}
  };
}
