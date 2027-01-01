import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { onRequest } from '../functions/api/events.js';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';

test('ranking separates missing paths without losing events or processed unknown paths', async () => {
  let queries;
  const db = { prepare(sql) { return { bind(...args) { return {sql,args}; } }; }, async batch(items) { queries=items; return [{results:[]},{results:[{}]},{results:[]},{results:[]},{results:[]},{results:[{count:240}]},{results:[{total:321,started_at:1796428800}]}]; } };
  const response = await onRequest({request:new Request('https://example.test/api/events'),env:{DB:db}});
  assert.equal(response.status,200);
  assert.equal((await response.json()).unavailablePathCount,240);
  const result=spawnSync('python3',['-c',`
import sqlite3,json,sys
q=json.load(sys.stdin);c=sqlite3.connect(':memory:');c.row_factory=sqlite3.Row
c.execute('CREATE TABLE events(created_at INTEGER,target TEXT,path_hint TEXT)')
now=q[3]['args'][0]+1
rows=[(now,'/[unclassified]',None)]*240+[(now,'/.env','/.env')]*4+[(now,'/[unclassified]','/backup/config.old.php')]*3+[(now,'/[unclassified]','/[redacted]')]*2+[(now,'/.git/config','')]+[(now-86401,'/[unclassified]',None)]
c.executemany('INSERT INTO events VALUES (?,?,?)',rows)
r=[dict(x) for x in c.execute(q[3]['sql'],q[3]['args'])]
assert r==[{'target':'/.env','count':4},{'target':'/backup/config.old.php','count':3},{'target':'/.git/config','count':1}],r
assert c.execute(q[5]['sql'],q[5]['args']).fetchone()[0]==242
assert c.execute('SELECT COUNT(*) FROM events WHERE created_at>=?',(q[3]['args'][0],)).fetchone()[0]==250
`],{input:JSON.stringify(queries),encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
});

test('browser explains missing-path count in EN/RU without ranking a placeholder',async()=>{
  const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
  const bundle=await readFile(new URL('../public/app.bundle.js',import.meta.url),'utf8');
  const {document,window}=parseHTML(html);
  new Function('document','NodeFilter','localStorage','fetch','setInterval',bundle)(document,{SHOW_TEXT:4},{getItem(){return null;},setItem(){}},async()=>Response.json({events:[{created_at:1,category:'unknown',target:'/[unclassified]',country:'XX',method:'GET'},{created_at:1,category:'unknown',target:'/[unclassified]',path_hint:'/some-new-panel',country:'XX',method:'GET'}],stats:{total:243},hours:[],targets:[{target:'/backup/config.old.php',count:3}],unavailablePathCount:240,updatedAt:Math.floor(Date.now()/1000)}),()=>0);
  await new Promise(r=>setTimeout(r,0));
  assert.match(document.querySelector('#events').textContent,/Path not recorded/);
  assert.match(document.querySelector('#events').textContent,/some-new-panel/);
  assert.match(document.querySelector('#targets').textContent,/backup\/config.old.php/);
  assert.doesNotMatch(document.querySelector('#targets').textContent,/unclassified/);
  assert.match(document.querySelector('#targets-note').textContent,/240 requests have no available path/);
  document.querySelector('[data-language=ru]').dispatchEvent(new window.Event('click'));
  assert.match(document.querySelector('#events').textContent,/Путь не сохранён/);
  assert.match(document.querySelector('#targets-note').textContent,/240 запросов без доступного пути/);
});

test('recognizable backup/configuration filenames are classified with processed paths',async()=>{
  const {classify,describeStoredEvent}=await import('../lib/classification.js');
  for(const path of ['/backup/config.php.bak','/old/wp-config.php.old','/archives/database.sql.gz','/backup/dump.sql','/nested/appsettings.Production.json','/site/settings.php']) {
    const match=classify(path);
    assert.ok(match,path);
    assert.equal(match.target,path);
    assert.ok(['backup','config'].includes(describeStoredEvent({...match,path_hint:match.target}).event_type));
  }
  for(const path of ['/some-new-panel','/downloads/photos.zip','/api/data.json','/configuration-guide','/uploads/random.php']) assert.equal(classify(path),null,path);
  assert.equal(classify('/reset-password/SECRET/config.php.bak').target,'/reset-password/SECRET/config.php.bak');
});

test('new unknown requests persist their actual processed path independently of category',async()=>{
  const {onRequest:middleware}=await import('../functions/_middleware.js');
  let queries;
  const db={prepare(sql){return{bind(...args){return{sql,args};}};},async batch(items){queries=items;}};
  await middleware({request:new Request('https://example.test/path-check-example?token=PRIVATE'),env:{DB:db},next:async()=>new Response('Not found',{status:404})});
  const insert=queries.find(x=>x.sql.startsWith('INSERT INTO events'));
  assert.equal(insert.args[1],'unknown');
  assert.equal(insert.args[2],'/[unclassified]');
  assert.equal(insert.args[7],'/path-check-example');
  assert.ok(!JSON.stringify(queries).includes('PRIVATE'));
});
