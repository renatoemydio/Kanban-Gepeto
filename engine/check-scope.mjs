import {readFileSync,readdirSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {validate} from './queue.mjs';
import {scopeStatus,scopeDigest,historicalScopeBoards,activeScopeMigrationBoards} from './scope.mjs';
export function checkScopeBoard(s,{previous=null,projectId=null}={}){
  validate(s);
  if(projectId&&s.scopeGuard&&s.scopeGuard.baseline.projectId!==projectId)throw Error('scope project does not match manifest '+s.boardId);
  const known=historicalScopeBoards.includes(s.boardId)||activeScopeMigrationBoards.includes(s.boardId);
  const closed=['CONCLUIDO','ARQUIVADO'].includes(s.status);
  if(!known&&s.scopeGuardRequired!==true)throw Error('new board must require approved scope '+s.boardId);
  if(s.scopeGuardRequired===true&&!s.scopeGuard&&s.status!=='PAUSADO')throw Error('scope absent outside paused provisioning '+s.boardId);
  if(closed&&!scopeStatus(s).readyToClose){
    if(!historicalScopeBoards.includes(s.boardId)||s.scopeGuardRequired||previous&&(!['CONCLUIDO','ARQUIVADO'].includes(previous.status)||previous.revision!==s.revision&&s.status!=='ARQUIVADO'))throw Error('new closure lacks approved scope '+s.boardId);
  }
  if(previous&&previous.boardId!==s.boardId)throw Error('board identity changed '+s.boardId);
  if(previous?.scopeGuard&&s.scopeGuard&&scopeDigest(s.scopeGuard.history.slice(0,previous.scopeGuard.history.length))!==scopeDigest(previous.scopeGuard.history))throw Error('scope history rewritten '+s.boardId);
  if(previous?.scopeGuardRequired&&(!s.scopeGuardRequired||previous.scopeGuard&&!s.scopeGuard))throw Error('scope guard removed '+s.boardId);
  if(previous?.scopeGuard&&s.scopeGuard&&previous.scopeGuard.digest!==s.scopeGuard.digest){
    const old=previous.scopeGuard;
    const chain=s.scopeGuard.history.slice(old.history.length);
    if(!chain.length||chain[0].previous.digest!==old.digest||scopeDigest(chain[0].previous.baseline)!==old.digest||Object.keys(old.baseline.requirements).some(id=>!Object.hasOwn(s.scopeGuard.baseline.requirements,id)))throw Error('scope baseline history lost '+s.boardId);
    // Reducer binds each amendment; compare persisted audit chain as defense in depth.
    const revisions=[...chain.map(h=>h.previous),s.scopeGuard];
    for(let i=0;i<chain.length;i++){
      const a=revisions[i],b=revisions[i+1],h=chain[i];
      if(scopeDigest(a.baseline)!==a.digest||scopeDigest(b.baseline)!==b.digest||b.baseline.projectId!==a.baseline.projectId||b.baseline.boardId!==a.baseline.boardId||b.baseline.deliveryVersion!==a.baseline.deliveryVersion||h.authorization?.previousDigest!==a.digest||h.authorization?.baselineDigest!==b.digest||h.authorization?.scope!=='APPROVED_SCOPE'||!h.authorization?.receiptId)throw Error('invalid scope amendment chain '+s.boardId);
      for(const [id,r] of Object.entries(a.baseline.requirements)){const n=b.baseline.requirements[id],c=h.changeApprovals?.[id];if(!n)throw Error('requirement removed '+id);if(scopeDigest(r)!==scopeDigest(n)&&(!c||c.previousRequirementDigest!==scopeDigest(r)||c.newRequirementDigest!==scopeDigest(n)||c.previousVersion!==r.version||c.newVersion!==n.version||c.newBaselineDigest!==b.digest||c.scope!=='SCOPE_REQUIREMENT_CHANGE'||!c.receiptId))throw Error('requirement amendment proof absent '+id)}
    }
  }
  return scopeStatus(s);
}
function* files(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())yield* files(p);else if(e.name==='estado.json')yield p}}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
  const args=process.argv.slice(2),base=args[args.indexOf('--base')+1];const useBase=args.includes('--base');
  if(useBase){if(!base)throw Error('--base requires a commit');execFileSync('git',['cat-file','-e',base+'^{commit}'],{stdio:'ignore'});}
  let count=0;const ids=new Set(),oldById=new Map(),oldByPath=new Map();
  if(useBase){
    const oldPaths=execFileSync('git',['ls-tree','-r','--name-only',base,'boards'],{encoding:'utf8',maxBuffer:64*1024*1024}).split(/\r?\n/).filter(p=>p.endsWith('/estado.json'));
    for(const path of oldPaths){
      const previous=JSON.parse(execFileSync('git',['show',base+':'+path],{encoding:'utf8',maxBuffer:64*1024*1024}));
      if(oldById.has(previous.boardId))throw Error('duplicate prior board '+previous.boardId);
      oldById.set(previous.boardId,previous);oldByPath.set(path,previous);
    }
  }
  for(const p of files('boards')){
    const s=JSON.parse(readFileSync(p,'utf8')),path=relative('.',p).replaceAll('\\','/');
    if(ids.has(s.boardId))throw Error('duplicate board id '+s.boardId);ids.add(s.boardId);
    if(oldByPath.has(path)&&oldByPath.get(path).boardId!==s.boardId)throw Error('board replaced at '+path);
    const previous=oldById.get(s.boardId)||null;
    const manifest=JSON.parse(readFileSync(join(p,'../manifesto.json'),'utf8'));
    if(manifest.boardId!==s.boardId)throw Error('manifest identity mismatch '+path);
    const status=checkScopeBoard(s,{previous,projectId:manifest.projectId||null});
    if(status.mode==='UNVERIFIED_LEGACY')console.log(s.boardId+' LEGACY/NON-HOMOLOGATED-BY-SCOPE (historical state preserved)');
    count++;
  }
  for(const previous of oldById.values())if(previous.scopeGuardRequired&&!ids.has(previous.boardId))throw Error('guarded board removed '+previous.boardId);
  console.log('scope checker: '+count+' boards');
}
