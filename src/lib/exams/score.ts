/** Scores (unlike full/pass marks and fees) may have up to two decimal places.
 * Keep arithmetic in hundredths so 0.1 + 0.2 does not leave a fractional-total artefact. */
export function validExamScore(value:number):boolean{
  const hundredths=value*100;
  return Number.isFinite(value)&&value>=0&&Number.isSafeInteger(Math.round(hundredths))&&
    Math.abs(hundredths-Math.round(hundredths))<1e-7;
}

export function sumExamScores(values:readonly number[]):number{
  return values.reduce((sum,value)=>sum+Math.round(value*100),0)/100;
}
