import type {Configuration,Field,Stage,Schema} from './catalog'
type Node = Schema['graph'][number]
type Row = NonNullable<Schema['recordsById']>[number]
export interface ResearchModel {entities:Node[];rows:Map<number,Row>;objects:Row[];lineage:(id:number)=>Set<number>;recordName:(r:Row)=>string;graph:Node[];branches:{key:string;name:string;source:string;params:{id:string;name:string}[];samples:Row[]}[]}
export function researchModel(config:Configuration,stage:Stage,values:Record<string,string>,field:Field):ResearchModel
export function cleanResearch(model:ResearchModel,block:number,value:string):string
export function researchLabel(model:ResearchModel,block:number,value:string):string
export function legacyObjectPaths(field:Field):string[][]
