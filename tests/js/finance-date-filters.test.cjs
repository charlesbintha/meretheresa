const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('finance exports combine inclusive dates with the visible search and status filters',()=>{
 const handlers=[],exports=[];
 const students=[{id:1,matricule:'MAT-1',name:'Awa Test'},{id:2,matricule:'MAT-2',name:'Ali Test'}];
 const M={
  server:true,view:{route:'payments',query:'Awa',filter:'Wave',page:3},
  db:{students,payments:[
   {id:1,studentId:1,date:'2026-12-01',amount:5000,method:'Wave',reference:'R1'},
   {id:2,studentId:1,date:'2026-12-31',amount:4000,method:'Wave',reference:'R2'},
   {id:3,studentId:1,date:'2026-11-30',amount:3000,method:'Wave',reference:'R3'},
   {id:4,studentId:1,date:'2026-12-02',amount:2000,method:'Espèces',reference:'R4'},
   {id:5,studentId:2,date:'2026-12-02',amount:1000,method:'Wave',reference:'R5'},
   {id:6,studentId:1,date:'',amount:1000,method:'Wave',reference:'R6'},
  ],tuitions:[
   {studentId:1,dueDate:'2026-11-01',total:15000,paid:0,balance:15000},
   {studentId:1,dueDate:'2026-12-01',total:15000,paid:5000,balance:10000},
   {studentId:2,dueDate:'2026-12-01',total:15000,paid:15000,balance:0},
  ]},student:id=>students.find(s=>s.id===id),name:s=>s.name,exportTable:(...args)=>exports.push(args)
 };
 const context=vm.createContext({MT:M,window:{addEventListener(){}},document:{
  addEventListener(event,fn){if(event==='change')handlers.push(fn);},querySelectorAll(){return [];}
 }});
 for(const file of ['views','app'])vm.runInContext(fs.readFileSync('public/template/'+file+'.js','utf8'),context);
 M.render=()=>{};
 const date=(key,value)=>handlers.forEach(handler=>handler({target:{dataset:{financeDate:key},value}}));
 date('start','2026-12-01');date('end','2026-12-31');
 M.exportCurrent();
 assert.equal(exports[0][2].map(row=>row[0]).join(','),'R2,R1');
 assert.equal(M.view.page,1);

 Object.assign(M.view,{route:'billing',query:'Test',filter:'À régler'});
 date('start','2026-12-01');date('end','2026-12-31');
 M.exportCurrent();
 assert.equal(JSON.stringify(exports[1][2]),JSON.stringify([['MAT-1','Awa Test',15000,5000,10000]]));
});
