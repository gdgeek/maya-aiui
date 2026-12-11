// Read one object through the whole attempt. The first line names its
// visible change. The second appears only while the object invites a tap.
const signs = {
  'w2-cart':['车头双箭头亮就推','推车'],
  'w2-cloth':['杯间双箭头亮就抽','抽布'],
  'w2-lantern':['灯笼脸亮就扶','扶正'],
  'w2-cap':['桶口亮就弹','弹瓶盖'],
  'w2-grill':['白框里的脸变白就翻一次','翻面'],
  'w2-dough':['擀面杖亮就掉头','掉头'],
  'w2-rice':['中间的刀变白就切','切一刀'],
  'w2-pan':['刷头亮星就刷','刷锅'],
  'w2-straw':['珍珠脸亮箭头就推','推珍珠'],
  'w2-bag':['纸袋张嘴就吹一口','吹一口'],
  'w2-bowls':['中间的碗亮就放','放碗'],
  'w2-rain':['伞面双箭头亮就掉头','掉头'],
  'w2-queue':['门牌变白就放人','放一位'],
  'w2-bubble':['气泡变白就刮','刮气泡'],
  'w2-receipt':['卷轴亮双箭头就收','收一截'],
  'w2-shim':['对岸变白就放桥','放桥'],
  'w2-carton':['箱身变白就盖','盖箱'],
  'w2-label':['扇面变白就扇','扇风'],
  'w2-mosquito':['拍面变白就拍','拍蚊子'],
};

// The planned tap can expire while the same object is still lit. Keep
// the verb until the pose changes, including between physics updates.
export function repeatMarketCue(game,s,p) {
  const id=game.id;
  if(id!=='w2-rice' && id!=='w2-bowls' && id!=='w2-queue') return '';
  if(game.handsOff?.(p,s)) return '';
  const tap='点一下，'+signs[id][1];
  if(id==='w2-queue') {
    const line=game.hint(p,s);
    return line==='点一下放人' ? tap : line;
  }
  if(game.readyCue(p,s)) return tap;
  if(id==='w2-bowls') return s.falling || s.placed ? '等碗再亮' : '等碗亮';
  const line=game.hint(p,s);
  return s.chopping || line==='等另一条缝' ? '等刀再亮' : line;
}

export function marketGuide(game,state,guide,p,preparing) {
  const sign=signs[game.id];
  if(!sign) return '';
  if(preparing) return sign[0];
  if(guide.at==null) return '好了，停手';
  const repeat=repeatMarketCue(game,state,p);
  if(repeat) return repeat;
  if(game.guideHint) return game.guideHint(p,state,guide.at);
  // Some chimes signal only a precision bonus. In those games the
  // broader playable silhouette has its own predicate, shared with art.
  const lit=game.guideReady || game.contactLit || game.readyCue;
  if(!lit(p,state)) return game.hint(p,state);
  if(state.catchCup) return '点一下，扶住杯子';
  if(state.brake!=null) return '点一下，往右擀';
  if(state.returnedCooked) return '点一下，翻回去';
  return '点一下，'+sign[1];
}
