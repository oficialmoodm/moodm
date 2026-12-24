import {expect,it} from 'vitest';import {lyricSections} from './lyricSections';
it('transitions sections after a vocal break or an empty line',()=>{expect(lyricSections([{timeMs:0,text:'First'},{timeMs:3000,text:'Second'},{timeMs:12000,text:'New section'},{timeMs:14000,text:''},{timeMs:16000,text:'Next section'}])).toEqual([0,0,1,1,2]);});
