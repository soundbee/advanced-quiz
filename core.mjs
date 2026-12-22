export const qid=i=>'q'+String(i+1).padStart(2,'0');
export const labels=['①','②','③','④'];
export const timeText=ms=>{
 const s=Math.max(0,Math.floor(ms/1000));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
};
export function validateQuiz(o){
 if(!o||!Array.isArray(o.questions)||o.questions.length<1||o.questions.length>50)throw Error('문항은 1~50개여야 합니다.');
 const title=String(o.title||'심화반 핵심 퀴즈').trim().slice(0,100);
 return {title,questions:o.questions.map((q,i)=>{
  if(!String(q.question||'').trim()||!Array.isArray(q.options)||q.options.length!==4||q.options.some(v=>!String(v??'').trim())||!Number.isInteger(q.answer)||q.answer<0||q.answer>3)throw Error((i+1)+'번 문항의 질문, 보기 또는 정답을 확인하세요.');
  return {question:String(q.question).trim(),box:String(q.box||''),options:q.options.map(String),answer:q.answer,explanation:String(q.explanation||'')};
 })};
}
export function buildRoom(quiz,minutes,stamp){
 const questions={},answerKeys={};
 quiz.questions.forEach((q,i)=>{
  const k=qid(i); questions[k]={question:q.question,box:q.box,options:q.options,prev:i?qid(i-1):'',order:i};
  answerKeys[k]={answer:q.answer,explanation:q.explanation};
 });
 return {public:{title:quiz.title,phase:'lobby',questionCount:quiz.questions.length,durationMs:minutes*60000,createdAt:stamp},questions,answerKeys};
}
export function nextIndex(answers={},count){for(let i=0;i<count;i++)if(!answers[qid(i)])return i;return count;}
export function standings(room){
 const p=room.public||{},n=p.questionCount||0, start=Number(p.startAt)||0;
 const end=Math.min(start+(p.durationMs||0),Number(p.closedAt)||start+(p.durationMs||0));
 const rows=Object.entries(room.participants||{}).map(([uid,person])=>{
  const a=room.responses?.[uid]||{};let correct=0,submitted=0,last=start;
  for(let i=0;i<n;i++){const k=qid(i),r=a[k];if(!r)continue;submitted++;if(r.choice===room.answerKeys?.[k]?.answer)correct++;last=Math.max(last,Number(r.submittedAt)||start);}
  return {uid,name:person.name,correct,submitted,elapsedMs:Math.max(0,submitted===n?last-start:end-start),joinedAt:person.joinedAt||0,completed:submitted===n};
 }).filter(r=>r.submitted>0);
 rows.sort((a,b)=>b.correct-a.correct||a.elapsedMs-b.elapsedMs||a.joinedAt-b.joinedAt|| (a.uid<b.uid?-1:a.uid>b.uid?1:0));
 return rows.map((r,i)=>({...r,rank:i+1}));
}
export function resultData(room){
 const rows=standings(room),n=room.public.questionCount;
 const review=Array.from({length:n},(_,i)=>{
  const k=qid(i),q=room.questions[k],a=room.answerKeys[k];let answered=0,correct=0;
  for(const r of Object.values(room.responses||{})){if(r[k]){answered++;if(r[k].choice===a.answer)correct++;}}
  return {key:k,question:q.question,box:q.box||'',options:q.options,answer:a.answer,explanation:a.explanation,answered,correct};
 });
 const personalResults={};
 for(const r of rows)personalResults[r.uid]={rank:r.rank,correct:r.correct,submitted:r.submitted,elapsedMs:r.elapsedMs};
 return {results:{winner:rows[0]?{name:rows[0].name,correct:rows[0].correct,elapsedMs:rows[0].elapsedMs}:null,review,participantCount:rows.length},personalResults,rows};
}
