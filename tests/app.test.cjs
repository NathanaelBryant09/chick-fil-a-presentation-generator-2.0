// End-to-end tests for index.html. Needs Node and Playwright (npm i playwright).
// Run from the repo root:  node tests/app.test.cjs
// The Anthropic API is replaced by a local fake, so no key or network is needed
// for the AI-mode tests (the page still loads Nunito, the SDK and pptxgenjs from CDNs).
const {chromium}=require('playwright');
const fs=require('fs');
const path=require('path'), os=require('os');
const URL='file://'+path.resolve(__dirname,'..','index.html');
const TMP=fs.mkdtempSync(path.join(os.tmpdir(),'deck-tests-'));
let pass=0, fail=0; const fails=[];
const ok=(c,name,extra='')=>{ if(c){pass++;console.log('  ok  ',name);} else {fail++;fails.push(name);console.log('  FAIL',name,extra);} };

const sse=(objs)=>objs.map(o=>`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`).join('');
function stream(text, stop='end_turn'){
  const chunks=[]; for(let i=0;i<text.length;i+=40) chunks.push(text.slice(i,i+40));
  return sse([
   {type:'message_start',message:{id:'msg_1',type:'message',role:'assistant',model:'claude-opus-5-5',content:[],stop_reason:null,usage:{input_tokens:10,output_tokens:1}}},
   {type:'content_block_start',index:0,content_block:{type:'text',text:''}},
   ...chunks.map(c=>({type:'content_block_delta',index:0,delta:{type:'text_delta',text:c}})),
   {type:'content_block_stop',index:0},
   {type:'message_delta',delta:{stop_reason:stop,stop_sequence:null},usage:{output_tokens:50}},
   {type:'message_stop'}]);
}
const S=(o)=>({layout:'bullets',title:'',subtitle:'',bullets:[],leftHeading:'',leftBullets:[],rightHeading:'',rightBullets:[],stat:'',statLabel:'',quote:'',attribution:'',notes:'',...o});
const goodDeck={title:'Second lane proposal',slides:[
 S({layout:'title',title:'A second lane cuts lunch waits',subtitle:'Leadership team, January'}),
 S({layout:'agenda',title:'Here is what we cover in 15 minutes',bullets:['The problem','The idea','The evidence','The ask']}),
 S({layout:'bullets',title:'Cars back up at 12:15 every day',bullets:['Line reaches the street','Guests wait 7+ minutes','Team Members rush'],notes:'Say it plainly.'}),
 S({layout:'twoColumn',title:'One lane today, two lanes proposed',leftHeading:'Now',leftBullets:['One order point','Single file'],rightHeading:'Proposed',rightBullets:['Two order points','Merge at the window']}),
 S({layout:'stat',title:'Waits drop at peak',stat:'[#] min',statLabel:'Goal: average peak wait'}),
 S({layout:'quote',quote:'We are better together.',attribution:''}),
 S({layout:'section',title:'The ask',subtitle:'What we need'}),
 S({layout:'closing',title:'Approve a two-week trial',subtitle:'Owner-Operator decides by Friday'}),
]};
// Exports ask first when [brackets] are still on the slides; this clicks through when that happens.
const exportPptx=async(p)=>{ const [dl]=await Promise.all([p.waitForEvent('download'),(async()=>{ await p.click('#pptxBtn'); if(await p.locator('#exportDlg[open]').count()) await p.click('#exportGo'); })()]); return dl; };
const messy={title:'  ',slides:[ {layout:'nonsense',title:'No title slide first',bullets:['a','b']}, null, {layout:'bullets',title:'<img src=x onerror=window.__xss=1>',bullets:['<script>window.__xss=1</script>']} ]};

(async()=>{
 const b=await chromium.launch();
 const mk=async(opts={})=>{ const ctx=await b.newContext({viewport:{width:1440,height:950},acceptDownloads:true,...opts}); const p=await ctx.newPage();
   p.errs=[]; p.on('pageerror',e=>p.errs.push(e.message)); p.on('console',m=>m.type()==='error'&&!/Failed to load resource|net::ERR/.test(m.text())&&p.errs.push(m.text()));
   return {ctx,p}; };

 /* ---------- A. template mode, editing ---------- */
 console.log('A. Template mode + editing');
 let {ctx,p}=await mk(); await p.goto(URL,{waitUntil:'networkidle'}); await p.waitForTimeout(1200);
 ok(await p.locator('#pptxBtn').isDisabled(),'export buttons disabled before a deck exists');
 await p.fill('#prompt','Kickoff for new Team Members'); await p.selectOption('#count','10'); await p.click('#genBtn'); await p.waitForTimeout(600);
 ok(await p.locator('.slide-wrap').count()===10,'template makes 10 slides');
 ok(await p.locator('.slide .logo').count()===10,'logo on all 10');
 ok(await p.locator('.slide-wrap').first().locator('select[data-act=layout]').inputValue()==='title','first is title');
 ok(await p.locator('.slide-wrap').last().locator('select[data-act=layout]').inputValue()==='closing','last is closing');
 // edit text, autosave, reload
 const h=p.locator('.slide-wrap').nth(2).locator('h2'); await h.click(); await p.keyboard.press('Control+A'); await p.keyboard.type('Guests feel welcome in 3 seconds'); await p.waitForTimeout(900);
 await p.reload({waitUntil:'networkidle'}); await p.waitForTimeout(800);
 ok((await p.locator('.slide-wrap').nth(2).locator('h2').innerText()).includes('3 seconds'),'edit survives reload (autosave)');
 ok(/restored/i.test(await p.innerText('#status')),'tells user deck was restored');
 // undo / redo of typing
 await p.locator('.slide-wrap').nth(2).locator('h2').click(); await p.keyboard.press('Control+A'); await p.keyboard.type('Changed again'); await p.waitForTimeout(900);
 await p.click('#undoBtn'); await p.waitForTimeout(200);
 ok((await p.locator('.slide-wrap').nth(2).locator('h2').innerText()).includes('3 seconds'),'undo reverts typing');
 await p.click('#redoBtn'); ok((await p.locator('.slide-wrap').nth(2).locator('h2').innerText())==='Changed again','redo restores typing');
 // structure
 await p.locator('.slide-wrap').nth(3).locator('[data-act=dup]').click(); ok(await p.locator('.slide-wrap').count()===11,'duplicate');
 await p.locator('.slide-wrap').nth(4).locator('[data-act=del]').click(); ok(await p.locator('.slide-wrap').count()===10,'delete');
 await p.keyboard.press('Control+z'); await p.waitForTimeout(150); ok(await p.locator('.slide-wrap').count()===11,'Ctrl+Z undoes delete (focus outside fields)');
 const t3=await p.locator('.slide-wrap').nth(2).locator('h2').innerText();
 await p.locator('.slide-wrap').nth(2).locator('[data-act=down]').click(); await p.waitForTimeout(100);
 ok((await p.locator('.slide-wrap').nth(3).locator('h2').innerText())===t3,'move down');
 await p.locator('.slide-wrap').nth(1).locator('select[data-act=add]').selectOption('stat'); await p.waitForTimeout(150);
 ok(await p.locator('.slide-wrap').count()===12 && await p.locator('.slide-wrap').nth(2).locator('.stat').count()===1,'add a Big number slide after slide 2');
 await p.locator('.slide-wrap').nth(2).locator('select[data-act=layout]').selectOption('quote'); ok(await p.locator('.slide-wrap').nth(2).locator('blockquote').count()===1,'change layout to quote');
 // logo toggle
 await p.locator('.slide-wrap').nth(5).locator('input[data-act=logo]').uncheck(); ok(await p.locator('.slide .logo').count()===11,'untick logo hides it on one slide only');
 // bullets: Enter adds, Backspace on empty removes
 await p.locator('.slide-wrap').nth(3).locator('select[data-act=layout]').selectOption('bullets'); await p.waitForTimeout(150);
 const li=p.locator('.slide-wrap').nth(3).locator('li').first(); const before=await p.locator('.slide-wrap').nth(3).locator('li').count();
 await li.click(); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('Brand new bullet');
 ok(await p.locator('.slide-wrap').nth(3).locator('li').count()===before+1,'Enter makes a new bullet');
 await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace'); await p.waitForTimeout(200);
 ok(await p.locator('.slide-wrap').nth(3).locator('li').count()===before,'Backspace on empty bullet removes it');
 // rename deck
 await p.locator('#deckTitle').click(); await p.keyboard.press('Control+A'); await p.keyboard.type('My Great Deck'); await p.keyboard.press('Enter');
 // XSS-safe + long text auto-fit
 await p.locator('.slide-wrap').nth(2).locator('[data-act=layout]').selectOption('bullets');
 const hh=p.locator('.slide-wrap').nth(2).locator('h2'); await hh.click(); await p.keyboard.press('Control+A');
 await p.keyboard.insertText('This is a deliberately very long headline that keeps going and going to prove that the text shrinks to fit inside its area instead of spilling over the logo and the bullets underneath it on the slide');
 await p.waitForTimeout(300);
 const fs1=await hh.evaluate(e=>[parseFloat(getComputedStyle(e).fontSize),e.scrollHeight,e.clientHeight]);
 ok(fs1[0]<44 && fs1[1]<=137,'long headline auto-shrinks to fit',JSON.stringify(fs1));
 // save → new → open roundtrip
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#saveBtn')]); const saved=await dl.path(); const sj=JSON.parse(fs.readFileSync(saved,'utf8'));
 ok(sj.deck.title==='My Great Deck' && sj.deck.slides.length===12,'Save file has current deck',sj.deck.title+' '+sj.deck.slides.length);
 await p.click('#newBtn'); ok(/No presentation yet/.test(await p.innerText('#slides')),'New clears the deck'); ok(await p.locator('#pptxBtn').isDisabled(),'exports disabled again');
 await p.click('#undoBtn'); ok(await p.locator('.slide-wrap').count()===12,'Undo brings deck back after New');
 await p.click('#newBtn'); await p.locator('#openFile').setInputFiles(saved); await p.waitForTimeout(400);
 ok(await p.locator('.slide-wrap').count()===12 && (await p.innerText('#deckTitle'))==='My Great Deck','Open file restores deck');
 await p.locator('#openFile').setInputFiles({name:'x.json',mimeType:'application/json',buffer:Buffer.from('not json')}); await p.waitForTimeout(300);
 ok(/isn't a deck/.test(await p.innerText('#status')),'bad file gives a friendly message'); ok(await p.locator('.slide-wrap').count()===12,'bad file leaves deck alone');
 // PPTX export: the outline still has [brackets], so the page checks first
 let early=false; p.once('download',()=>{early=true;});
 await p.click('#pptxBtn'); await p.waitForTimeout(150);
 ok(await p.locator('#exportDlg[open]').count()===1,'a deck with [brackets] asks before exporting');
 const heads=await p.innerText('#exportMsg'); ok(/\d+ brackets? to fill in, on slides? \d/.test(heads),'the heads-up says how many and where',heads);
 await p.click('#exportBack'); await p.waitForTimeout(300);
 ok(await p.locator('#exportDlg[open]').count()===0,'"Show me where" closes it'); ok(/Fill in the \[brackets\]/.test(await p.innerText('#status')),'and says what to do next');
 await p.click('#pptxBtn'); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
 ok(await p.locator('#exportDlg[open]').count()===0,'Escape cancels too'); ok(!early,'nothing was downloaded when they chose to go back');
 const dl2=await exportPptx(p); const pp=await dl2.path(); fs.copyFileSync(pp,path.join(TMP,'full.pptx'));
 ok(/\.pptx$/.test(dl2.suggestedFilename()),'pptx filename',dl2.suggestedFilename());
 // PDF page count
 const pdf=await p.pdf({preferCSSPageSize:true,printBackground:true}); fs.writeFileSync(path.join(TMP,'full.pdf'),pdf);
 ok(p.errs.length===0,'no console/page errors in section A',JSON.stringify(p.errs));
 // present mode
 await p.click('#presentBtn'); await p.waitForTimeout(400); ok(await p.locator('#present.on').count()===1,'present opens');
 ok((await p.innerText('#presentCount'))==='1 / 12','present counter'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); ok((await p.innerText('#presentCount'))==='3 / 12','arrow keys advance');
 await p.keyboard.press('End'); ok((await p.innerText('#presentCount'))==='12 / 12','End goes to last'); await p.keyboard.press('ArrowRight'); ok((await p.innerText('#presentCount'))==='12 / 12','stops at last');
 await p.keyboard.press('Escape'); ok(await p.locator('#present.on').count()===0,'Escape exits');
 await ctx.close();

 /* ---------- B. messy / hostile data ---------- */
 console.log('B. Messy and hostile data');
 ({ctx,p}=await mk()); await p.goto(URL,{waitUntil:'networkidle'});
 const f=await p.evaluate(async (m)=>{ return null; }, messy);
 fs.writeFileSync(path.join(TMP,'messy.json'),JSON.stringify({deck:messy}));
 await p.locator('#openFile').setInputFiles(path.join(TMP,'messy.json')); await p.waitForTimeout(500);
 const lay=await p.$$eval('select[data-act=layout]',s=>s.map(x=>x.value));
 ok(lay[0]==='title' && lay.at(-1)==='closing','normalizer adds title and closing slides',JSON.stringify(lay));
 ok(await p.evaluate(()=>window.__xss===undefined),'HTML in text is not executed');
 ok(!!(await p.innerText('#deckTitle')).trim(),'blank title gets a default');
 ok(p.errs.length===0,'no errors on messy data',JSON.stringify(p.errs));
 await ctx.close();

 /* ---------- C. AI mode (mocked Anthropic API) ---------- */
 console.log('C. AI mode (mocked API)');
 const route=async(p,handler)=>{ await p.route('https://api.anthropic.com/**',handler); };
 ({ctx,p}=await mk()); let seen=null;
 await route(p,async r=>{ const req=r.request(); seen={url:req.url(),headers:req.headers(),body:JSON.parse(req.postData()||'{}')};
   if(req.method()==='OPTIONS'){return r.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});}
   await new Promise(res=>setTimeout(res,600));
   r.fulfill({status:200,headers:{'content-type':'text/event-stream','access-control-allow-origin':'*'},body:stream(JSON.stringify(goodDeck))}); });
 await p.goto(URL,{waitUntil:'networkidle'}); await p.evaluate(()=>{document.getElementById('settings').open=true}); await p.fill('#apiKey','sk-ant-test'); await p.fill('#prompt','Proposal for a second lane'); await p.selectOption('#count','8');
 await p.click('#genBtn'); await p.waitForTimeout(200);
 ok((await p.innerText('#genBtn'))==='Stop','button becomes Stop while generating');
 await p.waitForFunction(()=>/is ready:/.test(document.getElementById('status').textContent),{timeout:15000});
 ok(await p.locator('.slide-wrap').count()===8,'AI deck renders 8 slides');
 ok(seen.body.model==='claude-opus-5-5','requests claude-opus-5-5',seen.body.model);
 const shared=await import('../server/prompts.js');
 ok(seen.body.system===shared.loadSystemPrompt(),'personal-key mode sends the same writing rules as the team server');
 ok(JSON.stringify(seen.body.output_config.format.schema)===JSON.stringify(shared.deckSchema),'and the same deck schema as the team server');
 ok(seen.body.output_config?.format?.type==='json_schema','uses structured output schema');
 ok(seen.body.stream===true,'streams'); ok(seen.body.fallbacks==='default' && /server-side-fallback/.test(seen.headers['anthropic-beta']||''),'refusal fallback enabled',seen.headers['anthropic-beta']);
 ok(/Request: Proposal for a second lane/.test(JSON.stringify(seen.body.messages)),'prompt included'); ok(/exactly 8/.test(JSON.stringify(seen.body.messages)),'slide count included');
 ok((await p.innerText('#genBtn'))==='Generate presentation','button returns to Generate');
 ok((await p.locator('.slide-wrap').nth(2).locator('.notes').innerText()).includes('Say it plainly'),'speaker notes kept');
 // per-slide rewrite
 const rewritten=S({layout:'bullets',title:'Waits cost us Guests every lunch',bullets:['Short and clear'],notes:'new'});
 await p.unroute('https://api.anthropic.com/**'); let rbody=null;
 await route(p,async r=>{ rbody=JSON.parse(r.request().postData()||'{}'); if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
   r.fulfill({status:200,headers:{'content-type':'text/event-stream','access-control-allow-origin':'*'},body:stream(JSON.stringify(rewritten))}); });
 await p.locator('.slide-wrap').nth(2).locator('[data-act=rewrite]').click(); await p.fill('#rw2','make it shorter'); await p.click('[data-act=rewrite-go]'); await p.waitForTimeout(1200);
 ok((await p.locator('.slide-wrap').nth(2).locator('h2').innerText())==='Waits cost us Guests every lunch','rewrite replaces only that slide');
 ok(/make it shorter/.test(JSON.stringify(rbody.messages)),'rewrite instruction sent');
 ok(/What the restaurant told us/.test(JSON.stringify(rbody.messages)) && /Proposal for a second lane/.test(JSON.stringify(rbody.messages)),'a rewrite carries what the restaurant originally asked for');
 ok(/make it shorter/.test(await p.evaluate(()=>JSON.parse(localStorage.getItem('deck.current')).request)),'what you ask a rewrite for counts as your own words');
 ok(JSON.stringify(rbody.output_config.format.schema)===JSON.stringify(shared.slideSchema),'rewrite uses the same one-slide schema as the team server'); ok(await p.locator('.slide-wrap').count()===8,'slide count unchanged');
 await p.click('#undoBtn'); ok((await p.locator('.slide-wrap').nth(2).locator('h2').innerText())==='Cars back up at 12:15 every day','undo reverts a rewrite');
 ok(p.errs.length===0,'no errors in AI success path',JSON.stringify(p.errs)); await ctx.close();

 const errCase=async(name,status,body,expect,extra)=>{ ({ctx,p}=await mk());
   await p.route('https://api.anthropic.com/**',r=>{ if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}}); r.fulfill({status,headers:{'content-type':status===200?'text/event-stream':'application/json','access-control-allow-origin':'*'},body}); });
   await p.goto(URL,{waitUntil:'networkidle'}); await p.evaluate(()=>{document.getElementById('settings').open=true}); await p.fill('#apiKey','sk-ant-bad'); await p.fill('#prompt','x'); await p.click('#genBtn');
   await p.waitForFunction(()=>/[A-Za-z]/.test(document.getElementById('status').textContent)&&document.getElementById('genBtn').textContent==='Generate presentation',{timeout:20000}); await p.waitForTimeout(300);
   const st=await p.innerText('#status'); ok(expect.test(st),name,st); ok(await p.locator('#status.err').count()===1,name+' shown as error'); ok(await p.locator('.slide-wrap').count()===0,name+': no broken deck'); await ctx.close(); };
 await errCase('401 bad key',401,JSON.stringify({type:'error',error:{type:'authentication_error',message:'invalid x-api-key'}}),/key wasn't accepted/i);
 await errCase('429 rate limit',429,JSON.stringify({type:'error',error:{type:'rate_limit_error',message:'slow down'}}),/Too many requests|credit/i);
 await errCase('refusal',200,stream('{}','refusal'),/declined/i);
 await errCase('cut off',200,stream('{"title":"x","slides":[','max_tokens'),/cut off/i);
 await errCase('garbage reply',200,stream('this is not json'),/couldn't be read/i);
 await errCase('empty deck',200,stream('{"title":"x","slides":[]}'),/No slides/i);
 // a dropped connection is explained
 ({ctx,p}=await mk()); await p.route('https://api.anthropic.com/**',r=>r.abort());
 await p.goto(URL,{waitUntil:'networkidle'}); await p.evaluate(()=>{document.getElementById('settings').open=true}); await p.fill('#apiKey','sk-ant-x'); await p.fill('#prompt','x'); await p.click('#genBtn');
 await p.waitForFunction(()=>/Couldn't reach Claude/.test(document.getElementById('status').textContent),{timeout:30000}).then(()=>ok(true,'a dropped connection is explained'),()=>ok(false,'a dropped connection is explained',''));
 await ctx.close();

 // Stop button
 ({ctx,p}=await mk()); await p.route('https://api.anthropic.com/**',async r=>{ if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}}); await new Promise(res=>setTimeout(res,8000)); r.abort(); });
 await p.goto(URL,{waitUntil:'networkidle'}); await p.evaluate(()=>{document.getElementById('settings').open=true}); await p.fill('#apiKey','sk-ant-x'); await p.fill('#prompt','x'); await p.click('#genBtn'); await p.waitForTimeout(700);
 await p.click('#genBtn'); await p.waitForTimeout(800);
 ok(/Stopped/.test(await p.innerText('#status')),'Stop cancels generation',await p.innerText('#status')); ok((await p.innerText('#genBtn'))==='Generate presentation','button resets after Stop');
 // key check
 await p.unroute('https://api.anthropic.com/**'); await p.route('https://api.anthropic.com/**',r=>{ if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}}); r.fulfill({status:200,headers:{'content-type':'application/json','access-control-allow-origin':'*'},body:JSON.stringify({id:'claude-opus-5-5',type:'model',display_name:'x',created_at:'2026-01-01T00:00:00Z'})}); });
 await p.click('#settingsBtn'); await p.click('#checkKey'); await p.waitForTimeout(800); ok(/Key works/.test(await p.innerText('#keyStatus')),'Check key reports success',await p.innerText('#keyStatus'));
 await ctx.close();

 /* ---------- D. offline / no-key guard / mobile ---------- */
 console.log('D. Guards and small screens');
 ({ctx,p}=await mk({viewport:{width:390,height:800}})); await p.goto(URL,{waitUntil:'networkidle'}); await p.fill('#prompt','Shift huddle'); await p.click('#genBtn'); await p.waitForTimeout(500);
 const sw=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]); ok(sw[0]<=sw[1]+1,'no sideways scrolling on a phone',JSON.stringify(sw));
 await p.screenshot({path:path.join(TMP,'mobile.png')}); await ctx.close();
 ({ctx,p}=await mk()); await p.goto(URL,{waitUntil:'networkidle'}); await p.evaluate(()=>{document.getElementById('settings').open=true}); await p.fill('#apiKey','sk-ant-x'); await p.click('#genBtn'); await p.waitForTimeout(200);
 ok(/Describe the presentation first/.test(await p.innerText('#status')),'AI mode asks for a description when empty'); await ctx.close();

 /* ---------- E. stress: many long bullets ---------- */
 console.log('E. Overflow stress');
 ({ctx,p}=await mk()); await p.goto(URL,{waitUntil:'networkidle'});
 const longB=Array.from({length:12},(_,i)=>'Bullet number '+(i+1)+' is intentionally long so that the list has to shrink to stay inside the slide area for sure');
 const stress={title:'Stress',slides:[S({layout:'title',title:'Stress deck'}),S({layout:'bullets',title:'Many bullets',bullets:longB}),S({layout:'twoColumn',title:'Two columns',leftHeading:'Left',leftBullets:longB.slice(0,8),rightHeading:'Right',rightBullets:longB.slice(0,8)}),S({layout:'agenda',title:'Agenda',bullets:['One','Two','Three','Four','Five','Six','Seven','Eight']}),S({layout:'stat',title:'Stat',stat:'1,234,567,890%',statLabel:'A long label '.repeat(14)}),S({layout:'closing',title:'End'})]};
 fs.writeFileSync(path.join(TMP,'stress.json'),JSON.stringify({deck:stress}));
 await p.locator('#openFile').setInputFiles(path.join(TMP,'stress.json')); await p.waitForTimeout(700);
 for (const [i,name] of [[1,'bullets'],[2,'two columns'],[3,'agenda'],[4,'stat']]){
   const r=await p.evaluate((i)=>{ const sl=document.querySelector('#slides .slide[data-idx="'+i+'"]'); const sr=sl.getBoundingClientRect(); const out=[]; 
     sl.querySelectorAll('li,h2,.stat,.statLabel').forEach(e=>{const r=e.getBoundingClientRect(); if(r.bottom>sr.bottom-sr.height*0.05) out.push(e.className||e.tagName)}); return out.length; }, i);
   const warned=await p.evaluate(i=>!document.getElementById('warn'+i).hidden,i);
   ok(r===0 || warned,'stress: '+name+' either fits or warns the user ('+r+' spill, warning shown: '+warned+')');
 }
 await p.locator('.stage').nth(1).screenshot({path:path.join(TMP,'stress1.png')}); await p.locator('.stage').nth(2).screenshot({path:path.join(TMP,'stress2.png')});
 const dl3=await exportPptx(p); fs.copyFileSync(await dl3.path(),path.join(TMP,'stress.pptx'));
 const pdf2=await p.pdf({preferCSSPageSize:true,printBackground:true}); fs.writeFileSync(path.join(TMP,'stress.pdf'),pdf2);
 ok(p.errs.length===0,'no errors in stress run',JSON.stringify(p.errs)); await ctx.close();

 /* ---------- F. starter decks and the brand check ---------- */
 console.log('F. Starter decks and the brand check');
 const {STARTERS,buildStarterSlides}=await import('../shared/starters.js');
 ({ctx,p}=await mk()); await p.goto(URL,{waitUntil:'networkidle'}); await p.waitForTimeout(600);
 ok(await p.locator('#bc').isHidden(),'no brand check before there is a deck');
 ok(/restaurant's voice/.test(await p.innerText('header .sub')),'the header says what you get');
 ok(/Let's build one/.test(await p.innerText('#slides')),'the empty state is welcoming');
 ok(/ready-made outline in the restaurant's voice/.test(await p.innerText('#modeNote')),'without a key, the note explains the outline');
 const names=await p.$$eval('#situations .chip',c=>c.map(x=>x.textContent));
 ok(names.length===10 && names.every(n=>STARTERS[n]),'every situation has a starter deck',names.join(', '));
 const mismatches=[];
 for(const name of names){
   await p.click(`#situations .chip:text-is("${name}")`);
   for(const n of [6,8,10,12,15]){
     await p.selectOption('#count',String(n)); await p.click('#genBtn');
     const got=await p.evaluate(()=>{ const d=JSON.parse(localStorage.getItem('deck.current')); return {sit:d.situation,req:d.request,slides:d.slides.map(s=>s.layout+'|'+s.title+'|'+s.bullets.join('/'))}; });
     const want=buildStarterSlides(name,n).map(s=>s.layout+'|'+s.title+'|'+s.bullets.join('/'));
     if(got.sit!==name || got.req!=='' || JSON.stringify(got.slides)!==JSON.stringify(want)) mismatches.push(name+' @'+n);
   }
 }
 ok(!mismatches.length,'template mode builds the starter deck for every situation and size',mismatches.join('; '));
 // a short first line becomes the title; a long description is not chopped into one
 await p.click('#situations .chip:text-is("Catering pitch")'); await p.selectOption('#count','8');
 await p.fill('#prompt','Pitch for the First Baptist picnic'); await p.fill('#audience','Church staff'); await p.click('#genBtn');
 ok((await p.locator('.slide-wrap').first().locator('h1').innerText())==='Pitch for the First Baptist picnic','a short first line becomes the title');
 ok((await p.locator('.slide-wrap').first().locator('p').innerText())==='Church staff','the audience becomes the subtitle');
 ok((await p.innerText('#deckTitle'))==='Pitch for the First Baptist picnic','and names the deck');
 await p.fill('#prompt','A 10-minute kickoff for new Team Members covering our service standards, the first week of training, and who to ask for help.'); await p.fill('#audience',''); await p.click('#genBtn');
 const t1=await p.locator('.slide-wrap').first().locator('h1').innerText();
 ok(!/10-minute|…/.test(t1) && /\[Organization\]/.test(t1),'a long description is not chopped into a title',t1);
 ok((await p.innerText('#deckTitle'))==='Catering pitch','a title with brackets leaves the deck named after the situation',await p.innerText('#deckTitle'));
 await p.fill('#prompt','Make me a presentation about greeting Guests'); await p.click('#genBtn');
 ok(/\[Organization\]/.test(await p.locator('.slide-wrap').first().locator('h1').innerText()),'a request like "Make me a presentation…" is not used as the title');
 // asking for more slides than the story needs is explained, not silently ignored
 await p.click('#situations .chip:text-is("Shift huddle")'); await p.selectOption('#count','15'); await p.fill('#prompt',''); await p.click('#genBtn');
 ok(/shorter than the 15 you asked for/.test(await p.innerText('#status')),'a short story is explained when more slides were asked for',await p.innerText('#status'));
 await p.selectOption('#count','6'); await p.click('#genBtn'); ok(!/shorter than/.test(await p.innerText('#status')),'and nothing is said when the size fits');
 // the brand check on an outline
 await p.click('#situations .chip:text-is("Team Member training")'); await p.fill('#prompt',''); await p.selectOption('#count','8'); await p.click('#genBtn');
 ok(await p.locator('#bc').isVisible(),'the brand check appears with the deck');
 const sum0=await p.innerText('#bcSum'); ok(/brackets? to fill in/.test(sum0) && !/to fix|to check/.test(sum0),'an outline only has brackets to fill in',sum0);
 ok(await p.locator('#bc[open]').count()===0,'it stays closed until you want it');
 ok(await p.locator('#bc').evaluate(e=>e.classList.contains('attention')),'but its mark shows there is something to do');
 await p.click('#bc > summary');
 ok(await p.locator('#bcBody .pill.fill').count()>=3,'it lists the slides with brackets');
 ok(await p.locator('#bcBody .pill.fix, #bcBody .pill.check').count()===0,'the starter itself has nothing to fix or check');
 ok(await p.locator('[data-bc=fixai]').count()===0,'there is no AI button without an API key');
 const target=await p.locator('#bcBody .bc-slide').nth(2).getAttribute('data-slide');
 await p.locator('#bcBody .bc-slide').nth(2).locator('[data-bc=go]').click(); await p.waitForTimeout(1000);
 ok(await p.locator(`.slide-wrap[data-i="${target}"]`).evaluate(e=>{const r=e.getBoundingClientRect(); return r.top<innerHeight && r.bottom>0;}),'"Go to slide" scrolls there');
 // type something off-brand into a bullet: the check notices, and "Keep as is" is remembered
 const liF=p.locator('.slide-wrap').nth(2).locator('li').first();
 await liF.click(); await p.keyboard.press('Control+A'); await p.keyboard.type('This is amazing! We serve 15 Guests'); await p.waitForTimeout(1200);
 const sum1=await p.innerText('#bcSum'); ok(/2 to fix/.test(sum1) && !/to check/.test(sum1),'it updates as you type (hype and an exclamation mark, and no number question in an outline)',sum1);
 await p.locator('#bcBody [data-bc=keep]').first().click(); await p.waitForTimeout(200);
 ok(/1 to fix/.test(await p.innerText('#bcSum')),'"Keep as is" hides that one',await p.innerText('#bcSum')); ok(/We won't flag/.test(await p.innerText('#status')),'and says so');
 await p.click('#undoBtn'); ok(/2 to fix/.test(await p.innerText('#bcSum')),'Undo brings it back'); await p.click('#redoBtn'); ok(/1 to fix/.test(await p.innerText('#bcSum')),'Redo hides it again');
 await p.reload({waitUntil:'networkidle'}); await p.waitForTimeout(800);
 ok(/1 to fix/.test(await p.innerText('#bcSum')),'the choice survives a reload',await p.innerText('#bcSum'));
 // exports pause on brackets, with focus on the safe choice
 await p.click('#pptxBtn'); ok(await p.evaluate(()=>document.activeElement.id)==='exportBack','the heads-up puts focus on the safe choice'); await p.keyboard.press('Escape');
 ok(await p.locator('#exportDlg[open]').count()===0,'Escape closes it');
 await p.click('#newBtn'); ok(await p.locator('#bc').isHidden(),'no brand check once the deck is cleared');
 ok(p.errs.length===0,'no errors in the starter and check run',JSON.stringify(p.errs)); await ctx.close();

 /* ---------- G. tidying, checking and fixing an AI deck ---------- */
 console.log('G. Tidy, check and fix an AI deck');
 const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
 const rough={title:'Lunch rush plan',slides:[
   S({layout:'title',title:'Our amazing lunch plan!',subtitle:'Team Members'}),
   S({layout:'bullets',title:'Overview',bullets:['Greet every Guest!!','Leverage the second lane 🚀','Wait times drop 40% by 2027'],notes:'Say it plainly.'}),
   S({layout:'closing',title:'Practice greeting every Guest',subtitle:'Your trainer will check in today'}),
 ]};
 const fixedSlide=S({layout:'bullets',title:'Every Guest gets a warm greeting',bullets:['Greet every Guest','Use the second lane','Wait times drop by [percent]'],notes:'Say it plainly.'});
 ({ctx,p}=await mk()); const bodies=[];
 const answer=obj=>async r=>{ const req=r.request(); if(req.method()==='OPTIONS') return r.fulfill({status:204,headers:cors}); bodies.push(JSON.parse(req.postData()||'{}'));
   r.fulfill({status:200,headers:{'content-type':'text/event-stream','access-control-allow-origin':'*'},body:stream(JSON.stringify(obj))}); };
 await p.route('https://api.anthropic.com/**',answer(rough));
 await p.goto(URL,{waitUntil:'networkidle'}); await p.evaluate(()=>{document.getElementById('settings').open=true});
 await p.fill('#apiKey','sk-ant-test'); await p.fill('#prompt','Plan for the lunch rush'); await p.selectOption('#count','6'); await p.click('#genBtn');
 await p.waitForFunction(()=>/is ready:/.test(document.getElementById('status').textContent),{timeout:15000});
 const st=await p.innerText('#status');
 ok(/We also removed emoji and exclamation marks\./.test(st),'it says what it tidied',st);
 ok(!/!|🚀/.test((await p.$$eval('#slides .slide',s=>s.map(x=>x.innerText))).join(' ')),'exclamation marks and emoji are gone from the slides');
 ok(await p.locator('#bc[open]').count()===1,'the check opens by itself when something needs a look');
 const sumA=await p.innerText('#bcSum'); ok(/3 to fix/.test(sumA) && /2 to check/.test(sumA),'it counts what is left',sumA);
 ok(await p.locator('#bcBody .pill.check').count()===2,'two numbers it cannot vouch for are marked Check');
 ok((await p.locator('#bcBody .bc-msg').allInnerTexts()).some(m=>/isn't in your description/.test(m)),'and it says why');
 await p.locator('#bcBody [data-bc=keep]',{hasText:'Looks right'}).first().click(); await p.waitForTimeout(150);
 ok(/1 to check/.test(await p.innerText('#bcSum')),'"Looks right" clears one number',await p.innerText('#bcSum'));
 // Fix with AI uses the check's own reasons as the instructions
 await p.unroute('https://api.anthropic.com/**'); bodies.length=0; await p.route('https://api.anthropic.com/**',answer(fixedSlide));
 await p.locator('#bcBody .bc-slide[data-slide="1"] [data-bc=fixai]').click();
 await p.waitForFunction(()=>/is rewritten/.test(document.getElementById('status').textContent),{timeout:15000});
 const sent=JSON.stringify(bodies[0].messages);
 ok(/Fix these things on this slide/.test(sent) && /names the topic/.test(sent) && /business-speak/.test(sent),'Fix with AI sends the reasons from the check',sent.slice(0,300));
 ok(/What the restaurant told us/.test(sent) && /Plan for the lunch rush/.test(sent),'together with what the restaurant originally asked for');
 ok((await p.locator('.slide-wrap').nth(1).locator('h2').innerText())==='Every Guest gets a warm greeting','the slide is replaced');
 ok(!/Fix these things/.test(await p.evaluate(()=>JSON.parse(localStorage.getItem('deck.current')).request)),'the fix request does not count as the restaurant\'s own words');
 const sumB=await p.innerText('#bcSum'); ok(!/to check/.test(sumB) && /1 to fix/.test(sumB),'the number questions went away with the rewrite',sumB);
 // the export heads-up names the slide, and goes away once the bracket is filled in
 await p.click('#pptxBtn'); const m2=await p.innerText('#exportMsg'); ok(/1 bracket to fill in, on slide 2\./.test(m2),'the heads-up names the slide',m2);
 ok((await p.innerText('#exportGo'))==='Download anyway' && (await p.innerText('#exportBack'))==='Show me where','with plain button labels'); await p.click('#exportBack'); await p.waitForTimeout(200);
 const li2=p.locator('.slide-wrap').nth(1).locator('li').nth(2); await li2.click(); await p.keyboard.press('Control+A'); await p.keyboard.type('Wait times drop at peak'); await p.waitForTimeout(900);
 const [dlG]=await Promise.all([p.waitForEvent('download'),p.click('#pptxBtn')]);
 ok(await p.locator('#exportDlg[open]').count()===0 && /\.pptx$/.test(dlG.suggestedFilename()),'no heads-up once the brackets are filled in');
 ok(p.errs.length===0,'no errors in the AI check run',JSON.stringify(p.errs));
 // a failed fix is explained in the main status line
 await p.unroute('https://api.anthropic.com/**'); await p.route('https://api.anthropic.com/**',r=>r.abort());
 await p.locator('#bcBody [data-bc=fixai]').first().click();
 await p.waitForFunction(()=>/Couldn't reach Claude/.test(document.getElementById('status').textContent),{timeout:30000}).then(()=>ok(true,'a failed fix is explained'),()=>ok(false,'a failed fix is explained'));
 ok(await p.locator('#status.err').count()===1,'and shown as an error'); await ctx.close();

 /* ---------- H. a browser that won't remember anything (private window, preview pane, locked-down computer) ---------- */
 console.log('H. A browser that blocks storage');
 ({ctx,p}=await mk());
 await ctx.addInitScript(()=>{ Object.defineProperty(window,'localStorage',{get(){ throw new DOMException('The operation is insecure.','SecurityError'); }}); });
 await p.goto(URL,{waitUntil:'networkidle'}); await p.waitForTimeout(700);
 ok(await p.locator('header h1').isVisible(),'the page still opens');
 await p.click('#genBtn'); await p.waitForTimeout(600);
 ok(await p.locator('.slide-wrap').count()===8,'and still builds a deck');
 ok(/won't remember your work, so use Save file/.test(await p.innerText('#status')),'it says up front that nothing will be remembered, instead of promising autosave',await p.innerText('#status'));
 await p.locator('.slide-wrap').nth(2).locator('h2').click(); await p.keyboard.type(' more'); await p.waitForTimeout(1200);
 ok(await p.locator('#noSave').isVisible() && /won't remember your work/.test(await p.innerText('#noSave')),'a notice above the slides says nothing is being remembered, and to use Save file');
 ok(await p.locator('#status.err').count()===0,'without a red error after every edit');
 await p.click('#undoBtn'); await p.waitForTimeout(200); ok(/Undone/.test(await p.innerText('#status')),'Undo still works');
 await p.locator('.slide-wrap').nth(2).locator('h2').click(); await p.keyboard.type(' again'); await p.waitForTimeout(1200);
 ok(/Undone/.test(await p.innerText('#status')),'and editing does not keep overwriting the status');
 const [dlS]=await Promise.all([p.waitForEvent('download'),p.click('#saveBtn')]); ok(/\.deck\.json$/.test(dlS.suggestedFilename()),'Save file still works, which is the way to keep a copy');
 await p.click('#newBtn'); ok(await p.locator('#noSave').isHidden(),'the notice goes away when there is no deck');
 ok(p.errs.length===0,'no page errors without storage',JSON.stringify(p.errs)); await ctx.close();

 await b.close();
 console.log(`\nRESULT: ${pass} passed, ${fail} failed`); if(fails.length) console.log('FAILED:',fails);
})().catch(e=>{console.error('TEST CRASH',e);process.exit(1);});
