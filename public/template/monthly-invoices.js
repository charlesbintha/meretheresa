(()=>{
'use strict';
const M=MT,E=M.esc,B=M.button,labels={tuition:'Scolarité',studies:'Études',canteen:'Cantine',transport:'Transport',supplies:'Fournitures'};
let filters={month:'',classId:'',student:'',status:'due'};
M.routePermission['monthly-invoices']='finance.view';
// Use recorded charges rather than generating fees from today's subscriptions.
M.monthlyInvoiceData=(month,classId='',studentId='',status='due')=>{
 if(!M.can('finance.view'))return [];
 const paid=new Map(),groups=new Map();
 for(const r of M.db.billing?.receipts||[])paid.set(r.charge_id,(paid.get(r.charge_id)||0)+Number(r.amount));
 const students=new Map(M.db.students.map(s=>[s.id,s]));
 for(const c of M.db.billing?.charges||[]){
  if(c.month>month||!labels[c.kind])continue;
  const net=Number(c.amount)-Number(c.waiver),received=paid.get(c.id)||0;
  const balance=Math.max(0,net-received),isArrear=c.month<month&&c.kind!=='supplies';
  if(c.kind==='supplies'&&!balance)continue;
  if(isArrear&&(c.due_date>=month+'-01'||(!balance&&!c.tariff_pending)))continue;
  const s=students.get(c.student_id);if(!s||(classId&&String(s.classId)!==classId)||(studentId&&String(s.id)!==String(studentId)))continue;
  if(!groups.has(s.id))groups.set(s.id,{student:s,lines:[],total:0,paid:0,balance:0,arrears:0,pending:false});
  const invoice=groups.get(s.id);
  invoice.balance+=balance;
  invoice.pending||=!!c.tariff_pending;
  if(isArrear){
   invoice.arrears+=balance;
   continue;
  }
  let line=invoice.lines.find(l=>l.kind===c.kind);if(!line){line={kind:c.kind,amount:0,waiver:0,paid:0,balance:0};invoice.lines.push(line);}
  line.amount+=Number(c.amount);line.waiver+=Number(c.waiver);line.paid+=received;line.balance+=balance;
  invoice.total+=net;invoice.paid+=received;
 }
 return [...groups.values()].filter(i=>status!=='due'||i.balance>0||i.pending).sort((a,b)=>M.name(a.student).localeCompare(M.name(b.student),'fr'));
};
function monthLabel(month){return new Intl.DateTimeFormat('fr',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));}
function current(){const months=[...new Set((M.db.billing?.charges||[]).filter(c=>labels[c.kind]).map(c=>c.month))].sort();if(!months.includes(filters.month)){const now=new Date().toLocaleDateString('sv-SE').slice(0,7);filters.month=months.includes(now)?now:months[0]||'';}return months;}
M.monthlyInvoiceHTML=(invoice,month)=>{
 const s=invoice.student,settings=M.db.settings;
 return `<article class="monthly-invoice"><header><div class="invoice-school"><img src="${M.esc(M.brand?.logo||'template/assets/school-logo.jpg')}" alt="Logo de l’établissement"><div><strong>${E(settings.school||'Mère Thérèsa')}</strong><div>Groupe scolaire · ${E(settings.city||'')}</div><small>${E(settings.address||'')} · ${E(M.brand?.demo?(settings.phone||''):(settings.phone||'').replace(/(?:\+221\s*)?33\s*877\s*81\s*62/g,'+221 77 707 37 67'))}</small></div></div><div><h2>Facture mensuelle</h2><b>${E(monthLabel(month))}</b><small>FAC-${E(month.replace('-',''))}-${E(s.matricule)}</small></div></header><div class="invoice-family"><div><b>${E(M.name(s))}</b><br>${E(s.matricule)} · Classe : ${E(M.cls(s.classId)?.name||'—')}</div><div>${s.parent?`Responsable : ${E(s.parent)}<br>`:''}${s.phone?`Contact : ${E(s.phone)}<br>`:''}Année scolaire : ${E(M.db.years.find(y=>y.active)?.name||'')}</div></div>${invoice.pending?'<p class="invoice-warning">Tarif à compléter — document non prêt à envoyer.</p>':''}<table><thead><tr><th>Désignation</th><th>Tarif</th><th>Remise</th><th>Déjà payé</th><th>À payer</th></tr></thead><tbody>${invoice.lines.sort((a,b)=>Object.keys(labels).indexOf(a.kind)-Object.keys(labels).indexOf(b.kind)).map(l=>`<tr><td>${E(labels[l.kind])}</td><td>${M.money(l.amount)}</td><td>${M.money(l.waiver)}</td><td>${M.money(l.paid)}</td><td>${M.money(l.balance)}</td></tr>`).join('')}${invoice.arrears?`<tr><td colspan="4">Arriérés des mois précédents</td><td>${M.money(invoice.arrears)}</td></tr>`:''}</tbody></table><div class="invoice-total"><span>Total restant à payer · FCFA</span><strong>${M.money(invoice.balance)}</strong></div><footer>Situation au ${E(M.date(new Date().toLocaleDateString('sv-SE')))} · Montants en FCFA.<br>Le total inclut le solde du mois et les arriérés éventuels des mois précédents.<br>Merci de rappeler le matricule de l’élève lors du règlement. Ce document ne vaut pas reçu de paiement.<div class="invoice-contact"><strong>Contact</strong> · ${M.brand?.demo?`${E(settings.address)}<br>${E(settings.phone)} · ${E(settings.email)}`:'SHS N° 60 Golf Nord, Guédiawaye, Sénégal<br>Tél. : +221 77 707 37 67 · 77 148 65 02 · gardebambinos@gmail.com'}</div></footer></article>`;
};
M.monthlyInvoiceSheets=(invoices,month)=>{let html='';for(let i=0;i<invoices.length;i+=2)html+=`<section class="invoice-paper">${invoices.slice(i,i+2).map(r=>M.monthlyInvoiceHTML(r,month)).join('')}</section>`;return html;};
M.views['monthly-invoices']=()=>{
 if(!M.can('finance.view'))return '';
 const months=current(),rows=M.monthlyInvoiceData(filters.month,filters.classId,filters.student,filters.status),pending=rows.filter(r=>r.pending).length;
 return M.heading('Préparer les factures','Une facture par élève avec le solde du mois et les arriérés.',B('Retour aux factures','navigate','arrow-left','data-route="billing"','')+B('Imprimer / PDF','monthly-invoices-print','printer',rows.length?'':'disabled'))+`<form id="monthly-invoice-filters" class="card invoice-filters"><label>Mois<select name="month" required>${months.map(m=>`<option value="${E(m)}" ${m===filters.month?'selected':''}>${E(monthLabel(m))}</option>`).join('')}</select></label><label>Classe<select name="classId"><option value="">Toutes les classes</option>${M.db.classes.map(c=>`<option value="${c.id}" ${String(c.id)===filters.classId?'selected':''}>${E(c.name)}</option>`).join('')}</select></label><label>Élève<select name="student"><option value="">Tous les élèves</option>${M.db.students.map(s=>`<option value="${E(s.id)}" ${String(s.id)===filters.student?'selected':''}>${E(s.matricule+' · '+M.name(s))}</option>`).join('')}</select></label><label>Afficher<select name="status"><option value="due" ${filters.status==='due'?'selected':''}>Restant à payer</option><option value="all" ${filters.status==='all'?'selected':''}>Toutes les factures</option></select></label><button class="btn primary" type="submit">Préparer</button></form><p class="subtitle invoice-count">${rows.length} factures · ${M.money(rows.reduce((n,r)=>n+r.balance,0))} FCFA à régler · A5 paysage, 2 par feuille A4.${pending?` ${pending} tarifs à compléter : ces factures seront exclues de l’impression.`:''}</p><p class="subtitle">Impression : papier A4 portrait, échelle 100 %, sans en-têtes ni pieds de page du navigateur. Choisissez « Enregistrer au format PDF » pour obtenir le fichier à transmettre.</p><div class="invoice-preview">${rows.length?M.monthlyInvoiceSheets(rows,filters.month):M.empty('Aucune facture','Aucune échéance ne correspond à ces filtres.')}</div>`;
};
document.addEventListener('submit',e=>{if(e.target.id!=='monthly-invoice-filters')return;e.preventDefault();filters=Object.fromEntries(new FormData(e.target));M.render();});
M.actions['monthly-invoices-print']=async()=>{
 if(!M.can('finance.view'))return;current();const rows=M.monthlyInvoiceData(filters.month,filters.classId,filters.student,filters.status).filter(r=>!r.pending);if(!rows.length)return M.notify('Aucune facture prête à imprimer.',true);
 const logo=new Image();logo.src=M.brand?.logo||'template/assets/school-logo.jpg';try{await logo.decode();}catch(_){return M.notify('Le logo ne peut pas être chargé. Réessayez avant d’imprimer.',true);}
 document.body.classList.add('printing-monthly-invoices');try{M.print(M.monthlyInvoiceSheets(rows,filters.month));}finally{document.body.classList.remove('printing-monthly-invoices');}
};
const billing=M.views.billing;M.views.billing=()=>billing().replace('<div class="heading-actions">','<div class="heading-actions">'+B('Préparer les factures','navigate','file-text','data-route="monthly-invoices"'));
// Individual invoice links open the same monthly report, filtered to the pupil.
M.actions.invoice=el=>{if(!M.can('finance.view'))return;const s=M.student(el.dataset.id);if(!s)return;filters.student=String(s.id);filters.classId='';filters.status='all';M.navigate('monthly-invoices');};
})();
