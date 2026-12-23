import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1280,height:800}});
page.setDefaultTimeout(5000);
page.on('console',m=>console.log(m.type(),m.text().slice(0,320)));
page.on('pageerror',err=>console.log(err.message,err.stack?.slice(0,380)));
try{
 await page.goto(pathToFileURL(resolve('Росчерк.html')).href);
 await page.evaluate(()=>document.fonts.ready);
 await page.screenshot({path:'tmp/home.png'});
 await page.click('#demo');
 await page.waitForTimeout(720);
 await page.screenshot({path:'tmp/editor.png'});
 await page.setInputFiles('#photoFile','tmp/pdfs/photo.jpg');
 await page.waitForTimeout(280);
 await page.screenshot({path:'tmp/photo.png'});
 await page.click('#importOk');
 await page.waitForTimeout(250);
 await page.screenshot({path:'tmp/placed.png'});
 const [d]=await Promise.all([page.waitForEvent('download'),page.click('#save')]);
 await d.saveAs('tmp/pdfs/demo-result.pdf');
} finally {await browser.close()}
