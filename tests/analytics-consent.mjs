import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const source=readFileSync(new URL('../js/analytics-consent.js',import.meta.url),'utf8');
const ID='G-2TDGR1R3VF',KEY='rc-analytics-consent-v1',now=Date.now();
const saved=(value,at=now)=>JSON.stringify({version:1,value,at});
function run({url='https://raisedcurious.com/',stored=null,broken=false}={}){
 const u=new URL(url),scripts=[],cookies=[],store=new Map([[KEY,stored]]),events={};let reloads=0,mounts=0;
 const el=()=>({events:{},hidden:true,addEventListener(k,f){this.events[k]=f;},focus(){this.focused=true;}});
 const panel=el(),deny=Object.assign(el(),{dataset:{choice:'denied'}}),allow=Object.assign(el(),{dataset:{choice:'granted'}}),open=el();
 const shadow={set innerHTML(v){this.html=v;},querySelector(s){return s==='.choices'?panel:s==='.open'?open:deny;},querySelectorAll(){return [deny,allow];}};
 const document={readyState:'complete',head:{appendChild:s=>scripts.push(s)},body:{appendChild(){mounts++;}},createElement(){return {attachShadow:()=>shadow};},get cookie(){return '_ga=old; _ga_2TDGR1R3VF=old; preferences=keep';},set cookie(v){cookies.push(v);}};
 const window={addEventListener:(k,f)=>events[k]=f};const location={hostname:u.hostname,pathname:u.pathname,protocol:u.protocol,origin:u.origin,reload(){reloads++;}};
 const context=vm.createContext({window,document,location,localStorage:{getItem(k){if(broken)throw Error('denied');return store.get(k);},setItem(k,v){if(broken)throw Error('denied');store.set(k,v);}},Date,JSON,Object});
 const exec=()=>vm.runInContext(source,context);exec();
 return {window,document,scripts,cookies,panel,allow,deny,open,store,events,exec,reloads:()=>reloads,mounts:()=>mounts,click:b=>b.events.click(),queue:()=>Array.from(window.dataLayer||[],x=>Array.from(x))};
}
test('default and declined visits never download or queue Google requests',()=>{
 const s=run();assert(s.panel.hidden===false);assert.equal(s.scripts.length,0);assert.equal(s.queue().length,0);assert(s.window['ga-disable-'+ID]);s.click(s.deny);assert(s.panel.hidden);assert.equal(s.scripts.length,0);assert.equal(JSON.parse(s.store.get(KEY)).value,'denied');assert(s.cookies.every(c=>c.startsWith('_ga')));assert.equal(s.reloads(),0);
 const returning=run({stored:saved('denied')});assert(returning.panel.hidden);assert.equal(returning.scripts.length,0);
});
test('explicit adult opt-in loads once, sends one sanitized page view, disables ads and limits cookies',()=>{
 const s=run({url:'https://raisedcurious.com/experiments/?email=private@example.com#secret'});s.click(s.allow);s.click(s.allow);
 assert.equal(s.scripts.length,1);assert.equal(s.scripts[0].src,'https://www.googletagmanager.com/gtag/js?id='+ID);assert.equal(s.scripts[0].referrerPolicy,'no-referrer');assert.equal(s.window['ga-disable-'+ID],false);
 const q=s.queue(),config=q.find(x=>x[0]==='config')[2],views=q.filter(x=>x[0]==='event');assert.equal(views.length,1);assert.equal(views[0][1],'page_view');assert.equal(config.page_location,'https://raisedcurious.com/experiments/');assert.equal(config.page_referrer,'');assert.equal(config.send_page_view,false);assert.equal(config.cookie_domain,'none');assert.equal(config.cookie_expires,15552000);assert.equal(config.cookie_update,false);assert.equal(config.allow_google_signals,false);assert.equal(config.allow_ad_personalization_signals,false);assert(!JSON.stringify(q).includes('private@'));assert(!JSON.stringify(q).includes('secret'));
 for(const command of q.filter(x=>x[0]==='consent'))assert.equal(command[2].ad_personalization,'denied');
 s.exec();assert.equal(s.mounts(),1);assert.equal(s.scripts.length,1);
});
test('withdrawing consent disables collection, clears only analytics cookies and reloads',()=>{
 const s=run({stored:saved('granted')});assert.equal(s.scripts.length,1);s.window.rcAnalyticsChoices();assert.equal(s.panel.hidden,false);s.click(s.deny);assert.equal(s.reloads(),1);assert(s.window['ga-disable-'+ID]);assert(s.cookies.length>=10);assert(!s.cookies.some(c=>c.startsWith('preferences')));assert.equal(JSON.parse(s.store.get(KEY)).value,'denied');
});
test('expired, future, malformed and unavailable storage default to no Google',()=>{
 for(const stored of [saved('granted',now-181*86400000),saved('granted',now+86400000),'bad','{}','null',JSON.stringify({version:2,value:'granted',at:now})]){const s=run({stored});assert.equal(s.scripts.length,0);assert.equal(s.panel.hidden,false);}
 const s=run({broken:true});assert.equal(s.scripts.length,0);assert.doesNotThrow(()=>s.click(s.deny));
});
test('game, room, private, unknown routes, subdomains and preview hosts cannot send Google events',()=>{
 for(const url of ['https://raisedcurious.com/games/','https://raisedcurious.com/games/quiz.html','https://raisedcurious.com/unknown/','https://campfire.raisedcurious.com/private/','https://play.raisedcurious.com/','https://roots.raisedcurious.com/','https://faces.raisedcurious.com/','https://preview.pages.dev/','http://localhost:8781/']){const s=run({url,stored:saved('granted')});assert.equal(s.scripts.length,0,url);assert(s.window['ga-disable-'+ID]);}
});
test('returning adult consent covers every allowed template including index.html and Campfire',()=>{
 for(const path of ['/','/about/','/experiments/','/outside/','/printables/','/weekend/','/privacy/','/about/index.html']){const s=run({url:'https://raisedcurious.com'+path,stored:saved('granted')});assert.equal(s.scripts.length,1,path);}
 const s=run({url:'https://campfire.raisedcurious.com/?card=private#age18',stored:saved('granted')});assert.equal(s.scripts.length,1);const fields=s.queue().find(x=>x[0]==='config')[2];assert.equal(fields.page_title,'Campfire — family conversation cards');assert.equal(fields.page_location,'https://campfire.raisedcurious.com/');assert(!JSON.stringify(s.queue()).includes('age18'));
});
test('a consent change in another tab stops this tab and reloads',()=>{
 const s=run({stored:saved('granted')});s.events.storage({key:KEY});assert(s.window['ga-disable-'+ID]);assert.equal(s.reloads(),1);
});
