// Pure queue reducer. The coordinator must persist each mutation with the
// current GitHub blob SHA before taking an external action.
const fail = m => { throw new Error(m); };
const clone = s => JSON.parse(JSON.stringify(s));
const terminal = new Set(['CONCLUIDA','CANCELADA']);
const running = new Set(['RESERVADA','EM_EXECUCAO','VERIFICACAO']);
export function validate(state) {
  if (!state.boardId || !Number.isSafeInteger(state.revision) || state.revision < 0) fail('invalid board');
  const tasks = state.tasks, ids = Object.keys(tasks);
  const seen = new Set(), stack = new Set();
  function visit(id) {
    if (!tasks[id]) fail('missing dependency '+id);
    if (stack.has(id)) fail('cycle '+id);
    if (seen.has(id)) return;
    stack.add(id);
    for (const d of tasks[id].dependsOn) visit(d);
    stack.delete(id); seen.add(id);
  }
  for (const id of ids) {
    if (tasks[id].id !== id) fail('id mismatch');
    visit(id);
  }
  return true;
}
const sameTime = (x, now) => !x || Date.parse(x) <= Date.parse(now);
const resourceCollision = (s, task) => Object.values(s.tasks).some(other =>
  other.id !== task.id && running.has(other.status) &&
  (other.lockKeys || []).some(key => (task.lockKeys || []).includes(key)));
export function ready(state, now) {
  validate(state);
  if (state.status !== 'ATIVO') return [];
  const slots = state.maxParallel - Object.values(state.tasks).filter(x=>running.has(x.status)).length;
  if (slots <= 0) return [];
  return Object.values(state.tasks).filter(t => ['PLANEJADA','AGENDADA','PRONTA'].includes(t.status)
    && t.authorized && sameTime(t.notBefore, now)
    && (!t.trigger || t.triggerSatisfied)
    && t.dependsOn.every(id=>state.tasks[id].status === 'CONCLUIDA')
    && !resourceCollision(state,t)).sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id)).slice(0,slots).map(t=>t.id);
}
export function transition(state, event) {
  validate(state);
  if (event.expectedRevision !== state.revision) fail('stale revision');
  if (!event.now || Number.isNaN(Date.parse(event.now))) fail('invalid event time');
  if (!event.idempotencyKey) fail('missing event key');
  if ((state.appliedEvents || []).includes(event.idempotencyKey)) return clone(state);
  const s=clone(state), t=event.taskId ? s.tasks[event.taskId]:null;
  if(event.taskId && !t) fail('unknown task');
  switch(event.type) {
    case 'ACTIVATE':
      if (s.status==='CONCLUIDO') fail('closed board'); s.status='ATIVO'; break;
    case 'PAUSE': s.status='PAUSADO'; break;
    case 'RESERVE':
      if (!ready(s,event.now).includes(t.id) || !event.runId) fail('not eligible');
      if (Object.values(s.tasks).some(x=>x.runId===event.runId)) fail('duplicate run');
      t.status='RESERVADA'; t.runId=event.runId; t.reservedAt=event.now; t.attempts=(t.attempts||0)+1; break;
    case 'ATTACH_CHAT':
      if(t.status!=='RESERVADA'||t.runId!==event.runId||!/^CHAT-[A-Za-z0-9-]+$/.test(event.chatRef||'')) fail('bad dispatch');
      t.chatRef=event.chatRef; t.status='EM_EXECUCAO'; break;
    case 'RESULT':
      if(t.status!=='EM_EXECUCAO'||t.runId!==event.runId||!event.evidence?.commit||!event.evidence?.path||!event.evidence?.blob) fail('missing remote evidence');
      t.evidence=event.evidence; t.status='VERIFICACAO'; break;
    case 'VERIFY':
      if(t.status!=='VERIFICACAO'||!event.verification||event.verified!==true) fail('verification required');
      t.verification=event.verification;
      t.status=t.requiresAcceptance?'AGUARDANDO_ACEITE':'CONCLUIDA'; break;
    case 'ACCEPT':
      if(t.status!=='AGUARDANDO_ACEITE'||!event.approval?.receiptId||event.approval.version!==t.version||event.approval.blob!==t.evidence.blob) fail('acceptance mismatch');
      t.approval=event.approval; t.status='CONCLUIDA'; break;
    case 'BLOCK':
      if(terminal.has(t.status)||!event.reason) fail('invalid block');
      t.blockedFrom=t.status; t.status='BLOQUEADA'; t.blockReason=event.reason; break;
    case 'RECONCILE':
      if(t.status!=='BLOQUEADA'||!event.proof||!['RESERVADA','EM_EXECUCAO','VERIFICACAO'].includes(t.blockedFrom)) fail('reconciliation required');
      // Reuse, never re-dispatch blindly. Proof is checked externally.
      t.status=t.blockedFrom;t.reconciliation=event.proof;delete t.blockReason;delete t.blockedFrom;break;
    default: fail('unknown event');
  }
  s.revision++; s.updatedAt=event.now; s.appliedEvents=[...(s.appliedEvents||[]),event.idempotencyKey];
  if(Object.values(s.tasks).every(t=>terminal.has(t.status)))s.status='CONCLUIDO';
  validate(s);return s;
}
