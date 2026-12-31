import {readFileSync,readdirSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {validate} from './queue.mjs';
import {scopeStatus,assertScopeAncestry,historicalScopeBoards,activeScopeMigrationBoards} from './scope.mjs';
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
  assertScopeAncestry(previous,s);
  return scopeStatus(s);
}
function* files(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())yield* files(p);else if(e.name==='estado.json')yield relative('.',p).replaceAll('\\','/');}}
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:64*1024*1024});
const pathsFor=tree=>git('ls-tree','-r','--name-only','-z',tree,'boards').split('\0').filter(p=>p.endsWith('/estado.json'));
const readGit=(tree,p)=>JSON.parse(git('show',tree+':'+p));
export function checkRepository({base=null,index=false,tree=null}={}){
  if(index&&tree)throw Error('choose index or tree, not both');
  if(base)git('cat-file','-e',base+'^{commit}');
  if(tree)git('cat-file','-e',tree+'^{commit}');
  let count=0;const ids=new Set(),oldById=new Map(),oldByPath=new Map();
  if(base)for(const path of pathsFor(base)){
    const previous=readGit(base,path);
    if(oldById.has(previous.boardId))throw Error('duplicate prior board '+previous.boardId);
    oldById.set(previous.boardId,previous);oldByPath.set(path,previous);
  }
  const paths=index?git('ls-files','--cached','-z','--','boards').split('\0').filter(p=>p.endsWith('/estado.json')):tree?pathsFor(tree):[...files('boards')];
  const read=p=>index?readGit('',p):tree?readGit(tree,p):JSON.parse(readFileSync(p,'utf8'));
  for(const path of paths){
    const s=read(path);
    if(ids.has(s.boardId))throw Error('duplicate board id '+s.boardId);ids.add(s.boardId);
    if(oldByPath.has(path)&&oldByPath.get(path).boardId!==s.boardId)throw Error('board replaced at '+path);
    const previous=oldById.get(s.boardId)||null;
    const manifest=read(path.replace(/estado\.json$/,'manifesto.json'));
    if(manifest.boardId!==s.boardId)throw Error('manifest identity mismatch '+path);
    const status=checkScopeBoard(s,{previous,projectId:manifest.projectId||null});
    if(status.mode==='UNVERIFIED_LEGACY')console.log(s.boardId+' LEGACY/NON-HOMOLOGATED-BY-SCOPE (historical state preserved)');
    count++;
  }
  for(const previous of oldById.values())if(previous.scopeGuardRequired&&!ids.has(previous.boardId))throw Error('guarded board removed '+previous.boardId);
  console.log('scope checker: '+count+' boards');
  return count;
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
  const args=process.argv.slice(2),option=k=>{if(!args.includes(k))return null;const v=args[args.indexOf(k)+1];if(!v||v.startsWith('--'))throw Error(k+' requires a commit');return v};
  checkRepository({base:option('--base'),index:args.includes('--index'),tree:option('--tree')});
}
