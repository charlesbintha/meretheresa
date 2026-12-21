const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('supplies route, form, permission and outstanding list share billing data',()=>{
 const pupil={id:1,matricule:'MAT-1',name:'Test'};
 const charge={id:3,student_id:1,kind:'supplies',description:'Cahiers',due_date:'2026-12-10',month:'2026-12',amount:3500,waiver:0};
 let manage=false;
 const M={db:{students:[pupil],billing:{enabled:true,charges:[charge],receipts:[{charge_id:3,amount:1500}]},
   years:[{id:1,start:'2026-10-01',end:'2027-06-30'}],activeYear:1},
  routePermission:{},actions:{},views:{},can:key=>key==='finance.view'||manage,
  student:()=>pupil,name:s=>s.name,person:s=>s.name,esc:String,date:String,money:String,
  heading:(title,sub,buttons)=>title+sub+buttons,button:(title,action)=>title+action,
  field:(label,name)=>name,selectField:(label,name,options)=>name+options,formFooter:()=>'',modal:(title,body)=>M.form=body,
  pageTable:(headers,pg,keys,render)=>pg.allRows.map(render).join(""),paginate:allRows=>({allRows,footer:''}),table:(headers,rows)=>rows.join(''),empty:title=>title};
 vm.runInNewContext(fs.readFileSync('public/template/billing.js','utf8'),{MT:M,document:{addEventListener(){}}});
 assert.match(M.views.monthly(),/Fournituresnavigate/);
 assert.match(M.views.monthly(),/Cahiers/);
 assert.doesNotMatch(M.views.supplies(),/billing-pay|billing-supplies-form/);
 manage=true;
 assert.doesNotMatch(M.views.monthly(),/Voir les fournitures|Ajouter une fourniture/);
 assert.match(M.views.supplies(),/Ajouter une fourniture/);
 assert.match(M.views.supplies(),/2000 FCFA.*Cahiers.*billing-pay/s);
 M.actions['billing-supplies-form']();
 assert.match(M.form,/studentId.*MAT-1.*amount.*date.*description/s);
 M.db.billing.receipts=[{charge_id:3,amount:3500}];
 assert.match(M.views.supplies(),/Aucune fourniture/);
 assert.doesNotMatch(M.views.monthly(),/supply-review/);
 M.db.billing.receipts=[];
 assert.match(M.views.monthly(),/Demander la suppressionsupply-review/);
 M.db.billing.supplyDeletions=[{id:2,charge_id:3,reason:'Doublon',requester:'Agent'}];
 assert.match(M.views.monthly(),/Suppression en attente/);
 assert.doesNotMatch(M.views.supplies(),/billing-pay/);
 M.db.billing.canApproveDeletion=true;
 assert.match(M.views['receipt-deletions'](),/Cahiers.*Doublon.*Examiner/s);
 M.db.billing.supplyDeletions=[];
 assert.match(M.views.supplies(),/Supprimersupply-review/);
 M.actions['supply-review']({dataset:{id:'3'}});
 assert.match(M.form,/supply-delete-form/);
 assert.doesNotMatch(M.form,/reason/);
});
