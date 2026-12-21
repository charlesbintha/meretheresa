(()=>{
const M=MT,E=M.esc,B=M.button;
const labels={supplies:'Fournitures',registration:'Inscription',supplement:'Tenue / sport supplémentaire',tuition:'Scolarité',studies:'Études',canteen:'Cantine',transport:'Transport',canteen_adhesion:'Adhésion cantine',transport_adhesion:'Adhésion transport'};
const enabled=()=>!!M.db.billing?.enabled,charges=()=>M.db.billing?.charges||[],receipts=()=>M.db.billing?.receipts||[],members=()=>M.db.billing?.memberships||[];
let filter={student:'',kind:'',month:'',alert:''};
let indexedReceipts,receiptGroups=new Map(),receiptTotals=new Map();
function receiptIndex(){const rows=receipts();if(rows!==indexedReceipts){indexedReceipts=rows;receiptGroups=new Map();receiptTotals=new Map();for(const r of rows){const id=r.charge_id;if(!receiptGroups.has(id))receiptGroups.set(id,[]);receiptGroups.get(id).push(r);receiptTotals.set(id,(receiptTotals.get(id)||0)+Number(r.amount));}}}
const chargeReceipts=c=>{receiptIndex();return receiptGroups.get(c.id)||[];};
const paid=c=>{receiptIndex();return receiptTotals.get(c.id)||0;};
const balance=c=>Number(c.amount)-Number(c.waiver)-paid(c);
const today=()=>new Date().toLocaleDateString('sv-SE');
const issues=c=>{const rs=chargeReceipts(c),out=[];if(c.tariff_pending)out.push('Ancienne zone à confirmer');if(balance(c)>0)out.push(paid(c)>0?'Montant incomplet':c.due_date<=today()?'À régler':'À venir');if(rs.some(r=>!r.paid_at||!r.reference))out.push('Justificatif à compléter');if(c.waiver>0)out.push('Exonération enregistrée');return out;};
const option=(name,label,items,value)=>M.selectField(label,name,items.map(([id,text])=>`<option value="${E(id)}" ${String(value)===String(id)?'selected':''}>${E(text)}</option>`).join(''));
const studentOptions=()=>[['','Tous les élèves'],...M.db.students.map(s=>[s.id,`${s.matricule} · ${M.name(s)}`])];
const wrap=(kind,body,id='')=>`<form data-form="${kind}" data-id="${id}"><div class="form-grid">${body}</div>${M.formFooter()}</form>`;
const selected=()=>charges().filter(c=>(!filter.student||String(c.student_id)===filter.student)&&(!filter.kind||c.kind===filter.kind)&&(!filter.month||c.month===filter.month)&&(!filter.alert||(filter.alert==='partial'?balance(c)>0&&paid(c)>0:filter.alert==='documents'?chargeReceipts(c).some(r=>!r.paid_at||!r.reference):balance(c)>0&&c.due_date<=today())));
M.views.monthly=()=>{
 if(!enabled())return M.heading('Échéances & alertes')+M.empty('Année sans facturation mensuelle','Cette page sera disponible après l’import de l’année 2026–2027.');
 const rows=selected().sort((a,b)=>a.month.localeCompare(b.month)||a.student_id-b.student_id),pg=M.paginate(rows,15);
 return M.heading('Échéances & alertes','Les montants saisis sont conservés. Les remises se valident explicitement.',B('Fournitures','navigate','receipt','data-route="supplies"','')+B('Restes annuels','navigate','report-analytics','data-route="annual-balances"','')+deletionInboxButton())+`<form id="billing-filters" class="card report-filters"><div class="report-filter-grid">${option('student','Élève',studentOptions(),filter.student)}${option('kind','Objet',[['','Tous les objets'],...Object.entries(labels)],filter.kind)}${option('month','Mois',[['','Tous les mois'],...[...new Set(charges().map(c=>c.month))].sort().map(m=>[m,m])],filter.month)}${option('alert','Afficher',[['','Tout'],['partial','Montants incomplets'],['documents','Justificatifs incomplets'],['due','Échéances dues']],filter.alert)}</div><div class="report-filter-actions">${B('Voir les fournitures','filter-supplies','receipt','','')}${M.can('finance.manage')?B('Ajouter une fourniture','billing-supplies-form','plus','',''):''}${B('Réinitialiser','billing-reset','x','','')}<button type="submit" class="btn primary">Filtrer</button></div></form><div class="card table-card">${M.pageTable(['ÉLÈVE','OBJET / MOIS','TARIF','EXONÉRATION','VERSÉ','SOLDE','SUIVI'],pg,(c,i)=>[()=>M.name(M.student(c.student_id)),()=>labels[c.kind]+' '+c.month,()=>c.amount,()=>c.waiver,()=>paid(c),()=>balance(c),()=>issues(c).join(' ')][i](),c=>`<tr><td>${M.person(M.student(c.student_id))}</td><td>${E(labels[c.kind])}${supplyDetail(c)}<small class="billing-sub">${E(c.month)}</small></td><td>${c.tariff_pending?'À confirmer':M.money(c.amount)}</td><td>${M.money(c.waiver)}</td><td>${M.money(paid(c))}</td><td>${M.money(balance(c))}</td><td>${issues(c).map(i=>`<span class="pill ${i==='Justificatif à compléter'||i==='Montant incomplet'?'orange':'blue'}">${E(i)}</span>`).join(' ')}${B('Détails','billing-detail','receipt',`data-id="${c.id}"`,'small')}${supplyActions(c)}</td></tr>`)}</div>`;
};
M.actions['filter-supplies']=()=>{
 filter={student:M.$('#billing-filters').elements.student.value,kind:'supplies',month:'',alert:''};
 M.view.page=1;M.render();
};
M.actions['billing-reset']=()=>{filter={student:'',kind:'',month:'',alert:''};M.view.page=1;M.render();};
document.addEventListener('submit',e=>{if(e.target.id==='billing-filters'){e.preventDefault();filter=Object.fromEntries(new FormData(e.target));M.view.page=1;M.render();}});
const deletionRequests=()=>M.db.billing?.deletionRequests||[];
const canDecideDeletion=()=>!!M.db.billing?.canApproveDeletion;
const deletionInboxButton=()=>canDecideDeletion()?B(
 'Suppressions en attente ('+(deletionRequests().length+supplyRequests().length)+')','navigate','trash','data-route="receipt-deletions"',''
):'';
M.routePermission['receipt-deletions']='users.manage';

const supplyRequests=()=>M.db.billing?.supplyDeletions||[];
const pendingSupply=c=>c.kind==='supplies'&&supplyRequests().find(r=>r.charge_id===c.id);
function supplyActions(c){
 if(c.kind!=='supplies')return '';
 const request=pendingSupply(c);
 if(request)return '<span class="pill orange">Suppression en attente</span>'+
   (canDecideDeletion()?B('Examiner','supply-review','file-text',`data-id="${c.id}"`,'small'):'');
 if(!M.can('finance.manage')||chargeReceipts(c).length)return '';
 return B(canDecideDeletion()?'Supprimer':'Demander la suppression','supply-review','trash',`data-id="${c.id}"`,'small');
}
M.actions['supply-review']=el=>{
 const c=charges().find(row=>row.kind==='supplies'&&row.id===Number(el.dataset.id));
 if(!c||!M.can('finance.manage'))return;
 const admin=canDecideDeletion(),request=pendingSupply(c);
 const info=`<p>${E(M.name(M.student(c.student_id)))} · ${M.money(c.amount)} FCFA${supplyDetail(c)}</p>`;
 if(request){
  if(!admin)return;
  const attr=`data-id="${request.id}"`;
  M.modal('Suppression de la fourniture',info+`<p>Demande de ${E(request.requester)} · ${E(request.reason)}</p>
   <div class="form-footer">${B('Refuser','supply-decide','x',attr+' data-decision="reject"','')}${B('Confirmer la suppression','supply-decide','trash',attr+' data-decision="approve"')}</div>`);
  return;
 }
 M.modal(admin?'Supprimer la fourniture ?':'Demander la suppression',
  `<form id="supply-delete-form" data-id="${c.id}">${info}${admin?'<p>Cette échéance sera retirée des factures et des montants dus.</p>':
   M.field('Motif de la demande','reason','','text','required maxlength="500"')+'<p>La fourniture reste facturée jusqu’à la décision de l’administrateur.</p>'}
   ${M.formFooter(admin?'Confirmer la suppression':'Envoyer la demande')}</form>`);
};
document.addEventListener('submit',e=>{
 if(e.target.id!=='supply-delete-form')return;
 e.preventDefault();
 const form=e.target;
 return submitDeletion('supply-delete',Object.fromEntries(new FormData(form)),form.dataset.id,null,
  form.querySelector('[type="submit"]'),canDecideDeletion()?'Fourniture supprimée.':'Demande envoyée.');
});
M.actions['supply-decide']=el=>{
 if(!canDecideDeletion())return;
 const approve=el.dataset.decision==='approve';
 return submitDeletion(approve?'supply-delete-approve':'supply-delete-reject',{},el.dataset.id,null,el,
  approve?'Fourniture supprimée.':'Demande refusée.');
};

function receiptActions(receipt){
 const request=deletionRequests().find(item=>item.receipt_id===receipt.id);
 const idAttr=`data-id="${receipt.id}"`;
 const correction=M.can('finance.manage')?B('Corriger','billing-edit','pencil',idAttr+(request?' disabled':''),'small'):'';
 if(request){
  return `<div class="receipt-actions">${correction}<span class="pill orange">En attente</span>${canDecideDeletion()?B('Examiner','receipt-delete-review','file-text',`data-id="${request.id}"`,'small'):''}</div>`;
 }
 return M.can('finance.manage')?`<div class="receipt-actions">${correction}${B('Demander la suppression','receipt-delete-request','trash',idAttr,'small')}</div>`:'';
}

M.views['receipt-deletions']=()=>{
 if(!canDecideDeletion())return '';
 const rows=deletionRequests().map(request=>{
  const receipt=receipts().find(r=>r.id===request.receipt_id);
  const charge=charges().find(c=>c.id===receipt?.charge_id);
  if(!charge)return '';
  return `<tr><td>${E(M.name(M.student(charge.student_id)))}</td><td>${E(receipt.label)} · ${E(charge.month)}</td><td>${M.money(receipt.amount)} FCFA</td><td>${E(receipt.reference||'—')}</td><td>${E(request.requester)}<small class="billing-sub">${E(request.reason)}</small></td><td>${B('Examiner','receipt-delete-review','file-text',`data-id="${request.id}"`,'small')}</td></tr>`;
 });
 for(const request of supplyRequests()){
  const c=charges().find(row=>row.id===request.charge_id);
  if(c)rows.push(`<tr><td>${E(M.name(M.student(c.student_id)))}</td><td>Fournitures${supplyDetail(c)}</td><td>${M.money(c.amount)} FCFA</td><td>—</td><td>${E(request.requester)}<small class="billing-sub">${E(request.reason)}</small></td><td>${B('Examiner','supply-review','file-text',`data-id="${c.id}"`,'small')}</td></tr>`);
 }
 return M.heading('Suppressions en attente','Règlements et fournitures',B('Échéances & alertes','navigate','arrow-left','data-route="monthly"',''))+
  `<div class="card table-card">${M.table(['ÉLÈVE','OBJET','MONTANT','REÇU','DEMANDE',''],rows,'','Aucune demande en attente.')}</div>`;
};

M.actions['receipt-delete-request']=el=>{
 const receipt=receipts().find(r=>r.id===Number(el.dataset.id));
 if(!receipt||!M.can('finance.manage'))return;
 M.modal('Demander la suppression',`<form id="receipt-delete-form" data-id="${receipt.id}"><p>${E(receipt.label)} · ${M.money(receipt.amount)} FCFA · ${E(receipt.reference||'Référence non renseignée')}</p><p class="subtitle">Le paiement reste comptabilisé jusqu’à la confirmation d’un administrateur.</p>${M.field('Motif de la demande','reason','','text','required maxlength="500"')}${M.formFooter('Envoyer la demande')}</form>`);
};
M.actions['receipt-delete-review']=el=>{
 if(!canDecideDeletion())return;
 const request=deletionRequests().find(r=>r.id===Number(el.dataset.id));
 const receipt=receipts().find(r=>r.id===request?.receipt_id);
 if(!receipt)return;
 const attr=`data-id="${request.id}" data-charge="${receipt.charge_id}"`;
 const charge=charges().find(c=>c.id===receipt.charge_id);
 M.modal('Confirmer la suppression du paiement',`<p>${E(M.name(M.student(charge?.student_id)))} · ${E(receipt.label)} · ${M.money(receipt.amount)} FCFA · ${E(receipt.reference||'Référence non renseignée')}</p><p>Demande de ${E(request.requester)} : ${E(request.reason)}</p><p class="subtitle">La confirmation retire ce paiement et recalcule le solde de l’échéance.</p><div class="form-footer">${B('Refuser','receipt-delete-decide','x',attr+' data-decision="reject"','')}${B('Confirmer la suppression','receipt-delete-decide','trash',attr+' data-decision="approve"')}</div>`);
};

async function submitDeletion(action,payload,id,chargeId,button,message){
 button.disabled=true;
 try{
  await M.command(action,payload,id);
  M.close();
  if(!chargeId)M.$('#drawer').close();
  M.render();
  if(chargeId&&M.view.route!=='receipt-deletions')M.actions['billing-detail']({dataset:{id:chargeId}});
  M.notify(message);
 }catch(error){M.notify(error.message,true);}
 finally{button.disabled=false;}
}
document.addEventListener('submit',e=>{
 if(e.target.id!=='receipt-delete-form')return;
 e.preventDefault();
 const form=e.target,receipt=receipts().find(r=>r.id===Number(form.dataset.id));
 if(receipt)void submitDeletion('billing-delete-request',Object.fromEntries(new FormData(form)),receipt.id,receipt.charge_id,form.querySelector('[type="submit"]'),'Demande envoyée. Suppression en attente.');
});
M.actions['receipt-delete-decide']=el=>{
 if(!canDecideDeletion())return;
 const approve=el.dataset.decision==='approve';
 return submitDeletion(approve?'billing-delete-approve':'billing-delete-reject',{},el.dataset.id,el.dataset.charge,el,approve?'Paiement supprimé.':'Demande refusée.');
};

M.actions['billing-detail']=el=>{
 if(!M.can('finance.view'))return;const c=charges().find(c=>c.id===Number(el.dataset.id));if(!c)return;const rs=chargeReceipts(c);
 M.drawer(`${labels[c.kind]} · ${c.month}`,`<div class="notice">${E(M.name(M.student(c.student_id)))} · ${M.money(c.amount)} FCFA · Reste ${M.money(balance(c))} FCFA${supplyDetail(c)}${supplyActions(c)}${c.kind==='supplies'&&rs.length?'<small class="billing-sub">Pour supprimer cette fourniture, traitez d’abord les règlements associés.</small>':''}</div><p class="subtitle billing-note">${c.waiver?`Exonération : ${M.money(c.waiver)} FCFA — ${E(c.waiver_reason)}`:'Un montant incomplet n’est pas automatiquement considéré comme une exonération.'}</p>${M.table(['ÉLÉMENT','MONTANT','DATE','REÇU',''],rs.map(r=>`<tr><td>${E(r.label)}${r.raw_date?`<small class="billing-sub">Date source : ${E(r.raw_date)}</small>`:''}</td><td>${M.money(r.amount)}</td><td>${E(r.paid_at||'À compléter')}</td><td>${E(r.reference||'À compléter')}</td><td>${receiptActions(r)}</td></tr>`))}${M.can('finance.manage')&&!pendingSupply(c)?`<div class="form-footer">${B('Exonération','billing-waiver-form','pencil',`data-id="${c.id}"`,'')}${B('Ajouter un paiement','billing-pay','plus',`data-id="${c.id}"`)}</div>`:''}`);
};
function receiptForm(c,r={}){
 M.modal(r.id?'Corriger le paiement':'Enregistrer un paiement',wrap('billing-receipt',`${c.description?`<div class="notice full">${E(M.name(M.student(c.student_id)))}${supplyDetail(c)}</div>`:''}<input type="hidden" name="chargeId" value="${c.id}"><input type="hidden" name="requestKey" value="${crypto.randomUUID()}">${r.id?'':`<input type="hidden" name="expectedBalance" value="${balance(c)}">`}${M.selectField('Type de paiement','label',M.options([...new Set([labels[c.kind],...(c.kind==='registration'?['Frais généraux','Tenue / blouse','Sport']:[]),...(r.label?[r.label]:[])])],r.label||labels[c.kind]),'required')}${M.field('Montant FCFA','amount',r.amount??Math.max(1,balance(c)),'number','required min="1" max="10000000"')}${M.field('Date du paiement','date',r.paid_at||'','date',`max="${today()}"`)}${M.field('Référence du reçu','reference',r.reference||'','text','maxlength="191"')}${M.paymentMethodField(r.method||'')}<p class="subtitle full">Une date ou une référence manquante crée une alerte. Le paiement reste enregistré.</p>`,r.id||''));
}
M.actions['billing-pay']=el=>{if(M.can('finance.manage'))receiptForm(charges().find(c=>c.id===Number(el.dataset.id)));};
M.actions['billing-edit']=el=>{if(!M.can('finance.manage'))return;const r=receipts().find(r=>r.id===Number(el.dataset.id));receiptForm(charges().find(c=>c.id===r.charge_id),r);};
M.actions['billing-waiver-form']=el=>{if(!M.can('finance.manage'))return;const c=charges().find(c=>c.id===Number(el.dataset.id));M.modal('Exonération de cette échéance',wrap('billing-waiver',M.field('Montant exonéré FCFA','amount',c.waiver,'number',`required min="0" max="${c.amount}"`)+M.field('Motif obligatoire','reason',c.waiver_reason||'','text','required maxlength="500" data-full'),c.id));};
M.views['annual-balances']=()=>{
 if(!enabled())return M.heading('Restes annuels')+M.empty('Année sans facturation mensuelle','Choisissez une année importée.');
 const rows=M.db.students.map(s=>{const cs=charges().filter(c=>c.student_id===s.id);return{s,tariff:cs.reduce((n,c)=>n+Number(c.amount),0),waiver:cs.reduce((n,c)=>n+Number(c.waiver),0),paid:cs.reduce((n,c)=>n+paid(c),0),annual:cs.reduce((n,c)=>n+balance(c),0),due:cs.filter(c=>c.due_date<=today()).reduce((n,c)=>n+Math.max(0,balance(c)),0)};});const pg=M.paginate(rows,15);
 return M.heading('Restes annuels','Année active · Les échéances futures sont distinguées des sommes déjà dues. Les transports abandonnés sans ancienne zone restent à confirmer ; leur base provisoire correspond au montant encaissé.',B('Exporter Excel / PDF','billing-annual-export','download','',''))+`<div class="card table-card">${M.table(['ÉLÈVE','TARIF ANNUEL','EXONÉRATIONS','VERSÉ','RESTE ANNUEL','ÉCHÉANCES DUES'],pg.allRows.map(r=>`<tr><td>${M.person(r.s)}</td>${[r.tariff,r.waiver,r.paid,r.annual,r.due].map(n=>`<td>${M.money(n)}</td>`).join('')}</tr>`),pg.footer)}</div>`;
};
M.actions['billing-annual-export']=()=>{if(!M.can('finance.view'))return;M.exportTable('restes-annuels',['Matricule','Élève','Tarif','Exonération','Versé','Reste annuel','Échéances dues'],M.db.students.map(s=>{const cs=charges().filter(c=>c.student_id===s.id);return[s.matricule,M.name(s),cs.reduce((n,c)=>n+Number(c.amount),0),cs.reduce((n,c)=>n+Number(c.waiver),0),cs.reduce((n,c)=>n+paid(c),0),cs.reduce((n,c)=>n+balance(c),0),cs.filter(c=>c.due_date<=today()).reduce((n,c)=>n+Math.max(0,balance(c)),0)];}));};
const oldServices=M.views.services;
M.views.services=()=>!enabled()?oldServices():M.heading('Adhésions cantine & transport','Les études sont obligatoires à l’élémentaire de novembre à mai.',M.can('services.manage')?B('Gérer une adhésion','billing-membership-form','plus'):'')+`<div class="card table-card">${M.table(['ÉLÈVE','SERVICE','ZONE / TRAJET','MENSUALITÉ','STATUT',''],members().map(r=>`<tr><td>${M.person(M.student(r.student_id))}</td><td>${E(labels[r.kind])}</td><td>${E(r.zone||'—')} ${r.kind==='transport'?E({round_trip:'Aller-retour',outbound:'Aller seul',return:'Retour seul'}[r.trip]):''}</td><td>${r.monthly_fee==null?'Ancienne zone à confirmer':M.money(r.monthly_fee)}</td><td>${M.status(r.abandoned?'Abandonné':r.active?'Actif':'Suspendu')}${!r.active&&r.stop_month?`<small class="billing-sub">Arrêt à partir de ${E(r.stop_month)}</small>`:''}</td><td>${M.can('services.manage')?B('Modifier','billing-membership-form','pencil',`data-id="${r.id}"`,'small')+B('Arrêter la facturation','billing-stop-form','x',`data-id="${r.id}"`,'small'):''}</td></tr>`))}</div>`;
const transportFields=r=>option('zone','Zone transport',[['','Choisir une zone'],...['ZONE 1','ZONE 2','ZONE 3','HORS ZONE'].map(z=>[z,z])],r.zone||'')+option('trip','Trajet',[['round_trip','Aller-retour'],['outbound','Aller seul'],['return','Retour seul']],r.trip||'round_trip')+M.field('Tarif mensuel hors zone / trajet simple','monthlyFee',r.zone==='HORS ZONE'&&r.trip!=='round_trip'?r.monthly_fee:'','number','min="1" max="1000000"');
M.actions['billing-membership-form']=el=>{if(!M.can('services.manage'))return;const r=members().find(r=>r.id===Number(el?.dataset.id))||{};M.drawer('Adhésion scolaire',wrap('billing-membership',option('studentId','Élève',studentOptions().slice(1),r.student_id)+option('kind','Service',[['canteen','Cantine'],['transport','Transport']],r.kind||'canteen')+option('active','Adhésion',[['1','Active'],['0','Suspendue']],r.active===false||r.active===0?'0':'1')+transportFields(r)+'<p class="subtitle full">Pour un abandon, renseigner l’ancienne zone permet de vérifier octobre sans créer de mois suivants. Les mois déjà payés gardent leur tarif hors correction d’une zone inconnue. Pour supprimer les échéances à venir, utilisez « Arrêter la facturation » dans la liste des adhésions.</p>'));};
const activeYear=()=>M.db.years.find(y=>Number(y.id)===Number(M.db.activeYear));
M.actions['billing-stop-form']=el=>{
 if(!M.can('services.manage'))return;
 const membership=members().find(r=>r.id===Number(el.dataset.id)),year=activeYear();
 if(!membership||!year)return;
 const d=new Date(today()+'T00:00:00Z');
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);
 const min=year.start.slice(0,7),max=year.end.slice(0,7);
 const next=d.toISOString().slice(0,7),month=membership.stop_month||(next<min?min:next>max?max:next);
 M.modal('Arrêter la facturation · '+labels[membership.kind],wrap('billing-service-stop',
  M.field('Premier mois à ne plus facturer','month',month,'month',`required min="${min}" max="${max}"`)+
  `<p class="subtitle full">${E(M.name(M.student(membership.student_id)))}. Les échéances sans versement sont retirées à partir de ce mois. Les échéances avec versement et les mois antérieurs restent visibles.</p>`,membership.id));
};
M.routePermission.supplies='finance.view';
const supplyDetail=c=>c.description?`<small class="billing-sub" style="white-space:normal;overflow-wrap:anywhere">${E(c.description)} · ${E(M.date(c.due_date))}</small>`:'';
let supplyStudent='';
M.views.supplies=()=>{
 if(!enabled()||!M.can('finance.view'))return M.empty('Fournitures indisponibles','Vérifiez l’année scolaire et les accès.');
 const manage=M.can('finance.manage');
 const rows=charges().filter(c=>c.kind==='supplies'&&balance(c)>0&&(!supplyStudent||String(c.student_id)===supplyStudent))
  .sort((a,b)=>a.due_date.localeCompare(b.due_date)||b.id-a.id);
 const pg=M.paginate(rows,15);
 return M.heading('Fournitures à payer',`${rows.length} en attente · ${M.money(rows.reduce((sum,c)=>sum+balance(c),0))} FCFA à régler`,
  B('Échéances & alertes','navigate','arrow-left','data-route="monthly"','')+
  (manage?B('Ajouter une fourniture','billing-supplies-form','plus'):''))+
  `<form id="supplies-filter" class="card report-filters"><div class="report-filter-grid">${option('student','Élève',studentOptions(),supplyStudent)}</div></form>`+
  (rows.length?`<div class="card table-card">${M.table(['ÉLÈVE','DATE','DESCRIPTION','MONTANT','REMISE','VERSÉ','SOLDE',''],pg.allRows.map(c=>
   `<tr><td>${M.person(M.student(c.student_id))}</td><td>${E(M.date(c.due_date))}</td>
   <td style="white-space:normal;overflow-wrap:anywhere;max-width:300px">${E(c.description)}</td>
   <td>${M.money(c.amount)}</td><td>${M.money(c.waiver)}</td><td>${M.money(paid(c))}</td><td><b>${M.money(balance(c))}</b></td>
   <td>${B('Détails','billing-detail','receipt',`data-id="${c.id}"`,'small')}${supplyActions(c)}${manage&&!pendingSupply(c)?B('Régler','billing-pay','plus',`data-id="${c.id}"`,'small primary'):''}</td></tr>`),pg.footer)}</div>`:
   M.empty('Aucune fourniture à payer','Les fournitures soldées restent consultables dans Échéances & alertes.'));
};
document.addEventListener('change',e=>{
 if(e.target.matches('#supplies-filter select[name="student"]')){
  supplyStudent=e.target.value;M.view.page=1;M.render();
 }
});
M.actions['billing-supplies-form']=()=>{
 const year=activeYear();
 if(!year||!enabled()||!M.can('finance.manage'))return;
 const date=today()<year.start?year.start:today()>year.end?year.end:today();
 M.modal('Ajouter une fourniture',wrap('billing-supplies',
  M.selectField('Élève','studentId',studentOptions().map(([id,label])=>`<option value="${E(id)}" ${String(id)===(M.view?.route==='monthly'?filter.student:supplyStudent)?'selected':''}>${E(id?label:'Choisir un élève')}</option>`).join(''),'required')+
  M.field('Montant FCFA','amount','','number','required min="1" max="1000000"')+
  M.field('Date de l’échéance','date',date,'date',`required min="${E(year.start)}" max="${E(year.end)}"`)+
  M.field('Description','description','','text','required maxlength="255" data-full')));
};
M.actions['billing-supplement-form']=el=>{
 if(!enabled()||!M.can('finance.manage'))return;
 const year=activeYear();if(!year)return;
 M.modal('Ajouter une tenue supplémentaire',wrap('billing-supplement',
  M.selectField('Élève','studentId',studentOptions().map(([id,label])=>`<option value="${E(id)}" ${id&&String(id)===el?.dataset.student?'selected':''}>${E(id?label:'Choisir un élève')}</option>`).join(''),'required')+
  M.field('Montant FCFA','amount','','number','required min="1" max="1000000"')+
  M.field('Date de l’échéance','date',today(),'date',`required min="${E(year.start)}" max="${E(year.end)}"`)+
  '<p class="subtitle full">Le supplément s’ajoute à l’échéance du mois. Enregistrez ensuite le paiement sur cette échéance.</p>'));
};
const supplementButton=()=>enabled()&&M.can('finance.manage')?B('Tenue supplémentaire','billing-supplement-form','plus','',''):'';
const enrollmentForm=()=>M.drawer('Inscription 2026–2027',wrap('billing-enrollment',M.field('Numéro d’ordre → MAT-numéro','order','','number','required min="1"')+M.field('Prénom','firstName','','text','required')+M.field('Nom','lastName','','text','required')+M.selectField('Classe','classId',M.classOptions(''),'required')+M.field('Date d’inscription / paiement','date',today(),'date',`max="${today()}"`)+M.field('Référence du reçu','reference','','text')+[['Frais généraux','general'],['Tenue / blouse','uniform'],['Sport','sport'],['Tenue / sport supplémentaire','extra'],['Scolarité octobre','october']].map(([l,k])=>M.field(l+' · montant payé',''+k,0,'number','required min="0" max="1000000"')).join('')+'<label class="permission-option"><input type="checkbox" name="canteen" value="1">Adhésion cantine</label><label class="permission-option"><input type="checkbox" name="transport" value="1">Adhésion transport</label>'+transportFields({})+'<p class="subtitle full">Octobre est ventilé séparément. Les adhésions créent les échéances de services ; leurs règlements se saisissent ensuite dans Échéances & alertes.</p>'));
for(const action of ['enrollment-form','student-form']){const old=M.actions[action];M.actions[action]=el=>{if(enabled()&&!el?.dataset.id&&M.can('students.manage'))enrollmentForm();else old(el);};}
for(const action of ['subscription-form','subscription-toggle']){const old=M.actions[action];M.actions[action]=el=>{if(enabled())M.actions['billing-membership-form']();else old(el);};}
const oldPayment=M.actions['payment-form'];M.actions['payment-form']=el=>{
 if(!enabled())return oldPayment(el);if(!M.can('finance.manage'))return;
 const sid=el?.dataset.student||'';
 M.modal('Enregistrer un paiement',`<form id="payment-charge-picker"><div class="form-grid">${option('studentId','Élève',[['','Choisir un élève'],...studentOptions().slice(1)],sid)}${M.selectField('Échéance à régler','chargeId','<option value="">Choisir une échéance</option>','required')}</div><p class="subtitle">Sélectionnez l’élève puis le type et le mois à régler.</p>${M.formFooter('Continuer')}</form>`);
 const form=document.getElementById('payment-charge-picker'),student=form.elements.studentId,charge=form.elements.chargeId;
 const refresh=()=>{const outstanding=charges().filter(c=>String(c.student_id)===student.value&&balance(c)>0&&!pendingSupply(c));charge.innerHTML='<option value="">'+(student.value&&!outstanding.length?'Aucune échéance restant à régler':'Choisir une échéance')+'</option>'+outstanding.sort((a,b)=>a.month.localeCompare(b.month)||a.kind.localeCompare(b.kind)).map(c=>`<option value="${c.id}">${E(labels[c.kind])} · ${E(c.description?c.description+" · "+c.due_date:c.month)} · Reste ${M.money(balance(c))} FCFA</option>`).join('');charge.disabled=!student.value||!outstanding.length;form.querySelector('[type=submit]').disabled=!student.value||!outstanding.length;form.querySelector('.subtitle').textContent=student.value&&!outstanding.length?'Aucune échéance disponible pour un paiement. Vérifiez les demandes de suppression en attente.':'Sélectionnez l’élève puis le type et le mois à régler.';};
 student.required=true;student.addEventListener('change',refresh);refresh();form.addEventListener('submit',event=>{event.preventDefault();const c=charges().find(c=>String(c.id)===charge.value&&String(c.student_id)===student.value&&balance(c)>0);if(c)receiptForm(c);});
};
const billingWithInvoices=M.views.billing;
M.views.billing=()=>billingWithInvoices().replace('<div class="heading-actions">','<div class="heading-actions">'+deletionInboxButton()+supplementButton());
const oldReceipt=M.actions.receipt;M.actions.receipt=el=>{if(!enabled())return oldReceipt(el);const r=receipts().find(r=>r.id===Number(el.dataset.id));if(r)M.actions['billing-detail']({dataset:{id:r.charge_id}});};
const oldDate=M.date;M.date=d=>d?oldDate(d):'À compléter';
})();
