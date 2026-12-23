import {$,clamp,imageTools} from './images.js';
import {decode,readPdf,view,raster,writePdf} from './pdf.js';

const windows=location.origin==='https://roscherk.localhost'?window.chrome?.webview:null;
const mac=location.protocol==='file:'?window.webkit?.messageHandlers?.roscherk:null;
const native=windows||mac;
if(mac || /Mac/.test(navigator.platform)){
  const keys=s=>s.replaceAll('Ctrl+Y','⇧⌘Z').replaceAll('Ctrl+','⌘');
  document.querySelectorAll('[title*="Ctrl+"]').forEach(el=>el.title=keys(el.title));
  document.querySelectorAll('#hint .small,#guide .small').forEach(el=>el.textContent=keys(el.textContent));
}
const assets=new Map(),history=[],future=[];
const mm=72/25.4,cssPoint=96/72;
let doc,num=1,v,scale=1,fitMode='page',marks=[],selected=null,uid=0,saved='[]';
let rendering,renderId=0,pageRequest=0,gesture,editStart,loading=false,timer;
const active=()=>marks.find(m=>m.id===selected);
const dirty=()=>JSON.stringify(marks)!==saved;
const snapshot=()=>({marks:marks.map(m=>({...m})),selected});
const openDialog=()=>document.querySelector('dialog[open]');
const newId=()=>++uid;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const glyph=id=>__ICONS__[id];

function tell(text){
  clearTimeout(timer);$('toast').textContent=text;$('toast').hidden=false;
  timer=setTimeout(()=>$('toast').hidden=true,3500);
}
function message(title,text,yes){
  const dialog=$('message');
  dialog.querySelector('h2').textContent=title;
  dialog.querySelector('p').textContent=text;
  dialog.querySelector('[data-close]').hidden=!yes;
  $('accept').textContent=yes||'Понятно';
  dialog.returnValue='';dialog.showModal();
  return new Promise(resolve=>dialog.onclose=()=>resolve(dialog.returnValue==='yes'));
}
$('accept').onclick=()=>$('message').close('yes');
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close('cancel'));
$('help').onclick=()=>$('guide').showModal();
function busy(label){
  loading=!!label;$('overlay').hidden=!loading;
  $('overlay').querySelector('span').textContent=label||'';
}
function actions(){
  $('undo').disabled=!history.length;$('redo').disabled=!future.length;
  $('save').disabled=!marks.length;
  native?.postMessage(dirty()?'dirty':'clean');
}
function record(before){
  if(JSON.stringify(before.marks)===JSON.stringify(marks))return;
  history.push(before);
  if(history.length>80)history.shift();
  future.length=0;actions();flagPages();
}
async function back(from,to){
  if(!from.length||gesture)return;
  to.push(snapshot());
  const snap=from.pop();marks=snap.marks;selected=snap.selected;
  if(active() && active().page!==num)await go(active().page,selected);
  else{paint();panel()}
  flagPages();actions();
}
$('undo').onclick=()=>back(history,future);
$('redo').onclick=()=>back(future,history);
if(!native)window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=''}});

function cleanName(s){return s.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,160)}
let saveReply;
function onSave(e){
  if(saveReply && ['ok','cancel','error'].includes(e.data)){
    saveReply(e.data);saveReply=null;
  }
}
windows?.addEventListener('message',onSave);
if(mac)window.addEventListener('roscherk-save',e=>onSave({data:e.detail}));
async function output(bytes,name,mime){
  const blob=new Blob([bytes],{type:mime});
  if(native){
    const status=await new Promise(resolve=>{
      saveReply=resolve;
      native.postMessage('begin:'+name);
      for(let offset=0;offset<bytes.length;offset+=196608){
        const part=bytes.subarray(offset,offset+196608);
        let s='';
        for(let i=0;i<part.length;i+=16384)s+=String.fromCharCode(...part.subarray(i,i+16384));
        native.postMessage('data:'+btoa(s));
      }
      native.postMessage('end');
    });
    if(status==='error')throw Error('save');
    return status==='ok';
  }
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);link.download=name;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  return true;
}
$('save').onclick=async()=>{
  if(loading||!doc||!marks.length)return;
  busy('Сохраняю PDF…');await sleep(20);
  try{
    const bytes=await writePdf(doc,marks,assets);
    const name=cleanName(doc.name.replace(/\.pdf$/i,''))+' — с подписью.pdf';
    if(await output(bytes,name,'application/pdf')){
      saved=JSON.stringify(marks);actions();
      tell(native?'Копия PDF сохранена':'Копия PDF отправлена в загрузки');
    }
  }catch(error){
    console.error(error);busy();
    await message('Не удалось сохранить PDF','Проверьте доступ к выбранной папке и свободное место. Попробуйте сохранить копию под другим именем.');
  }finally{busy()}
};

async function load(file){
  if(loading||openDialog())return;
  if(dirty() && !await message('Открыть другой документ?','Несохранённые изменения в текущем PDF будут потеряны. Образцы подписей останутся до закрытия окна.','Открыть'))return;
  busy('Открываю PDF…');
  let fresh;
  try{
    const bytes=new Uint8Array(await file.arrayBuffer());
    fresh=await readPdf(bytes);
    if(fresh.signed){
      busy();
      if(!await message('В PDF уже есть цифровая подпись','Изменение документа может нарушить проверку существующей электронной подписи в копии. Оригинал останется без изменений.','Открыть копию')){
        await fresh.dispose();return;
      }
    }
    const old=doc;
    ++pageRequest;renderId++;rendering?.cancel();observer.disconnect();
    doc=fresh;doc.name=file.name;marks=[];selected=null;saved='[]';
    for(const [id,a] of assets)if(a.hidden)assets.delete(id);
    history.length=future.length=0;fitMode='page';
    document.body.classList.add('edit');
    $('filename').textContent=$('filename').title=doc.name;
    $('ofPages').textContent='из '+doc.reader.numPages;
    $('pageNum').max=doc.reader.numPages;
    buildThumbs();actions();shelf();
    await go(1); old?.dispose();
  }catch(error){
    console.error(error);busy();
    const encrypted=/password|encrypt|locked/i.test(error.name+' '+error.message);
    await message(encrypted?'PDF защищён':'Не удалось открыть PDF',encrypted?
      'Откройте доступную для редактирования копию без пароля и шифрования.':
      'Проверьте, что это целый PDF-файл. Попробуйте открыть другой документ.');
  }finally{busy()}
}
document.querySelectorAll('[data-open]').forEach(btn=>btn.onclick=()=>$('pdfFile').click());
$('dropbox').onclick=e=>{if(!e.target.closest('button'))$('pdfFile').click()};
$('pdfFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)load(f)};
$('demo').onclick=()=>load(new File([decode(__DEMO__)],'Пример заявления.pdf',{type:'application/pdf'}));
$('closeDoc').onclick=async()=>{
  if(loading||!doc)return;
  if(dirty() && !await message('Закрыть документ?','Несохранённые изменения пропадут. Образцы подписей будут доступны до закрытия окна.','Закрыть'))return;
  ++pageRequest;renderId++;rendering?.cancel();observer.disconnect();
  const old=doc;doc=null;v=null;marks=[];selected=null;saved='[]';
  history.length=future.length=0;actions();
  $('thumbs').replaceChildren();$('layer').replaceChildren();$('pageCanvas').width=1;
  $('filename').textContent=$('filename').title='';
  document.body.classList.remove('edit');$('toast').hidden=true;
  await old.dispose();
};

let thumbQueue=Promise.resolve();
const observer=new IntersectionObserver(entries=>{
  for(const entry of entries){
    const el=entry.target;
    if(!entry.isIntersecting)continue;
    observer.unobserve(el);
    const current=doc;
    thumbQueue=thumbQueue.then(async()=>{
      if(doc!==current||!el.isConnected)return;
      const page=await current.reader.getPage(Number(el.dataset.page));
      const size=page.getViewport({scale:1});
      const {c,task}=raster(page,Math.min(192/size.width,260/size.height));
      await task.promise;el.querySelector('canvas')?.replaceWith(c);
      if(doc===current)miniatures(el);
    }).catch(()=>{});
  }
},{root:$('thumbs'),rootMargin:'200px'});
function buildThumbs(){
  const list=document.createDocumentFragment();
  for(let n=1;n<=doc.reader.numPages;n++){
    const b=document.createElement('button');b.className='thumb';b.dataset.page=n;
    b.innerHTML='<div><span><canvas width="96" height="130"></canvas></span></div>'+n;
    b.title='Страница '+n;
    b.onclick=()=>{if(innerWidth<=900)document.body.classList.add('hidePages');go(n)};
    list.append(b);observer.observe(b);
  }
  $('thumbs').replaceChildren(list);
}
function miniatures(el,items){
  const n=Number(el.dataset.page),size=doc.views.get(n);
  if(!size)return;
  const wrapper=el.querySelector('span');
  wrapper.querySelectorAll('img').forEach(img=>img.remove());
  for(const m of items||marks.filter(m=>m.page===n)){
    const img=new Image();
    img.src=assets.get(m.asset).src;img.alt='';
    position(img,m,size);
    wrapper.append(img);
  }
}
function flagPages(){
  const grouped=new Map();
  for(const m of marks){
    if(!grouped.has(m.page))grouped.set(m.page,[]);
    grouped.get(m.page).push(m);
  }
  for(const el of $('thumbs').children){
    const list=grouped.get(Number(el.dataset.page));
    if(list||el.classList.contains('marked'))miniatures(el,list||[]);
    el.classList.toggle('marked',!!list);
  }
}
function zoomScale(){
  const desk=$('desk'),pad=parseFloat(getComputedStyle(desk).paddingLeft)*2+2;
  const w=(desk.clientWidth-pad)/v.width,h=(desk.clientHeight-pad)/v.height;
  if(fitMode==='width')scale=w;
  if(fitMode==='page')scale=Math.min(w,h);
  scale=clamp(scale,.01,8);
  $('zoom').textContent=Math.round(100*scale/cssPoint)+'%';
  $('fit').classList.toggle('active',fitMode==='page');
  $('fitWidth').classList.toggle('active',fitMode==='width');
  const paper=$('paper');
  paper.style.width=v.width*scale+'px';paper.style.height=v.height*scale+'px';
  paper.style.marginTop=Math.max(0,(desk.clientHeight-pad-v.height*scale)/2)+'px';
  paint();
}
async function render(){
  const id=++renderId;
  rendering?.cancel();
  try{
    const page=await doc.reader.getPage(num);
    if(renderId!==id)return;
    const k=Math.min(scale*Math.max(1.65,devicePixelRatio),Math.sqrt(15000000/v.width/v.height),10000/Math.max(v.width,v.height));
    const {c,task}=raster(page,k);rendering=task;
    await task.promise;
    if(renderId===id){
      c.id='pageCanvas';$('pageCanvas').replaceWith(c);rendering=null;
    }
  }catch(error){
    if(renderId===id&&error.name!=='RenderingCancelledException'){
      console.error(error);tell('Не удалось отобразить страницу');
    }
  }
}
async function go(n,select=null){
  if(!doc||gesture)return;
  const request=++pageRequest;
  n=clamp(Math.round(Number(n)||num),1,doc.reader.numPages);
  const next=await view(doc,n);
  if(request!==pageRequest)return;
  v=next;num=n;selected=select;
  $('pageNum').value=num;$('prev').disabled=num===1;$('next').disabled=num===doc.reader.numPages;
  $('thumbs').querySelector('.active')?.classList.remove('active');
  const btn=$('thumbs').children[num-1];
  btn.classList.add('active');btn.scrollIntoView({block:'nearest'});
  $('pageCanvas').width=1;
  $('desk').scrollTop=0;zoomScale();panel();
  $('desk').scrollLeft=($('desk').scrollWidth-$('desk').clientWidth)/2;
  await render();
}
function zoom(mode,k){
  if(!v||gesture)return;
  const desk=$('desk'),old=scale;
  const x=(desk.scrollLeft+desk.clientWidth/2)/old,y=(desk.scrollTop+desk.clientHeight/2)/old;
  fitMode=mode;
  if(!mode)scale=clamp(k,.1*cssPoint,5*cssPoint);
  zoomScale();
  desk.scrollLeft=x*scale-desk.clientWidth/2;
  desk.scrollTop=y*scale-desk.clientHeight/2;
  render();
}
$('prev').onclick=()=>go(num-1);
$('next').onclick=()=>go(num+1);
$('pageNum').onchange=e=>go(e.target.value);
$('pageNum').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
$('fit').onclick=()=>zoom('page');
$('fitWidth').onclick=()=>zoom('width');
$('zoomOut').onclick=()=>zoom(null,scale/1.2);
$('zoomIn').onclick=()=>zoom(null,scale*1.2);
$('zoom').onclick=()=>zoom(null,cssPoint);
$('pagesToggle').onclick=()=>document.body.classList.toggle('hidePages');
const compact=matchMedia('(max-width:900px)');
compact.addEventListener('change',()=>document.body.classList.toggle('hidePages',compact.matches));
if(compact.matches)document.body.classList.add('hidePages');
$('desk').addEventListener('wheel',e=>{
  if(e.ctrlKey){e.preventDefault();zoom(null,scale*(e.deltaY>0?1/1.15:1.15))}
},{passive:false});
new ResizeObserver(()=>{if(doc&&v&&fitMode)zoom(fitMode)}).observe($('desk'));

function bounds(m,vp=v){
  const rad=m.angle*Math.PI/180,tx=Math.abs(Math.cos(rad)),ty=Math.abs(Math.sin(rad));
  const ratio=m.h/m.w;
  const max=Math.min(vp.width/(tx+ty*ratio),vp.height/(ty+tx*ratio));
  return {max,halfW:(m.w*tx+m.h*ty)/2,halfH:(m.h*tx+m.w*ty)/2};
}
function constrain(m,vp=v){
  const {max}=bounds(m,vp);
  const w=Math.min(max,Math.max(Math.min(mm,max),m.w));
  m.h*=w/m.w;m.w=w;
  const {halfW,halfH}=bounds(m,vp);
  m.x=clamp(m.x,halfW,vp.width-halfW);m.y=clamp(m.y,halfH,vp.height-halfH);
  return m;
}
function resize(m,w){
  m.h*=w/m.w;m.w=w;constrain(m);
}
function position(el,m,size=v){
  el.style.left=100*(m.x-m.w/2)/size.width+'%';el.style.top=100*(m.y-m.h/2)/size.height+'%';
  el.style.width=100*m.w/size.width+'%';el.style.height=100*m.h/size.height+'%';
  el.style.transform='rotate('+m.angle+'deg)';
  if(el.classList.contains('stamp'))el.classList.toggle('active',m.id===selected);
}
function paint(){
  const frag=document.createDocumentFragment();
  for(const m of marks){
    if(m.page!==num)continue;
    const el=document.createElement('div');el.className='stamp';el.dataset.id=m.id;
    el.innerHTML='<img draggable="false" alt="Подпись">'+['nw','ne','se','sw','rotate'].map(t=>'<span class="handle '+t+'" data-handle="'+t+'"></span>').join('');
    el.querySelector('img').src=assets.get(m.asset).src;
    position(el,m);frag.append(el);
  }
  $('layer').replaceChildren(frag);
}
function panel(except){
  const m=active();
  $('controls').hidden=!m;
  const empty=![...assets.values()].some(a=>!a.hidden);
  $('hint').hidden=!empty||!!m;
  $('placeHint').hidden=empty||!!m;
  if(!m)return;
  $('repeat').hidden=doc.reader.numPages<2;
  const max=Math.max(1,Math.floor(bounds(m).max/mm+.0001));
  for(const id of ['width','widthNum','angle','angleNum']){
    const input=$(id),width=id.startsWith('width');
    if(width)input.max=max;
    if(id!==except)input.value=width?Math.min(max,Math.round(m.w/mm)):Math.round(m.angle);
  }
}
function refresh(except){
  const m=active();
  if(m)position($('layer').querySelector('.active'),m);
  panel(except);
}
function shelf(){
  const entries=[];
  for(const [id,a] of [...assets].reverse()){
    if(a.hidden)continue;
    const el=document.createElement('div');el.className='asset';
    el.innerHTML='<button title="Добавить на текущую страницу"><img alt="Образец">'+glyph('Plus')+'</button><button class="icon" title="Сохранить PNG">'+glyph('Download')+'</button><button class="icon danger" title="Убрать из образцов">'+glyph('X')+'</button>';
    el.querySelector('img').src=a.src;
    el.children[0].onclick=()=>place(id);
    el.children[1].onclick=async()=>{
      busy('Сохраняю PNG…');
      try{if(await output(decode(a.src.split(',')[1]),'Подпись.png','image/png'))tell(native?'Изображение сохранено':'Изображение отправлено в загрузки')}
      catch{tell('Не удалось сохранить PNG')}finally{busy()}
    };
    el.children[2].onclick=()=>{a.hidden=true;shelf();panel();tell('Образец убран. Подписи на страницах сохранены.')};
    entries.push(el);
  }
  $('assets').replaceChildren(...entries);$('assets').scrollTop=0;
}
function insert(c){
  const id=newId();assets.set(id,{src:c.toDataURL('image/png'),ratio:c.height/c.width});
  shelf();place(id);
}
function place(asset,source){
  const before=snapshot(),a=assets.get(asset);
  const rect=$('paper').getBoundingClientRect(),desk=$('desk').getBoundingClientRect();
  const x=((desk.left+desk.right)/2-rect.left)/scale,y=((desk.top+desk.bottom)/2-rect.top)/scale;
  const w=Math.min(48*mm,v.width*.36,v.height*.35/a.ratio);
  const m=source?{...source,x:source.x+14,y:source.y+14}:{x,y,w,h:w*a.ratio,page:num,asset,angle:0};
  if(!source){
    for(let i=0;i<5 && marks.some(p=>p.page===num && Math.hypot(p.x-m.x,p.y-m.y)<5);i++){m.x+=14;m.y+=14}
  }
  selected=m.id=newId();
  marks.push(constrain(m));paint();panel();record(before);
  $('desk').focus({preventScroll:true});
  if(marks.length===1)tell('Перетащите подпись на нужное место');
}
$('copy').onclick=()=>{if(active())place(active().asset,active())};
$('remove').onclick=()=>{
  if(!active())return;
  const before=snapshot();marks=marks.filter(m=>m.id!==selected);
  selected=null;paint();panel();record(before);
};

function point(e){
  const b=$('paper').getBoundingClientRect();
  return [(e.clientX-b.left)*v.width/b.width,(e.clientY-b.top)*v.height/b.height];
}
$('desk').onpointerdown=e=>{
  if(e.button!==0||gesture||!doc)return;
  const el=e.target.closest('.stamp');
  selected=el?Number(el.dataset.id):null;
  $('layer').querySelector('.active')?.classList.remove('active');panel();
  if(!el)return;
  e.preventDefault();$('desk').focus({preventScroll:true});
  const m=active(),[x,y]=point(e);
  el.classList.add('active');el.setPointerCapture(e.pointerId);
  gesture={el,id:e.pointerId,x,y,initial:{...m},before:snapshot(),op:e.target.dataset.handle};
};
$('layer').onpointermove=e=>{
  if(!gesture||gesture.id!==e.pointerId)return;
  const {initial:s,op,el}=gesture,m=active(),[x,y]=point(e);
  const dx=x-gesture.x,dy=y-gesture.y;
  Object.assign(m,s);
  if(!op){m.x+=dx;m.y+=dy}
  else if(op==='rotate'){
    const a=Math.atan2(y-s.y,x-s.x)-Math.atan2(gesture.y-s.y,gesture.x-s.x);
    const step=e.shiftKey?15:1;
    m.angle=(Math.round((s.angle+a*180/Math.PI)/step)*step+540)%360-180;
  }else{
    const angle=s.angle*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
    const u=s.w*(op.includes('w')?-1:1),z=s.h*(op.includes('n')?-1:1);
    const ax=u*cos-z*sin,ay=u*sin+z*cos;
    const ratio=clamp(1+(ax*dx+ay*dy)/(s.w*s.w+s.h*s.h),Math.min(mm,s.w)/s.w,bounds(s).max/s.w);
    m.w=s.w*ratio;m.h=s.h*ratio;
    m.x+=ax*(ratio-1)/2;m.y+=ay*(ratio-1)/2;
  }
  constrain(m);position(el,m);panel();
};
function finish(e){
  if(gesture&&e.pointerId===gesture.id){record(gesture.before);gesture=null}
}
$('layer').onlostpointercapture=finish;
$('layer').onpointerup=finish;
$('layer').onpointercancel=finish;
for(const id of ['width','widthNum','angle','angleNum']){
  const el=$(id);
  el.oninput=()=>{
    const val=el.valueAsNumber;
    if(!active()||!Number.isFinite(val))return;
    editStart??=snapshot();
    const m=active();
    if(id.startsWith('width'))resize(m,clamp(val,1,Number(el.max))*mm);
    else{m.angle=clamp(val,-180,180);constrain(m)}
    refresh(id);
  };
  el.onchange=el.onblur=()=>{
    if(editStart){record(editStart);editStart=null}
    panel();
  };
  el.onkeydown=e=>{if(e.key==='Enter')el.blur()};
}
$('zero').onclick=()=>{
  const m=active(),before=snapshot();m.angle=0;constrain(m);refresh();record(before);
};
$('repeat').onclick=()=>{
  $('ranges').value='';
  document.querySelector('[value=all]').checked=true;
  $('rangeHelp').textContent='Страница '+num+' пропускается. Всего страниц — '+doc.reader.numPages+'.';
  $('copies').showModal();
};
$('ranges').oninput=$('ranges').onfocus=()=>document.querySelector('[value=some]').checked=true;
function targets(){
  const set=new Set(),total=doc.reader.numPages;
  const raw=document.querySelector('[value=all]').checked?'1-'+total:$('ranges').value;
  for(const part of raw.split(/[,;]/)){
    const match=part.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
    if(!match)return [];
    const a=Number(match[1]),b=Number(match[2]||a);
    if(a<1||b>total||b<a)return [];
    for(let n=a;n<=b;n++)if(n!==num)set.add(n);
  }
  return [...set];
}
$('copiesOk').onclick=async()=>{
  const pages=targets();
  if(!pages.length){$('rangeHelp').textContent='Введите номера других страниц в пределах 1–'+doc.reader.numPages+'.';return}
  $('copies').close();busy('Копирую подпись…');
  try{
    const before=snapshot(),src=active(),copies=[];
    for(const n of pages){
      const size=await view(doc,n);
      const m=constrain({...src,id:newId(),page:n,x:src.x*size.width/v.width,y:src.y*size.height/v.height},size);
      if(!marks.some(p=>p.page===n&&p.asset===m.asset&&p.angle===m.angle&&
        Math.abs(p.w-m.w)<.01&&Math.hypot(p.x-m.x,p.y-m.y)<.01))copies.push(m);
    }
    marks=marks.concat(copies);record(before);
    tell(copies.length?'Добавлено копий — '+copies.length:'На этих страницах уже есть такая подпись');
  }catch{tell('Не удалось скопировать подпись')}finally{busy()}
};
const importPhoto=imageTools(insert,message);
$('photo').onclick=()=>$('photoFile').click();
$('photoFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)importPhoto(f)};
window.addEventListener('paste',e=>{
  if(!doc||openDialog()||loading)return;
  const img=[...e.clipboardData.files].find(f=>f.type.startsWith('image/'));
  if(img){e.preventDefault();importPhoto(img)}
});
window.addEventListener('dragover',e=>{
  e.preventDefault();
  if(loading||openDialog()||!e.dataTransfer.types.includes('Files'))return;
  $('drag').hidden=false;$('drag').querySelector('span').textContent=doc?'Отпустите фото подписи или новый PDF':'Отпустите PDF здесь';
});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drag').hidden=true});
window.addEventListener('drop',e=>{
  e.preventDefault();$('drag').hidden=true;
  if(loading||openDialog())return;
  const [file]=e.dataTransfer.files;
  if(!file)return;
  if(file.type==='application/pdf'||/\.pdf$/i.test(file.name))load(file);
  else if(doc)importPhoto(file);
  else tell('Сначала откройте документ в формате PDF');
});
window.addEventListener('keydown',e=>{
  if(loading||gesture)return;
  const ctrl=e.ctrlKey||e.metaKey;
  if(openDialog()){
    if(ctrl&&e.code==='KeyZ'&&$('drawing').open){e.preventDefault();$('undraw').click()}
    return;
  }
  if(ctrl&&e.code==='KeyO'){e.preventDefault();$('pdfFile').click();return}
  if(!doc)return;
  if(ctrl&&e.code==='KeyS'){e.preventDefault();$('save').click();return}
  if(e.target.matches('input'))return;
  if(ctrl){
    const key={KeyZ:e.shiftKey?'redo':'undo',KeyY:'redo',KeyD:'copy'}[e.code];
    if(key){e.preventDefault();$(key).click()}
    return;
  }
  if(['PageUp','PageDown'].includes(e.key)){
    e.preventDefault();go(num+(e.key==='PageUp'?-1:1));return;
  }
  const m=active();
  if(!m)return;
  if(['Delete','Backspace'].includes(e.key)){$('remove').click();e.preventDefault()}
  if(e.key==='Escape'){selected=null;paint();panel()}
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(delta){
    e.preventDefault();const before=snapshot();
    m.x+=delta[0]*(e.shiftKey?10:1);m.y+=delta[1]*(e.shiftKey?10:1);
    constrain(m);refresh();record(before);
  }
});
