import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,copyFileSync,mkdirSync,chmodSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';
const src=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const board=id=>({schemaVersion:1,boardId:id,projectId:'synthetic',revision:0,status:'PAUSADO',globalLockRequired:true,maxParallel:2,tasks:{A:{id:'A',dependsOn:[],authorized:false,status:'PLANEJADA',version:'1'}},appliedEvents:[]});
test('pre-commit guards actual staged index; pre-push rejects crafted commit tree after hook bypass',t=>{
 const root=mkdtempSync(join(tmpdir(),'kg-scope-preflight-'));
 t.after(()=>{if(dirname(resolve(root))===resolve(tmpdir())&&resolve(root).split(/[\\/]/).at(-1).startsWith('kg-scope-preflight-'))rmSync(root,{recursive:true,force:true})});
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const run=(...args)=>spawnSync('git',args,{cwd:root,encoding:'utf8'});
 git('init','-b','main');git('config','user.name','Synthetic');git('config','user.email','synthetic@example.invalid');git('config','core.autocrlf','false');
 for(const path of ['engine/queue.mjs','engine/scope.mjs','engine/check-scope.mjs','.githooks/pre-commit','.githooks/pre-push']){
   const target=join(root,path);mkdirSync(dirname(target),{recursive:true});copyFileSync(join(src,path),target);if(path.startsWith('.githooks/'))chmodSync(target,0o755);
 }
 const set=s=>{const d=join(root,'boards',s.boardId);mkdirSync(d,{recursive:true});writeFileSync(join(d,'manifesto.json'),JSON.stringify({boardId:s.boardId,projectId:s.projectId}));writeFileSync(join(d,'estado.json'),JSON.stringify(s))};
 set({...board('KG-TR-ENC-SES9-001'),status:'ATIVO'});
 git('add','.');git('commit','-m','synthetic adoption base');const initial=git('rev-parse','HEAD');
 git('config','core.hooksPath','.githooks');
 const paused=board('KG-SYN-PREFLIGHT');set(paused);git('add','boards');
 let error=run('commit','-m','unguarded new board');
 assert.notEqual(error.status,0,error.stdout+error.stderr);assert.match(error.stdout+error.stderr,/new board must require approved scope/);assert.equal(git('rev-parse','HEAD'),initial);
 paused.scopeGuardRequired=true;set(paused);git('add','boards');git('commit','-m','safe paused provisioning');const safe=git('rev-parse','HEAD');
 set({...paused,status:'ATIVO'});git('add','boards');set(paused); // safe WORKTREE but invalid INDEX
 error=run('commit','-m','invalid staged activation');
 assert.notEqual(error.status,0,error.stdout+error.stderr);assert.match(error.stdout+error.stderr,/scope absent outside paused provisioning/);assert.equal(git('rev-parse','HEAD'),safe);
 // Simulated bypass ONLY in disposable fixture. No push or real remote.
 git('-c','core.hooksPath=.git/disabled-fixture-hooks','commit','-m','adversarial forged tree');
 const bad=git('rev-parse','HEAD'),stdin=join(root,'prepush.txt');
 writeFileSync(stdin,'refs/heads/main '+bad+' refs/heads/main '+safe+'\n');
 error=run('hook','run','--to-stdin='+stdin,'pre-push','--','synthetic-only','no-remote');
 assert.notEqual(error.status,0,error.stdout+error.stderr);assert.match(error.stdout+error.stderr,/scope absent outside paused provisioning/);
});
