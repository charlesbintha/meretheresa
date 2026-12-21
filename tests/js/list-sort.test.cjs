const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');
const MT={actions:{},paginate(){},table(){}};vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../../public/template/table-sort.js'),'utf8'),{MT,Intl});
test('French amounts, dates and matricules sort by their values',()=>{const c=MT.compareListValues;for(const [a,b] of [['9 000 FCFA','20 000 FCFA'],['-100 F','50 F'],['9,5','10'],['30 déc. 2026','02 janv. 2027'],['01/02/2026','31/12/2026'],['2026-10-01','2027-01-01'],['MAT-9','MAT-100']]){assert.ok(c(a,b,1)<0,a);assert.ok(c(a,b,-1)>0,a);}assert.equal(c('École','ecole',1),0);});
test('missing values remain last in both directions',()=>{for(const d of [1,-1])for(const missing of ['','—','Date à compléter#12','Invalid Date'])assert.ok(MT.compareListValues(missing,'20 000 F',d)>0);});
test('large lists sort before pagination and render only visible records',()=>{
 const M={view:{route:'monthly',page:1},actions:{},esc:String,render(){},paginate:()=>({footer:''}),table:(_,rows)=>rows};
 const document={querySelectorAll:()=>[],createElement:()=>({content:{textContent:'Solde',querySelectorAll:()=>[]}})};
 M.table=(_,rows)=>rows.join(',');
 vm.runInNewContext(fs.readFileSync('public/template/table-sort.js','utf8'),{MT:M,document});
 const pg=M.paginate([5,7,1,3],2);
 let count=0;
 const show=()=>M.pageTable(['Solde'],pg,x=>x,x=>{count++;return x});
 assert.equal(show(),'5,7');
 M.actions['list-sort']({dataset:{key:'monthly|Solde',column:'0'}});
 assert.equal(show(),'1,3');
 assert.equal(count,4);
});
