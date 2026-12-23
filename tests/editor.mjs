import {chromium,webkit} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir='tmp/pdfs/';
const browser=process.env.BROWSER==='webkit'?await webkit.launch({headless:true}):
 await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1280,height:800},offline:true,acceptDownloads:true});
page.setDefaultTimeout(7500);
const errors=[],requests=[];
page.on('pageerror',err=>errors.push(err.message));
page.on('request',req=>{if(/^https?:/.test(req.url())) requests.push(req.url())});
page.on('console',m=>{if(m.type()==='warning')console.log(m.text().slice(0,160))});
const el=selector=>page.locator(selector);
const click=id=>el('#'+id).click();
const shot=async name=>page.screenshot({path:'tmp/'+name+'.png'});
async function loaded(){
 await el('.edit').waitFor();
 await el('#overlay').waitFor({state:'hidden'});
 await page.waitForFunction(()=>document.querySelector('#pageCanvas').width>300);
}
async function drag(x,y,a,b){
 await page.mouse.move(x,y);await page.mouse.down();
 await page.mouse.move(a,b,{steps:10});await page.mouse.up();
}
async function save(name,selector='#save'){
 const [d]=await Promise.all([page.waitForEvent('download',{timeout:20000}),el(selector).click()]);
 await d.saveAs(dir+name);
}
async function fill(id,value){
 await el('#'+id).fill(String(value));await page.keyboard.press('Enter');
}
async function open(name){
 await el('#pdfFile').setInputFiles(dir+name+'.pdf');
}
async function photo(name){
 await el('#photoFile').setInputFiles(dir+name);
 await el('#importer').waitFor();
}
try{
 await page.goto(pathToFileURL(resolve('Росчерк.html')).href);
 await page.evaluate(()=>document.fonts.ready);
 await shot('home');
 await click('help');await el('#guide [data-close]').first().click();
 await open('broken');
 await el('#message').waitFor();await click('accept');
 await open('protected');await el('#message').waitFor();
 assert.match(await el('#message h2').innerText(),/защищён/);await click('accept');
 await click('demo');await loaded();
 await shot('editor');
 await photo('photo.jpg');
 assert(await el('#clean').isChecked());
 const box=await el('#preview').boundingBox();
 await drag(box.x+34,box.y+13,box.x+box.width-22,box.y+box.height-17);
 assert(await el('#uncrop').isEnabled());
 await click('uncrop');await click('turn');await click('uncrop');
 await shot('photo');
 await click('importOk');
 const sign=await el('.stamp').boundingBox(),paper=await el('#paper').boundingBox();
 await drag(sign.x+sign.width/2,sign.y+sign.height/2,paper.x+paper.width*438/595,paper.y+paper.height*611/842);
 await fill('widthNum',57);
 await page.keyboard.press('ArrowLeft');
 await page.keyboard.press('Meta+z');
 await page.keyboard.press('Meta+Shift+z');
 assert.equal(await el('#widthNum').inputValue(),'57');
 await click('copy');assert.equal(await el('.stamp').count(),2);
 await page.keyboard.press('Delete');assert.equal(await el('.stamp').count(),1);
 await el('.stamp').click();
 await click('repeat');await click('copiesOk');
 assert.equal(await el('.marked').count(),2);
 await click('undo');assert.equal(await el('.marked').count(),1);
 await click('redo');assert.equal(await el('.marked').count(),2);
 await save('image.png','.asset button:nth-child(2)');
 await save('demo-result.pdf');await save('demo-result2.pdf');
 await shot('placed');
 console.log('Photo, crop, size, duplicate, delete, undo/redo, export OK');
 await open('rotated');await loaded();
 await photo('angle.png');
 assert(!await el('#clean').isChecked());
 await click('importOk');await click('fitWidth');
 await click('zoomOut');await click('fit');
 const b=await el('.stamp .se').boundingBox();
 await drag(b.x+6,b.y+6,b.x+35,b.y+22);
 assert(Number(await el('#widthNum').inputValue())>48);
 await fill('widthNum',52);
 await fill('angleNum',23);
 const s=await el('.stamp').boundingBox(),p=await el('#paper').boundingBox();
 await drag(s.x+s.width/2,s.y+s.height/2,p.x+p.width*.32,p.y+p.height*.66);
 await click('repeat');await el('#ranges').fill('2–3, 4');
 await click('copiesOk');await el('#overlay').waitFor({state:'hidden'});
 assert.equal(await el('.marked').count(),4);
 await click('repeat');await click('copiesOk');await el('#overlay').waitFor({state:'hidden'});
 await save('positions.pdf');
 const rects=[];
 for(let i=1;i<=4;i++){
   await el('[data-page="'+i+'"]').click();await loaded();
   const box=await el('#paper').boundingBox(),mark=await el('.stamp').boundingBox();
   rects.push([(mark.x+mark.width/2-box.x)/box.width,(mark.y+mark.height/2-box.y)/box.height,mark.width/box.width,mark.height/box.height]);
 }
 writeFileSync(dir+'rects.json',JSON.stringify(rects));
 console.log('Rotated pages, manual resize, angle, multiple pages OK');
 await click('draw');
 const pad=await el('#pad').boundingBox();
 for(let i=0;i<2;i++)await drag(pad.x+50,pad.y+67+i*30,pad.x+290,pad.y+140);
 await click('undraw');await click('drawOk');
 assert.equal(await el('.stamp').count(),2);
 await open('rotated');await el('#message').waitFor();await el('#message .plain').click();
 assert.equal(await el('.stamp').count(),2);
 await save('draw.pdf');
 await page.setViewportSize({width:990,height:615});await page.waitForTimeout(300);
 await shot('small');
 await page.setViewportSize({width:390,height:810});await page.waitForTimeout(300);
 await shot('phone');
 await page.setViewportSize({width:1280,height:800});
 await click('closeDoc');
 await el('.start').waitFor();
 await open('scan');await loaded();
 await el('.asset button').first().click();
 await save('scan-signed.pdf');
 console.log('Close, reopen, reuse, scanned PDF OK');
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 console.log('Drawing, protection, no external requests OK');
} catch(e){
 console.log(errors,requests);await shot('failed');throw e;
} finally{await browser.close()}
