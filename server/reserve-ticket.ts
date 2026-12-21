import {STATIONS} from '../src/core/months.js';
import {makeStation,type Ticket} from '../src/core/ticket.js';
import type {PuzzleOrigin} from '../src/core/puzzle-history.js';

// A separate, pre-verified station timetable for a player who explicitly chooses it.
export function reserveTicket(origin:PuzzleOrigin,seed:number) {
  const kinds:Ticket['kind'][]=['date','weekday','remaining','clock'];
  const base=STATIONS[origin.month-1];
  const day=1+seed%9, step=2+Math.floor(seed/9)%6;
  const kind=kinds.filter(k=>!origin.id.includes(':'+k+':') && !(origin.format==='lock' && k==='clock'))[seed%3];
  const puzzle=makeStation(base,{kind,day,step},'classic');
  const choices=[...puzzle.choices!];
  choices.splice(choices[3]===puzzle.answer ? 2 : 3,1);
  return {status:'success',title:base.name+'・特別ダイヤ',question:puzzle.clue+puzzle.question,
    choices,correctAnswerIndex:choices.indexOf(puzzle.answer),hints:puzzle.hints,
    explanation:puzzle.solved,factId:'timetable-v2-'+origin.month+'-'+kind+'-'+day+'-'+step};
}
