import {useLayoutEffect,useRef} from 'react'
import {renderResearchPicker} from './research-picker'
import type {ResearchModel} from './research'
import './research.css'

export function ResearchField({model,block,value,disabled,onChange,label}:{model:ResearchModel;block:number;value:string;disabled:boolean;onChange:(value:string)=>void;label?:string}){
 const host=useRef<HTMLDivElement>(null),state=useRef({})
 useLayoutEffect(()=>{if(host.current)renderResearchPicker(host.current,model,block,value,disabled,onChange,state.current,label)},[model,block,value,disabled,onChange,label])
 return <div ref={host}/>
}
