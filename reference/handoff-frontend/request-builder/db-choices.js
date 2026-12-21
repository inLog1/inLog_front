export function partyChoices(org,orgs,record,values,id){
 const active=orgs.find(o=>o.id===org)
 return orgs.filter(o=>id==='customer'?(o.id===record?.customerOrganizationId||o.id===org||active?.kind==='laboratory'&&o.kind==='customer'):(o.kind==='laboratory'&&(o.id===record?.executorOrganizationId||values.customer==='org:'+org||o.id===org))).map(o=>({key:'org:'+o.id,label:o.shortName}))
}
