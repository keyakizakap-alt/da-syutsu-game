const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--disable-gpu']});
 try{for(const width of [320,390,1280]){
  const page=await browser.newPage({viewport:{width,height:width===320?570:800},colorScheme:width===390?'dark':'light',reducedMotion:'reduce'});
  page.setDefaultTimeout(4000);
  await page.route('https://**',r=>r.abort());
  let calls=0;
  await page.route('**/api/**',r=>{calls++;return r.fulfill(calls===1?{status:502,json:{error:'model'}}:{json:{text:'座席を見てね。'}})});
  await page.addInitScript(()=>localStorage.setItem('lastTrain.aiHint','off'));
  await page.goto('http://127.0.0.1:4188');
  await page.click('[data-ref=start]');
  const open=()=>page.click('[data-chat]:visible');
  await open();
  const input=page.getByLabel('ユキへの質問'),submit=page.getByRole('button',{name:'送信',exact:true}),allow=page.getByRole('checkbox');
  await input.fill('切符はどこ？');await input.press('Enter');
  assert.equal(calls,0);assert.ok(await submit.isDisabled());
  await allow.check();assert.equal(calls,0);
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:'/tmp/permit'+width+'.jpg'});
  assert.ok(await page.locator('.yuki-chat').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await submit.click();await page.getByText(/ユキの返事が届きません/).waitFor();
  assert.equal(await input.inputValue(),'切符はどこ？');
  await input.press('Enter');await page.getByText('座席を見てね。',{exact:true}).waitFor();
  await page.keyboard.press('Escape');await open();
  assert.ok(!await allow.isChecked());await input.fill('次は？');assert.ok(await submit.isDisabled());
  assert.equal(await page.evaluate(()=>localStorage.getItem('lastTrain.aiHint')),'off');
  assert.equal(calls,2);console.log(width,'pass');await page.close();
 }}finally{await browser.close()}
})()
