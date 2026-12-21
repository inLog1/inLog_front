import {resolve} from 'node:path'
const source=file=>JSON.stringify(resolve('demo-source/request-builder/'+file))
export function requestRegistry(code){
 code=code.replace(/\r\n/g,'\n')
 const imports=`import {RequestBuilder} from ${source('RequestBuilder.tsx')}
import {usePublishedRegistry,RegistryCells,registryFilter} from ${source('RegistryBindings.tsx')}
import {fieldTitle,cell} from ${source('workflow.ts')}
import {useNavigationInput} from ${JSON.stringify(resolve('src/app/navigation/use-navigation.ts'))}
import {useSearchParams} from 'react-router-dom'
import {Settings} from 'lucide-react'\n`
 const cut=(begin,end,text)=>{const a=code.indexOf(begin),b=code.indexOf(end,a+begin.length);if(a<0||b<0)throw Error('Missing Requests integration: '+begin);code=code.slice(0,a)+text+code.slice(b)}
 code=code.replace('  const canCreate =',`  const canConfigure=useNavigationInput().systemCapabilities.includes('corporate_superadmin')
  const [params,setParams]=useSearchParams()
  const [settings,setSettings]=useState(()=>params.get('view')==='builder')
  const publishedConfig=usePublishedRegistry(organizationId)
  const closeSettings=()=>{setSettings(false);if(params.get('view')==='builder')setParams(p=>{const n=new URLSearchParams(p);n.delete('view');return n},{replace:true});requestAnimationFrame(()=>document.getElementById('request-settings-trigger')?.focus())}
  const canCreate =`)
 code=code.replace('[item.number, item.title, item.customerShortName, item.executorShortName]','[item.number,item.title,item.customerShortName,item.executorShortName,...publishedConfig.columns.map(id=>cell(item,id,publishedConfig))]')
 cut('  const sources =','  const openRow =',`  const {rows,choices:filterChoices}=registryFilter(scoped,publishedConfig,{status,priority,customer:String(customerId),executor:String(executorId)})
`)
 code=code.replace('{canCreate ? (','{canConfigure&&<Button id="request-settings-trigger" variant="outline" className="mb-2 sm:ml-auto" onClick={()=>setSettings(true)}><Settings/>Настроить заявки</Button>}{canConfigure&&settings&&<RequestBuilder key={organizationId} organizationId={organizationId} onClose={closeSettings}/>}\n        {canCreate ? (')
 cut('<TableHead className="px-4">{t(\'requests.columns.number\')}','<TableHead className="px-4 text-right',`{publishedConfig.columns.map(id=><TableHead key={id} className="px-4">{fieldTitle(publishedConfig,id)}</TableHead>)}\n                `)
 cut('<TableCell className="px-4 whitespace-nowrap">','<TableCell className="px-4 text-right">','<RegistryCells record={row} config={publishedConfig} open={()=>openRow(row)}/>\n                  ')
 return imports+code
}
export function requestRoutes(code){
 return `import {WorkflowPage} from ${source('WorkflowCard.tsx')}\n`+code.replaceAll('<RequestWizardPage mode="create" />','<WorkflowPage/>').replaceAll('<RequestWizardPage mode="edit" />','<WorkflowPage/>').replaceAll('<RequestDetailPage />','<WorkflowPage/>')
}
