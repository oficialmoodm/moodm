export function lyricSections(lines:ReadonlyArray<{timeMs:number;text:string}>){
 let section=0;return lines.map((line,i)=>{if(i>0&&(!lines[i-1].text.trim()||line.timeMs-lines[i-1].timeMs>=7000))section++;return section;});
}
