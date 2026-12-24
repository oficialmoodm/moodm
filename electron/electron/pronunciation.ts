import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PronunciationPart } from '../src/shared/contracts/pronunciation';
let dictionary:Map<string,string[]>|null=null;
const phones:Record<string,string>={AA:'ɑ',AE:'æ',AH:'ʌ',AO:'ɔ',AW:'aʊ',AY:'aɪ',B:'b',CH:'tʃ',D:'d',DH:'ð',EH:'ɛ',ER:'ɝ',EY:'eɪ',F:'f',G:'ɡ',HH:'h',IH:'ɪ',IY:'i',JH:'dʒ',K:'k',L:'l',M:'m',N:'n',NG:'ŋ',OW:'oʊ',OY:'ɔɪ',P:'p',R:'ɹ',S:'s',SH:'ʃ',T:'t',TH:'θ',UH:'ʊ',UW:'u',V:'v',W:'w',Y:'j',Z:'z',ZH:'ʒ'};
const onsets=new Set(['P R','B R','T R','D R','K R','G R','F R','TH R','SH R','P L','B L','K L','G L','F L','S L','S M','S N','S P','S T','S K','S W','T W','D W','K W','S P R','S T R','S K R','S K W']);
export function arpabetToIpa(value:string){
 const tokens=value.trim().split(/\s+/);const stress=new Map<number,string>();let previousVowel=-1;
 tokens.forEach((token,i)=>{if(/[012]$/.test(token)){if(/[12]$/.test(token)){let start=previousVowel<0?0:Math.max(previousVowel+1,i-1);for(let at=previousVowel+1;at<i;at++){if(onsets.has(tokens.slice(at,i).join(' '))){start=at;break;}}stress.set(start,token.endsWith('1')?'ˈ':'ˌ');}previousVowel=i;}});
 return '/'+tokens.map((token,i)=>(stress.get(i)||'')+(token==='AH0'?'ə':token==='ER0'?'ɚ':phones[token.replace(/[012]$/,'')]||'')).join('')+'/';
}
const readablePhones:Record<string,string>={AA:'a',AE:'ae',AH:'a',AO:'o',AW:'au',AY:'ai',B:'b',CH:'ch',D:'d',DH:'dh',EH:'e',ER:'er',EY:'ei',F:'f',G:'g',HH:'h',IH:'i',IY:'i',JH:'dj',K:'k',L:'l',M:'m',N:'n',NG:'ng',OW:'ou',OY:'oi',P:'p',R:'r',S:'s',SH:'sh',T:'t',TH:'th',UH:'u',UW:'u',V:'v',W:'w',Y:'y',Z:'z',ZH:'zh'};
export function arpabetToReadable(value:string){
 return value.trim().split(/\s+/).map(token=>{let piece=token==='AH0'?'e':readablePhones[token.replace(/[012]$/,'')]||'';if(token.endsWith('1'))piece=piece.replace(/[aeiou]/,v=>({a:'á',e:'é',i:'í',o:'ó',u:'ú'}[v]!));return piece;}).join('');
}
function load(){
 if(dictionary)return dictionary;
 const entries=new Map<string,string[]>();const directory=path.dirname(fileURLToPath(import.meta.url));
 const raw=fs.readFileSync(path.join(directory,'..','data','cmudict.dict'),'utf8');
 for(const line of raw.split(/\r?\n/)){if(!line||line.startsWith(';;;'))continue;const space=line.indexOf(' ');if(space<0)continue;const word=line.slice(0,space).replace(/\(\d+\)$/,'');const phones=line.slice(space+1).split(' #')[0];const forms=entries.get(word)||[];if(!forms.includes(phones))forms.push(phones);entries.set(word,forms);}
 dictionary=entries;return dictionary;
}
export async function pronunciation(text:string):Promise<PronunciationPart[]>{
 if(typeof text!=='string'||text.length>500)throw new Error('Verso inválido.');
 const dict=load();const words=text.match(/['’]?\p{L}+(?:['’]\p{L}+)*['’]?|\p{N}+(?:[.,]\p{N}+)*/gu)||[];
 // Preserve every token; unknown words stay unknown rather than being guessed.
 return words.map(word=>{const found=dict.get(word.toLowerCase().replace(/’/g,"'"));const forms=found?.map(value=>({ipa:arpabetToIpa(value),readable:arpabetToReadable(value)}))||[];return {word,ipa:forms[0]?.ipa??null,readable:forms[0]?.readable??null,alternatives:forms.slice(1)};});
}
