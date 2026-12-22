import {firebaseConfig} from './firebase-config.js';
export async function connect(role,demo=false){
 if(demo)return demoBackend(role);
 const [f,a,d]=await Promise.all([
  import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js'),
  import('https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js'),
  import('https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js')
 ]);
 const app=f.initializeApp(firebaseConfig,'core-quiz-advanced-'+role),auth=a.getAuth(app),db=d.getDatabase(app),r=path=>d.ref(db,path);
 let offset=0;d.onValue(r('.info/serverTimeOffset'),s=>{offset=Number(s.val())||0;});await auth.authStateReady();
 return {
  get:async path=>(await d.get(r(path))).val(),
  set:(path,val)=>d.set(r(path),val),update:(path,val)=>d.update(r(path),val),
  remove:path=>d.remove(r(path)),watch:(path,cb,fail)=>d.onValue(r(path),s=>cb(s.val()),fail),
  stamp:()=>d.serverTimestamp(),now:()=>Date.now()+offset,isDemo:false,
  user:()=>auth.currentUser,login:async(e,p)=>(await a.signInWithEmailAndPassword(auth,e,p)).user,
  student:async()=>auth.currentUser?.isAnonymous?auth.currentUser:(await a.signInAnonymously(auth)).user,
  logout:()=>a.signOut(auth)
 };
}
// Local demonstration only: never connects to Firebase. Not an authentication or security simulation.
function demoBackend(role){
 const key='core-quiz-local-demo-v1',authKey='core-quiz-demo-user-'+role;
 let user=JSON.parse(sessionStorage.getItem(authKey)||'null'),watchers=new Set();
 const read=()=>JSON.parse(localStorage.getItem(key)||'{}'),parts=p=>p.split('/').filter(Boolean);
 function pick(o,path){for(const k of parts(path)){if(o==null)return null;o=o[k];}return o??null;}
 function assign(o,path,v){const p=parts(path);let at=o;for(const k of p.slice(0,-1))at=at[k]??={};if(v===null)delete at[p.at(-1)];else at[p.at(-1)]=v;}
 const val=v=>JSON.parse(JSON.stringify(v),(k,x)=>x&&typeof x==='object'&&x['.sv']==='timestamp'?Date.now():x);
 function notify(){const o=read();watchers.forEach(w=>w.cb(pick(o,w.path)));}
 function save(o){localStorage.setItem(key,JSON.stringify(o));notify();}
 addEventListener('storage',e=>{if(e.key===key)notify();});
 function sign(u){user=u;sessionStorage.setItem(authKey,JSON.stringify(u));return u;}
 return {isDemo:true,get:async p=>pick(read(),p),set:async(p,v)=>{const o=read();assign(o,p,val(v));save(o);},
 update:async(p,values)=>{const o=read();for(const [k,v] of Object.entries(values))assign(o,p+'/'+k,val(v));save(o);},
 remove:async p=>{const o=read();assign(o,p,null);save(o);},watch:(path,cb)=>{const w={path,cb};watchers.add(w);cb(pick(read(),path));return()=>watchers.delete(w);},
 stamp:()=>({'.sv':'timestamp'}),now:()=>Date.now(),user:()=>user,
 login:async()=>sign({uid:'demo-teacher',isAnonymous:false}),
 student:async()=>user||sign({uid:crypto.randomUUID(),isAnonymous:true}),
 logout:async()=>{user=null;sessionStorage.removeItem(authKey);}
 };
}
