import type {ResearchModel} from './research'
export function renderResearchPicker(host:HTMLElement,model:ResearchModel,block:number,value:string,disabled:boolean,onChange:(value:string)=>void,state:Record<string,string>,savedLabel?:string):void
