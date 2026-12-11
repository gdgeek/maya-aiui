import { orderCell } from './creative-puzzles.js';

// Read the same object the player can see. A tap can change the current
// cup, turn count or destination before the original lesson beat arrives.
export function middleGuide(game,s,guide,p,preparing) {
  switch(game.id) {
    case 'strange-02':
      if(preparing) return '只看伞下，有黑影才点';
      return game.guideValue(p,s)===s.target?'有黑影，点一下':'等黑影';
    case 'strange-12':
      if(preparing || p<s.reveal) return '先认一个，等两张都亮';
      if(s.decision===s.truth) return s.truth?'留勾，不用点':'留叉，不用点';
      return s.truth?'相同，点一下换勾':'不同，点一下换叉';
    case 'reality-01': {
      if(preparing) return '点一下转一格，打勾就停';
      const left=game.guideValue(p,s);
      // The last turn already shows the pressure star, including after
      // a missed pulse. Let the existing hint decide if waiting is safe.
      return left>1?'还差'+left+'格，点一下':game.hint(p,s);
    }
    case 'reality-03': {
      if(preparing) return '上下不同才点';
      const i=orderCell(p,s);
      if(i<0) return '等杯框变白';
      if(s.plan[i]!==s.lamps[i]) return s.plan[i]?'点一下倒满':'点一下倒空';
      return i===0?'这杯对了，等换杯':'对了，停手';
    }
    case 'reality-02':
      if(preparing) return '找两组，凑四只';
      if(guide.at==null) return game.hint(p,s);
      if(!preparing && p>guide.at+game.guideRadius) return '还能收，点一下';
      return !preparing && p>=guide.at-game.guideRadius?'现在收':'箭头下亮黑星就收';
    case 'scifi-01':
      if(preparing) return '两片不同才换';
      if(s.missed || s.completed===s.requests.length) return game.hint(p,s);
      return s.mode===s.requests[s.completed]?'一样了，等过门':'不同，点一下换';
    case 'retro-02':
    case 'retro-03':
    case 'retro-04':
    case 'scifi-04':
      // These clocks move with the first press. Their live hints already
      // follow a sleepy tap, a bounced cassette or an interrupted charge.
      return preparing?game.instruction(s):game.hint(p,s);
    default:
      return '';
  }
}
