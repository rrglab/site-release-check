import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {verify,validate} from '../sitecheck.mjs';

let server, origin, requests=[];
const expected='<html>release 2</html>';
const hash=createHash('sha256').update(expected).digest('hex');
before(async()=>{
  server=createServer((req,res)=>{
    requests.push(req.url);
    if(req.url==='/redirect'){res.writeHead(302,{Location:'/'});res.end();return;}
    if(req.url==='/missing'){res.writeHead(404);res.end();return;}
    if(req.url==='/slow'){setTimeout(()=>res.end('slow'),500);return;}
    if(req.url==='/large'){res.end(Buffer.alloc(8*1024*1024+1));return;}
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.end(req.url==='/old'?'<html>release 1</html>':expected);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
});
after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
const spec=(route,extra={})=>({origin,routes:[route],...extra});
test('actual HTTP readback with digest and content type',async()=>{
  const r=await verify(spec({path:'/',contains:['release 2'],absent:['release 1'],sha256:hash,contentType:'text/html'}));
  assert.equal(r.passed,true);assert.equal(r.routes[0].sha256,hash);
  assert.equal(r.contract_sha256.length,64);
});
test('stale release with HTTP 200 rejected',async()=>{
  const r=await verify(spec({path:'/old',contains:['release 2'],absent:['release 1'],sha256:hash}));
  assert.equal(r.passed,false);
  assert.deepEqual(r.routes[0].failures,['DIGEST_MISMATCH','MISSING_CONTENT_0','FORBIDDEN_CONTENT_0']);
});
test('redirect is not success and not followed',async()=>{
  const n=requests.length;
  const r=await verify(spec({path:'/redirect',contains:['release 2']}));
  assert.equal(r.passed,false);assert.equal(r.routes[0].status,302);
  assert.deepEqual(requests.slice(n),['/redirect']);
});
test('missing route cannot pass',async()=>assert.equal((await verify(spec({path:'/missing',contains:['x']}))).passed,false));
test('content type mismatch rejected',async()=>assert.equal((await verify(spec({path:'/',sha256:hash,contentType:'application/json'}))).passed,false));
test('timeout fails closed',async()=>{
  const r=await verify(spec({path:'/slow',contains:['slow']},{timeoutMs:100}));
  assert.equal(r.passed,false);assert.ok(r.routes[0].failures.includes('TIMEOUT'));
});
test('body limit fails closed',async()=>{
  const r=await verify(spec({path:'/large',contains:['x']}));
  assert.equal(r.passed,false);assert.ok(r.routes[0].failures.includes('BODY_LIMIT'));
});
test('cross-origin routes, duplicate paths and empty checks rejected',()=>{
  for(const route of [{path:'//example.invalid',contains:['x']},{path:'/\\example.invalid',contains:['x']},{path:'/'},{path:'/',absent:['old release']}])
    assert.throws(()=>validate(spec(route)));
  assert.throws(()=>validate({origin,routes:[{path:'/',contains:['x']},{path:'/a/..',contains:['x']}]}));
});
test('all routes must pass and raw content is not included',async()=>{
  const r=await verify({origin,routes:[{path:'/',contains:['release 2']},{path:'/old',contains:['release 2']}]});
  assert.equal(r.checked,2);assert.equal(r.passed,false);
  assert.equal(r.routes[0].passed,true);assert.equal(r.routes[1].passed,false);
  assert.ok(!JSON.stringify(r).includes(expected));
});
