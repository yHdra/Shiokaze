import type {Messaging,MessageDelivery} from './messaging/messaging.ts'
import type {TaskExtension,ActiveTask} from './taskman/types.ts'
import type {Company} from './messaging/company.ts'
interface Notice {readonly uid:string;readonly id:string;readonly at:number;readonly message:string}
interface Host {
 readonly title:(id:string)=>string|undefined
 readonly placeId:(title:string)=>string|undefined
 readonly minutes:(from:string,to:string)=>number|undefined
 readonly present:(id:string,where:string,at:number)=>Promise<boolean>
 readonly now:()=>{simTime:number;speed:number}
 readonly load:()=>Promise<unknown>
 readonly save:(s:unknown)=>Promise<void>
 readonly simulated:(id:string)=>Promise<boolean>
 readonly place:(id:string)=>Promise<string|undefined>
 readonly task:(id:string)=>Promise<ActiveTask|undefined>
 readonly company:(id:string,from:number,to:number)=>Promise<readonly Company[]>
 readonly text:(section:string,values?:Record<string,string|number>)=>string
 readonly deliver:(event:Notice)=>Promise<void>
 readonly publish:(board:unknown)=>Promise<void>
}
export function campus(host:Host):{extension:TaskExtension;attach:(messaging:Messaging)=>void;message:(d:MessageDelivery)=>Promise<void>;tick:()=>Promise<void>}
