const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup(){const M={esc:String,button:()=>'',routePermission:{},actions:{},views:{billing:()=>''},can:()=>true,name:s=>s.name,cls:()=>({name:'CE1'}),money:String,date:String,db:{settings:{school:'Mère Thérèsa'},years:[{active:true,name:'2026/2027'}],students:[{id:1,name:'Awa',matricule:'MAT-1',classId:2},{id:2,name:'Ali',matricule:'MAT-2',classId:3}],billing:{charges:[{id:1,student_id:1,month:'2026-11',kind:'tuition',amount:15000,waiver:1000},{id:2,student_id:1,month:'2026-11',kind:'studies',amount:3000,waiver:0},{id:3,student_id:1,month:'2026-11',kind:'canteen',amount:12000,waiver:0},{id:4,student_id:1,month:'2026-12',kind:'tuition',amount:15000,waiver:0},{id:5,student_id:1,month:'2026-11',kind:'registration',amount:59000,waiver:0},{id:6,student_id:2,month:'2026-11',kind:'tuition',amount:13000,waiver:0}],receipts:[{charge_id:1,amount:4000},{charge_id:1,amount:5000},{charge_id:6,amount:13000}]}}};vm.runInNewContext(fs.readFileSync('public/template/monthly-invoices.js','utf8'),{MT:M,document:{addEventListener(){}}});return M;}
test('one monthly invoice groups actual subscribed services and subtracts discounts and receipts',()=>{const M=setup(),rows=M.monthlyInvoiceData('2026-11');assert.equal(rows.length,1);assert.equal(rows[0].lines.length,3);assert.equal(rows[0].total,29000);assert.equal(rows[0].paid,9000);assert.equal(rows[0].balance,20000);assert.equal(rows[0].lines.some(l=>l.kind==='transport'),false);});
test('filters include paid invoices only when requested and enforce finance permission',()=>{const M=setup();assert.equal(M.monthlyInvoiceData('2026-11','','','all').length,2);assert.equal(M.monthlyInvoiceData('2026-11','3').length,0);assert.equal(M.monthlyInvoiceData('2026-11','','1','all')[0].student.matricule,'MAT-1');assert.equal(M.monthlyInvoiceData('2026-11','','1','all').length,1);M.can=()=>false;assert.equal(M.monthlyInvoiceData('2026-11').length,0);});
test('pending tariffs flagged and sheets contain at most two invoices including odd batches',()=>{const M=setup();M.db.billing.charges[0].tariff_pending=true;const r=M.monthlyInvoiceData('2026-11')[0];assert.equal(r.pending,true);const html=M.monthlyInvoiceSheets([r,r,r],'2026-11');assert.equal((html.match(/class="invoice-paper"/g)||[]).length,2);assert.equal((html.match(/class="monthly-invoice"/g)||[]).length,3);assert.match(html,/Tarif à compléter/);});

test('each invoice includes the school contact footer',()=>{const M=setup(),html=M.monthlyInvoiceHTML(M.monthlyInvoiceData('2026-11')[0],'2026-11');for(const text of ['SHS N° 60 Golf Nord, Guédiawaye, Sénégal','+221 77 707 37 67','77 148 65 02','gardebambinos@gmail.com'])assert.ok(html.includes(text));});

test('December includes earlier unpaid balances without rolling forward paid or future fees',()=>{
 const M=setup();
 const december=M.monthlyInvoiceData('2026-12');
 assert.equal(december.length,1);
 assert.equal(december[0].lines.length,1);
 assert.equal(december[0].arrears,20000);
 assert.equal(december[0].balance,35000);
 assert.match(M.monthlyInvoiceHTML(december[0],'2026-12'),/Arriérés des mois précédents<\/td><td>20000/);
 const january=M.monthlyInvoiceData('2027-01');
 assert.equal(january[0].lines.length,0);
 assert.equal(january[0].arrears,35000);
});
test('open supplies roll forward separately until paid, never twice or before their month',()=>{
 const M=setup(),{charges,receipts}=M.db.billing;
 for(const id of [10,11])charges.push({id,student_id:1,month:'2026-12',kind:'supplies',amount:4000,waiver:500});
 receipts.push({charge_id:10,amount:1500});
 const invoice=month=>M.monthlyInvoiceData(month,'','1')[0];
 assert.equal(invoice('2026-11').balance,20000);
 const dec=invoice('2026-12');
 assert.equal(dec.balance,40500);
 assert.equal(dec.lines.find(l=>l.kind==='supplies').balance,5500);
 const jan=invoice('2027-01');
 assert.equal(jan.arrears,35000);
 assert.equal(jan.balance,40500);
 assert.match(M.monthlyInvoiceHTML(jan,'2027-01'),/Fournitures/);
 receipts.push({charge_id:10,amount:2000},{charge_id:11,amount:3500});
 assert.equal(invoice('2027-01').balance,35000);
 assert.doesNotMatch(M.monthlyInvoiceHTML(invoice('2026-12'),'2026-12'),/Fournitures/);
});
