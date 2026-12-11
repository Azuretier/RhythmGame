/** Shared selection dimensions; visuals must fit these bounds at every yaw. */
export function getConsoleMobDimensions(type:string):{width:number;height:number}{
  if(type==='chicken')return {width:.5,height:.75};
  if(type==='spider')return {width:1.4,height:.9};
  if(type==='pig')return {width:.9,height:.9};
  if(type==='cow'||type==='sheep')return {width:.9,height:1.4};
  return {width:.65,height:1.8};
}
