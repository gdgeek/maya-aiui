import { sectionLength, campaignStageCount } from './campaign-route.js';

const art=(name)=>'/assets/'+name+'.png';
const scene=(id, image, effect, title, line, detail, ms=2400)=>
  ({id,image:art(image),effect,title,line,detail,ms});
const stories=[
  [
    scene('mine-exit','story/night-market-01','land','码鸭出井了','码鸭：这下总能下班了吧？',''),
    scene('night-shift-order','story/night-market-02','slam','打印机追出井口','AI：夜市还差一个摊主。',''),
    scene('night-market-arrival','story/night-market-03','boss','码鸭夜市','码鸭：都出井了，怎么还要排号？','先点一下推车，双箭头再亮再推。'),
  ], [
    scene('self-delivery','intro/05','land','签收人：码鸭','码鸭拆开月亮，发现单子是自己发的。',''),
    scene('express-return','story/act-40-return','burst','退件，还加急','码鸭：寄给自己也算催件？','第二轮，先认准月牙印。'),
  ], [
    scene('two-passes','story/night-market-01','land','两张通行证','一张写上班，另一张写加班。',''),
    scene('ducks-fan','story/act-60-wind','slam','码鸭自带风扇','两张都不要，正好拿来扇风。','风把摊车吹上了坡。'),
  ], [
    scene('moon-bun','story/night-market-02','burst','月亮被切开了','里头居然是个包子。',''),
    scene('moon-stamp','story/act-80-bun','tension','到货，少一口','鸭粉一人咬一口，盘底露出月牙印。','第三轮，真正的最后一单。'),
  ], [
    scene('auto-reminder','intro/06','boss','自动催单','按钮连闪三次，码鸭等它停稳才按。',''),
    scene('last-ticket','story/act-100-ticket','land','打印机终于安静了','最后一张小票轻轻落到摊车上。','沿小票折痕，找到最后一条航线。'),
  ], [
    scene('mother-ship-slip','intro/04','vortex','母舰拆成了签收单','AI：这次我真的只改了一行。',''),
    scene('go-home-duck','story/act-120-home','slam','码鸭盖下最后一章','「继续加班」被划掉，改成「下班」。','恭喜完成三轮战役。'),
  ],
];

export const campaignStories = stories.map((frames,i)=>{
  const completed=(i+1)*sectionLength;
  return frames.map((frame,j)=>j===frames.length-1
    ? {...frame,waitForInput:true,cta:completed===campaignStageCount?'单击看战役票根':'单击去第 '+(completed+1)+' 关'}
    : frame);
});
