import {connect} from './backend.mjs';
import {qid,labels,timeText,validateQuiz,buildRoom,nextIndex,standings,resultData} from './core.mjs';
const $=id=>document.getElementById(id), role=document.body.dataset.role, demo=new URL(location.href).searchParams.get('demo')==='1';
const namespace='advancedQuizSessions';
const base=code=>namespace+'/'+code;
const show=(id,yes=true)=>{const el=$(id);if(el)el.hidden=!yes;};
const text=(id,s)=>{if($(id))$(id).textContent=String(s??'');};
const elem=(tag,content,cls)=>{let e=document.createElement(tag);if(content!==undefined)e.textContent=String(content);if(cls)e.className=cls;return e;};
const clear=id=>$(id).replaceChildren();
let api;
function error(e){text('error',pretty(e));show('error');}
function pretty(e){
 const s=String(e?.code||'')+' '+String(e?.message||e||'');
 if(/permission.denied|PERMISSION_DENIED/i.test(s))return '접근 또는 제출 권한이 없습니다. 수업 상태, 접속 계정, Firebase 추가 규칙을 확인해 주세요.';
 if(/invalid.credential|wrong.password|user.not.found/i.test(s))return '이메일 또는 비밀번호를 확인하세요.';
 if(/network|offline/i.test(s))return '네트워크 연결을 확인하고 다시 시도해 주세요.';
 if(/operation.not.allowed/i.test(s))return 'Firebase에서 해당 로그인 방식을 활성화해 주세요.';
 return String(e?.message||e||'오류가 발생했습니다.');
}
const noError=()=>show('error',false);
function url(page,code){const u=new URL(page,location.href);if(code)u.searchParams.set('code',code);if(demo)u.searchParams.set('demo','1');return u.href;}
const queryCode=()=>new URL(location.href).searchParams.get('code')||'';
function qr(id,u){clear(id);if(demo){$(id).append(elem('span','로컬 데모'));return;}const img=elem('img');img.alt='교육생 참여 QR';img.referrerPolicy='no-referrer';img.src='https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=10&data='+encodeURIComponent(u);img.onerror=()=>$(id).replaceChildren(elem('span','QR 미표시 · 링크 사용'));$(id).append(img);}
function link(id,href,label){$(id).href=href;if(label!==undefined)text(id,label);}
const deadline=p=>Number(p?.startAt||0)+Number(p?.durationMs||0);
const left=p=>Math.max(0,deadline(p)-api.now());
function setClock(id,ms){text(id,timeText(ms));$(id)?.classList.toggle('urgent',ms<30000);}
function bar(id,ratio){if($(id))$(id).style.width=Math.max(0,Math.min(100,ratio*100))+'%';}
function activate(id){['join','lobby','quiz','done','result'].forEach(x=>show(x,x===id));}
function winnerView(id,winner,n){clear(id);const box=elem('div',undefined,'winner');if(winner){box.append(elem('div','🏆 최우수 교육생'),elem('strong',winner.name),elem('div',winner.correct+' / '+n+' 정답 · '+timeText(winner.elapsedMs)));}else box.append(elem('div','집계 가능한 응답자가 없습니다.'));$(id).append(box);}
function reviewList(id,rev,myAnswers=null){clear(id);for(const [i,q] of Object.entries(rev||{})){const block=elem('div',undefined,'review');block.append(elem('b',String(Number(i)+1).padStart(2,'0')+'. '+q.question));if(q.box)block.append(elem('p',q.box,'qbox'));const selected=myAnswers?.[q.key]?.choice;block.append(elem('div','정답: '+labels[q.answer]+' '+q.options[q.answer],'correct'));if(myAnswers!==null){block.append(elem('div',selected===undefined?'내 답안: 미응답':'내 답안: '+labels[selected]+' '+q.options[selected],selected===q.answer?'correct':'wrong'));}if(q.explanation)block.append(elem('div',q.explanation,'small muted'));$(id).append(block);}}
function busy(btn,fn){return async e=>{e?.preventDefault?.();if(btn.disabled)return;btn.disabled=true;noError();try{await fn(e);}catch(err){error(err);}finally{btn.disabled=false;}};}
function csv(v){let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
function download(data,name){const a=elem('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+data.map(r=>r.map(csv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);}
function updateDemoLinks(){if(!demo)return;const banner=elem('div','로컬 데모 모드 · 같은 브라우저에서만 동작하며 실제 Firebase에 연결하지 않습니다.','demo-banner');document.body.prepend(banner);document.querySelectorAll('[data-role-link]').forEach(a=>a.href=url(a.getAttribute('href')));}
updateDemoLinks();
try{api=await connect(role,demo);if(role==='student')await student();else if(role==='teacher')await teacher();else await display();}catch(e){error(e);}

async function student(){
 let code='',uid='',pub=null,record=null,answers={},unwatch=[],timer,current=-1,choice=-1,question=null,loading=false,pending=false,resultShown=false,loadEpoch=0,resultsLoading=false;
 // Fixed QR / generic URL always begins a new entry. Only a URL with an
 // explicit class code can resume that class automatically after refresh.
 const initial=queryCode();if(/^\d{6}$/.test(initial))$('code').value=initial;
 const storage='core-quiz-student-resume-'+(demo?'demo':'live');
 let saved=null;try{saved=JSON.parse(localStorage.getItem(storage)||'null');}catch{}
 if(saved?.name)$('name').value=saved.name;
 for(const id of ['done','result']){
  const btn=elem('button','새 수업 참여','btn wide');btn.type='button';
  btn.addEventListener('click',()=>{
   // Keep only the student's name, not the previous room code. No Firebase
   // records are deleted and the anonymous UID remains available.
   const name=record?.name||$('name').value.trim()||saved?.name||'';
   localStorage.setItem(storage,JSON.stringify({name}));
   location.replace(url('index.html'));
  });
  if(id==='result')$('myScore').insertAdjacentElement('afterend',btn);else $(id).append(btn);
 }
 $('joinForm').addEventListener('submit',busy($('joinBtn'),()=>join($('code').value.trim(),$('name').value.trim())));
 async function join(c,name){
  if(!/^\d{6}$/.test(c)||!name)throw Error('수업코드 6자리와 이름/교육번호를 입력하세요.');
  const user=await api.student();uid=user.uid;const b=base(c);
  const p=await api.get(b+'/public');if(!p)throw Error('존재하지 않는 수업코드입니다.');
  let prior=await api.get(b+'/participants/'+uid);
  if(!prior){if(p.phase!=='lobby')throw Error('이미 시작된 수업에는 새로 입장할 수 없습니다.');prior={name,ready:false,joinedAt:api.stamp()};await api.set(b+'/participants/'+uid,prior);prior=await api.get(b+'/participants/'+uid);}
  const a=await api.get(b+'/responses/'+uid)||{};
  for(const u of unwatch)u();clearInterval(timer);code=c;pub=p;record=prior;answers=a;current=-1;choice=-1;question=null;resultShown=false;resultsLoading=false;loading=false;pending=false;loadEpoch++;
  localStorage.setItem(storage,JSON.stringify({code,name:prior.name}));history.replaceState(null,'',url('index.html',code));
  text('lobbyCode',code);text('lobbyName',prior.name);text('lobbyTitle',p.title);
  unwatch=[api.watch(b+'/public',v=>{pub=v;route();},error),api.watch(b+'/participants/'+uid,v=>{record=v;route();},error),api.watch(b+'/responses/'+uid,v=>{answers=v||{};if(!pending)route();},error)];
  timer=setInterval(route,250);route();
 }
 $('readyBtn').addEventListener('click',async()=>{if(!code||record?.ready)return;$('readyBtn').disabled=true;try{await api.update(base(code)+'/participants/'+uid,{ready:true});}catch(e){error(e);$('readyBtn').disabled=false;}});
 function route(){
  if(!pub||!code)return;
  if(!record){activate('join');error(Error('수업 참여가 취소되었습니다.'));return;}
  if(pub.phase==='lobby'){activate('lobby');text('readyState',record.ready?'준비완료! 교수자의 시작을 기다려 주세요.':'준비가 되면 버튼을 눌러주세요.');$('readyBtn').disabled=!!record.ready;text('readyBtn',record.ready?'✓ 준비완료':'준비완료');return;}
  if(pub.phase==='revealed'){activate('result');if(!resultShown&&!resultsLoading)loadResults();return;}
  if(pending&&pub.phase==='running'&&left(pub)>0){setClock('timer',left(pub));bar('timerbar',left(pub)/pub.durationMs);return;}
  const i=nextIndex(answers,pub.questionCount);
  if(pub.phase!=='running'||left(pub)<=0||i>=pub.questionCount){activate('done');text('doneTitle',i>=pub.questionCount?'모든 답안을 제출했습니다.':'응답이 종료됐습니다.');text('doneMessage',i+' / '+pub.questionCount+'문항 제출 · 결과 공개를 기다려 주세요.');return;}
  activate('quiz');setClock('timer',left(pub));bar('timerbar',left(pub)/pub.durationMs);text('qnum','문제 '+(i+1)+' / '+pub.questionCount);
  if(pending)return;
  if(i!==current){current=i;question=null;choice=-1;loading=false;loadEpoch++;clear('options');show('qbox',false);text('qtitle','문제를 불러오는 중…');$('nextBtn').disabled=true;text('nextBtn',i===pub.questionCount-1?'최종 답안 확정 및 제출':'답안 확정 및 다음 문제 →');}
  if(!question&&!loading)loadQuestion(i);
 }
 async function loadQuestion(i){
  const epoch=loadEpoch;loading=true;try{
   const q=await api.get(base(code)+'/questions/'+qid(i));if(epoch!==loadEpoch||i!==current)return;
   if(!q)throw Error('문항을 불러올 수 없습니다.');
   question=q;renderQuestion();
  }catch(e){if(epoch===loadEpoch){text('qtitle','문제를 불러오는 중…');if(!/permission/i.test(String(e?.code||e)))error(e);}}finally{if(epoch===loadEpoch)loading=false;}
 }
 function renderQuestion(){text('qtitle',question.question);text('qbox',question.box||'');show('qbox',!!question.box);clear('options');question.options.forEach((op,j)=>{const b=elem('button',undefined,'option');b.type='button';b.append(elem('span',labels[j],'bubble'),elem('span',op));b.addEventListener('click',()=>{if(pending)return;choice=j;for(const [k,n] of [...$('options').children].entries()){n.classList.toggle('selected',k===j);n.setAttribute('aria-pressed',String(k===j));}$('nextBtn').disabled=false;});b.setAttribute('aria-pressed','false');$('options').append(b);});}
 $('nextBtn').addEventListener('click',async()=>{
  if(choice<0||pending||!question||pub.phase!=='running'||left(pub)<=0)return;
  const index=current,k=qid(index),answer=choice;pending=true;$('nextBtn').disabled=true;[...$('options').children].forEach(b=>b.disabled=true);text('submitHint','서버에 답안을 저장하는 중…');noError();
  try{await api.set(base(code)+'/responses/'+uid+'/'+k,{choice:answer,submittedAt:api.stamp()});answers=await api.get(base(code)+'/responses/'+uid)||{};text('submitHint','답안을 확정하면 이전 문제로 돌아갈 수 없습니다.');}catch(e){
   // A previously accepted write can be recovered from the authoritative response record.
   try{answers=await api.get(base(code)+'/responses/'+uid)||answers;}catch{}
   if(!answers[k]){error(e);text('submitHint','저장되지 않았습니다. 네트워크와 남은 시간을 확인하세요.');}
  }finally{pending=false;if(!answers[k]&&current===index){$('nextBtn').disabled=false;[...$('options').children].forEach(b=>b.disabled=false);}route();}
 });
 async function loadResults(){resultsLoading=true;try{const b=base(code);const [r,my]=await Promise.all([api.get(b+'/results'),api.get(b+'/personalResults/'+uid)]);if(!r)return;
  clear('myScore');const score=$('myScore');score.append(elem('strong',(my?.correct||0)+' / '+pub.questionCount),elem('div',my?'나의 순위 '+my.rank+'위 · '+timeText(my.elapsedMs):'제출한 응답이 없습니다.'));winnerView('winner',r.winner,pub.questionCount);reviewList('review',r.review,answers);resultShown=true;
  // Keep the result currently visible, but change the address bar back to
  // the code-free entry URL so a subsequent reload starts a new class.
  history.replaceState(null,'',url('index.html'));
 }catch(e){error(e);}finally{resultsLoading=false;}}
 // Resume on reload of the same explicit room link, but never automatically
 // jump back into an old room when the fixed, code-free QR is scanned.
 if(initial&&saved?.code===initial&&saved?.name&&api.user()?.isAnonymous){try{await join(initial,saved.name);}catch(e){error(e);}}
}
async function teacher(){
 let quiz=null,code='',room=null,unwatch=null,timer=null,revealBusy=false;
 const storage='core-quiz-teacher-room-'+(demo?'demo':'live');
 if(demo){$('email').value='demo@example.com';$('password').value='demo';}
 async function loginState(u){show('login',!u);show('teacherApp',!!u);show('logout',!!u);if(u){const prev=localStorage.getItem(storage);if(prev){$('openCode').value=prev;try{await bind(prev);}catch{}}}}
 $('loginForm').addEventListener('submit',async e=>{e.preventDefault();noError();try{const u=await api.login($('email').value,$('password').value);$('password').value='';await loginState(u);}catch(err){error(err);}});
 $('logout').onclick=async()=>{if(unwatch)unwatch();clearInterval(timer);room=null;code='';await api.logout();show('room',false);show('rosterPanel',false);show('resultsPanel',false);await loginState(null);};
 $('file').onchange=async()=>{quiz=null;$('createBtn').disabled=true;noError();try{quiz=validateQuiz(JSON.parse(await $('file').files[0].text()));text('fileInfo',quiz.title+' · '+quiz.questions.length+'문항');$('createBtn').disabled=false;}catch(e){text('fileInfo','파일 확인 필요');error(e);}};
 $('createBtn').onclick=busy($('createBtn'),async()=>{if(!quiz)throw Error('문항 파일을 선택해 주세요.');let c='';for(let i=0;i<10;i++){c=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);if(!await api.get(base(c)+'/public'))break;c='';}if(!c)throw Error('수업코드를 생성할 수 없습니다. 다시 시도해 주세요.');await api.set(base(c),buildRoom(quiz,Number($('minutes').value),api.stamp()));await bind(c);});
 $('openBtn').onclick=busy($('openBtn'),()=>bind($('openCode').value.trim()));
 async function bind(c){
  if(!/^\d{6}$/.test(c))throw Error('수업코드 6자리를 입력하세요.');
  const data=await api.get(base(c));if(!data?.public)throw Error('수업을 찾을 수 없습니다.');
  if(unwatch)unwatch();clearInterval(timer);code=c;room=data;localStorage.setItem(storage,c);$('openCode').value=c;
  text('roomCode',c);const u=url('index.html',c);link('studentLink',u,'교육생 접속 주소');link('displayLink',url('display.html',c));qr('qr',u);
  show('room');show('rosterPanel');unwatch=api.watch(base(c),v=>{if(v?.public){room=v;render();}},error);timer=setInterval(tick,250);render();
 }
 $('copyLink').onclick=async()=>{try{await navigator.clipboard.writeText(url('index.html',code));const btn=$('copyLink');btn.textContent='복사 완료';setTimeout(()=>btn.textContent='링크 복사',1200);}catch{error(Error('링크를 길게 눌러 직접 복사해 주세요.'));}};
 $('startBtn').onclick=busy($('startBtn'),async()=>{const p=Object.values(room.participants||{});if(!p.length)throw Error('입장한 교육생이 없습니다.');if(p.some(x=>!x.ready)&&!confirm('준비하지 않은 교육생이 있습니다. 시작할까요?'))return;await api.update(base(code)+'/public',{phase:'running',startAt:api.stamp()});});
 async function close(){if(room.public.phase==='running')await api.update(base(code)+'/public',{phase:'finished',closedAt:api.stamp()});room=await api.get(base(code));render();}
 $('closeBtn').onclick=busy($('closeBtn'),async()=>{if(!confirm('응답을 종료할까요? 아직 제출하지 않은 문항은 미응답 처리됩니다.'))return;await close();});
 $('revealBtn').onclick=async()=>{if(revealBusy)return;revealBusy=true;$('revealBtn').disabled=true;noError();try{
  if(room.public.phase==='running')await close();
  if(room.public.phase!=='finished')return;
  if(!confirm('개인 성적, 정답·해설과 최우수 교육생 1명을 공개할까요?'))return;
  const latest=await api.get(base(code)),r=resultData(latest);
  await api.update(base(code),{results:r.results,personalResults:r.personalResults,'public/phase':'revealed','public/revealedAt':api.stamp()});
 }catch(e){error(e);}finally{revealBusy=false;$('revealBtn').disabled=false;}};
 $('exportBtn').onclick=()=>{if(!room)return;const rs=standings(room),rows=[['순위','이름/번호','정답','제출','소요시간(초)',...Array.from({length:room.public.questionCount},(_,i)=>'문항 '+(i+1))]];for(const r of rs){const a=room.responses?.[r.uid]||{};rows.push([r.rank,r.name,r.correct,r.submitted,(r.elapsedMs/1000).toFixed(3),...Array.from({length:room.public.questionCount},(_,i)=>a[qid(i)]?labels[a[qid(i)].choice]:'미응답')]);}download(rows,'core-quiz-'+code+'-results.csv');};
 function render(){
  if(!room?.public)return;const p=room.public,people=Object.entries(room.participants||{}),running=p.phase==='running',finished=p.phase==='finished'||p.phase==='revealed';
  text('roomTitle',p.title);text('phase',({lobby:'대기 중',running:'진행 중',finished:'응답 종료',revealed:'결과 공개'})[p.phase]);text('joinedCount',people.length);text('readyCount',people.filter(([,x])=>x.ready).length);text('finishCount',people.filter(([k])=>nextIndex(room.responses?.[k],p.questionCount)===p.questionCount).length);
  show('startBtn',p.phase==='lobby');show('closeBtn',running);show('exportBtn',finished);show('resultsPanel',finished);show('joinInfo',p.phase==='lobby');show('revealBtn',p.phase==='finished');
  text('phaseHint',p.phase==='lobby'?'준비 상태 확인 후 시작하세요.':running?'교육생마다 다른 문항을 풉니다. 전체 제한시간만 공유합니다.':p.phase==='finished'?'채점을 확인한 뒤 공개하세요.':'성적과 우수자 공개 완료');
  clear('roster');const rs=finished?standings(room):[];const rankMap=new Map(rs.map(x=>[x.uid,x]));
  people.sort((a,b)=>String(a[1].name).localeCompare(String(b[1].name),'ko'));for(const [k,u] of people){
   const count=nextIndex(room.responses?.[k],p.questionCount),tr=elem('tr');for(const x of [u.name,u.ready?'완료':'대기',count+' / '+p.questionCount])tr.append(elem('td',x));
   const td=elem('td'),progress=elem('div',undefined,'progress-mini'),fill=elem('div');fill.style.width=(100*count/p.questionCount)+'%';progress.append(fill);td.append(progress);tr.append(td,elem('td',count===p.questionCount?'제출 완료':finished?'종료':running?'진행 중':'대기'),elem('td',finished?(rankMap.get(k)?.correct??0)+' / '+p.questionCount:'—'));
   const m=elem('td');if(p.phase==='lobby'){const btn=elem('button','제외','btn');btn.onclick=async()=>{if(confirm(u.name+' 교육생을 대기실에서 제외할까요?'))try{await api.remove(base(code)+'/participants/'+k);}catch(e){error(e);}};m.append(btn);}else m.textContent='—';tr.append(m);$('roster').append(tr);
  }
  if(!people.length){const tr=elem('tr'),td=elem('td','아직 입장한 교육생이 없습니다.');td.colSpan=7;tr.append(td);$('roster').append(tr);}
  if(finished){const r=resultData(room);winnerView('teacherWinner',r.results.winner,p.questionCount);clear('ranking');for(const x of r.rows){const tr=elem('tr');for(const value of [x.rank,x.name,x.correct+' / '+p.questionCount,x.submitted,timeText(x.elapsedMs)])tr.append(elem('td',value));$('ranking').append(tr);}clear('stats');for(const [i,q] of r.results.review.entries()){const row=elem('div',undefined,'statrow'),bar=elem('div',undefined,'statbar'),fill=elem('div');const rate=q.answered?Math.round(100*q.correct/q.answered):0;fill.style.width=rate+'%';bar.append(fill);row.append(elem('b','Q'+(i+1)),bar,elem('span',q.correct+'/'+q.answered+' · '+rate+'%'));$('stats').append(row);}reviewList('teacherReview',r.results.review);}
  tick();
 }
 function tick(){if(!room?.public)return;const p=room.public,running=p.phase==='running';setClock('roomTimer',running?left(p):p.phase==='lobby'?p.durationMs:0);
  if(running){const people=Object.keys(room.participants||{}),all=people.length>0&&people.every(k=>nextIndex(room.responses?.[k],p.questionCount)===p.questionCount);if(left(p)<=0||all){show('closeBtn',false);show('revealBtn',true);text('phaseHint',all?'모든 교육생 제출 완료 · 결과 공개 가능':'전체 제한시간 종료 · 결과 공개 가능');}else{show('closeBtn',true);show('revealBtn',false);}}
 }
 await loginState(api.user());
}
async function display(){
 const c=queryCode();if(!/^\d{6}$/.test(c))throw Error('교수자 운영판의 강의실 화면 링크로 접속하세요.');
 await api.student();const u=url('index.html',c);text('displayCode',c);link('displayStudentLink',u,u);qr('displayQr',u);
 let p=null,loaded=false;function route(){if(!p)return;text('displayTitle',p.title);show('displayLobby',p.phase==='lobby');const running=p.phase==='running'&&left(p)>0;show('displayRunning',running);show('displayDone',!running&&(p.phase==='running'||p.phase==='finished'));show('displayResult',p.phase==='revealed');if(running){setClock('displayTimer',left(p));bar('displayTimerbar',left(p)/p.durationMs);}if(p.phase==='revealed'&&!loaded){loaded=true;api.get(base(c)+'/results/winner').then(w=>winnerView('displayWinner',w,p.questionCount)).catch(e=>{loaded=false;error(e);});}}
 api.watch(base(c)+'/public',v=>{if(!v){error(Error('수업을 찾을 수 없습니다.'));return;}p=v;route();},error);setInterval(route,250);
}
