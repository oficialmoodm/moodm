import {beforeEach,describe,expect,it} from 'vitest';
import {useMoodmLyricOffsets} from './lyricOffsets';
describe('calibración de letras de Moodm',()=>{
 beforeEach(()=>useMoodmLyricOffsets.setState({offsets:{}}));
 it('mantiene ajustes independientes por canción y elimina el ajuste al restablecerlo',()=>{
  const set=useMoodmLyricOffsets.getState().setOffset;set('track-a',300);set('track-b',-200);
  expect(useMoodmLyricOffsets.getState().offsets).toEqual({'track-a':300,'track-b':-200});
  set('track-a',0);expect(useMoodmLyricOffsets.getState().offsets).toEqual({'track-b':-200});
 });
 it('limita valores extremos e ignora valores inválidos',()=>{
  const set=useMoodmLyricOffsets.getState().setOffset;set('track',999999);set('other',NaN);
  expect(useMoodmLyricOffsets.getState().offsets).toEqual({track:30000});
 });
});
