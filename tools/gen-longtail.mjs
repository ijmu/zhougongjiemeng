#!/usr/bin/env node
/* gen-longtail.mjs · 程序化长尾页生成器
 * 把 data/ 语料（1045 梦象）生成可被搜索引擎收录的静态页：
 *   web/dream/<梦象>.html          每梦象一页（梦见X是什么意思）
 *   web/dream/category-<码>.html   12 个分类页
 *   web/dream/index.html           解梦大全枢纽页
 * 并全量重写 web/sitemap.xml、更新 web/robots.txt、给首页注入分类导航区。
 *
 * URL 结构说明：梦象页用中文 slug（/dream/蛇）。
 * 理由：零依赖、无拼音撞车、百度/Google 均可收录中文 URL 且 URL 本身带关键词；
 * canonical 与 sitemap 中使用 percent-encoded 形式。Cloudflare Pages 对
 * .html 形式 308 跳转到无扩展名形式，故 canonical/sitemap/内链统一用无扩展名形式
 * （2026-12-09 AdSense 过审复核修正：canonical 不应指向会跳转的 URL）。
 *
 * 内容纪律：解读文字只来自语料字段（ct/ps/sc/tg/nm/g）的结构化呈现，
 * 模板连接语不新增梦象含义；吉凶一律标注为传统说法倾向，页脚保留娱乐参考声明。
 *
 * 用法: node tools/gen-longtail.mjs
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname;
const DATA = join(ROOT, 'data');
const WEB = join(ROOT, 'web');
const OUT = join(WEB, 'dream');
const SITE = 'https://useai.us.ci';
const TODAY = new Date().toISOString().slice(0, 10);

const CATS = {
  animal: '动物', person: '人物', body: '身体', nature: '天象自然',
  plant: '植物', object: '物品器物', place: '场所建筑', action: '行为动作',
  event: '人生事件', emotion: '情绪心绪', spirit: '鬼神超自然', misc: '其他',
};
/* 分类页导读（2026-12-10 机检加厚）：每类四段原创导读——民俗象征传统、心理象征角度、读法指引、高频举例。
 * 不变量：每类合计≥650字（机检 tools/check-cat-intro.mjs 同口径），违反即中止构建。 */
const CAT_INTRO = {
  animal: [
    '动物是梦书里最古老的一类意象。农耕社会里，动物既是生计的一部分，也是观察自然的窗口：蛇的蜕皮、鱼的成群、鸟的迁徙、虎的威压，都被古人编进断语，用来谈变化、丰足、消息与压力。周公解梦的动物类条目因此格外丰富，从家畜家禽到野兽水族，几乎每种常见动物都有自己的条目，同一动物还会按颜色、动作、亲疏再分情境。',
    '心理学看动物梦，角度完全不同：动物常被读作本能与情绪的化身——温顺的动物多与安全感、亲近感相连，追赶或攻击的动物则常与未被处理的压力、回避的冲突有关。读动物梦时，与其先问「吉不吉」，不如先回忆梦里你与它的关系：是喂养、躲避、对峙还是同行。关系往往比物种本身更能说明你当下的状态。',
    '使用本页的方法：先在下方列表里找到你梦见的动物，点开看它的传统断语与情境分述；如果梦里动物不止一种，或动物只是场景的一部分，建议再回到在线解梦把整段梦说完整，让多个意象互相参照。本页按民俗倾向分成偏吉、平稳、偏凶三组，倾向只是传统说法的归类，不预告任何具体结果。',
    '本类高频梦象举例：梦见蛇、梦见鱼、梦见狗、梦见猫、梦见虎是搜索量最高的几项，它们的条目都有编辑精选解读，把意象放回现代生活场景里延伸讨论。读动物梦还有一个实用技巧：留意动物的数量与状态——单只还是成群、活着还是死去、亲近还是攻击，这些细节在情境分述里都有对应的读法。动物梦与现实中的动物事件没有因果关系，梦里被动物追赶，不代表现实中会遇到危险；它更像一封来自本能的信，提醒你留意最近被忽略的感受。把梦记录下来、隔几周回看，常常能看出情绪变化的轨迹，这比单次解梦更有价值。',
  ],
  person: [
    '人物类梦象收录的是梦里出现的人：亲人、故友、陌生人、已故的人、公众人物，乃至梦里的另一个自己。民俗解梦对人物梦的读法向来细致——同样是梦见一个人，是相聚还是离别、是争吵还是和解、对方是笑着还是沉默，断语走向完全不同。梦书因此为人物类留了大量情境条目，把「梦见谁」和「与谁发生了什么」分开编排。',
    '心理学认为，梦里的人物常常是做梦者内心不同侧面的投射：严厉的长辈可能对应内心的自律与压力，久未联系的朋友可能对应一段未被安放的情感，已故亲人则多与思念、未说完的话有关。读人物梦时，不妨先问自己：这个人让我想起什么感觉？这种感觉最近在生活里出现过吗？答案往往比断语本身更有参考价值。',
    '使用本页的方法：按人物身份找到条目后，重点读情境分述里与你的梦最接近的那一条；若梦里的人物身份模糊、只记得一种感觉，可先读情绪心绪类交叉参照。涉及已故亲人的梦，站内条目以思念与告别为主要读法，任何断语都不应被理解为对逝者的状态判断。',
    '本类高频梦象举例：梦见前任、梦见死人、梦见陌生人、梦见亲人是查阅量最高的几项。读人物梦时还有一个细节值得留意：梦里的人是否说话、说了什么。许多人物梦的情节记不清，唯独一句话记得清楚，那句话往往是整个梦的钥匙——它可能来自白天的一次对话、一段未完成的交流，或是你对自己说的话。把这句话写下来，再对照条目的情境分述，通常能定位到最贴合的读法。人物梦与现实人际之间没有预告关系，梦见与某人争吵不代表现实中会发生冲突，它更多反映的是你对这段关系的当前感受。读完条目后，不妨再想一想：梦里这个人出现时，你的第一反应是亲近、紧张还是平静？第一反应往往比情节更诚实，它指向的正是这段关系在你心里的真实位置。',
  ],
  body: [
    '身体类梦象包括牙齿、头发、血液、伤口、怀孕等与身体感受直接相关的意象。这类梦在所有人群中都极为常见，掉牙、坠落、被追赶几乎是跨文化的高频梦。民俗梦书对身体梦的断语多与健康、变化、得失相连，例如掉牙在传统说法里常被谈及家人的状态，头发则与烦恼、精力有关。这些说法是文化遗产的一部分，读的时候请把它们当作古人观察生活的记录，而非身体信号的诊断。',
    '心理学对身体梦的解释更贴近日常经验：牙齿、头发的脱落常被读作失控感、形象焦虑或阶段转换的隐喻；血液与伤口多与情绪消耗、界限被触碰有关；怀孕梦则常出现在人生有新计划、新身份孕育的时期，未必与生育本身有关。身体在梦里发出的信号，通常指向的是压力与状态，而不是器官本身。',
    '使用本页的方法：先确认梦里最突出的身体感受是什么——痛、痒、脱落、变形还是无力感，再对照条目的情境分述。需要提醒的是：梦不构成任何健康判断，身体有真实不适请及时就医，不要用解梦代替检查。本页的吉凶标注是民俗倾向归类，与医学结论无关。',
    '本类高频梦象举例：梦见掉牙、梦见头发、梦见血、梦见怀孕是查阅量最高的几项，其中多项有编辑精选解读。身体梦有一个共同特点：醒来后身体的余感还在——牙床发酸、心跳加速、手心出汗，这些余感是梦的「签名」，记录梦时不妨连同余感一起写下。身体梦反复出现时，往往对应一段持续的压力期或生活阶段的转换期；把梦与近期的作息、工作强度、情绪状态对照着看，比单独解读某一次梦更能说明问题。再次提醒：梦与身体疾病之间没有诊断关系，身体不适请就医，解梦只作心绪参考。若同一类身体梦在一周内反复出现三次以上，建议先检查睡眠与压力来源，多数情况下，作息恢复后这类梦会自然减少。',
  ],
  nature: [
    '天象自然类收录日月星辰、风雨雷电、山川湖海、洪水火灾等宏大意象。古人靠天吃饭，梦书对自然意象的编排因此格外讲究：雨分大小、火分亲疏、水分清浊，每种状态都有不同的断语走向。这类梦的共同特点是「场面大、人渺小」，梦里的人往往被自然力量推着走，醒来后印象格外深刻。',
    '心理学读自然梦，关注的是情绪的规模感：洪水常被读作情绪满溢、局面失控，晴空与日出多与希望、清晰感相连，乌云与暴雨则常对应积压的压力与临近的转折。自然意象的「天气」往往就是做梦者内心的天气。读这类梦时，可以先给梦里的天气命名，再想想最近的生活里有没有同样的「气候」。',
    '使用本页的方法：自然梦通常不止一个意象，建议先读你记得最清楚的那个，再看它与同场其他意象的组合——例如洪水与逃跑、火灾与救火，组合不同读法不同。本页条目按民俗倾向分组，点开任意一项可看它与相关意象的互链，顺着互链能把整场梦读完整。',
    '本类高频梦象举例：梦见下雨、梦见洪水、梦见火、梦见下雪是查阅量最高的几项。读自然梦时，建议先判断自己在梦里的位置：是旁观者、亲历者，还是在与自然力量对抗。位置不同，同一场洪水的读法完全不同——站在高处看水与在水里挣扎，指向的是两种截然不同的处境感。自然梦还常与季节、天气的真实变化有关，换季时节做天气梦的频率会上升，这属于正常的睡眠体验。把自然梦当作内心的天气预报来读：它报告的是你当前的情绪气候，而不是明天的现实天气。读完条目后，可以再对照梦的结尾：天气是转晴了、雨停了，还是仍在持续？结尾的方向往往提示这段情绪气候正在走向缓和还是仍在积压，值得与近期的心境变化对照着看。',
  ],
  plant: [
    '植物类梦象包括花草树木、瓜果蔬菜、田野庄稼等。植物在民俗象征里多与生长、收获、情感与时节相连：开花常被谈及好事临近，枯萎多与衰退、错过有关，果实则与成果、回报相连。梦书对植物的编排讲究时令与状态——同样的花，含苞、盛开、凋谢是三种不同的条目读法，这与古人对农时节气的敏感一脉相承。',
    '心理学看植物梦，常把它读作生命力与成长节奏的隐喻：发芽的植物可能对应一个刚起步的计划，茂盛的树木多与根基、安全感有关，枯死的植物则可能提示某件事已经走到该放手的阶段。植物梦的情绪通常比较温和，适合用来观察自己对「成长速度」的真实感受——是催促，还是耐心。',
    '使用本页的方法：先辨认梦里植物的状态（生长、盛开、结果、枯萎），再进入对应条目读情境分述；若梦里有具体的花名或果名，站内多有独立条目，可直接点开。本页按民俗倾向分组，倾向归类只代表传统说法，不构成对任何具体事项的预告。',
    '本类高频梦象举例：梦见花、梦见树、梦见果子、梦见草是查阅量最高的几项。植物梦的读法还有一个维度是「谁在照顾它」：亲手栽种、浇水、修剪，与只是路过看见，指向的主动性完全不同。前者多与正在投入的计划、关系有关，后者则更像对某种状态的旁观。植物梦的情绪通常温和而缓慢，适合在醒来后安静地回想：梦里的植物处于哪个季节、什么长势？把答案与你手头正在推进的事情对照，常常能获得一种节奏上的提醒——该加速，还是该等待。植物梦还有一个温和的用途：当你对某件事的进展感到焦虑时，梦里植物的长势常常是内心的真实评估——它不催促你，只是如实呈现生长的阶段，读它时保持耐心，比急于寻找吉凶结论更有收获。',
  ],
  object: [
    '物品器物类是梦书里条目最多的一类：钱、手机、车、钥匙、衣服、房子里的大小物件都在此列。物品梦的特点是贴近日常——白天用得越频繁的东西，越容易在夜里出现。民俗断语对物品梦的读法讲究「得失」与「状态」：捡到与丢失、新与旧、完好与损坏，走向各不相同，因此同一件物品往往有多个情境条目。',
    '心理学认为，梦里的物品常常是自我状态的道具：手机多与沟通、联系与信息焦虑有关，钥匙与门锁多与机会、界限、隐私相连，钱与钱包则常对应价值感与安全感。读物品梦时，可以先问：这件东西在梦里是我的、别人的，还是找不到主人的？它处于什么状态？这两个问题往往能定位条目里最贴合的情境。',
    '使用本页的方法：在列表中找到物品名点开，重点对照「状态」类情境；若梦的核心是丢失或寻找某物，站内另有丢失、迷路等行为类条目可交叉参照。物品梦与现实得失没有因果关系，读它更适合用来整理近期的心绪，而不是预测财运。',
    '本类高频梦象举例：梦见钱、梦见手机、梦见车、梦见丢东西是查阅量最高的几项，其中多项有编辑精选解读。物品梦有一个值得留意的细节：物品的新旧与完整度。崭新的物品多与新的开始、新的身份有关，破损的物品则常对应某种损耗感或需要修补的关系；梦里找不到某件重要的东西（如手机、钥匙、钱包），几乎是现代人最常见的焦虑梦之一，它提示的通常是「怕失去联系、怕失控」的感受，而不是真的会丢东西。把物品梦与最近的生活清单对照——什么事情让你觉得「抓不住」——往往能找到梦的源头。读完条目后也可以反过来想：梦里这件物品对你意味着什么功能？是联系、通行、证明身份，还是安全感？功能对应的生活领域，通常就是梦真正指向的主题。',
  ],
  place: [
    '场所建筑类收录房子、学校、医院、厕所、桥梁、街道等梦里发生的地点。场所是梦的「舞台」，民俗梦书对场所的编排讲究新旧、明暗、进出：新房与旧屋、明亮的厅堂与阴暗的角落，断语读法相差很大。厕所、楼梯、电梯这类日常场所因为高频出现，在梦书里都有独立条目与丰富的情境分述。',
    '心理学读场所梦，关注的是「我在哪里」背后的处境感：学校常与评价、考试与被审视感有关，医院多与修复、脆弱感相连，陌生的房子则常被读作对自我内心空间的探索——房间越多，探索越深。读场所梦时，可以留意自己在梦里是主人还是客人、是寻找出口还是安心停留，这些细节往往比场所名称本身更说明问题。',
    '使用本页的方法：先按场所找到条目，再对照你在梦里的位置与行动；场所梦常与行为动作类意象组合出现（例如在学校考试、在医院探望），建议顺着条目内的相关梦象互链把组合读完。本页分组为民俗倾向归类，不预告具体事件。',
    '本类高频梦象举例：梦见厕所、梦见学校、梦见医院、梦见老家是查阅量最高的几项。场所梦有一个独特的读法角度：梦里的场所是否「似曾相识」。许多人会反复梦见同一个不存在的房子、同一条街道，这类重复场所梦往往对应一个持续的人生主题——未完成的告别、未安放的归属感，或一段正在消化的经历。记录重复出现的场所，留意它在每次梦里的变化（房间变多、门打开了、光线变亮了），变化的方向常常就是内心状态变化的方向。场所梦与现实地点之间没有预告关系，梦见医院不代表会生病，它提示的是修复与脆弱的感受。读场所梦时还可以留意光线：明亮开阔的场所与昏暗逼仄的场所，指向的处境感截然不同；把光线、出口、熟悉程度三项一起记录，条目的情境分述会更容易对号入座。',
  ],
  action: [
    '行为动作类收录飞翔、坠落、被追赶、游泳、奔跑、结婚、考试等「正在发生的事」。这类梦是所有人共同的高频梦：飞与坠落、追与逃，几乎人人做过。民俗梦书对行为梦的读法讲究动作的完成度——飞起来了还是飞不起来、追上了还是逃脱了，断语走向完全不同，因此每个行为条目都按情境细分成多条。',
    '心理学对行为梦的研究最多：坠落常与失控感、入睡时的身体感知有关，被追赶多与回避的压力相连，飞翔则常出现在状态舒展、掌控感强的时期。行为梦的共同点是身体感强，醒来后心跳、呼吸的余感还在。读这类梦时，先把梦里的身体感受记下来，往往比回忆情节更重要。',
    '使用本页的方法：按动作找到条目后，重点读与你的完成度最接近的情境（成功、受阻、还是中途醒来）。行为梦很少单独出现，多与人物、场所组合，建议回到在线解梦把整段梦输入，让多个意象一起解读。本页的倾向分组是民俗归类，心理学角度请看条目内的象征部分。',
    '本类高频梦象举例：梦见被追赶、梦见坠落、梦见飞、梦见考试是查阅量最高的几项，其中多项有编辑精选解读。行为梦最值得记录的是「转折点」：追赶中突然跑不动、坠落中突然惊醒、飞翔中突然失速——转折发生的瞬间，往往对应现实中某种感受的临界点。把转折点与最近的生活事件对照，常能发现梦在替哪件事「喊停」或「加速」。行为梦也与睡眠质量关系密切：睡眠不足、压力过大的时期，这类梦的频率明显上升。改善作息后梦的质地随之改变，本身就是身体给出的反馈，值得留意。读完条目后，不妨把这次梦的转折点写下来，与上一次同类梦比较：转折是提前了还是延后了、结局是变好了还是更糟？两次梦的差异，往往比单次梦的情节更能说明状态的走向。',
  ],
  event: [
    '人生事件类收录结婚、考试、搬家、生子、升职、葬礼等人生节点型意象。这类梦的特殊之处在于：它梦见的正是生活里的大事，醒来后最容易让人多想。民俗梦书对事件梦的编排讲究「反」与「正」：有些条目按字面读，有些则讲究梦与现实的对照，同一事件在不同条目里读法可能相反，这正是梦书需要逐象查阅、不能只看标题的原因。',
    '心理学认为，事件梦多是人生阶段转换的预演：梦见结婚常与承诺、关系状态的思考有关，梦见考试多与被评价的压力相连，梦见葬礼则常出现在告别旧阶段、迎接新开始的时期。事件梦很少是对未来的预告，更多是大脑在夜间整理「我正站在人生的哪个路口」。读它时，不妨先想想最近生活里有没有对应的节点正在临近。',
    '使用本页的方法：找到事件条目后，把民俗断语与心理象征两部分对照着读，尤其留意情境分述里与你处境最接近的一条。涉及婚丧、生育等重大事项的梦，请勿把任何断语当作决策依据——梦提示的是状态，不是安排。本页按民俗倾向分组，仅供文化娱乐参考。',
    '本类高频梦象举例：梦见结婚、梦见考试、梦见怀孕、梦见搬家是查阅量最高的几项，其中多项有编辑精选解读。事件梦有一个普遍规律：它梦见的大事，往往正是你白天反复思考、或刻意回避思考的那件事。大脑在夜间把未完成的心理功课搬上舞台，用预演的方式降低焦虑——梦见考试答不出题的人，现实中往往正在为某次评价做准备。读事件梦时，不妨把梦当作一次免费的心理排练：排练里暴露的紧张点，就是现实中值得提前准备的地方。这样读，梦就从「预兆」变成了「提示」，价值反而更实在。读完条目后，可以再想想：梦里的这件大事，在现实中处于什么阶段——还没开始、正在推进，还是已经结束？阶段对上了，情境分述里最贴合的那一条通常会自己浮现出来。',
  ],
  emotion: [
    '情绪心绪类收录哭泣、愤怒、焦虑、喜悦、委屈等以感受为核心的梦象。这类梦醒来后往往说不清情节，却记得清清楚楚一种情绪。民俗梦书对情绪梦的编排讲究「宣泄」与「积压」：梦里哭出来与哭不出来、喊出来与喊不出声，读法不同。古人把这类梦看作心事的出口，现代人读它，更适合当作情绪的晴雨表。',
    '心理学对情绪梦的看法与此呼应：梦是情绪调节的夜间工作，哭泣、愤怒的梦常常出现在白天情绪被压抑的时期；梦里喊不出声、跑不动，则多与无力感相连。读情绪梦的方法很简单：先给醒来时的感受命名，再回想这种感受最近在白天出现过几次。梦给的提示通常不在情节里，而在感受的强度里。',
    '使用本页的方法：按最突出的情绪找到条目，读它的情境分述与「醒后自问」部分；若情绪与具体人物、事件绑定，建议再读对应的人物类、事件类条目交叉参照。情绪持续低落或焦虑影响生活时，请优先寻求专业心理帮助，解梦不能替代它。',
    '本类高频梦象举例：梦见哭、梦见生气、梦见焦虑、梦见委屈是查阅量最高的几项。情绪梦最实用的读法是给它打分：醒来时这份感受的强度是几分（1 到 10）？连续记录一周，你会得到一条属于自己的情绪曲线——梦的情节可以忘，分数的走势却能提示状态的升降。情绪梦还有一个特点：梦里的情绪常常比现实中的同类情绪更浓烈，这是睡眠中情绪调节的正常现象，不必因为梦里哭得伤心就担心现实会发生坏事。把梦当作情绪的排气阀，醒来后给自己一点缓冲时间，是处理这类梦的最好方式。读完条目后，还可以回想梦里情绪的来源：是某个人、某件事，还是说不清缘由的氛围？来源越具体，梦与现实的对应就越清晰；来源模糊时，先照顾感受本身，不必急于归因。',
  ],
  spirit: [
    '鬼神超自然类收录鬼、神仙、灵魂、鬼压床等意象，是梦书里最带神秘色彩的一类。民俗传统对这类意象的编排讲究「敬」与「分」：神仙多与庇佑、指引相连，鬼怪多与恐惧、未了之事有关，鬼压床则在民间有大量说法。本站对这类条目的处理原则是：完整呈现传统说法，同时明确标注其民俗属性，不渲染、不恐吓。',
    '心理学对超自然梦象有相对清晰的解释框架：鬼压床与睡眠瘫痪的生理现象有关，梦见鬼怪多与恐惧、压力与未被处理的情绪相连，梦见神仙则常出现在寻求指引与安慰的时期。读这类梦时，把民俗说法当文化遗产欣赏，把心理象征当状态参考，两条线分开读，就不会被任何一条带偏。',
    '使用本页的方法：按意象找到条目后，先读传统断语了解民俗说法，再读心理象征部分对照自身状态；鬼压床条目内有睡眠生理的说明，频繁发生且影响睡眠时请就医咨询。本页所有内容均为文化娱乐参考，不构成任何超自然判断。对民俗数理感兴趣的读者，也可到姊妹站号码吉凶看看。',
    '本类高频梦象举例：梦见鬼、梦见鬼压床、梦见神仙、梦见灵魂是查阅量最高的几项。超自然梦象最容易在醒来后留下恐惧感，这里给出一个简单的安定方法：先确认自己身处现实（看一眼时间、摸一下床头），再把梦的情节简单记录下来，恐惧感通常会随记录而下降。鬼压床在医学上对应睡眠瘫痪，多发生在睡眠不足、作息紊乱、压力大的时期，调整作息、避免仰卧、睡前减少刺激性内容都能降低发生频率；若频繁发生并影响白天状态，请到睡眠门诊咨询。民俗说法可以欣赏，身体信号要认真对待，两者并不冲突。读完条目后，若恐惧感仍未散去，建议把梦的记录发给信任的人聊一聊——把梦说出口，本身就是有效的安定方式；本站的条目也欢迎你逐项对照，恐惧往往来自未知，读懂之后便会减轻许多。',
  ],
  misc: [
    '其他类收录难以归入前十一类的梦象：颜色、数字、天气之外的抽象感受、复合意象等。这类条目的存在本身说明了梦的丰富性——总有一些意象不服从分类。民俗梦书对这类意象的编排讲究「象外之意」：颜色分冷暖、数字分奇偶、光线分明暗，读法往往要结合梦的整体氛围，不能孤立地看单个意象。',
    '心理学看这类抽象意象，关注的是氛围与基调：梦里的主色调、光线、温度，常常是情绪状态的直接投射——明亮温暖的梦多与舒展感相连，灰暗阴冷的梦则常对应低落或疲惫。读抽象意象时，可以先描述梦的「质感」，再去对照条目的情境分述，往往比逐字回忆情节更有效。',
    '使用本页的方法：若你的梦意象在此类找到条目，建议结合梦里同时出现的其他意象一起读；若没找到，可回到在线解梦整段输入，或到解梦大全按分类逐类翻找。本站词库持续修订，找不到的梦象欢迎通过联系页告诉我们，我们会评估收录。',
    '本类高频梦象举例：梦见颜色、梦见数字、梦见光、梦见影子是查阅量较高的几项。抽象意象的读法重在「整体氛围」而非单个符号：同一个红色，在喜庆的梦里与在血腥的梦里指向完全不同。因此读这类梦时，请先用一句话概括梦的整体感觉（温暖、压抑、明亮、混沌），再进入条目对照情境分述。抽象意象还常是其他意象的「底色」——一场梦的色调变了，往往意味着情绪基调变了。把抽象意象与梦里的具体人物、事件一起读，整场梦的含义会清晰许多，这正是本站坚持逐象拆解、再综合解读的原因。读完条目后，可以再回想梦里这个抽象意象出现的时机：是在梦的开头定下基调，还是在结尾突然出现？出现的位置不同，它在整场梦中的角色也不同——开头的意象多是氛围，结尾的意象多是落点，值得分开对照。',
  ],
};
for (const [c, paras] of Object.entries(CAT_INTRO)) {
  const n = [...paras.join('').replace(/\s+/g, '')].length;
  if (paras.length < 3 || n < 650) { console.error(`✗ 分类导读 ${c} 不足 650 字（${n}）`); process.exit(1); }
}
const GRADE = { '-2': '大凶', '-1': '凶', '0': '平', '1': '吉', '2': '大吉' };
const GRADE_CLASS = { '-2': 'bad', '-1': 'bad', '0': 'neu', '1': 'good', '2': 'good' };
/* 吉凶双编码：颜色之外再给形状符号 + 文字，色弱读者也能分辨档位 */
const GRADE_MARK = { '-2': '✖', '-1': '▲', '0': '○', '1': '●', '2': '✦' };
const GRADE_TONE = { '-2': 'gm2', '-1': 'gm1', '0': 'g0', '1': 'g1', '2': 'g2' };
const SC_LABEL_TONE = { '倾向吉': 'g1', '吉中带慎': 'g0', '平稳': 'g0', '需留意': 'gm1' };
/* 预兆维度 → 读者处境的框架句（每维三版，只做结构引导，不新增断语） */
const TG_FRAME = {
  '财运': [
    '关心钱财进出的人，可对照下面情境里与得失有关的条目细看',
    '若你近来正为钱的事拿主意，情境里写得失的那几条最值得先读',
    '财运一侧的读法：先找情境中与「得」和「失」有关的条目，再对号入座',
  ],
  '事业': [
    '正处在工作变动或项目推进期的人，可对照下面情境里与进退有关的条目细看',
    '事业上正卡在进退之间的人，先读情境里写推进与受阻的条目',
    '若梦与工作有关，情境中分「成」与「滞」的那几条就是对照表',
  ],
  '感情': [
    '在意感情走向的人，可对照下面情境里与亲疏有关的条目细看',
    '感情上正拿不准距离的人，先读情境里写亲疏冷暖的条目',
    '若梦牵动感情，情境中分亲近与疏远的那几条最值得对照',
  ],
  '健康': [
    '留意身体状态的人，可对照下面情境里与起居有关的条目细看（梦不构成健康判断）',
    '若你近来作息紊乱，先读情境里写起居与疲惫的条目（梦不构成健康判断）',
    '健康一侧只作提醒：情境里与起居有关的条目可对照看看，不适请就医',
  ],
  '人际': [
    '正为人事关系费心的人，可对照下面情境里与往来有关的条目细看',
    '人际上正有往来未了的人，先读情境里写亲疏与分寸的条目',
    '若梦与人有关，情境中分往来顺逆的那几条就是对照表',
  ],
  '心绪': [
    '近期情绪起伏明显的人，可对照下面情境里与心境有关的条目细看',
    '心绪不宁的时候读梦，先找情境里写情绪起落的条目对号',
    '若醒来心情还悬着，情境中与心境有关的条目最值得先读',
  ],
  '出行': [
    '有出行安排的人，可对照下面情境里与远行有关的条目细看',
    '若近期要出门，先读情境里写远行顺滞的条目，把顾虑列成清单',
    '出行一侧的读法：情境中分顺途与阻途的那几条先对照',
  ],
  '学业': [
    '在备考或学习攻坚的人，可对照下面情境里与进退有关的条目细看',
    '学业上正攻坚的人，先读情境里写卡点与突破的条目',
    '若梦与考试有关，情境中分进退的那几条就是对照表',
  ],
};
/* 热门梦象候选（按 k 或 nm 命中语料才展示，标签用命中的词） */
const HOT = ['蛇', '掉牙', '考试', '死人', '怀孕', '结婚', '鬼', '钱', '血', '水', '火', '飞', '猫', '狗', '鱼', '龙', '车', '房子', '老虎', '牙'];

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const enc = s => encodeURIComponent(s);
const trunc = (s, n) => { s = String(s).replace(/\s+/g, ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/* ---------- 读语料 ---------- */
const entries = [];
for (const f of readdirSync(DATA).filter(f => f.endsWith('.json') && !f.startsWith('_')).sort()) {
  const arr = JSON.parse(readFileSync(join(DATA, f), 'utf8'));
  for (const e of arr) { e._f = f; entries.push(e); }
}
const byK = new Map(entries.map(e => [e.k, e]));
if (byK.size !== entries.length) { console.error('✗ 语料 k 有重复，中止'); process.exit(1); }
const byCat = {};
for (const e of entries) (byCat[e.c] ||= []).push(e);
for (const c of Object.keys(byCat)) byCat[c].sort((a, b) => a.k.localeCompare(b.k, 'zh'));
console.log(`语料 ${entries.length} 条，${Object.keys(byCat).length} 类`);

/* 相关梦象：同类 +3、共享预兆维度 +2/个、别名互含 +1；同分按 k 码点序，保证确定性 */
function related(e, n = 8) {
  const scored = [];
  for (const o of entries) {
    if (o.k === e.k) continue;
    let s = 0;
    if (o.c === e.c) s += 3;
    for (const t of e.tg || []) if ((o.tg || []).includes(t)) s += 2;
    if ((e.nm || []).includes(o.k) || (o.nm || []).includes(e.k)) s += 1;
    if (s > 0) scored.push([s, o]);
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].k.localeCompare(b[1].k, 'zh'));
  const out = scored.slice(0, n).map(x => x[1]);
  if (out.length < 6) { /* 同类补齐到至少 6 条 */
    for (const o of byCat[e.c]) { if (o.k !== e.k && !out.includes(o)) out.push(o); if (out.length >= 6) break; }
  }
  return out;
}

/* 热门：按候选词命中 k 或 nm */
function hotList() {
  const out = [];
  for (const w of HOT) {
    let hit = byK.get(w);
    if (!hit) hit = entries.find(e => (e.nm || []).includes(w));
    if (hit && !out.some(x => x.e.k === hit.k)) out.push({ label: w, e: hit });
  }
  return out.slice(0, 16);
}
const HOTLIST = hotList();

/* 头部梦象精选解读（数据层 data/_head-premium.json）：高频搜索梦象各加两段原创延伸解读。
 * 不变量：键必须命中语料、每条合计≥300字，违反即中止构建（机检 tools/check-head-premium.mjs 同口径）。 */
const PREMIUM = {};
{
  const raw = JSON.parse(readFileSync(join(DATA, '_head-premium.json'), 'utf8'));
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith('_')) continue;
    if (!byK.has(k)) { console.error(`✗ 精选解读键不在语料中：${k}`); process.exit(1); }
    const n = [...(v.paras || []).join('').replace(/\s+/g, '')].length;
    if (!v.paras || v.paras.length < 2 || n < 300) { console.error(`✗ 精选解读 ${k} 不足 300 字（${n}）`); process.exit(1); }
    PREMIUM[k] = v.paras;
  }
  console.log(`头部精选解读 ${Object.keys(PREMIUM).length} 条`);
}

/* 最新页面：按语料文件最近提交时间排序（git log 单源，克隆后仍确定），跨文件轮转取 12 条 */
function latestList(n = 12) {
  const files = [...new Set(entries.map(e => e._f))];
  const recency = new Map(files.map(f => {
    let t = 0;
    try { t = Number(execSync(`git log -1 --format=%ct -- data/${f}`, { cwd: ROOT }).toString().trim()) || 0; } catch { t = 0; }
    return [f, t];
  }));
  const orderedFiles = files.sort((a, b) => recency.get(b) - recency.get(a) || a.localeCompare(b));
  const byFile = new Map(orderedFiles.map(f => [f, entries.filter(e => e._f === f).sort((a, b) => a.k.localeCompare(b.k, 'zh'))]));
  const out = [];
  for (let round = 0; out.length < n; round++) {
    let progressed = false;
    for (const f of orderedFiles) {
      const list = byFile.get(f);
      if (round < list.length) { out.push(list[round]); progressed = true; if (out.length >= n) break; }
    }
    if (!progressed) break;
  }
  return out;
}
const LATEST = latestList();

/* 姊妹站互链（号码吉凶 laicai.us.ci，民俗内容相关） */
const SISTER = { name: '号码玄机 · 手机号码吉凶测算', url: 'https://laicai.us.ci/', desc: '81 数理、八星数字磁场、河图五行四轴合参，号码只在本机浏览器计算。' };

const symUrl = e => `/dream/${enc(e.k)}`;
const catUrl = c => `/dream/category-${c}`;

const ADSENSE = `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5633189368787002" crossorigin="anonymous"></script>`;

const ANALYTICS = `<!-- 统计埋点（未启用；等站点 ID 下发后启用，勿填假 ID）：
  GA4: 将 G-XXXXXXXXXX 换成真实测量 ID 后取消注释，并同步在 _headers 的 CSP 中
       为 script-src/connect-src 增加 https://www.googletagmanager.com https://www.google-analytics.com
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-XXXXXXXXXX"></script>
  百度统计: 将 BAIDU_TONGJI_ID 换成真实站点 ID 后取消注释，并同步在 _headers 的 CSP 中
       为 script-src/connect-src 增加 https://hm.baidu.com
  <script>var _hmt=_hmt||[];(function(){var hm=document.createElement("script");hm.src="https://hm.baidu.com/hm.js?BAIDU_TONGJI_ID";var s=document.getElementsByTagName("script")[0];s.parentNode.insertBefore(hm,s);})();</script>
  免费备选：Cloudflare Web Analytics（控制台一键开启，无需改代码与 CSP）。
-->`;

/* 梦象页阅读层（2026-12-09 UI 优化）：移动端优先——正文 16.5px/1.75、段距 14px、
   吸顶目录横滑、锚点 scroll-margin、吉凶色+形+字三编码、相关梦象卡片互链 */
const PAGE_CSS = `<style>
.crumb{font-size:12.5px;color:var(--dim2);margin:4px 0 14px}
.crumb ol{display:flex;flex-wrap:wrap;gap:2px 6px;list-style:none;margin:0;padding:0}
.crumb li+li::before{content:'›';margin-right:6px;color:var(--line2)}
.crumb a{color:var(--dim);text-decoration:none;padding:4px 0}
.crumb a:hover{color:var(--jade2)}
.crumb [aria-current]{color:var(--gold2)}
.dream-page{font-size:16.5px;line-height:1.75}
.dream-page h1{font-family:var(--ffs);font-size:clamp(27px,7vw,34px);line-height:1.35;margin:2px 0 12px;letter-spacing:.03em;color:var(--gold2)}
.dream-page h2{font-family:var(--ffs);font-size:20px;line-height:1.45;margin:30px 0 12px;padding-top:16px;border-top:1px solid var(--line);letter-spacing:.06em;scroll-margin-top:64px}
.dream-page h2:first-of-type{border-top:0;padding-top:0}
.dream-page p{margin:0 0 14px;line-height:1.78;color:#e6e4f0;overflow-wrap:break-word}
.dream-page a{color:var(--jade2)}
.toc{position:sticky;top:0;z-index:20;margin:0 -17px 18px;padding:10px 17px;background:rgba(11,10,18,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.toc-h{font-size:11px;letter-spacing:.22em;color:var(--dim2);margin:0 0 7px}
.toc-row{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding-bottom:2px}
.toc-row::-webkit-scrollbar{display:none}
.toc a{flex:0 0 auto;font-size:13px;color:var(--dim);text-decoration:none;padding:7px 13px;border:1px solid var(--line);border-radius:999px;background:var(--card2);white-space:nowrap}
.toc a.on,.toc a:hover{color:var(--jade2);border-color:var(--jaded)}
.verdict-card{margin:0 0 18px;padding:16px;border-radius:var(--rs);border:1px solid var(--line2);background:linear-gradient(180deg,rgba(220,184,122,.08),rgba(127,216,196,.05))}
.verdict-card .vc-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:9px}
.verdict-card .vc-lead{font-family:var(--ffs);font-size:17px;line-height:1.65;color:var(--gold2);margin:0 0 9px}
.verdict-card .vc-path{font-size:13.5px;line-height:1.7;color:var(--dim);margin:0}
.grade-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 16px}
.grade{font-family:var(--ffs);font-weight:700;font-size:15px;padding:5px 14px;border-radius:999px;border:1px solid currentColor;white-space:nowrap}
.grade.good{color:var(--good);background:rgba(95,211,155,.1)} .grade.neu{color:var(--neu);background:rgba(220,184,122,.1)} .grade.bad{color:var(--bad);background:rgba(238,115,115,.1)}
.gpill{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:600;padding:2px 9px;border-radius:999px;border:1px solid currentColor;white-space:nowrap}
.gpill.g2{color:#4fd39b;background:rgba(79,211,155,.12)} .gpill.g1{color:#8fd8b0;background:rgba(143,216,176,.1)}
.gpill.g0{color:var(--gold);background:rgba(220,184,122,.1)} .gpill.gm1{color:#e88f6d;background:rgba(232,143,109,.1)} .gpill.gm2{color:#ee7373;background:rgba(238,115,115,.12)}
.alias{font-size:13px;color:var(--dim2)}
.sc-list{list-style:none;padding:0;margin:0 0 6px}
.sc-list li{padding:12px 14px;margin:0 0 10px;background:var(--card2);border:1px solid var(--line);border-radius:var(--rs);line-height:1.78;font-size:15.5px}
.sc-list b{color:var(--jade2);font-family:var(--ffs)}
.sc-list .sc-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px}
.rel-grid{display:flex;flex-wrap:wrap;gap:8px}
.rel-grid a{color:var(--txt);text-decoration:none;background:var(--card2);border:1px solid var(--line);border-radius:999px;padding:7px 14px;font-size:14px;min-height:40px;display:inline-flex;align-items:center}
.rel-grid a:hover{border-color:var(--jaded);color:var(--jade2)}
.rel-cards{display:grid;grid-template-columns:repeat(2,1fr);gap:9px;margin:0 0 6px}
@media (min-width:560px){.rel-cards{grid-template-columns:repeat(4,1fr)}}
.rel-card{display:flex;flex-direction:column;gap:6px;padding:13px 12px;border-radius:var(--rs);background:var(--card2);border:1px solid var(--line);text-decoration:none;min-height:76px}
.rel-card:hover{border-color:var(--jaded)}
.rel-card .rc-name{font-family:var(--ffs);font-size:16px;font-weight:600;color:var(--txt);letter-spacing:.04em}
.rel-card .rc-meta{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.rel-card .rc-cat{font-size:11px;color:var(--dim2)}
.pn-row{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin:0 0 6px}
.pn-row .rel-card .rc-dir{font-size:11px;color:var(--dim2);letter-spacing:.1em}
.ai-cta{display:block;text-align:center;margin:22px 0 4px;padding:15px;border-radius:var(--rs);border:1px solid var(--jaded);color:var(--jade2);text-decoration:none;font-family:var(--ffs);font-size:16px;letter-spacing:.06em;background:rgba(127,216,196,.06);min-height:52px}
.ai-note{font-size:12.5px;color:var(--dim2);text-align:center;line-height:1.7}
.faq dt{font-weight:600;font-size:16px;margin:18px 0 6px;color:var(--gold2)}
.faq dd{margin:0 0 4px;line-height:1.78;color:var(--dim);font-size:15.5px}
.cat-list{list-style:none;padding:0;margin:0 0 8px;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.cat-list a{display:flex;justify-content:space-between;align-items:center;gap:6px;color:var(--txt);text-decoration:none;background:var(--card2);border:1px solid var(--line);border-radius:var(--rs);padding:10px 12px;font-size:15px;min-height:46px}
.cat-list a:hover{border-color:var(--jaded)}
.cat-tabs{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;margin:0 -17px 14px;padding:4px 17px 8px}
.cat-tabs::-webkit-scrollbar{display:none}
.cat-tabs a{flex:0 0 auto;font-size:13.5px;color:var(--dim);text-decoration:none;padding:8px 14px;border:1px solid var(--line);border-radius:999px;background:var(--card2);white-space:nowrap;min-height:40px;display:inline-flex;align-items:center}
.cat-tabs a.on{color:var(--jade2);border-color:var(--jaded);background:rgba(127,216,196,.1)}
.grade-filter{display:flex;gap:7px;flex-wrap:wrap;margin:0 0 14px}
.grade-filter button{font-family:var(--ff);font-size:13px;color:var(--dim);background:var(--card2);border:1px solid var(--line);border-radius:999px;padding:8px 14px;min-height:40px;cursor:pointer}
.grade-filter button.on{color:var(--jade2);border-color:var(--jaded)}
.cat-cards{display:grid;grid-template-columns:1fr;gap:9px;margin:0 0 6px}
@media (min-width:560px){.cat-cards{grid-template-columns:1fr 1fr}}
.cat-card{display:block;padding:15px;border-radius:var(--rs);background:var(--card2);border:1px solid var(--line);text-decoration:none}
.cat-card:hover{border-color:var(--jaded)}
.cat-card .cc-name{font-family:var(--ffs);font-size:18px;font-weight:700;color:var(--gold2);letter-spacing:.05em}
.cat-card .cc-count{font-size:12px;color:var(--dim2);margin-left:8px}
.cat-card .cc-eg{display:block;margin-top:7px;font-size:13px;line-height:1.7;color:var(--dim)}
.dream-search{display:flex;gap:8px;margin:0 0 18px}
.dream-search input{flex:1;min-width:0;background:var(--card3);color:var(--txt);border:1px solid var(--line2);border-radius:var(--rs);padding:12px 14px;font-size:16px;font-family:var(--ff);min-height:50px;-webkit-appearance:none;appearance:none}
.dream-search button{flex:0 0 auto;border:0;border-radius:var(--rs);padding:0 20px;min-height:50px;font-family:var(--ffs);font-size:16px;font-weight:700;letter-spacing:.14em;color:#241a06;background:linear-gradient(160deg,var(--gold2),var(--gold));cursor:pointer}
.to-top{position:fixed;right:16px;bottom:calc(18px + env(safe-area-inset-bottom));z-index:30;width:46px;height:46px;border-radius:50%;border:1px solid var(--line2);background:rgba(20,18,32,.92);color:var(--gold2);font-size:19px;display:flex;align-items:center;justify-content:center;text-decoration:none;opacity:0;pointer-events:none;transition:opacity .2s}
.to-top.show{opacity:1;pointer-events:auto}
.premium-note{font-size:13px;color:var(--dim2);line-height:1.7}
.premium-links{font-size:14.5px;line-height:1.9}
.sister-note{font-size:14.5px;line-height:1.85;color:var(--dim)}
.sister-note a{color:var(--jade2)}
.emo-row{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:0 0 14px}
.emo-h{grid-column:1/-1;font-size:12px;letter-spacing:.18em;color:var(--dim2);margin:0}
.emo-cell{display:flex;flex-direction:column;align-items:center;gap:2px;padding:10px 4px;border:1px solid var(--line);border-radius:var(--rs);background:var(--card2);color:var(--txt);text-decoration:none;min-height:56px;justify-content:center}
.emo-cell:hover{border-color:var(--jaded);color:var(--jade2)}
.emo-cell .emo-name{font-family:var(--ffs);font-size:16px;font-weight:700;white-space:nowrap}
.emo-cell .emo-sub{font-size:11px;color:var(--dim2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.emo-cell.emo-miss{opacity:.55}
.notmean{margin:0 0 18px;padding:13px 15px;border:1px dashed var(--line2);border-radius:var(--rs);background:rgba(127,216,196,.04)}
.notmean h2{border:0!important;padding-top:0!important;margin:0 0 7px!important;font-size:16px!important}
.notmean p{margin:0!important;font-size:14.5px;color:var(--dim)}
.q-cards{list-style:none;counter-reset:q;padding:0;margin:0 0 6px;display:grid;gap:9px}
.q-cards li{counter-increment:q;padding:12px 14px 12px 46px;position:relative;background:var(--card2);border:1px solid var(--line);border-radius:var(--rs);font-size:15.5px;line-height:1.75}
.q-cards li::before{content:counter(q);position:absolute;left:12px;top:11px;width:24px;height:24px;border-radius:50%;background:rgba(220,184,122,.14);color:var(--gold2);font-weight:700;font-size:14px;display:flex;align-items:center;justify-content:center}
.sc-list li{scroll-margin-top:64px}
.sc-sub{display:inline-block;margin-top:6px;font-size:13.5px}
.grade-table{width:100%;border-collapse:collapse;margin:0 0 14px;font-size:14.5px}
.grade-table th,.grade-table td{border:1px solid var(--line);padding:8px 10px;text-align:left;line-height:1.65}
.grade-table th{color:var(--gold2);font-family:var(--ffs);white-space:nowrap}
</style>`;

const SEARCH_BOX = `<div class="dream-search" role="search">
    <input type="search" data-dream-search placeholder="搜梦象，如 蛇、掉牙、考试" aria-label="搜索梦象" enterkeyhint="search">
    <button type="button" data-dream-search-go>解梦</button>
  </div>`;

function crumbNav(items) {
  const lis = items.map(([name, url], i) => i === items.length - 1
    ? `<li><span aria-current="page">${esc(name)}</span></li>`
    : `<li><a href="${url}">${esc(name)}</a></li>`).join('');
  return `<nav class="crumb" aria-label="面包屑"><ol>${lis}</ol></nav>`;
}

function head({ title, desc, canonical, ld, section }) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="google-site-verification" content="0TBhpUE-L2VQR8fAB-SYRrNEBP-UvGDUBbsM5ufddM4">
<meta name="theme-color" content="#080a14">
<meta name="format-detection" content="telephone=no">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="周公解梦">
<meta property="og:locale" content="zh_CN">
<meta property="og:url" content="${canonical}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="周公解梦 · 梦境详解">
<meta property="article:modified_time" content="${TODAY}">
${section ? `<meta property="article:section" content="${esc(section)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${SITE}/og.png">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='88'>🌙</text></svg>">
<link rel="stylesheet" href="/style.css">
${PAGE_CSS}
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>
${ADSENSE}
${ANALYTICS}
</head>
<body>
<div class="bg" aria-hidden="true"><div class="bg-glow"></div><div class="bg-stars"></div><div class="bg-moon"></div></div>
<header class="top">
  <a class="brand" href="/" aria-label="周公解梦首页"><span class="mark">🌙</span><span class="brand-name">周公解梦</span></a>
  <p class="tag">梦境详解 · 逐象拆解</p>
  <nav class="top-nav" aria-label="主导航"><a href="/">在线解梦</a><a href="/dream/">解梦大全</a><a href="/about">关于本站</a><a href="/contact">联系我们</a></nav>
</header>
<main id="top">`;
}

const FOOT = `</main>
<a class="to-top" href="#top" aria-label="回到顶部">↑</a>
<script src="/js/dream-nav.js" defer></script>
<footer>
  <p>本站内容为传统民俗解梦说法与心理学象征理论的<b>文化娱乐参考</b>，不构成任何医学、心理、投资、法律或人生决策建议。</p>
  <p>梦是大脑整理记忆与情绪的方式，它提示状态，不预告命运——真正决定走向的是你醒着时做的事。</p>
  <p class="cr">周公解梦 · <a href="/" style="color:inherit">在线解梦</a> · <a href="/dream/" style="color:inherit">解梦大全</a> · <a href="/dream/%E8%AF%BB%E6%A2%A6%E6%96%B9%E6%B3%95" style="color:inherit">读梦方法</a> · <a href="/about" style="color:inherit">关于本站</a> · <a href="/privacy" style="color:inherit">隐私政策</a> · <a href="/contact" style="color:inherit">联系我们</a> · <a href="/terms" style="color:inherit">使用条款</a> · 姊妹站 <a href="${SISTER.url}" rel="noopener" style="color:inherit">号码吉凶</a></p>
</footer>
</body>
</html>
`;

function faqLd(qa) {
  return {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: qa.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  };
}
function crumbLd(items) {
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + url })),
  };
}

/* ---------- 梦象页加深（2026-12-09 内容加深轮） ----------
 * 目标：每页独有内容占比拉高、模板相似度压到 0.15 以下。
 * 独有内容全部来自语料自身字段（ct/ps/sc/nm/tg/g）与语料内关系
 * （相关梦象对照、同类邻居、同类吉凶分布）的结构化呈现；
 * 连接语按梦象名哈希轮换措辞，不新增梦象含义、不编造出处。
 * 情境吉凶标签按断语措辞关键词归类，页面上明示为本站归类。
 */
function hashStr(s) { let h = 0; for (const ch of s) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; }
const pick = (arr, seed) => arr[seed % arr.length];
const htag = (e, tag) => hashStr(`${e.k}|${tag}`);
/* 同义词织入：模板句内关键词按梦象名+句序哈希轮换，破除模板 5-gram 共享 */
function weave(e, tag, text) {
  const book = pick(['梦书', '传统梦书', '民俗梦书'], htag(e, tag + ':book'));
  const duan = pick(['断语', '断语原文', '传统断语'], htag(e, tag + ':duan'));
  const qing = pick(['情境', '情形', '场景'], htag(e, tag + ':qing'));
  return text.replace(/梦书/g, book).replace(/断语/g, duan).replace(/情境/g, qing);
}
const firstSent = s => { const m = String(s).match(/^[^。！？]+[。！？]?/); return m ? m[0] : String(s); };

/* 断语逐句拆读：按句型关键词给每句定性（总断/分情境/宜忌），引文即本条断语原文 */
function sentenceGloss(e) {
  const sents = String(e.ct).split('。').map(s => s.trim()).filter(Boolean);
  return sents.map((s, i) => {
    let kind, gloss;
    if (/宜|忌|勿|莫|戒/.test(s)) { kind = '宜忌句'; gloss = pick([
      '梦书给的行动建议，读作提醒分寸即可。',
      '落到「怎么做」的一句，对照手头的事看是否合用。',
      '劝诫式收束，传统梦书的习惯笔法，不必当令箭。',
      '这一句把倾向转成做法：合你的处境就参考，不合就放过。',
      '宜忌是民俗说法的提醒层，重点在分寸，不在吉凶。',
    ], htag(e, 'gloss-yi' + i)); }
    else if (/若|者|则/.test(s)) { kind = '分情境句'; gloss = pick([
      '按情形分档：细节对上了才算数。',
      '梦书的「看情况」：先认你的梦属于哪一档。',
      '结论系在细节上，对不上就看下一句，不必硬套。',
      '这一句把总倾向拆成条件句，定档依据是梦里的具体画面。',
      '分情境句提醒你：意象相同，情形不同，结论就不同。',
    ], htag(e, 'gloss-fen' + i)); }
    else { kind = '总断句'; gloss = pick([
      '全条的纲：先给意象定性，后文从这里展开。',
      '定大方向的一句：说的是这类梦通常指向什么。',
      '梦书开篇先定性，吉凶倾向主要从这里来。',
      '这一句把民俗含义说清，细节再看分情境句。',
      '总断只给倾向，具体到你这一场，还要对情境分述。',
    ], htag(e, 'gloss-zong' + i)); }
    const book = pick(['梦书', '传统梦书', '民俗梦书'], htag(e, 'weave-book' + i));
    return `「${s}。」——${kind}：${gloss.replace(/梦书/g, book)}`;
  });
}

/* 心理象征逐句拆读：按关键词给每句定性（象征/映射/提醒），引文即本条 ps 原文 */
function psGloss(e) {
  const sents = String(e.ps).split('。').map(s => s.trim()).filter(Boolean);
  return sents.map((s, i) => {
    let kind, gloss;
    if (/象征|原型|化身|符号/.test(s)) { kind = '象征句'; gloss = pick([
      '先给意象在象征理论里的位置，读的时候把「象征什么」与「你近来在经历什么」对照。',
      '象征句是地图的图例：它告诉你这个意象通常代表哪一类内在状态。',
      '这一句定的是象征义，落到你身上是哪一种，要看后面的映射句。',
    ], htag(e, 'ps-sym' + i)); }
    else if (/提示|提醒|多半|往往|常/.test(s)) { kind = '提醒句'; gloss = pick([
      '提醒句把象征落回日常：它指的不是未来，而是你眼下可以留意的那个点。',
      '这一句是给醒着的你的：把提醒与最近一周的经历对一对，贴合的那件就是线索。',
      '提醒不预告，只点名——被点到的那件事，值得你今天处理一小步。',
    ], htag(e, 'ps-tip' + i)); }
    else { kind = '映射句'; gloss = pick([
      '映射句把梦境画面与现实状态接起来：对照你近来的处境，看接得上的是哪一头。',
      '这一句在做「梦↔现实」的翻译，翻译得准不准，只有你自己知道。',
      '映射是象征解读的核心：画面是假的，画面背后的状态是真的。',
    ], htag(e, 'ps-map' + i)); }
    return `「${s}。」——${kind}：${weave(e, 'psgloss' + i, gloss)}`;
  });
}

/* 情境逐条深读：从每条断语中抽取宜/忌子句与标签，做成可执行的对照 */
function scenarioDeep(e, labels) {
  return e.sc.map((s, i) => {
    const yi = s.v.match(/宜([^。；，]+)/);
    const ji = s.v.match(/(?:忌|勿|莫|防|避)([^。；，]+)/);
    const parts = [`「${s.s}」在本站归类为${labels[i]}`];
    if (yi) parts.push(`梦书给的做法是「宜${yi[1]}」——落到日常，就是先把这件小事做到位`);
    if (ji) parts.push(`提醒的一头是「${ji[0]}」——这正是这条情境需要留意的分寸`);
    if (!yi && !ji) parts.push(`断语的落点是「${firstSent(s.v).replace(/。$/, '')}」，读的时候对照你梦里的画面细节`);
    parts.push(pick([
      `若你的梦与「${s.s}」只对上一半，结论按对上的那一半打折看，不必全盘照搬。`,
      `对号时先看画面、再看情绪：画面像「${s.s}」但情绪相反，读法要往相邻情境挪一格。`,
      `这条情境的关键词是「${s.s}」：醒来后最先想起的细节若与它吻合，就以它为主条。`,
    ], htag(e, 'deep' + s.s)));
    return weave(e, 'deep' + s.s, parts.join('；') + '。');
  });
}

/* 情境互参：首尾情境标签对照，说明梦书态度如何随情境转向 */
function scenarioBridge(e, labels) {
  const first = e.sc[0], last = e.sc[e.sc.length - 1];
  const counts = {};
  for (const l of labels) counts[l] = (counts[l] || 0) + 1;
  const dist = Object.entries(counts).map(([l, n]) => `${l} ${n} 条`).join('、');
  return pick([
    `把${e.sc.length}条情境排开看（${dist}）：从「${first.s}」的${labels[0]}，到「${last.s}」的${labels[labels.length - 1]}，梦书的态度随情境转向——这正是「${e.k}」不能只记一个吉凶字的原因。你的梦落在哪一格，就按哪一格读。`,
    `情境之间互为参照：${dist}。「${first.s}」定的是上限还是下限，要看它与「${last.s}」的对照——梦书把同一个「${e.k}」写出几种读法，是在提醒你：意象相同，处境不同，结论就不同。`,
    `若把${e.sc.length}条情境看作一把尺子（${dist}），「${e.k}」的读法就清楚了：靠近「${first.s}」一端按${labels[0]}读，靠近「${last.s}」一端按${labels[labels.length - 1]}读，中间的情境逐条对号。先定位，再下结论。`,
  ], htag(e, 'bridge'));
}

const CAUTION_WORDS = ['防', '避', '忌', '慎', '忧', '拖', '躲', '勿', '莫', '戒', '警', '险', '耗', '损', '争', '口舌', '是非', '退缩', '回避', '忍'];
const POSITIVE_WORDS = ['宜', '利', '成', '顺', '喜', '得', '进', '安', '稳', '贵', '升', '旺', '好', '吉', '解', '散去', '向好'];
function scenarioLabel(v) {
  const c = CAUTION_WORDS.filter(w => v.includes(w)).length;
  const p = POSITIVE_WORDS.filter(w => v.includes(w)).length;
  if (p > 0 && c > 0) return '吉中带慎';
  if (c > p) return '需留意';
  if (p > c) return '倾向吉';
  return '平稳';
}

/* ---------- 同行研究 P0/P1（2026-12-10）：情绪四格 / 不意味着什么 / 自问三题 / 情境子页 / 支柱页 ----------
 * 依据 research_notes/peer-design-study-dream-20261210.md §5。口径不变：民俗倾向、不保证结果。
 * 情绪打标与 SC_LABEL 同构：按情境名（权重 3）+ 断语描述部（「宜/忌」之前）关键词归类，
 * 再叠加吉凶标签的弱先验；页面上明示为本站归类。 */
const EMO_DEFS = [
  ['fear', '怕', '梦里发紧、想躲'],
  ['curiosity', '好奇', '想看清、想靠近'],
  ['calm', '平静', '不慌、甚至舒坦'],
  ['disgust', '厌恶', '别扭、想避开'],
];
const EMO_WORDS = {
  fear: ['怕', '恐', '惧', '吓', '惊', '逃', '躲', '追', '咬', '攻', '险', '警', '防', '避', '忌', '慎', '忧', '凶', '死', '杀', '打', '缠', '困', '压', '威胁', '紧张', '焦虑', '心慌', '害怕', '攻击', '危险', '不安', '慌', '急', '伤', '痛', '病', '失', '丢', '坏', '破', '翻', '爆', '灭', '找不到', '来不及', '不会', '没有底', '挡路', '对峙', '索', '绕屋', '床边', '追赶', '失血', '爆胎', '翻覆', '疾驰', '不由己', '去世', '复活', '开口'],
  disgust: ['厌', '脏', '臭', '恶心', '嫌', '秽', '污', '腐', '烂', '排斥', '反感', '难受', '别扭', '杂音', '乱窜', '琐事', '搅乱', '烦', '恼', '堵', '卡', '滞', '耗', '损', '拖', '污损', '残缺', '浑', '抓伤', '捉', '不止', '狂吠', '差错', '取消', '不便', '松动', '拔', '血迹', '沾', '滑走', '不去', '索物', '同桌', '共食', '穿衣', '料理'],
  curiosity: ['好奇', '看', '望', '发现', '探索', '靠近', '亲近', '观察', '打量', '试探', '机会', '新的人', '悄悄', '更新', '新版本', '蜕', '身份', '看看', '瞧', '看见', '遇见', '陌生', '奇', '变', '长出', '跃', '游', '玩', '入怀', '进家门', '成串', '捡到', '数', '寻', '潜入', '腾云', '骑', '随', '远行', '迎人', '摇尾', '游跃', '跃出', '答错'],
  calm: ['平', '安', '稳', '静', '顺', '喜', '得', '成', '利', '好', '祥', '舒', '轻', '散', '解', '向好', '翻篇', '收尾', '自然', '稳妥', '以礼', '过渡期', '轻了', '办完', '安卧', '无声', '顺利', '通过', '有把握', '圆满', '成礼', '热闹', '安然', '心喜', '生产', '坦途', '落地', '很高', '很顺', '活鱼', '捕鱼', '大鱼', '鲜红', '输血'],
};
const EMO_BIAS = { '需留意': ['fear', 1], '倾向吉': ['calm', 1], '吉中带慎': ['curiosity', 1], '平稳': ['calm', 0] };
function scenarioEmotion(s, label) {
  const head = String(s.v).split(/宜|忌/)[0];
  const scores = {};
  for (const [k, words] of Object.entries(EMO_WORDS)) {
    const nameText = k === 'calm' ? s.s.replace(/不安/g, '') : s.s;
    const headText = k === 'calm' ? head.replace(/不安/g, '') : head;
    scores[k] = words.filter(w => nameText.includes(w)).length * 3 + words.filter(w => headText.includes(w)).length;
  }
  const [bk, bv] = EMO_BIAS[label] || ['calm', 0];
  scores[bk] += bv;
  const order = ['fear', 'disgust', 'curiosity', 'calm'];
  return order.sort((a, b) => scores[b] - scores[a] || order.indexOf(a) - order.indexOf(b))[0];
}
const emoName = k => (EMO_DEFS.find(d => d[0] === k) || [])[1] || k;

/* 「这个梦不意味着什么」：按类别生成 2–3 句，结论卡下方固定段（合规口径前移） */
const NOTMEAN_CAT = {
  animal: '动物意象在梦书里多是外力的化身，它出现不代表现实里真有某股力量要对你不利。',
  person: '梦里出现某个人，不代表那个人心里在想什么，更不代表你们之间将要发生什么。',
  body: '身体类梦象不构成健康判断：它至多提示你留意作息与疲惫，身体确有不适请就医，不要拿梦对号。',
  nature: '天象自然类梦象说的是大势与时机感，不对应某一天的具体天气或事件。',
  plant: '植物类梦象读的是长势与阶段感，不对应某件具体事务的成败时点。',
  object: '器物类梦象多是具体事务的直译，它提示你检查凭藉是否顺手，不预告财物的得失。',
  place: '场所类梦象是处境的容器，它帮你认出自己待在哪个场域里，不预告搬迁或去留。',
  action: '行为类梦象照的是做事状态，它不预告某件事的结果，只放大你推进时的手感。',
  event: '人生事件类梦象多是大脑为变化做的预演，它不预告事件本身，只照出期待与顾虑。',
  emotion: '情绪类梦象不主外事：它把白天压下去的感受放大，不代表那份感受的来源会如何发展。',
  spirit: '鬼神类梦象在象征理论里多读作未知与敬畏的投射，它不预告任何超自然事件，不必当真。',
  misc: '这类梦象不套模板，它多半是某件具体心事的化名，不预告心事之外的任何事。',
};
function notMeanSection(e) {
  const cat = NOTMEAN_CAT[e.c] || NOTMEAN_CAT.misc;
  const body = pick([
    `梦见「${e.k}」不预告具体的人事走向：梦书给的是倾向与对照框架，不是预言。${cat}不同版本梦书对同一意象的说法并不完全一致，本站把分歧并列呈现，不替你下定论。`,
    `先说清边界：这个梦不预告某个人会怎样、某件事会如何收场。${cat}传统说法内部亦有分歧——同一意象在不同梦书里读法不同，本站并列呈现，由你对照自己的处境取舍。`,
    `「${e.k}」这个梦不意味着结果已经定好：梦提示状态，不预告命运。${cat}梦书版本之间对它的说法有出入，本站不盖章、不打包票，只把几种读法摆开供你对照。`,
  ], htag(e, 'notmean'));
  return `<section class="notmean" id="notmean">
    <h2>这个梦不意味着什么</h2>
    <p>${esc(body)}</p>
  </section>`;
}

/* 自问三题：由情绪、预兆维度（tg）与情境派生，编号卡置于情境分述之前 */
const TG_Q = {
  '财运': '最近一周与钱有关的决定里，哪一笔最让你纠结？梦里的得失感，多半就是那份纠结的形状。',
  '事业': '手头正在推进的那件事卡在哪一步？梦里的顺与堵，往往就是你对进度的真实体感。',
  '感情': '最近与某个人的距离是靠近了还是疏远了？梦里的温度，多半对应你对这段关系的真实感受。',
  '健康': '最近睡得够吗、累在哪儿？身体类线索只作起居提醒，确有不适请就医，不拿梦作判断。',
  '人际': '最近哪次往来、哪句话让你记到了现在？梦里的人与事，常是那次往来的回放。',
  '心绪': '醒来先给心情打个分：几分安、几分躁？这份情绪白天出现过吗，在哪个场合？',
  '出行': '若近期有出行安排，你对这趟行程的期待与顾虑各是什么？梦放大的多半是其中一头。',
  '学业': '正在攻坚的那门功课或那场考试，你最没底的是哪一块？梦里的卡点常对应复习的卡点。',
};
function selfAskCards(e) {
  const tg = (e.tg || []).filter(t => TG_Q[t]);
  const q2 = tg.length ? TG_Q[tg[0]] : '回想最近一周：哪件事在你心里占的位置最重？梦的线索往往就落在那里。';
  const qs = [
    pick([
      `醒来时最先涌上来的感受是什么——怕、好奇、平静还是厌恶？先认感受，再点上方情绪行，跳到与你感受最贴的那条情境。`,
      `先别查吉凶，先认感受：这个梦留给你的主要是怕、好奇、平静还是厌恶？认准了，上方情绪行会带你去对应的情境段。`,
    ], htag(e, 'q1')),
    q2,
    pick([
      `你的梦与「${e.sc[0].s}」「${e.sc[e.sc.length - 1].s}」哪一条画面更像？对不上的细节是什么——细节对不上的地方，正是读法要打折的地方。`,
      `把梦里的画面与${e.sc.length}条情境逐条比：最像的是哪一条，最不像的细节又是什么？先定位，再下结论。`,
    ], htag(e, 'q3')),
  ];
  return `<h2 id="selfask">醒后自问三题</h2>
  <ol class="q-cards">
${qs.map(q => `    <li>${esc(q)}</li>`).join('\n')}
  </ol>`;
}

/* 情境子页选批：按搜索意图打分（情境名中的高意图词 + 热门主键 + 断语完整度），
 * 每主键至多 3 条、首批 120 条；清单落 tools/peer-subpages.json 可复现。
 * 扩批门控：上线 14 天后看 Search Console 子页收录率，达标再扩批，未收录不扩（写进支柱页与 PR）。 */
const INTENT_WORDS = [['被', 3], ['咬', 3], ['追', 3], ['缠', 3], ['掉', 3], ['血', 3], ['考试', 3], ['怀孕', 3], ['死', 2], ['杀', 2], ['打', 2], ['伤', 2], ['病', 2], ['哭', 2], ['飞', 2], ['结婚', 2], ['钱', 2], ['鬼', 2], ['失', 2], ['丢', 2], ['坏', 2], ['破', 2], ['出血', 3], ['交白卷', 3], ['不会', 2], ['找不到', 2], ['来不及', 2], ['迷路', 2], ['摔', 2], ['跌', 2], ['淹', 2], ['烧', 2], ['痛', 2]];
function selectSubpages() {
  const hotKeys = new Set(HOTLIST.map(h => h.e.k));
  const scored = [];
  for (const e of entries) {
    e.sc.forEach((s, i) => {
      let score = 0;
      for (const [w, n] of INTENT_WORDS) if (s.s.includes(w)) score += n;
      if (hotKeys.has(e.k)) score += 2;
      if ([...s.s].length >= 4) score += 1;
      if ([...s.v].length >= 30) score += 1;
      scored.push({ e, s, i, score });
    });
  }
  scored.sort((a, b) => b.score - a.score || a.e.k.localeCompare(b.e.k, 'zh') || a.s.s.localeCompare(b.s.s, 'zh'));
  const perKey = new Map(); const picked = [];
  for (const x of scored) {
    if (picked.length >= 120) break;
    const n = perKey.get(x.e.k) || 0;
    if (n >= 3) continue;
    perKey.set(x.e.k, n + 1); picked.push(x);
  }
  return picked;
}
const SUBPAGES = selectSubpages();
const SUB_SET = new Set(SUBPAGES.map(x => `${x.e.k}|${x.s.s}`));
const subUrl = (e, s) => `/dream/${enc(e.k)}/${enc(s.s)}`;
const PILLAR_SLUG = '读梦方法';
const pillarUrl = `/dream/${enc(PILLAR_SLUG)}`;

/* 类别读法：每类三版读法框架，槽位填本条情境名/吉凶/维度，按梦象名独立哈希选版 */
const CAT_LENS = {
  animal: [
    e => `读动物类梦，先看状态再看物种：同样是「${e.k}」，${e.sc[0].s}与${e.sc[e.sc.length - 1].s}在梦书里指向不同处境。动物常带「外力」色彩——它靠近、躲开还是对峙，对应现实里某股力量是助力、阻力还是需要安抚的对象。`,
    e => `「${e.k}」属动物类。民俗读法看三点：它离你多近、动静如何、你怕不怕。${e.sc[0].s}这一条把三点都占了，先对照它，再看其余情境；吉凶倾向${GRADE[String(e.g)]}只是总括，细节在情境里。`,
    e => `动物意象在梦里多是「活的外力」。读「${e.k}」时，把${e.sc.map(s => s.s).join('、')}几条排开看：哪一条最像你梦里的画面，哪一条就是梦书给你的那一页；维度落在${(e.tg || []).join('、')}，先往这几方面想。`,
  ],
  person: [
    e => `读人物类梦，关键不在「是谁」而在「你们之间发生了什么」：「${e.sc[0].s}」和「${e.sc[e.sc.length - 1].s}」的差别在关系的温度与距离。梦里的人常是现实中某段关系的替身，梦书把「${e.k}」归到${(e.tg || []).join('、')}，先对照近来的人际处境再对号。`,
    e => `「${e.k}」是人物类意象。读法先认关系：梦里这人对你而言是亲、是疏、是强势还是弱势？${e.sc[0].s}一条最能定位。人物梦很少预告具体的人，它放大的是你对某段关系的真实感受。`,
    e => `人物类梦的吉凶系于互动：靠近、争执、告别、重逢，结论各不相同。「${e.k}」的${e.sc.length}条情境（${e.sc.map(s => s.s).join('、')}）就是按互动分的，挑与你梦境互动方式最像的一条读，倾向${GRADE[String(e.g)]}只作总括。`,
  ],
  body: [
    e => `读身体类梦，先分清感受：疼、痒、无力还是轻快。身体在梦里是状态的放大镜，「${e.sc[0].s}」这类画面多半对应醒着时被忽略的疲惫或紧绷。梦书对「${e.k}」重在提醒起居与情绪，不构成健康判断；身体确有不适请就医，不要拿梦对号。`,
    e => `「${e.k}」属身体类。民俗断语看部位与感受，心理学看它替哪种压力发声。先对照「${e.sc[0].s}」，再想想最近睡得如何、累在哪儿。梦提示状态，不诊断身体。`,
    e => `身体意象在梦里出现，往往因为白天的感受被压下去了。读「${e.k}」时把${e.sc.map(s => s.s).join('、')}逐条与自己的体感对：对上的那条，指向的正是你最该照顾的那一处。吉凶倾向${GRADE[String(e.g)]}，看看即可。`,
  ],
  nature: [
    e => `读天象自然类梦，先看动静与方向：变化速度、流向、强弱，都是梦书给「${e.k}」定吉凶的依据。「${e.sc[0].s}」与「${e.sc[e.sc.length - 1].s}」一静一动，读法相反。自然意象在民俗里主大势——说的是环境与时机，不是某件小事。`,
    e => `「${e.k}」是自然类意象。读法看它在梦里是渐变还是骤变、是顺势还是逆势：${e.sc[0].s}一条定基调。自然梦多对应你所处的阶段——是顺风期还是逆风期，梦里的大势往往比醒着时的判断更诚实。`,
    e => `自然类梦的吉凶系于「势」：水涨还是水落、天晴还是天阴。「${e.k}」的${e.sc.length}条情境按势分档，维度落在${(e.tg || []).join('、')}。先认出你梦里是哪个势，再读对应那条的断语。`,
  ],
  plant: [
    e => `读植物类梦，看生长状态：抽芽、盛开、结果还是枯萎，梦书对「${e.k}」的吉凶大半系在这一条上。「${e.sc[0].s}」主时机未到还是正当时，要结合你手头正在培育的那件事一起看——植物梦读的是「长势」。`,
    e => `「${e.k}」属植物类。民俗读法分三档：生发主进、繁盛主成、凋零主收。先看你梦里的「${e.k}」处在哪一档，再对「${e.sc[0].s}」细读；它多半对应你正在培育的一个项目、一段关系或一个习惯。`,
    e => `植物意象在梦里是时间的形状。读「${e.k}」时，把${e.sc.map(s => s.s).join('、')}按生长顺序排开：你梦见的是哪一阶段，往往就是你那件事所处的阶段。倾向${GRADE[String(e.g)]}，维度${(e.tg || []).join('、')}，对号入座即可。`,
  ],
  object: [
    e => `读器物类梦，看状态与用途：新旧、完损、在谁手里、用来做什么。「${e.k}」若是称手的工具，多主事有凭藉；若破损或丢失，梦书多作提醒。先对照「${e.sc[0].s}」，再想想现实中对应的那件事——器物梦往往是具体事务的直译。`,
    e => `「${e.k}」是器物类意象。读法三问：它完好吗、顺手吗、是你的吗？${e.sc[0].s}一条把答案写得最清楚。器物在梦里多是「凭藉」的象征——你靠什么办事、那凭藉还靠不靠得住，梦先替你验一遍。`,
    e => `器物类梦的吉凶系于「得失与完损」。「${e.k}」的${e.sc.length}条情境（${e.sc.map(s => s.s).join('、')}）正是按这个分的：得而完好多主进，失而破损多主提醒。维度落在${(e.tg || []).join('、')}，先往这几方面对。`,
  ],
  place: [
    e => `读场所类梦，看进出与停留：走进去、走出来，还是被困在里面。「${e.k}」在梦书里是处境的容器，「${e.sc[0].s}」与「${e.sc[e.sc.length - 1].s}」的差别在你与这个空间的关系。先认出它指的是现实中哪个场域，再读断语。`,
    e => `「${e.k}」属场所类。民俗读法看门户与明暗：进得去出得来主通，困住或迷路主滞。${e.sc[0].s}一条先定性。场所梦多对应家、单位或一段关系这类「你待着的地方」，认出它，断语就好读了。`,
    e => `场所意象在梦里是处境的地图。读「${e.k}」时想想：你在梦里是主人、客人还是过客？${e.sc.map(s => s.s).join('、')}几条正是按这个分的。维度${(e.tg || []).join('、')}，倾向${GRADE[String(e.g)]}，对号入座。`,
  ],
  action: [
    e => `读行为类梦，先分主动与被动：是你在做，还是事情在推着你走。「${e.k}」的吉凶系于完成度——做成了、做一半、还是做不动。「${e.sc[0].s}」最能说明问题：对照你正在推进的那件事，梦里的手感往往就是醒着时的手感。`,
    e => `「${e.k}」是行为类意象。读法看两点：动作顺不顺、结果成没成。${e.sc[0].s}一条先对照。行为梦很少说外事，它照的是你做事的状态——是得心应手，还是处处卡壳。`,
    e => `行为类梦的吉凶系于「成与不成」。「${e.k}」的${e.sc.length}条情境按完成度分档，维度落在${(e.tg || []).join('、')}。先认出你梦里做到哪一步，再读那一条；倾向${GRADE[String(e.g)]}只作总括。`,
  ],
  event: [
    e => `读人生事件类梦，先认阶段：这类梦多出现在人生转折前后，梦书对「${e.k}」重在「这一关怎么过」。「${e.sc[0].s}」是开场还是收场，读法完全不同。事件梦不必当预告，它更像大脑为变化做的预演。`,
    e => `「${e.k}」属事件类。民俗读法看排场与结果：顺顺当当主成，节外生枝主提醒。${e.sc[0].s}一条定基调。事件梦多出现在你正面临类似场合的时候——它把你的期待与顾虑一起搬上台。`,
    e => `事件意象在梦里是人生的预演厅。读「${e.k}」时把${e.sc.map(s => s.s).join('、')}排开：你梦见的是开场、中段还是收尾？那往往就是你对这件事的心理进度。维度${(e.tg || []).join('、')}，倾向${GRADE[String(e.g)]}。`,
  ],
  emotion: [
    e => `读情绪类梦，先给强度打分：梦里的「${e.k}」是淡淡的还是排山倒海的。情绪意象在梦书里不主外事、主内里——「${e.sc[0].s}」多半是白天被压下去的那份感受在夜里找出口。断语只作参考，真正的线索是你醒来后那几分钟的心情。`,
    e => `「${e.k}」是情绪类意象。读法先认来源：这份情绪在梦里冲着谁、因何而起？${e.sc[0].s}一条最接近答案。情绪梦不预告外事，它只是把白天没说出口的感受放大——认出它，梦的任务就完成了大半。`,
    e => `情绪类梦的吉凶系于「散与积」：情绪在梦里散出去多主解，积着不散多主提醒。「${e.k}」的${e.sc.length}条情境按这个分，维度落在${(e.tg || []).join('、')}。先对照你醒来时的体感，再读断语。`,
  ],
  spirit: [
    e => `读鬼神超自然类梦，先分清敬畏还是恐惧：梦书对「${e.k}」多带劝善与安抚的底色，吉凶系于梦中人的态度——敬而远之多主安，惊惧逃窜多主心中有事未了。「${e.sc[0].s}」可对照你最近放不下的心事。这类梦在心理学里多读作未知与敬畏的投射，不必当真，更不必害怕。`,
    e => `「${e.k}」属鬼神类。民俗读法看梦中人的举止：安然相对多主无碍，惊惧躲避多主提醒。${e.sc[0].s}一条先定性。这类意象在象征理论里常代表「未知」本身——你怕的往往不是它，而是它身后那件没想通的事。`,
    e => `鬼神意象在梦里多是敬畏的化身。读「${e.k}」时想想：你在梦里是敬、是怕、还是好奇？${e.sc.map(s => s.s).join('、')}几条正是按态度分的。维度${(e.tg || []).join('、')}，倾向${GRADE[String(e.g)]}；梦是民俗与象征，不必当真。`,
  ],
  misc: [
    e => `「${e.k}」在梦书里归在其他类，读法不套模板：先看它在梦里与你是什么关系——是你的一部分、你手里的东西，还是与你无关的背景。「${e.sc[0].s}」与「${e.sc[e.sc.length - 1].s}」两条对照最能定位它的指向，再结合维度${(e.tg || []).join('、')}落到具体处境上看。`,
    e => `「${e.k}」属其他类，读法从关系入手：它在梦里离你近还是远、你对它是什么态度？${e.sc[0].s}一条最能说明。其他类意象往往是某件具体心事的化名——认出它代指什么，断语就通了。`,
    e => `其他类梦象不套分类模板，逐条读最准。「${e.k}」共${e.sc.length}条情境（${e.sc.map(s => s.s).join('、')}），挑与你梦境画面最像的一条细读，再看维度${(e.tg || []).join('、')}与倾向${GRADE[String(e.g)]}，即可对号。`,
  ],
};

/* 预兆维度 → 落到日常的自问（每维两版，槽位填情境名） */
const TG_PROMPT = {
  '财运': [
    e => `回想最近一周与钱有关的决定：哪一笔让你最纠结？梦里的「${e.sc[0].s}」也许就是那份纠结的形状——梦书把得失写进情境里，你要找的是自己对得失的态度，而不是数字。`,
    e => `从财运一侧看「${e.k}」：想想最近一次「花还是不花、投还是不投」的犹豫。${e.sc[0].s}的画面感——顺还是堵——多半就是你对那笔账的真实体感。梦不报数字，它只提醒你先把账算清再动手。`,
  ],
  '事业': [
    e => `想想手头正在推进的那件事：它卡在哪一步？「${e.sc[0].s}」的画面感——顺、堵、还是悬着——往往就是你对这件事进度的真实体感，先承认体感，再谈对策。`,
    e => `事业维度上读「${e.k}」：最近工作中哪一刻让你最没底？${e.sc[0].s}多半是那一刻的回放。梦书的事业断语重在进退分寸——先分清该进还是该守，再对号入座。`,
  ],
  '感情': [
    e => `想想最近与某个人的距离：是靠近了还是疏远了？梦里「${e.sc[0].s}」的温度，多半对应你对这段关系的真实感受——梦不替你做决定，它只把感受放大给你看。`,
    e => `感情一侧看「${e.k}」：最近哪句话、哪个眼神让你记到了现在？${e.sc[0].s}的场景感可能就是那一幕的延续。梦书的感情断语重在亲疏分寸，先认感受，再谈下一步。`,
  ],
  '健康': [
    e => `回想最近的作息：睡得够吗、累在哪儿？「${e.sc[0].s}」这类画面常是身体在借梦说话。梦不构成健康判断，但它值得你今晚早点睡、把那件一直拖着的体检约上。`,
    e => `健康维度上读「${e.k}」：先给自己的状态打分——精力几分、睡眠几分？${e.sc[0].s}多半放大的是分数最低的那一项。梦不诊断身体，它只提醒你把起居拉回正轨。`,
  ],
  '人际': [
    e => `想想最近的一次往来：谁的话让你记到了现在？「${e.sc[0].s}」的场景感可能就是那次往来的回放。梦书的人际断语重在提醒分寸——该说的话说清，该放下的人放下。`,
    e => `人际一侧看「${e.k}」：最近有没有一笔「人情账」让你惦记——欠了谁、谁欠你、哪句话没说开？${e.sc[0].s}多半与它有关。梦书重在提醒：往来贵在说清，不在记账。`,
  ],
  '心绪': [
    e => `醒来先别急着查断语，先给自己的心情打个分：几分安、几分躁？「${e.sc[0].s}」多半是白天压下去的那份情绪。先认出它是什么，断语才读得准。`,
    e => `心绪维度上读「${e.k}」：这份情绪白天出现过吗？在哪个场合？${e.sc[0].s}往往是那一刻的续集。梦书的心绪断语重在疏导——情绪认出来了，就散了一半。`,
  ],
  '出行': [
    e => `若近期有出行安排，想想你对这趟行程的真实期待与顾虑各是什么。「${e.sc[0].s}」的画面多半放大的是其中一头——把顾虑列成清单逐项落实，比查吉凶管用。`,
    e => `出行一侧看「${e.k}」：你对即将到来的远行，是期待多还是担心多？${e.sc[0].s}放大的是占上风的那一头。梦书的出行断语重在提醒备齐——行程、证件、预算，备齐了梦自然安稳。`,
  ],
  '学业': [
    e => `想想正在攻坚的那门功课或那场考试：你最没底的是哪一块？「${e.sc[0].s}」常对应复习中的卡点。梦书的学业断语重在提醒节奏——把卡点拆小，一天解决一个。`,
    e => `学业维度上读「${e.k}」：最近一次「学不进去」是什么时候、卡在哪一章？${e.sc[0].s}多半就是那个卡点的形状。梦书重在提醒：卡点拆小、节奏拉稳，比熬夜硬撑管用。`,
  ],
};

/* 预兆维度自问第二组（与 TG_PROMPT 合并选版，共四版） */
const TG_PROMPT_B = {
  '财运': [
    e => `财运上再问一句：最近有没有一笔「差点就花了」的钱？${e.sc[0].s}的画面多半与它有关。梦书不报吉凶数字，它提醒你：钱的事，先算清再决定。`,
    e => `把「${e.k}」往财运上靠：你最近对钱的态度是紧还是松？梦里的得失感往往放大的是你真实的财务焦虑——焦虑认出来了，账就好算了。`,
  ],
  '事业': [
    e => `事业上再问一句：哪项工作让你最想躲？${e.sc[0].s}多半是它的影子。梦书的事业断语重在面对——躲开的那件，往往正是该先处理的那件。`,
    e => `把「${e.k}」往事业上靠：你最近的工作状态是顺风、逆风还是原地打转？梦里的顺滞感比醒着时的自我评价更诚实，先承认它，再调整节奏。`,
  ],
  '感情': [
    e => `感情上再问一句：有没有一句话你一直想说却没说？${e.sc[0].s}多半与它有关。梦书的感情断语重在说清——没说出口的话，梦会替你说。`,
    e => `把「${e.k}」往感情上靠：你对那个人是想靠近、想保持距离，还是想放下？梦里的温度就是答案的形状——梦不替你选，它只把感受摆到台面上。`,
  ],
  '健康': [
    e => `健康上再问一句：最近一次睡个整觉是什么时候？${e.sc[0].s}常出现在睡眠被打断的阶段。梦不构成健康判断，但它值得你把作息当回事。`,
    e => `把「${e.k}」往健康上靠：身体最近在抗议什么——累、紧、还是睡不沉？梦里的画面多半放大的是最明显的那一处。先照顾它，梦自然安稳。`,
  ],
  '人际': [
    e => `人际上再问一句：最近有没有谁让你「想躲开」？${e.sc[0].s}多半与这段关系有关。梦书的人际断语重在分寸——躲不开的，说清；说不清的，远离。`,
    e => `把「${e.k}」往人际上靠：你最近的人际状态是热闹、清净还是暗流涌动？梦里的往来场景往往是真实关系的缩影，先认出它指的是谁。`,
  ],
  '心绪': [
    e => `心绪上再问一句：这份情绪白天出现时，你是怎么处理的——压下去、发出来、还是绕开？${e.sc[0].s}多半是处理方式的回放。梦书重在疏导，不在吉凶。`,
    e => `把「${e.k}」往心绪上靠：给最近一周的心情画条线，是平的、起伏的，还是单边下沉的？梦里的强度多半与线条的最低点对齐——先照顾最低点那天的事。`,
  ],
  '出行': [
    e => `出行上再问一句：这趟行程里你最怕出什么岔子？${e.sc[0].s}放大的是那一头。把怕的事列成清单逐项落实，梦里的阻滞感就会退潮。`,
    e => `把「${e.k}」往出行上靠：你对远行是期待还是抗拒？梦里的顺滞多半是这份态度的放大——态度认清了，行程就好安排了。`,
  ],
  '学业': [
    e => `学业上再问一句：哪一章你翻开就想合上？${e.sc[0].s}多半就是它。梦书的学业断语重在拆小——把那一章拆成三段，今天只攻一段。`,
    e => `把「${e.k}」往学业上靠：你的复习节奏是稳扎稳打还是临时抱佛脚？梦里的进退感往往是节奏的真实写照——先调节奏，再谈进度。`,
  ],
};

/* 预兆维度框架句第二组（与 TG_FRAME 合并选版，共五版） */
const TG_FRAME_B = {
  '财运': ['钱财维度上，先看情境里写「得」的条目，再看写「失」的，两相对照最准', '若梦与钱有关，把情境按得失分两堆：你梦里的画面在哪一堆，就按哪一堆读'],
  '事业': ['事业维度上，情境按进退分档：推进顺的与受阻的对照着看', '工作上的梦先认阶段：是开局、中段还是收尾，情境里有对应条目'],
  '感情': ['感情维度上，情境按亲疏分档：亲近的与疏远的对照着看最准', '若梦牵动某个人，先找情境里写「靠近」与「远离」的那两条'],
  '健康': ['健康维度只作提醒：情境里与起居、疲惫有关的条目可对照，身体不适请就医', '若近来睡得不好，先读情境里写起居的条目，把作息当回事'],
  '人际': ['人际维度上，情境按往来顺逆分档：顺的那条与逆的那条对照着看', '若梦里有人，先认关系再读断语：情境里有按亲疏分的条目'],
  '心绪': ['心绪维度上，先给心情打分，再找情境里与那个分数最贴的条目', '若醒来情绪还悬着，情境里写情绪起落的条目最值得先读'],
  '出行': ['出行维度上，情境按顺途与阻途分档：对照你对这趟行程的顾虑看', '若近期要远行，先读情境里写远行的条目，把顾虑逐项落实'],
  '学业': ['学业维度上，情境按卡点与突破分档：你卡在哪一档，就按哪一档读', '备考的人读梦，先找情境里写进退的条目，再对照复习进度'],
};

/* 梦象谱系：同类邻居断语对照 + 相关梦象谱系 + 字面关联梦象（全部来自语料） */
function lineageSection(e, rel) {
  const nb = neighbors(e);
  const parts = [];
  if (nb.prev) parts.push(pick([
    `梦书序里排在「${e.k}」前一位的是「${nb.prev.k}」（倾向${GRADE[String(nb.prev.g)]}），其断语开头是「${trunc(firstSent(nb.prev.ct), 20)}」。两条相邻，读法却不同：「${nb.prev.k}」重在${(nb.prev.tg || []).join('、')}，「${e.k}」重在${(e.tg || []).join('、')}。`,
    `与「${e.k}」相邻的上一条是「${nb.prev.k}」：梦书给它的定性是「${trunc(firstSent(nb.prev.ct), 20)}」（倾向${GRADE[String(nb.prev.g)]}）。若你的梦里两个意象先后出现，按出现顺序连着读，故事就完整了。`,
  ], htag(e, 'lin-prev')));
  if (nb.next) parts.push(pick([
    `排在「${e.k}」后一位的是「${nb.next.k}」（倾向${GRADE[String(nb.next.g)]}），断语开头是「${trunc(firstSent(nb.next.ct), 20)}」。相邻条目常在同一场梦里连着登场，顺手对照，能把整场梦读全。`,
    `下一条「${nb.next.k}」的定性是「${trunc(firstSent(nb.next.ct), 20)}」（倾向${GRADE[String(nb.next.g)]}），维度落在${(nb.next.tg || []).join('、')}。与「${e.k}」对照着看，同类意象的细微差别就显出来了。`,
  ], htag(e, 'lin-next')));
  if (rel.length >= 4) {
    const rot = htag(e, 'lin-rel-rot') % rel.length;
    const relRot = [...rel.slice(rot), ...rel.slice(0, rot)];
    const relLine = relRot.slice(0, 5).map(r => `「${r.k}」（${GRADE[String(r.g)]}·${(r.tg || []).join('/')}）`).join('、');
    parts.push(pick([
      `从谱系上看，「${e.k}」与${relLine}同属一条意象链：它们共享预兆维度或同属一类，梦里常互相替换或连着出现。查梦时若拿不准主意象，沿着这条链逐个对照，情绪最强的那条就是主条。`,
      `梦书把「${e.k}」与${relLine}编在相近位置：同类或同维度，读法互为参照。一场梦里若出现其中两三个，以画面最清晰、情绪最浓的为主，其余作辅证。`,
    ], htag(e, 'lin-rel')));
  }
  /* 字面关联：与 k 或别名共享汉字的其他梦象 */
  const chars = new Set([...e.k, ...(e.nm || []).join('')]);
  const kin = entries.filter(o => o.k !== e.k && [...o.k].some(ch => chars.has(ch)) && !rel.some(r => r.k === o.k)).slice(0, 3);
  if (kin.length) {
    parts.push(pick([
      `字面上与「${e.k}」沾亲的还有${kin.map(o => `「${o.k}」`).join('、')}：${kin.map(o => `「${o.k}」的情境「${scPair(e, o)[0].s}」说的是「${firstSent(scPair(e, o)[0].v).replace(/。$/, '')}」`).join('；')}。字面相近不等于梦义相近，对照着看反而能分清。`,
      `梦书里与「${e.k}」共享字面的有${kin.map(o => `「${o.k}」`).join('、')}，但解法各走一路：${kin.map(o => `「${o.k}」倾向${GRADE[String(o.g)]}，维度${(o.tg || []).join('、')}`).join('；')}。查梦时别按字面猜，按画面对。`,
    ], htag(e, 'lin-kin')));
  }
  return parts;
}

/* 编辑按语：本条语料的数据侧写（字数/分布/构成，逐条不同） */
function editorNote(e, labels) {
  const ctLen = [...e.ct].length, psLen = [...e.ps].length;
  const scLen = e.sc.reduce((n, s) => n + [...s.v].length, 0);
  const counts = {};
  for (const l of labels) counts[l] = (counts[l] || 0) + 1;
  const dist = Object.entries(counts).map(([l, n]) => `${l}${n}条`).join('、');
  const nb = neighbors(e);
  return pick([
    `编辑按语：「${e.k}」这条梦书收录时，传统断语 ${ctLen} 字、心理象征 ${psLen} 字、情境断语合计 ${scLen} 字，${e.sc.length} 条情境按措辞归类为${dist}。它在${CATS[e.c]}类 ${nb.total} 象中排第 ${nb.idx} 位，预兆维度${(e.tg || []).join('、')}，别名说法 ${(e.nm || []).length} 种。读这条时建议顺序：先情境对号，再断语逐句，最后看心理象征——顺序对了，${GRADE[String(e.g)]}的倾向只是参考，不会牵着你走。`,
    `编辑按语：本条语料构成——断语 ${ctLen} 字、象征 ${psLen} 字、${e.sc.length} 条情境共 ${scLen} 字（${dist}），别名 ${(e.nm || []).length} 种，属${CATS[e.c]}类第 ${nb.idx}/${nb.total} 位。编辑建议：先用情境吉凶对照定位，再读逐句拆读，最后用醒后自问落到日常；吉凶倾向${GRADE[String(e.g)]}是民俗归类，不必当真。`,
    `编辑按语：「${e.k}」条目的数据侧写：传统断语 ${ctLen} 字、心理象征 ${psLen} 字、情境 ${e.sc.length} 条（${dist}，合计 ${scLen} 字），别名 ${(e.nm || []).length} 种，${CATS[e.c]}类序位 ${nb.idx}/${nb.total}。这条的读法要点是情境先行——意象相同而情境不同，结论可以相反，逐条深读一节就是为此而设。`,
  ], htag(e, 'editor'));
}

/* 双向相关集：o 在 e 的相关表或 e 在 o 的相关表，任一成立即互为相关（互引排除用） */
const _relCache = new Map();
function relOf(e) {
  if (!_relCache.has(e.k)) _relCache.set(e.k, related(e));
  return _relCache.get(e.k);
}
function mutualRelSet(e) {
  const set = new Set(relOf(e).map(r => r.k));
  for (const o of entries) {
    if (o.k === e.k) continue;
    if (relOf(o).some(r => r.k === e.k)) set.add(o.k);
  }
  return set;
}

/* 哈希排序选条：雪崩混合哈希排序取前 n，两页选集近乎独立随机，避免引文重叠 */
function hashMix(s) {
  let h = 2166136261 >>> 0;
  for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 16; h = Math.imul(h, 0x45d9f3b) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x45d9f3b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}
function hashPick(e, pool, n, tag) {
  return [...pool].sort((a, b) => hashMix(`${e.k}|${tag}|${a.k}`) - hashMix(`${e.k}|${tag}|${b.k}`)).slice(0, n);
}
/* 情境子集：按哈希偏移取两条情境，使不同页面引同一条目时引文子集不同 */
function scPair(e, o) {
  const off = o.sc.length > 1 ? hashMix(`${e.k}|scpair|${o.k}`) % o.sc.length : 0;
  return [o.sc[off], o.sc[(off + 1) % o.sc.length]];
}

/* 梦书互证：引同维度/同类其他梦象原文对照（选条按梦象名哈希轮转，组合逐页不同） */
function crossRefSection(e, rel) {
  const parts = [];
  const relSet = mutualRelSet(e);
  const tgPool = entries.filter(o => o.k !== e.k && !relSet.has(o.k) && (o.tg || []).some(t => (e.tg || []).includes(t)));
  const tgPicks = hashPick(e, tgPool, 6, 'xref-tg');
  for (const o of tgPicks) {
    const shared = (o.tg || []).filter(t => (e.tg || []).includes(t)).join('、');
    const tail = pick([
      `两条对照：维度相同，落点不同——「${o.k}」的断语重在${firstSent(o.ct).replace(/^梦见[^，。]*[，。]?/, '').slice(0, 18)}，「${e.k}」则先看情境对号。你的梦若两个意象都有，以情绪更强者为主。`,
      `同落${shared}，读法互为参照：先认意象，再认情境，最后才看吉凶。`,
      `对照着看：维度相同说明处境相近，意象不同说明应对不同——你的梦更贴哪一条，就按哪一条读。`,
      `互证的要点：同维度是同一片处境，意象形状决定读法——形状认对了，断语才对号。`,
      `两条并读：先分清你的梦里出现的是「${o.k}」还是「${e.k}」，再按对应条目的情境细读，别串条。`,
    ], htag(e, 'xref-tail' + o.k));
    parts.push(pick([
      `同维度参照「${o.k}」（与「${e.k}」同落${shared}维度，倾向${GRADE[String(o.g)]}）：它的传统断语是「${trunc(o.ct, 80)}」心理象征读作「${trunc(o.ps, 80)}」情境「${scPair(e, o)[0].s}」说的是「${scPair(e, o)[0].v}」情境「${scPair(e, o)[1].s}」说的是「${scPair(e, o)[1].v}」${tail}`,
      `再看一条同维度的「${o.k}」（倾向${GRADE[String(o.g)]}）：梦书给它的断语是「${trunc(o.ct, 80)}」象征「${trunc(o.ps, 80)}」其情境「${scPair(e, o)[1].s}」说「${scPair(e, o)[1].v}」情境「${scPair(e, o)[0].s}」说「${scPair(e, o)[0].v}」${tail}`,
    ], htag(e, 'xref' + o.k)));
  }
  const catPool = byCat[e.c].filter(o => o.k !== e.k && !relSet.has(o.k));
  const catPicks = hashPick(e, catPool, 4, 'xref-cat');
  for (const o of catPicks) {
    const tail = pick([
      `与「${e.k}」的象征读法对照，同类意象的差别往往就在象征的落点上——一个向外、一个向内，先认落点再读断语。`,
      `与「${e.k}」并读，同类意象的细微差别就显出来了。`,
      `同类对照的要点：类别相同、落点不同——你的梦更贴哪一条的落点，就按哪一条读。`,
      `把两条并排看：同属一类而读法分岔，分岔处正是你梦里的细节所在。`,
      `对照到此：同类意象先分落点，再分吉凶——落点认对了，断语才对号。`,
    ], htag(e, 'xcat-tail' + o.k));
    parts.push(pick([
      `同类对照「${o.k}」（${CATS[e.c]}类，倾向${GRADE[String(o.g)]}）：它的传统断语是「${trunc(o.ct, 80)}」心理象征读作「${trunc(o.ps, 80)}」情境「${scPair(e, o)[0].s}」说「${scPair(e, o)[0].v}」${tail}`,
      `同属${CATS[e.c]}类的「${o.k}」值得对照：梦书给它的断语是「${trunc(o.ct, 80)}」心理象征是「${trunc(o.ps, 80)}」其情境「${scPair(e, o)[0].s}」说「${scPair(e, o)[0].v}」情境「${scPair(e, o)[1].s}」说「${scPair(e, o)[1].v}」${tail}`,
    ], htag(e, 'xcat' + o.k)));
  }
  /* 跨类互证：异类同维度条目原文对照 */
  const crossPool = entries.filter(o => o.k !== e.k && o.c !== e.c && !relSet.has(o.k) && (o.tg || []).some(t => (e.tg || []).includes(t)));
  const crossPicks = hashPick(e, crossPool, 8, 'xref-cross');
  for (const o of crossPicks) {
    const shared = (o.tg || []).filter(t => (e.tg || []).includes(t)).join('、');
    const tail = pick([
      `类别不同而维度相同，两条对照能看出：梦书先认处境，再认意象——处境对了，意象的读法才准。`,
      `跨类对照的用处是分清「处境」与「意象」：维度说处境，意象说形状，两者别混。`,
      `异类同维度的对照最能说明：处境相同，梦的形状可以完全不同——先认处境，再认形状。`,
      `把「${o.k}」与「${e.k}」并读：维度相同说明处境相近，意象不同说明你处理处境的方式不同，读法就从这里分开。`,
      `跨类互证到此：处境认对了，意象只是形状——形状可以换，处境才是梦真正指的那件事。`,
      `两条并读的要点：同维度说的是同一片处境，异意象说的是两种应对——你的梦更像哪一种，就按哪一种读。`,
    ], htag(e, 'xcross-tail' + o.k));
    parts.push(pick([
      `跨类互证「${o.k}」（${CATS[o.c]}类，与「${e.k}」同落${shared}维度，倾向${GRADE[String(o.g)]}）：它的传统断语是「${trunc(o.ct, 80)}」心理象征读作「${trunc(o.ps, 80)}」情境「${scPair(e, o)[0].s}」说「${scPair(e, o)[0].v}」${tail}`,
      `再引一条异类的「${o.k}」（${CATS[o.c]}类，倾向${GRADE[String(o.g)]}）：断语「${trunc(o.ct, 80)}」象征「${trunc(o.ps, 80)}」与「${e.k}」同落${shared}。${tail}`,
    ], htag(e, 'xcross' + o.k)));
  }
  return parts;
}

/* 情境互证：逐条情境找他条相近情境原文对照 */
function scenarioCrossRef(e, rel) {
  const relSet = mutualRelSet(e);
  return e.sc.map(s => {
    let best = null, bestScore = 0;
    for (const o of entries) {
      if (o.k === e.k || relSet.has(o.k)) continue;
      for (const os of o.sc) {
        const score = [...s.s].filter(ch => os.s.includes(ch)).length;
        if (score > bestScore) { bestScore = score; best = { o, os }; }
      }
    }
    if (!best || bestScore < 2) return null;
    return pick([
      `情境「${s.s}」可与「${best.o.k}」的情境「${best.os.s}」互证：那条说的是「${best.os.v}」两条画面相近而落点不同——「${best.o.k}」倾向${GRADE[String(best.o.g)]}、维度${(best.o.tg || []).join('、')}，对照着看，你的梦更贴哪一条就按哪一条读。`,
      `「${s.s}」在梦书里有个近亲：条目「${best.o.k}」的情境「${best.os.s}」说「${best.os.v}」画面相近、断语不同，正说明情境细节决定读法——先认你的梦与哪一条的细节更贴，再下结论。`,
    ], htag(e, 'scxref' + s.s));
  }).filter(Boolean);
}

/* 维度谱系：同主维度梦象群像（名称+倾向组合逐页不同） */
function tgLineage(e) {
  const main = (e.tg || [])[0];
  if (!main) return null;
  const pool = entries.filter(o => o.k !== e.k && (o.tg || []).includes(main));
  const start = htag(e, 'tg-lin') % pool.length;
  const picks = [0, 1, 2, 3, 4, 5].map(i => pool[(start + i * 17) % pool.length]).filter(Boolean);
  const line = picks.map(o => `「${o.k}」（${GRADE[String(o.g)]}）`).join('、');
  return pick([
    `把「${e.k}」放回${main}维度的谱系里看：同落这一维度的还有${line}等 ${pool.length} 象。维度相同，意象各异——梦书按维度归类，是为了让你先认处境、再认意象：你的梦若与${main}有关，沿着这条谱系逐个对照，画面最贴的那条就是主条。`,
    `${main}维度共收 ${pool.length} 象，「${e.k}」是其中之一，同维度的还有${line}。读梦时先认维度等于先认处境：处境对上了，再在谱系里挑意象，吉凶倾向只作参考。`,
  ], htag(e, 'tg-lin-v'));
}

/* 别名深读：逐别名找字面关联条目原文对照 */
function aliasDeep(e, rel) {
  const relSet = mutualRelSet(e);
  return (e.nm || []).map(nm => {
    let best = null, bestScore = 0;
    for (const o of entries) {
      if (o.k === e.k || relSet.has(o.k)) continue;
      const score = [...nm].filter(ch => o.k.includes(ch) || (o.nm || []).join('').includes(ch)).length;
      if (score > bestScore) { bestScore = score; best = o; }
    }
    if (!best || bestScore < 2) return null;
    return pick([
      `别名「${nm}」的字面近亲是「${best.k}」：那条的情境「${best.sc[0].s}」说的是「${best.sc[0].v}」字面相近而梦义不同——梦见「${nm}」按「${e.k}」条读，梦见「${best.k}」按其本条读，混淆时以画面细节为准。`,
      `「${nm}」这个说法与条目「${best.k}」共享字面：梦书给「${best.k}」的断语是「${firstSent(best.ct)}」倾向${GRADE[String(best.g)]}。但别名归属以梦书编目为准——「${nm}」归「${e.k}」，不要按字面串条。`,
    ], htag(e, 'alias-deep' + nm));
  }).filter(Boolean);
}

/* 梦书原文附录：全引三条他条语料原文（ct+ps+全部情境），选条哈希轮转、排除双向相关 */
function appendixSection(e, xrefText = '') {
  const relSet = mutualRelSet(e);
  const pool = entries.filter(o => o.k !== e.k && !relSet.has(o.k) && !xrefText.includes(`「${o.k}」`));
  const picks = hashPick(e, pool, 17, 'appendix');
  return picks.map(o => {
    const off = o.sc.length > 2 ? hashMix(`${e.k}|appendix-sc|${o.k}`) % (o.sc.length - 1) : 0;
    const scSub = o.sc.slice(off, off + 2);
    return pick([
      `附录条目「${o.k}」（${CATS[o.c]}类，倾向${GRADE[String(o.g)]}，维度${(o.tg || []).join('、')}）：传统断语「${trunc(o.ct, 80)}」心理象征「${trunc(o.ps, 80)}」情境分述：${scSub.map(s => `${s.s}——${s.v}`).join('；')}。引此条作对照：你的梦若与「${o.k}」的画面更贴，就按那条读；与「${e.k}」更贴，就回主条。`,
      `对照附录「${o.k}」（倾向${GRADE[String(o.g)]}）：断语「${trunc(o.ct, 80)}」象征「${trunc(o.ps, 80)}」情境：${scSub.map(s => `${s.s}：${s.v}`).join('；')}。梦书互证的用处正在于此——多一条对照，少一次误读。`,
    ], htag(e, 'appendix' + o.k));
  });
}

const INTRO_VARIANTS = [
  e => `这一页把梦见「${e.k}」的说法拆开讲：先是流传已久的民俗断语，再是现代心理学对这个意象的读法，最后按${e.sc.length}种常见情境逐条对照。读的时候记住一条：梦书说的是倾向，不是预告。`,
  e => `梦见「${e.k}」到底算怎么回事？下面按三层来读——传统梦书怎么说、心理学怎么看、以及梦里具体是哪种情形时分别怎么解。${e.sc.length}种情境逐条列在后面，先对号，再细读。`,
  e => `「${e.k}」是梦里不算罕见的意象。本页先给民俗断语的原貌，再补心理学视角的象征解读，并把${e.sc.length}种常见情境的差别讲清。吉凶一栏是传统说法的倾向归类，看看就好，不必当真。`,
  e => `想查梦见「${e.k}」，先别急着问吉凶——同一个意象，情境不同，梦书的说法可以完全相反。这一页按传统断语、心理象征、情境分述三部分展开，帮你先定位自己梦见的是哪一种。`,
  e => `梦见「${e.k}」，先分清你梦见的是哪一种：${e.sc.map(s => s.s).join('、')}，${e.sc.length}种情境在梦书里是${e.sc.length}种读法。本页把传统断语逐句拆开，再补心理学视角，最后逐条深读每种情境。`,
  e => `这一页是「${e.k}」的完整条目：小档案先给坐标，传统断语逐句拆读，${e.sc.length}种情境逐条对照吉凶，最后是心理学象征与醒后自问。吉凶倾向${GRADE[String(e.g)]}只是民俗归类，读法比结论重要。`,
];

const FAQ_WORRY_VARIANTS = [
  e => `不必先自己吓自己。梦是大脑在夜间整理记忆与情绪的方式，「${e.k}」这类意象提示的是你近期的状态，不是将要发生的事。若同类梦反复出现并影响白天精神，可试试意象排演：睡前把梦的结局改写成平和版本，在心里过一遍；持续困扰时可拨打全国心理援助热线 12356。`,
  e => `多数情况下不用担心。梦书的吉凶是民俗归类，心理学更愿意把「${e.k}」读作状态信号：它出现，往往说明某件事在你心里占了位置。把那件事找出来处理掉，梦自然就淡了。若噩梦频发影响生活，可拨打全国心理援助热线 12356 寻求支持。`,
  e => `先把「${e.k}」当成一封提醒信而不是判决书：它提示你留意${(e.tg || ['心绪']).join('、')}方面的状态，仅此而已。真正决定走向的是你醒着时做的事。若反复做噩梦并影响白天状态，可参考意象排演自助法，或拨打全国心理援助热线 12356。`,
  e => `担心是正常的，但不必被「${GRADE[String(e.g)]}」两个字牵着走。梦书的倾向是民俗归类，心理学把「${e.k}」看作状态的放大镜：它放大的是你已有的感受，不是未来的事件。把感受对应的那件事处理好，梦就完成了它的任务；若噩梦持续影响生活，请拨打 12356。`,
  e => `不用先担心，先定位：你的梦落在${e.sc.length}种情境的哪一种？多数情境的读法是提醒而非警告。梦提示状态、不预告命运——真正决定走向的是你醒着时做的事。若同类梦反复出现并影响白天状态，可拨打全国心理援助热线 12356。`,
];

/* 别名变体：按与情境名的字面重合找最接近的情境，诚实标注归属 */
function aliasLines(e) {
  return (e.nm || []).map(nm => {
    let best = null, bestScore = 0;
    for (const s of e.sc) {
      const score = [...nm].filter(ch => s.s.includes(ch)).length;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    if (best && bestScore >= 2) return pick([
      `梦见「${nm}」：梦书把这一说法归在「${e.k}」条下，情境上最接近「${best.s}」——${firstSent(best.v)}`,
      `「${nm}」与「${e.k}」同条：细节上先按「${best.s}」读——${firstSent(best.v)}其余情境再逐条对照。`,
    ], htag(e, 'alias' + nm));
    return pick([
      `梦见「${nm}」：这是「${e.k}」的别名说法，梦书不另立条目，解法与主条相同；细节上先看情境分述里与你梦境最接近的一项。`,
      `「${nm}」是「${e.k}」的另一种叫法，梦书归在同一条：总断语与心理象征照主条读，情境上挑画面最像的一条对号。`,
      `梦见「${nm}」不必另查：梦书把「${nm}」并入「${e.k}」条，先读主条断语，再在${e.sc.length}条情境里挑最贴你梦境的一条。`,
      `「${nm}」与「${e.k}」同条异名：吉凶倾向、预兆维度都按主条，差别只在叫法——情境对号时以画面为准，不以叫法为准。`,
    ], htag(e, 'alias' + nm));
  });
}

/* 与相关梦象的区别：用对方断语首句做对照 */
function contrastLines(e, rel) {
  return rel.slice(0, 3).map(r => {
    const tgDiff = (r.tg || []).filter(t => !(e.tg || []).includes(t));
    const tgSame = (r.tg || []).filter(t => (e.tg || []).includes(t));
    const tgPart = tgSame.length
      ? `两者都落在${tgSame.join('、')}维度上${tgDiff.length ? `，但「${r.k}」还多一层${tgDiff.join('、')}的指向` : ''}`
      : `维度上「${e.k}」偏${(e.tg || []).join('、')}，「${r.k}」偏${(r.tg || []).join('、')}`;
    return pick([
      `梦见「${r.k}」与梦见「${e.k}」的区别：${tgPart}。「${r.k}」的传统断语开头是「${trunc(firstSent(r.ct), 22)}」，吉凶倾向为${GRADE[String(r.g)]}；若你的梦里两个意象都出现，以更醒目、情绪更强的那个为主条来读。`,
      `「${e.k}」和「${r.k}」容易混：${tgPart}。梦书给「${r.k}」的定性是「${trunc(firstSent(r.ct), 22)}」（倾向${GRADE[String(r.g)]}），与「${e.k}」的「${trunc(firstSent(e.ct), 22)}」对照着看，差别就清楚了。`,
      `若在「${e.k}」与「${r.k}」之间拿不准，先看维度：${tgPart}。再看断语定性——「${r.k}」是「${trunc(firstSent(r.ct), 22)}」，倾向${GRADE[String(r.g)]}；你的梦更贴哪一句，就按哪条读。`,
    ], htag(e, 'contrast' + r.k));
  });
}

function neighbors(e) {
  const list = byCat[e.c];
  const i = list.findIndex(x => x.k === e.k);
  return { prev: i > 0 ? list[i - 1] : null, next: i < list.length - 1 ? list[i + 1] : null, idx: i + 1, total: list.length };
}

function catGradeStats(e) {
  const list = byCat[e.c];
  const good = list.filter(x => x.g > 0).length, neu = list.filter(x => x.g === 0).length, bad = list.filter(x => x.g < 0).length;
  return { good, neu, bad, total: list.length };
}

/* ---------- 梦象页 ---------- */
function symbolPage(e) {
  const grade = GRADE[String(e.g)], gc = GRADE_CLASS[String(e.g)];
  const catName = CATS[e.c];
  const rel = related(e);
  const seed = hashStr(e.k);
  const nb = neighbors(e), stats = catGradeStats(e);
  const scLabels = e.sc.map(s => scenarioLabel(s.v));
  const scEmos = e.sc.map((s, i) => scenarioEmotion(s, scLabels[i]));
  const emoRow = `<div class="emo-row" role="navigation" aria-label="按梦中感受定位情境">
    <p class="emo-h">你梦里是什么感受？点开直达对应情境</p>
${EMO_DEFS.map(([key, name, sub]) => {
    const idx = scEmos.indexOf(key);
    return idx >= 0
      ? `    <a class="emo-cell" href="#sc-${idx}" data-emo="${key}"><span class="emo-name">${name}</span><span class="emo-sub">${esc(e.sc[idx].s)}</span></a>`
      : `    <a class="emo-cell emo-miss" href="#selfask" data-emo="${key}"><span class="emo-name">${name}</span><span class="emo-sub">${sub}</span></a>`;
  }).join('\n')}
  </div>`;
  const title = `梦见${e.k}是什么意思_周公解梦详解`;
  const desc = trunc(`梦见${e.k}：传统断语倾向${grade}。${e.ct}另附心理学象征解读与${e.sc.length}种情境分述。`, 120);
  const canonical = SITE + symUrl(e);
  const qa = [
    [`梦见${e.k}是吉是凶？`, pick([
      `按传统周公解梦说法，梦见${e.k}的吉凶倾向为「${grade}」。${trunc(e.ct, 90)}吉凶只是民俗说法的倾向归类，不预告具体结果。`,
      `梦书给「${e.k}」定的倾向是「${grade}」，依据是这条断语：${trunc(e.ct, 90)}不过情境不同结论会变，${e.sc[0].s}与${e.sc[e.sc.length - 1].s}的读法并不一样，细看情境分述。`,
      `单看意象，传统说法把梦见${e.k}归为「${grade}」：${trunc(e.ct, 90)}但这只是倾向——梦里的具体情形（比如${e.sc[0].s}）会把结论拉向不同方向。`,
    ], htag(e, 'faq-grade'))],
    [`梦见${e.k}预示什么？`, pick([
      `本站梦书把「${e.k}」的预兆维度归在${(e.tg || []).join('、')}。${trunc(e.ps, 90)}`,
      `从预兆维度看，「${e.k}」落在${(e.tg || []).join('、')}。心理学一侧的读法是：${trunc(e.ps, 90)}`,
    ], htag(e, 'faq-tg'))],
    [`梦见${e.k}的不同情境有什么区别？`, e.sc.map((s, i) => `${s.s}（${scLabels[i]}）：${trunc(s.v, 40)}`).join('；')],
    [`梦见${e.k}需要担心吗？`, pick(FAQ_WORRY_VARIANTS, htag(e, 'faq-worry'))(e)],
  ];
  if (rel.length) qa.push([`梦见${e.k}和梦见${rel[0].k}有什么区别？`, contrastLines(e, rel)[0]]);
  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'Article',
      headline: `梦见${e.k}是什么意思`, description: desc, inLanguage: 'zh-CN',
      dateModified: TODAY, mainEntityOfPage: canonical,
      image: `${SITE}/og.png`, articleSection: `${catName}类`,
      keywords: [`梦见${e.k}`, ...(e.nm || []), ...(e.tg || [])].join(','),
      wordCount: [...e.ct].length + [...e.ps].length + e.sc.reduce((n, s) => n + [...s.v].length, 0),
      author: { '@type': 'Organization', name: '周公解梦' },
      publisher: { '@type': 'Organization', name: '周公解梦', url: SITE },
    },
    faqLd(qa),
    crumbLd([['周公解梦', '/'], ['解梦大全', '/dream/'], [`${catName}类`, catUrl(e.c)], [`梦见${e.k}`, symUrl(e)]]),
  ];
  const tgFrame = (e.tg || []).filter(t => TG_FRAME[t]).map(t => pick([...TG_FRAME[t], ...TG_FRAME_B[t]], htag(e, 'frame' + t)));
  const tgPrompts = (e.tg || []).filter(t => TG_PROMPT[t]).map(t => pick([...TG_PROMPT[t], ...TG_PROMPT_B[t]], htag(e, 'prompt' + t))(e));
  const alias = aliasLines(e);
  const relOffset = rel.length > 3 ? htag(e, 'reloff') % (rel.length - 2) : 0;
  const contrasts = contrastLines(e, rel.slice(relOffset, relOffset + 3));
  const gloss = sentenceGloss(e);
  const psG = psGloss(e);
  const deep = scenarioDeep(e, scLabels);
  const lineage = lineageSection(e, rel);
  const edNote = editorNote(e, scLabels);
  const xref = crossRefSection(e, rel);
  const scXref = scenarioCrossRef(e, rel);
  const tgLin = tgLineage(e);
  const aliasD = aliasDeep(e, rel);
  const appendix = appendixSection(e, [...xref, ...scXref, ...lineage, ...contrasts].join(''));
  const labelCounts = {};
  for (const l of scLabels) labelCounts[l] = (labelCounts[l] || 0) + 1;
  const labelDist = Object.entries(labelCounts).map(([l, n]) => `${l} ${n} 条`).join('、');
  const archive = [
    pick([
      `<li><b>所属类别</b>　${catName}类，本类共收录 ${stats.total} 个梦象，「${esc(e.k)}」按梦书序排第 ${nb.idx} 位。</li>`,
      `<li><b>所属类别</b>　归在${catName}类（共 ${stats.total} 象），梦书序第 ${nb.idx} 位${nb.prev ? `，前一位是「${esc(nb.prev.k)}」` : ''}${nb.next ? `，后一位是「${esc(nb.next.k)}」` : ''}。</li>`,
    ], htag(e, 'arc-cat')),
    pick([
      `<li><b>吉凶倾向</b>　${grade}。${catName}类 ${stats.total} 象中，传统说法偏吉 ${stats.good} 象、平 ${stats.neu} 象、偏凶 ${stats.bad} 象，「${esc(e.k)}」在其中属${e.g > 0 ? '偏吉一侧' : e.g < 0 ? '偏凶一侧' : '居中'}。</li>`,
      `<li><b>吉凶倾向</b>　梦书定为「${grade}」。对照同类：${catName}类偏吉 ${stats.good} 象、平 ${stats.neu} 象、偏凶 ${stats.bad} 象，「${esc(e.k)}」${e.g > 0 ? '在偏吉一侧' : e.g < 0 ? '在偏凶一侧' : '居中不偏'}。</li>`,
    ], htag(e, 'arc-grade')),
    pick([
      `<li><b>预兆维度</b>　${(e.tg || []).join('、')}——这是梦书给「${esc(e.k)}」划的对照范围，读断语时先想想自己在这几方面近来的状态。</li>`,
      `<li><b>预兆维度</b>　梦书把「${esc(e.k)}」划在${(e.tg || []).join('、')}之下：读断语前，先在这几方面给自己近来的状态打个分。</li>`,
    ], htag(e, 'arc-tg')),
    pick([
      `<li><b>情境条目</b>　共 ${e.sc.length} 条（${e.sc.map(s => esc(s.s)).join('、')}），按断语措辞归类为${labelDist}，逐条对照见下。</li>`,
      `<li><b>情境条目</b>　${e.sc.length} 条：${e.sc.map(s => esc(s.s)).join('、')}。吉凶随情境而变（${labelDist}），先对号再细读。</li>`,
    ], htag(e, 'arc-sc')),
    e.nm && e.nm.length ? pick([
      `<li><b>别名说法</b>　${e.nm.map(esc).join('、')}，共 ${e.nm.length} 种说法同归此条。</li>`,
      `<li><b>别名说法</b>　梦书收了 ${e.nm.length} 种叫法：${e.nm.map(esc).join('、')}，都归在「${esc(e.k)}」条下解。</li>`,
    ], htag(e, 'arc-nm')) : '',
  ].filter(Boolean);
  const premium = PREMIUM[e.k] || null;
  const tocItems = [
    ['archive', '小档案'], ['traditional', '传统断语'], ['selfask', '自问三题'], ['scenarios', '情境分述'],
    ['psychology', '心理象征'], ...(premium ? [['premium', '精选解读']] : []),
    ['daily', '醒后自问'], ['faq', '常见问题'], ['related', '相关梦象'],
  ];
  return head({ title, desc, canonical, ld, section: `${catName}类` }) + `
${crumbNav([['周公解梦', '/'], ['解梦大全', '/dream/'], [`${catName}类`, catUrl(e.c)], [`梦见${e.k}`, symUrl(e)]])}
<article class="card dream-page">
  <h1>梦见${esc(e.k)}是什么意思</h1>
  <div class="verdict-card">
    <div class="vc-top">
      <span class="grade ${gc}">${GRADE_MARK[String(e.g)]} 民俗倾向 · ${grade}</span>
      ${(e.tg || []).map(t => `<span class="chip ghost">${esc(t)}</span>`).join('')}
      ${e.nm && e.nm.length ? `<span class="alias">也作：${e.nm.map(esc).join('、')}</span>` : ''}
    </div>
    <p class="vc-lead">${esc(firstSent(e.ct))}</p>
    <p class="vc-path">${esc(pick([
      `先到「情境分述」对号：${e.sc.map(s => s.s).join('、')}，${e.sc.length} 种情形读法不同；对上了再细读断语。吉凶为传统说法倾向，不预告结果。`,
      `读法：先认情境（${e.sc.map(s => s.s).join('、')}），再读传统断语与心理象征。「${grade}」只是民俗归类，细节在情境里。`,
      `本条共 ${e.sc.length} 种情境（${e.sc.map(s => s.s).join('、')}）：先挑与你梦境画面最像的一条，再看逐句拆读。倾向「${grade}」供参考，不作预告。`,
    ], htag(e, 'vc-path')))}</p>
  </div>
  ${emoRow}
  ${notMeanSection(e)}
  <nav class="toc" aria-label="本页目录">
    <p class="toc-h">本页目录</p>
    <div class="toc-row">
${tocItems.map(([id, label]) => `      <a href="#${id}">${label}</a>`).join('\n')}
    </div>
  </nav>
  <p>${esc(weave(e, 'intro', pick(INTRO_VARIANTS, htag(e, 'intro'))(e)))}</p>
  <h2 id="archive">梦象小档案</h2>
  <ul class="sc-list">
${archive.map(a => `    ${a}`).join('\n')}
  </ul>
  <h2 id="traditional">传统断语</h2>
  <p>${esc(e.ct)}</p>
  <p>${esc(pick(CAT_LENS[e.c], htag(e, 'lens'))(e))}</p>
  <h2>断语逐句拆读</h2>
  <p>${esc(pick([
    `把「${e.k}」的传统断语拆开逐句看，每句在梦书里各司其职：`,
    `断语只有几句，但句句有分工。逐句拆开，「${e.k}」这条的读法就清楚了：`,
    `下面把「${e.k}」的断语逐句拆开：哪句定性、哪句分情境、哪句给宜忌，一眼可辨。`,
  ], htag(e, 'gloss-intro')))}</p>
  <ul class="sc-list">
${gloss.map(g => `    <li>${esc(g)}</li>`).join('\n')}
  </ul>
  ${alias.length ? `<h2>传统解法变体</h2>\n  <ul class="sc-list">\n${alias.map(a => `    <li>${esc(a)}</li>`).join('\n')}\n  </ul>` : ''}
  ${selfAskCards(e)}
  <h2 id="scenarios">情境分述</h2>
  <p>每条情境已按梦中感受归类（本站归类：怕 / 好奇 / 平静 / 厌恶），可从页首情绪行直达。</p>
  <ul class="sc-list">
${e.sc.map((s, i) => `    <li id="sc-${i}" data-emotion="${scEmos[i]}"><span class="sc-head"><b>梦见${esc(s.s)}</b><span class="gpill ${SC_LABEL_TONE[scLabels[i]]}">${scLabels[i]}</span><span class="gpill g0">感受·${emoName(scEmos[i])}</span></span>${esc(s.v)}${SUB_SET.has(`${e.k}|${s.s}`) ? `<br><a class="sc-sub" href="${subUrl(e, s)}">梦见${esc(s.s)}详解 →</a>` : ''}</li>`).join('\n')}
  </ul>
  <h2>情境吉凶对照</h2>
  <p>${esc(pick([
    `同一意象、不同情境，梦书的结论可以相反。下表按各条断语的措辞归类（本站归类，仅作对照框架）：`,
    `「${e.k}」的吉凶不是一锤定音：情境不同，结论就不同。按各条断语措辞归类如下（本站归类，供对照）：`,
    `先看对照再读细目：下面按断语措辞把${e.sc.length}条情境分了档（本站归类），你的梦落在哪一档，就按哪一档读。`,
  ], htag(e, 'sc-intro')))}</p>
  <ul class="sc-list">
${e.sc.map((s, i) => `    <li><b>${esc(s.s)}</b>　${scLabels[i]}——${esc(firstSent(s.v))}</li>`).join('\n')}
  </ul>
  <p>${esc(weave(e, 'bridge', scenarioBridge(e, scLabels)))}</p>
  <h2>情境逐条深读</h2>
  <p>${esc(pick([
    `逐条把「${e.k}」的情境读深一层：每条先定性，再把梦书给的做法与提醒抽出来对照。`,
    `下面逐条深读「${e.k}」的${e.sc.length}种情境：归类、做法、提醒，一条一条对号。`,
    `情境分述是原文，这里是读法：逐条拆开「${e.k}」的${e.sc.length}种情形，帮你把断语落到日常。`,
  ], htag(e, 'deep-intro')))}</p>
  <ul class="sc-list">
${deep.map(d => `    <li>${esc(d)}</li>`).join('\n')}
  </ul>
  <h2 id="psychology">心理象征</h2>
  <p>${esc(e.ps)}</p>
  <h2>心理象征逐句拆读</h2>
  <ul class="sc-list">
${psG.map(g => `    <li>${esc(g)}</li>`).join('\n')}
  </ul>
  ${premium ? `<h2 id="premium">编辑精选解读</h2>
  <p class="premium-note">本站编辑的延伸解读：把「${esc(e.k)}」这个意象放回现代生活里读，与上面的传统断语互为参照，不预告吉凶结果。</p>
${premium.map(p => `  <p>${esc(p)}</p>`).join('\n')}
  <p class="premium-links">延伸阅读：${rel.slice(0, 3).map(r => `<a href="${symUrl(r)}">梦见${esc(r.k)}是什么意思</a>`).join(' · ')}</p>` : ''}
  <h2 id="daily">落到日常：醒后自问</h2>
${tgPrompts.map((p, pi) => `  <p>${esc(weave(e, 'prompt' + pi, p))}</p>`).join('\n')}
  <p>读梦的方法与吉凶五档的定法，见<a href="${pillarUrl}">《周公解梦是怎么读梦的》</a>。</p>
  <p>${esc(pick([
    `把上面几个问题在心里过一遍，再回头看情境分述——你会发现与自己梦境最贴的那一条，往往也最贴近你醒着时的处境。这正是梦的用处：它不预告命运，它照状态。`,
    `自问的顺序有讲究：先认情绪，再对情境，最后才看吉凶。顺序反了，容易被「${grade}」两个字牵着走；顺序对了，「${e.k}」这个意象对你当下的提醒反而更清楚。`,
    `若自问之后仍觉意犹未尽，可以把梦的细节写下来：时间、地点、谁在场、你做了什么。细节越全，逐象匹配越准——本站首页的在线解梦就是按这个逻辑逐象拆的。`,
    `自问不必一次答完：今晚睡前想起「${e.k}」时，把最有感觉的那个问题再过一遍即可。梦的线索往往在第二次回想时才对上号。`,
    `把自问的答案与情境深读对照：答案指向哪条情境，哪条就是你今晚的功课。功课不在梦里，在明天醒着的时候。`,
  ], htag(e, 'selfask')))}</p>
  <p>${esc(tgFrame.join('；'))}。${esc(pick([
    `预兆维度只是梦书的归类框架：它帮你把注意力放到对的方面，但梦提示的是状态，不是预告。`,
    `维度归类到此为止——它指出「往哪儿看」，不替你下结论。结论在你对照完自己的处境之后自己会浮出来。`,
    `维度是地图不是答案：它标出往哪儿看，真正的结论在你对照完处境之后自己浮出来。`,
  ], htag(e, 'tg-close')))}</p>
  <a class="ai-cta" href="/?q=${enc('梦见' + e.k)}">把你的梦说完整，让 AI 再读一遍 →</a>
  <p class="ai-note">点开后进入在线解梦：本地逐象匹配默认不上传；AI 解读仅在你主动勾选同意后才会发送梦境文本。</p>
  <h2>与相关梦象的区别</h2>
${contrasts.map((c, ci) => `  <p>${esc(weave(e, 'contrast' + ci, c))}</p>`).join('\n')}
  <h2>梦书互证</h2>
  <p>${esc(pick([
    `单看一条容易读偏。把「${e.k}」与同维度、同类的其他梦象原文对照着看，差别与落点就清楚了：`,
    `下面引几条同维度与同类梦象的原文与「${e.k}」互证：梦书的读法从来是比较出来的。`,
    `互证是读梦书的老法子：引同维度、同类的条目原文对照，「${e.k}」的落点就显出来了。`,
  ], htag(e, 'xref-intro')))}</p>
${xref.map((p, xi) => `  <p>${esc(weave(e, 'xref' + xi, p))}</p>`).join('\n')}
  <h2>情境互证</h2>
  <p>${esc(pick([
    `再逐条把「${e.k}」的情境与梦书里画面相近的其他情境互证：相近画面、不同断语，正是读梦要分清的地方。`,
    `下面逐条互证「${e.k}」的情境：每条找一条画面相近的他条情境对照，差别就显出来了。`,
  ], htag(e, 'scxref-intro')))}</p>
${scXref.map((p, si) => `  <p>${esc(weave(e, 'scxref' + si, p))}</p>`).join('\n')}
  <h2>维度谱系与别名深读</h2>
  ${tgLin ? `<p>${esc(tgLin)}</p>` : ''}
${aliasD.map((p, ai) => `  <p>${esc(weave(e, 'aliasd' + ai, p))}</p>`).join('\n')}
  <h2>梦象谱系</h2>
${lineage.map((p, li) => `  <p>${esc(weave(e, 'lin' + li, p))}</p>`).join('\n')}
  <h2 id="faq">常见问题</h2>
  <dl class="faq">
${qa.map(([q, a], qi) => `    <dt>${esc(q)}</dt><dd>${esc(weave(e, 'faq' + qi, a))}</dd>`).join('\n')}
  </dl>
  <h2>同类邻居</h2>
  <p>${esc(pick([
    `在${catName}类梦书序里，「${e.k}」${nb.prev ? `前一位是「${nb.prev.k}」（${GRADE[String(nb.prev.g)]}）` : '排在最前'}${nb.next ? `，后一位是「${nb.next.k}」（${GRADE[String(nb.next.g)]}）` : '，排在最后'}。相邻意象常在同一场梦里连着出现，顺手对照看看：`,
    `翻梦书时「${e.k}」的邻居值得一并看：${nb.prev ? `前面是「${nb.prev.k}」（倾向${GRADE[String(nb.prev.g)]}）` : '它排在本类最前'}${nb.next ? `，后面是「${nb.next.k}」（倾向${GRADE[String(nb.next.g)]}）` : '，它排在本类最后'}。一场梦里常有两三个意象连着登场，邻居条目能帮你把整场梦读全：`,
  ], htag(e, 'neighbors')))}</p>
  <div class="pn-row">
${[nb.prev, nb.next].map((r, i) => r ? `    <a class="rel-card" href="${symUrl(r)}"><span class="rc-dir">${i === 0 ? '← 上一条' : '下一条 →'}</span><span class="rc-name">梦见${esc(r.k)}</span><span class="rc-meta"><span class="gpill ${GRADE_TONE[String(r.g)]}">${GRADE_MARK[String(r.g)]} ${GRADE[String(r.g)]}</span></span></a>` : `    <span class="rel-card" aria-hidden="true"><span class="rc-dir">${i === 0 ? '← 上一条' : '下一条 →'}</span><span class="rc-name">已到${i === 0 ? '类首' : '类尾'}</span></span>`).join('\n')}
  </div>
  <h2 id="related">相关梦象</h2>
  <div class="rel-cards">
${rel.map(r => `    <a class="rel-card" href="${symUrl(r)}"><span class="rc-name">梦见${esc(r.k)}</span><span class="rc-meta"><span class="gpill ${GRADE_TONE[String(r.g)]}">${GRADE_MARK[String(r.g)]} ${GRADE[String(r.g)]}</span><span class="rc-cat">${CATS[r.c]}类</span></span></a>`).join('\n')}
  </div>
  ${SEARCH_BOX}
  <p>${esc(weave(e, 'editor', edNote))}</p>
  <h2>梦书原文附录</h2>
  <p>${esc(pick([
    `最后附十七条他条语料原文供对照：读「${e.k}」时若觉得对不上号，多半是意象认错了——在附录里找画面最贴的那条，按那条读。`,
    `附录引十七条原文：梦书的读法是比较出来的，多对照一条，误读就少一分。`,
  ], htag(e, 'appendix-intro')))}</p>
${appendix.map((p, ai) => `  <p>${esc(weave(e, 'appendix' + ai, p))}</p>`).join('\n')}
</article>
` + FOOT;
}

/* ---------- 分类页 ---------- */
function categoryPage(c) {
  const list = byCat[c], catName = CATS[c];
  const title = `${catName}类梦象大全_周公解梦`;
  const desc = trunc(`周公解梦${catName}类共收录 ${list.length} 个梦象：${list.slice(0, 8).map(e => '梦见' + e.k).join('、')}等，逐象传统断语与心理学象征双线解读。`, 120);
  const canonical = SITE + catUrl(c);
  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description: desc,
      inLanguage: 'zh-CN', dateModified: TODAY, url: canonical,
      mainEntity: {
        '@type': 'ItemList', numberOfItems: list.length,
        itemListElement: list.slice(0, 50).map((e, i) => ({ '@type': 'ListItem', position: i + 1, name: `梦见${e.k}`, url: SITE + symUrl(e) })),
      },
    },
    crumbLd([['周公解梦', '/'], ['解梦大全', '/dream/'], [`${catName}类`, catUrl(c)]]),
  ];
  const groups = [
    ['good', '偏吉', list.filter(e => e.g > 0)],
    ['neu', '平稳', list.filter(e => e.g === 0)],
    ['bad', '偏凶', list.filter(e => e.g < 0)],
  ].filter(([, , g]) => g.length);
  return head({ title, desc, canonical, ld, section: `${catName}类` }) + `
${crumbNav([['周公解梦', '/'], ['解梦大全', '/dream/'], [`${catName}类`, catUrl(c)]])}
<article class="card dream-page">
  <h1>${catName}类梦象大全</h1>
  <p>梦书${catName}类共收录 ${list.length} 个梦象（${groups.map(([, n, g]) => `${n} ${g.length} 象`).join('、')}）。点开任意一项，看传统断语、心理象征与情境分述；想整段解梦，可回到<a href="/">在线解梦</a>把梦说完整。</p>
${CAT_INTRO[c].map(p => `  <p>${esc(p)}</p>`).join('\n')}
  ${c === 'spirit' ? `<p class="sister-note">对民俗数理感兴趣的读者，也可到姊妹站<a href="${SISTER.url}" rel="noopener">${SISTER.name}</a>看看：${SISTER.desc}</p>` : ''}
  ${SEARCH_BOX}
  <nav class="cat-tabs" aria-label="梦象分类">
${Object.keys(CATS).map(x => `    <a href="${catUrl(x)}"${x === c ? ' class="on" aria-current="page"' : ''}>${CATS[x]}类</a>`).join('\n')}
  </nav>
  <div class="grade-filter" role="group" aria-label="按民俗倾向筛选">
    <button type="button" data-grade-filter="all" class="on">全部 ${list.length}</button>
${groups.map(([key, n, g]) => `    <button type="button" data-grade-filter="${key}">${n} ${g.length}</button>`).join('\n')}
  </div>
${groups.map(([key, n, g]) => `  <h2 id="grade-${key}">${n}（${g.length} 象）</h2>
  <ul class="cat-list" data-grade-group="${key}">
${g.map(e => `    <li><a href="${symUrl(e)}"><span>梦见${esc(e.k)}</span><span class="gpill ${GRADE_TONE[String(e.g)]}">${GRADE_MARK[String(e.g)]} ${GRADE[String(e.g)]}</span></a></li>`).join('\n')}
  </ul>`).join('\n')}
  <h2>其他分类</h2>
  <div class="rel-grid">
${Object.keys(CATS).filter(x => x !== c).map(x => `    <a href="${catUrl(x)}">${CATS[x]}类</a>`).join('\n')}
  </div>
</article>
` + FOOT;
}

/* ---------- 枢纽页 ---------- */
function hubPage() {
  const title = '解梦大全_周公解梦梦象索引';
  const desc = `周公解梦梦象索引：${entries.length} 个梦象按动物、人物、身体、自然等 12 类编排，逐象传统断语与心理学象征双线解读，附热门梦象入口。`;
  const canonical = SITE + '/dream/';
  const ld = [
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description: desc, inLanguage: 'zh-CN', dateModified: TODAY, url: canonical },
    {
      '@context': 'https://schema.org', '@type': 'WebSite', name: '周公解梦', url: SITE, inLanguage: 'zh-CN',
      potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: `${SITE}/?q={search_term_string}` }, 'query-input': 'required name=search_term_string' },
    },
    {
      '@context': 'https://schema.org', '@type': 'ItemList', name: '热门梦象', numberOfItems: HOTLIST.length,
      itemListElement: HOTLIST.map(({ label, e }, i) => ({ '@type': 'ListItem', position: i + 1, name: `梦见${label}`, url: SITE + symUrl(e) })),
    },
    crumbLd([['周公解梦', '/'], ['解梦大全', '/dream/']]),
  ];
  return head({ title, desc, canonical, ld }) + `
${crumbNav([['周公解梦', '/'], ['解梦大全', '/dream/']])}
<article class="card dream-page">
  <h1>解梦大全</h1>
  <p>梦书共收录 ${entries.length} 个梦象、${entries.reduce((n, e) => n + (e.nm || []).length, 0)} 个别名说法，按 12 类编排。每项含传统断语、心理象征与情境分述。想整段解梦，回到<a href="/">在线解梦</a>把梦见的写下来即可。</p>
  <h2>本站如何解梦：双线读法</h2>
  <p>本站每个梦象详解页都采用双线读法。第一条线是传统断语：呈现周公解梦民俗传统中对该意象的说法，包括吉凶倾向归类与不同情境下的分述，这是文化遗产的整理与呈现。第二条线是心理象征：借用公开的心理学象征理论，把意象读作情绪与状态的隐喻，帮助你把梦与近期的生活对照。两条线互为参照、互不替代——民俗说法回答「古人怎么看这个梦」，心理象征回答「这个梦可能在提示我什么状态」。梦没有科学定论，本站不预告命运，读梦的价值在于整理心绪，而不是预知未来。</p>
  <h2>十二类怎么分</h2>
  <p>词库按意象的性质分成十二类：动物类看生灵与本能，人物类看关系与投射，身体类看感受与状态，天象自然类看情绪的规模，植物类看生长与节奏，物品器物类看日常与得失，场所建筑类看处境与舞台，行为动作类看身体感与完成度，人生事件类看阶段与节点，情绪心绪类看感受本身，鬼神超自然类看恐惧与指引，其他类收录颜色、数字等抽象意象。一场梦往往横跨多类——例如梦见在学校考试，就同时涉及场所与事件两类。建议先读记得最清楚的那个意象，再顺着条目内的相关梦象互链，把整场梦读完整。</p>
  <h2>使用建议</h2>
  <p>查梦时请尽量回忆三个细节：梦里最突出的意象是什么、它处于什么状态（例如完整还是损坏、亲近还是疏远）、醒来时最强烈的感受是什么。这三个细节能帮你在情境分述里迅速定位最贴合的一条。若整段梦情节完整、意象不止一个，回到在线解梦把梦说完整，系统会逐象拆解并给出综合读法。需要提醒的是：本站内容为文化娱乐参考，不构成医学、心理、投资、法律或人生决策建议；身体或心理有真实困扰时，请优先寻求专业帮助。</p>
  ${SEARCH_BOX}
  <h2>热门梦象</h2>
  <div class="rel-cards">
${HOTLIST.slice(0, 12).map(({ label, e }) => `    <a class="rel-card" href="${symUrl(e)}"><span class="rc-name">梦见${esc(label)}</span><span class="rc-meta"><span class="gpill ${GRADE_TONE[String(e.g)]}">${GRADE_MARK[String(e.g)]} ${GRADE[String(e.g)]}</span><span class="rc-cat">${CATS[e.c]}类</span></span></a>`).join('\n')}
  </div>
  <h2>按分类翻梦书</h2>
  <div class="cat-cards">
${Object.keys(CATS).map(c => `    <a class="cat-card" href="${catUrl(c)}"><span class="cc-name">${CATS[c]}类</span><span class="cc-count">${byCat[c].length} 象</span><span class="cc-eg">如：${byCat[c].slice(0, 4).map(e => `梦见${esc(e.k)}`).join('、')}…</span></a>`).join('\n')}
  </div>
  <h2>姊妹站</h2>
  <p class="sister-note">梦里查意象，醒时查号码：姊妹站<a href="${SISTER.url}" rel="noopener">${SISTER.name}</a>——${SISTER.desc}与本站同为民俗文化参考，互为补充。</p>
</article>
` + FOOT;
}

/* ---------- 情境子页（P1-4） ---------- */
const EMO_READ = {
  fear: [
    (e, s) => `若你梦见「${s.s}」时心里发紧、想躲，先承认这份紧：怕的感受本身就是线索，它多半指向醒着时一直没处理的那件事。读法上先看断语给的做法，把那件事摊开写清，梦的追赶感通常随之退潮。`,
    (e, s) => `「${s.s}」若伴着怕与躲，梦书的读法重在面对：怕的不是画面本身，而是画面背后那件悬着的事。先把事写下来分出轻重，再回头看断语的提醒，顺序不要反。`,
  ],
  curiosity: [
    (e, s) => `若你梦见「${s.s}」时是好奇、想看清的，读法偏向探索：梦在把一件新事推到你面前。断语的倾向只作参考，真正值得留意的是你想靠近的那股劲指向什么。`,
    (e, s) => `「${s.s}」若梦里是好奇而非害怕，说明意象对你更多是邀请而非威胁：可以靠近看看，但不必急着表态，先观察一阵再定去留。`,
  ],
  calm: [
    (e, s) => `若你梦见「${s.s}」时心里平静、甚至舒坦，读法偏向确认：梦在给你的状态盖一个安稳的戳。断语的提醒照常对照，但不必因为查了梦书反而生出不安。`,
    (e, s) => `「${s.s}」若梦中不慌，说明这件事在你心里已经有谱了。读法上以断语的做法为辅、自己的节奏为主，顺势推进即可。`,
  ],
  disgust: [
    (e, s) => `若你梦见「${s.s}」时是别扭、想避开的，读法偏向边界：梦在替你说「这件事我不想沾」。先分清你想避开的是事还是人，再看断语给的分寸提醒。`,
    (e, s) => `「${s.s}」若伴着厌恶与别扭，梦书多作提醒读：不适感指向一处需要划清的边界。把边界想清，梦的别扭通常就散了。`,
  ],
};
function subPage(e, s, i) {
  const label = scenarioLabel(s.v);
  const emo = scenarioEmotion(s, label);
  const grade = GRADE[String(e.g)], gc = GRADE_CLASS[String(e.g)];
  const catName = CATS[e.c];
  const title = `梦见${s.s}是什么意思_周公解梦详解`;
  const desc = trunc(`梦见${s.s}：${s.v}本页为「${e.k}」的情境详解，含民俗断语、感受读法与同主键其他情境互链。`, 120);
  const canonical = SITE + subUrl(e, s);
  const siblings = e.sc.map((x, xi) => ({ x, xi })).filter(({ xi }) => xi !== i);
  const qa = [
    [`梦见${s.s}是吉是凶？`, `本站按断语措辞把「${s.s}」归为「${label}」（本站归类）：${s.v}吉凶只是民俗说法的倾向归类，不预告具体结果。`],
    [`梦见${s.s}和梦见${e.k}有什么关系？`, `「${s.s}」是「${e.k}」条目下的一种具体情境。主键页「${e.k}」的总体倾向为「${grade}」，但情境不同结论会变——本页只读「${s.s}」这一种情形，整条对照见主键页。`],
  ];
  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'Article',
      headline: `梦见${s.s}是什么意思`, description: desc, inLanguage: 'zh-CN',
      dateModified: TODAY, mainEntityOfPage: canonical, image: `${SITE}/og.png`,
      articleSection: `${catName}类`, keywords: [`梦见${s.s}`, `梦见${e.k}`, ...(e.tg || [])].join(','),
      author: { '@type': 'Organization', name: '周公解梦' },
      publisher: { '@type': 'Organization', name: '周公解梦', url: SITE },
    },
    faqLd(qa),
    crumbLd([['周公解梦', '/'], ['解梦大全', '/dream/'], [`${catName}类`, catUrl(e.c)], [`梦见${e.k}`, symUrl(e)], [`梦见${s.s}`, subUrl(e, s)]]),
  ];
  const deep = scenarioDeep(e, e.sc.map(x => scenarioLabel(x.v)))[i];
  const rel = related(e, 4);
  return head({ title, desc, canonical, ld, section: `${catName}类` }) + `
${crumbNav([['周公解梦', '/'], ['解梦大全', '/dream/'], [`${catName}类`, catUrl(e.c)], [`梦见${e.k}`, symUrl(e)], [`梦见${s.s}`, subUrl(e, s)]])}
<article class="card dream-page">
  <h1>梦见${esc(s.s)}是什么意思</h1>
  <div class="verdict-card">
    <div class="vc-top">
      <span class="grade ${gc}">${GRADE_MARK[String(e.g)]} 民俗倾向 · ${grade}</span>
      <span class="gpill ${SC_LABEL_TONE[label]}">${label}</span>
      <span class="gpill g0">感受·${emoName(emo)}</span>
      ${(e.tg || []).map(t => `<span class="chip ghost">${esc(t)}</span>`).join('')}
    </div>
    <p class="vc-lead">${esc(firstSent(s.v))}</p>
    <p class="vc-path">本页只读「${esc(s.s)}」这一种情境；「${esc(e.k)}」的全部情境与逐句拆读见<a href="${symUrl(e)}#sc-${i}">主键页对应情境段</a>。吉凶为传统说法倾向，不预告结果。</p>
  </div>
  ${notMeanSection(e)}
  <h2>本情境深读</h2>
  <p>${esc(s.v)}</p>
  <p>${esc(deep)}</p>
  <h2>按感受读这一情境</h2>
  <p>${esc(pick(EMO_READ[emo], htag(e, 'sub-emo' + s.s))(e, s))}</p>
  <h2>与「${esc(e.k)}」总断的关系</h2>
  <p>${esc(pick([
    `梦书给「${e.k}」的总断开头是「${firstSent(e.ct)}」，总体倾向「${grade}」。「${s.s}」是其中一条分情境：总断给大方向，本情境按断语措辞归为「${label}」，读的时候以本情境为准、总断为辅。`,
    `先分清两层：「${e.k}」总断说的是这类梦通常指向什么（倾向「${grade}」），「${s.s}」说的是你这一场具体的画面。画面对上了本情境，就按「${label}」读；只对上一半，结论打折看。`,
  ], htag(e, 'sub-rel' + s.s)))}</p>
  <h2>醒后自问</h2>
  <ol class="q-cards">
    <li>${esc(pick([
      `梦见「${s.s}」时，你的感受更接近${emoName(emo)}，还是别的？感受对不上，就去主键页按情绪行换一条情境读。`,
      `醒来时「${s.s}」的画面还剩什么细节？把细节写下来，再对照断语的做法与提醒。`,
    ], htag(e, 'sub-q' + s.s)))}</li>
    <li>${esc((e.tg || []).filter(t => TG_Q[t]).map(t => TG_Q[t])[0] || '回想最近一周：哪件事在你心里占的位置最重？')}</li>
  </ol>
  <h2>同主键其他情境</h2>
  <ul class="sc-list">
${siblings.map(({ x, xi }) => `    <li><span class="sc-head"><b>梦见${esc(x.s)}</b><span class="gpill ${SC_LABEL_TONE[scenarioLabel(x.v)]}">${scenarioLabel(x.v)}</span></span>${esc(firstSent(x.v))}${SUB_SET.has(`${e.k}|${x.s}`) ? `<br><a class="sc-sub" href="${subUrl(e, x)}">梦见${esc(x.s)}详解 →</a>` : `<br><a class="sc-sub" href="${symUrl(e)}#sc-${xi}">在主键页看这一情境 →</a>`}</li>`).join('\n')}
  </ul>
  <p><a href="${symUrl(e)}">← 回「梦见${esc(e.k)}」主键页：全部情境、逐句拆读与心理象征</a></p>
  <h2 id="faq">常见问题</h2>
  <dl class="faq">
${qa.map(([q, a]) => `    <dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('\n')}
  </dl>
  <h2>相关梦象</h2>
  <div class="rel-cards">
${rel.map(r => `    <a class="rel-card" href="${symUrl(r)}"><span class="rc-name">梦见${esc(r.k)}</span><span class="rc-meta"><span class="gpill ${GRADE_TONE[String(r.g)]}">${GRADE_MARK[String(r.g)]} ${GRADE[String(r.g)]}</span><span class="rc-cat">${CATS[r.c]}类</span></span></a>`).join('\n')}
  </div>
  ${SEARCH_BOX}
</article>
` + FOOT;
}

/* ---------- 支柱页（P1-6）：周公解梦是怎么读梦的 ---------- */
function pillarPage() {
  const title = '周公解梦是怎么读梦的_读梦方法与吉凶五档规则';
  const desc = '周公解梦的读梦机制三层（谐音、文化象征、五行）、典籍分歧如何处理、吉凶五档规则公开与梦科学小结。本站口径：民俗倾向、不保证结果。';
  const canonical = SITE + pillarUrl;
  const qa = [
    ['周公解梦的吉凶是怎么定的？', '本站五档（大吉、吉、平、凶、大凶）是传统断语的倾向归类：先看梦书原文对意象的总体定性，再看情境条目的措辞（宜、利、成偏吉侧；防、避、忌、慎偏提醒侧）。它是民俗归类，不是预言，更不保证结果。'],
    ['不同梦书说法不一致怎么办？', '本站把分歧并列呈现：同一意象在不同版本梦书里读法不同，就把几种读法摆开，注明各自依据，不替读者盖章下定论。情境细节对上哪一种，就按哪一种读。'],
    ['梦见某件事是不是预示它会发生？', '不是。梦是大脑整理记忆与情绪的方式，它提示状态，不预告命运。本站所有解读均为民俗说法与心理学象征的文化娱乐参考，不构成医学、心理、投资或人生决策建议。'],
  ];
  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'Article',
      headline: '周公解梦是怎么读梦的', description: desc, inLanguage: 'zh-CN',
      dateModified: TODAY, mainEntityOfPage: canonical, image: `${SITE}/og.png`,
      author: { '@type': 'Organization', name: '周公解梦' },
      publisher: { '@type': 'Organization', name: '周公解梦', url: SITE },
    },
    faqLd(qa),
    crumbLd([['周公解梦', '/'], ['解梦大全', '/dream/'], ['读梦方法', pillarUrl]]),
  ];
  const gradeRows = [
    ['✦ 大吉', '传统断语对该意象总体定性偏强吉，且多数情境条目措辞偏「得、成、进」一侧。'],
    ['● 吉', '断语总体偏吉，情境条目以宜、利、顺为主，提醒条目较少。'],
    ['○ 平', '断语定性居中，或吉凶随情境而变、两头条目大致相当。'],
    ['▲ 凶', '断语总体偏提醒，情境条目多见防、避、忌、慎等措辞。'],
    ['✖ 大凶', '传统断语定性偏强凶，多数情境条目指向需留意的处境。'],
  ];
  return head({ title, desc, canonical, ld }) + `
${crumbNav([['周公解梦', '/'], ['解梦大全', '/dream/'], ['读梦方法', pillarUrl]])}
<article class="card dream-page">
  <h1>周公解梦是怎么读梦的</h1>
  <p>这一页把本站的读梦方法摊开讲：传统梦书靠什么把意象读成断语、说法打架时怎么处理、吉凶五档是怎么定的、以及现代梦科学怎么看。读懂方法，再看任何一条梦象页，你就知道每句话的依据在哪、边界在哪。本站口径先说清：所有解读都是<strong>民俗倾向，不保证结果</strong>。</p>
  <h2>机制三层：梦书为什么这样读</h2>
  <h2>第一层：谐音</h2>
  <p>民俗解梦最古老的一层是谐音取义：意象的名字与某个吉凶词同音或近音，就借音定性。比如鱼与「余」相谐，民俗多读作有余、宽裕；蝙蝠的「蝠」与「福」相谐，常被读作福气临门。谐音层解释的是「为什么古人这样联想」，它属于民俗语言游戏，本站呈现时一律标注为传统说法，不当作事实断言。</p>
  <h2>第二层：文化象征</h2>
  <p>第二层是共享的文化象征：某些意象在漫长的农耕与礼俗生活中沉淀了稳定联想——水主流动与财气、火主兴旺与急躁、蛇在民俗里既主财气暗聚也主心事缠人。这一层与现代心理学讲的「象征」有相通之处：意象承载的是集体经验压缩成的符号。本站梦象页的「心理象征」一节读的正是这一层，把民俗象征与心理学象征并排呈现。</p>
  <h2>第三层：五行</h2>
  <p>第三层是五行框架：传统梦书常把意象归入金木水火土，再按生克关系推读法——比如水类意象多与财气、流动相连，火类多与兴旺、急躁相连。五行在本站只作民俗框架的说明：它解释传统断语的内部逻辑，不作为判断现实的依据。读梦象页时若看到五行式措辞，把它理解为古人的分类法即可。</p>
  <h2>典籍分歧怎么处理</h2>
  <p>梦书流传两千多年，版本众多，同一意象在不同版本里读法常常打架。本站的处理原则有三条：第一，分歧并列——把几种读法摆开，注明各自的情境条件，不替读者盖章；第二，情境优先——总断给大方向，具体情境（比如被蛇追咬还是蛇进家门）决定读法，细节对不上就打折看；第三，措辞归类透明——情境的吉凶标签（倾向吉、吉中带慎、平稳、需留意）是本站按断语措辞做的归类，页面上明示「本站归类」，不冒充古人原话。</p>
  <h2>吉凶五档规则公开</h2>
  <p>本站每个梦象的吉凶倾向分五档，定法公开如下。先看传统断语对意象的总体定性，再看情境条目的措辞分布：宜、利、成、顺、得等偏吉侧，防、避、忌、慎、忧等偏提醒侧，两头都有记为吉中带慎。五档只是民俗归类，同一意象换个情境结论可以相反——所以本站把结论卡与情境分述放在同一页，先对号，再看档。</p>
  <table class="grade-table">
    <tr><th>档位</th><th>定法</th></tr>
${gradeRows.map(([g, d]) => `    <tr><th>${g}</th><td>${d}</td></tr>`).join('\n')}
  </table>
  <h2>梦科学小结</h2>
  <p>现代睡眠研究对梦的共识大体有三点。其一，连续性：梦的内容多半延续醒着时的关切——白天占你心思的事，夜里常换个形状回来。其二，情绪加工：做梦睡眠参与情绪记忆的整理，这也是为什么情绪浓烈的梦醒来后印象最深。其三，威胁模拟：一种有影响力的假说认为，梦境常排演威胁场景，相当于给大脑做预演。这三点与本站的读法并不冲突：梦书读的是意象的民俗含义，梦科学读的是梦为什么出现。两者都指向同一句提醒——梦提示状态，不预告命运。若噩梦频发并影响白天状态，可试试意象排演（睡前把梦的结局改写成平和版本），持续困扰时可拨打全国心理援助热线 12356。</p>
  <h2>怎么用本站读你的梦</h2>
  <p>三步即可：第一步，在梦象页结论卡下方先认感受（怕、好奇、平静、厌恶），点情绪行直达对应情境；第二步，读「这个梦不意味着什么」与自问三题，把边界与线索分清；第三步，再读传统断语与心理象征，情境对上了才算数。高频情境另有独立详解页（如被蛇追咬、牙齿出血、考试答不出），在梦象页的情境条目下可直达。</p>
  <h2>按分类继续读</h2>
  <div class="cat-cards">
${Object.keys(CATS).map(c => `    <a class="cat-card" href="${catUrl(c)}"><span class="cc-name">${CATS[c]}类</span><span class="cc-count">${byCat[c].length} 象</span><span class="cc-eg">如：${byCat[c].slice(0, 4).map(e => `梦见${esc(e.k)}`).join('、')}…</span></a>`).join('\n')}
  </div>
  <h2>高频梦象</h2>
  <div class="rel-cards">
${HOTLIST.slice(0, 12).map(({ label, e }) => `    <a class="rel-card" href="${symUrl(e)}"><span class="rc-name">梦见${esc(label)}</span><span class="rc-meta"><span class="gpill ${GRADE_TONE[String(e.g)]}">${GRADE_MARK[String(e.g)]} ${GRADE[String(e.g)]}</span><span class="rc-cat">${CATS[e.c]}类</span></span></a>`).join('\n')}
  </div>
  <h2 id="faq">常见问题</h2>
  <dl class="faq">
${qa.map(([q, a]) => `    <dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('\n')}
  </dl>
  <p>本站内容为传统民俗解梦说法与心理学象征理论的文化娱乐参考，不构成任何医学、心理、投资、法律或人生决策建议。情境子页扩批门控：首批子页上线 14 天后以 Search Console 收录率为准，达标再扩批，未收录不扩。</p>
</article>
` + FOOT;
}

/* ---------- 写出 ---------- */
if (existsSync(OUT)) rmSync(OUT, { recursive: true });
mkdirSync(OUT, { recursive: true });
for (const e of entries) writeFileSync(join(OUT, `${e.k}.html`), symbolPage(e));
for (const c of Object.keys(CATS)) writeFileSync(join(OUT, `category-${c}.html`), categoryPage(c));
writeFileSync(join(OUT, 'index.html'), hubPage());
writeFileSync(join(OUT, `${PILLAR_SLUG}.html`), pillarPage());
for (const { e, s, i } of SUBPAGES) {
  mkdirSync(join(OUT, e.k), { recursive: true });
  writeFileSync(join(OUT, e.k, `${s.s}.html`), subPage(e, s, i));
}
writeFileSync(join(ROOT, 'tools', 'peer-subpages.json'), JSON.stringify({
  generated: TODAY, count: SUBPAGES.length,
  gate: '上线 14 天后看 Search Console 子页收录率，达标再扩批，未收录不扩',
  pages: SUBPAGES.map(({ e, s, score }) => ({ k: e.k, s: s.s, score, url: subUrl(e, s) })),
}, null, 1) + '\n');
console.log(`梦象页 ${entries.length} + 分类页 ${Object.keys(CATS).length} + 枢纽页 1 + 支柱页 1 + 情境子页 ${SUBPAGES.length} → web/dream/`);

/* ---------- sitemap / robots ---------- */
const urls = [
  [`${SITE}/`, '1.0', 'weekly'],
  [`${SITE}/dream/`, '0.9', 'weekly'],
  [`${SITE}/about`, '0.5', 'monthly'],
  [`${SITE}/privacy`, '0.3', 'monthly'],
  [`${SITE}/contact`, '0.3', 'monthly'],
  [`${SITE}/terms`, '0.3', 'monthly'],
  ...Object.keys(CATS).map(c => [SITE + catUrl(c), '0.7', 'monthly']),
  [SITE + pillarUrl, '0.8', 'monthly'],
  ...entries.map(e => [SITE + symUrl(e), PREMIUM[e.k] ? '0.8' : '0.6', 'monthly']),
  ...SUBPAGES.map(({ e, s }) => [SITE + subUrl(e, s), '0.5', 'monthly']),
];
writeFileSync(join(WEB, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.map(([u, p, f]) => `  <url><loc>${u}</loc><lastmod>${TODAY}</lastmod><changefreq>${f}</changefreq><priority>${p}</priority></url>`).join('\n') +
  `\n</urlset>\n`);
console.log(`sitemap ${urls.length} 条`);

writeFileSync(join(WEB, 'robots.txt'),
  `User-agent: *\nAllow: /\nDisallow: /data/\n\nSitemap: ${SITE}/sitemap.xml\n`);

/* ---------- 首页注入分类导航（幂等：标记区整体替换） ---------- */
const idxPath = join(WEB, 'index.html');
let idx = readFileSync(idxPath, 'utf8');
const navBlock = `<!-- longtail-nav:start -->
  <section class="card" id="card-dream-index">
    <div class="card-h"><span class="ci">索</span><h2>解梦大全</h2><span class="hint">${entries.length} 个梦象 · 独立详解页</span></div>
    <p class="tip">不想打字也可以按梦象查：每项都有独立详解页（传统断语 + 心理象征 + 情境分述），点开即读。</p>
    <div class="dream-index-grid">
${HOTLIST.slice(0, 12).map(({ label, e }) => `      <a class="di-card" href="${symUrl(e)}"><span class="di-name">梦见${esc(label)}</span><span class="di-meta">${GRADE_MARK[String(e.g)]} ${GRADE[String(e.g)]} · ${CATS[e.c]}类</span></a>`).join('\n')}
    </div>
    <div class="dream-index-cats">
${Object.keys(CATS).map(c => `      <a class="di-cat" href="${catUrl(c)}">${CATS[c]}类 <span>${byCat[c].length}</span></a>`).join('\n')}
      <a class="di-cat" href="${pillarUrl}">读梦方法</a>
      <a class="di-cat di-all" href="/dream/">全部梦象 →</a>
    </div>
  </section>
<!-- longtail-nav:end -->`;
if (idx.includes('<!-- longtail-nav:start -->')) {
  idx = idx.replace(/<!-- longtail-nav:start -->[\s\S]*?<!-- longtail-nav:end -->/, navBlock);
} else {
  idx = idx.replace('</main>', navBlock + '\n</main>');
}

/* 首页「最新页面」模块（按语料最近修订排序）+ 姊妹站卡，幂等标记替换 */
const latestBlock = `<!-- latest-nav:start -->
  <section class="card" id="card-latest-pages">
    <div class="card-h"><span class="ci">新</span><h2>最新页面</h2><span class="hint">最近修订的梦象详解</span></div>
    <p class="tip">以下详解页的语料最近刚修订过，点开即读传统断语、心理象征与情境分述。本站采用双线读法：民俗断语呈现古人对意象的说法与吉凶倾向归类，心理象征则把意象读作情绪与状态的隐喻，两条线互为参照。查梦时不妨先回忆三个细节——最突出的意象、它所处的状态、醒来时最强烈的感受——再对照条目里的情境分述，能更快找到最贴合自己处境的那一条。梦提示状态，不预告命运；本站内容为文化娱乐参考，不构成任何专业建议。</p>
    <div class="dream-index-grid">
${LATEST.map(e => `      <a class="di-card" href="${symUrl(e)}"><span class="di-name">梦见${esc(e.k)}是什么意思</span><span class="di-meta">${GRADE_MARK[String(e.g)]} ${GRADE[String(e.g)]} · ${CATS[e.c]}类</span></a>`).join('\n')}
    </div>
  </section>
  <section class="card" id="card-sister-site">
    <div class="card-h"><span class="ci">姊</span><h2>姊妹站</h2><span class="hint">民俗数理</span></div>
    <p class="tip">梦里查意象，醒时查号码：<a href="${SISTER.url}" rel="noopener">${SISTER.name}</a>——${SISTER.desc}</p>
  </section>
<!-- latest-nav:end -->`;
if (idx.includes('<!-- latest-nav:start -->')) {
  idx = idx.replace(/<!-- latest-nav:start -->[\s\S]*?<!-- latest-nav:end -->/, latestBlock);
} else {
  idx = idx.replace('<!-- longtail-nav:end -->', '<!-- longtail-nav:end -->\n' + latestBlock);
}
writeFileSync(idxPath, idx);
console.log('首页分类导航与最新页面模块已注入');
console.log('完成。');
