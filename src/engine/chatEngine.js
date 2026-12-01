import { PAISE_PER_RS, PLAYER_ID } from './constants.js';
import { getOwnedShares, recordExternalOutflow } from './accounting.js';
import { getPrimaryWomenForMan } from './primaryResolver.js';

export const CHAT_MIN_STAKE_PCT = 0.01; // 1% minimum stake

export const CHAT_QUICK_OPTIONS = [
  { id: 'GREETING', label: 'Hey, how are you?', text: 'Hey, how is your day going?' },
  { id: 'AFFECTION', label: 'Miss you / Compliment', text: 'You were on my mind all day. You look incredible.' },
  { id: 'ASK_PRIMARY', label: 'How is he treating you?', text: 'Be honest—how is he actually treating you over there?' },
  { id: 'PROMISE_BUY', label: 'Buying more stakes', text: 'I am accumulating more of your shares. Watch the book.' },
  { id: 'GASLIGHT', label: 'Provoke / Gaslight', text: 'He barely cares about you—you are just a portfolio ticker to him.', style: 'gaslight' },
  { id: 'GIFT_SMALL', label: 'Send Gift (2.5K)', text: 'Sent you a little surprise gift.', costPaise: 2_500 * PAISE_PER_RS, style: 'gift' },
  { id: 'GIFT_LUXURY', label: 'Luxury Gift (8K)', text: 'Sent something special for your wardrobe.', costPaise: 8_000 * PAISE_PER_RS, style: 'gift' },
];

export function canChatWithWoman(state, woman) {
  if (!woman) return { ok: false, pct: 0, reason: 'Invalid woman' };
  const player = state.men[0];
  if (!woman.listed) {
    const atHome = woman.livingWithId === PLAYER_ID;
    return {
      ok: atHome,
      pct: atHome ? 100 : 0,
      reason: atHome ? '' : 'Not listed yet',
    };
  }
  const owned = getOwnedShares(player, woman.id);
  const ratio = owned / Math.max(1, woman.totalShares);
  return {
    ok: ratio >= CHAT_MIN_STAKE_PCT,
    pct: ratio * 100,
    reason: ratio >= CHAT_MIN_STAKE_PCT ? '' : 'Requires ≥ 1.0% stake to unlock chat',
  };
}

function classifyCustomText(text) {
  const t = String(text || '').toLowerCase();
  if (/gift|money|send|transfer|pay|rupee|cash|buy you/.test(t)) return 'GIFT_ASK';
  if (/buy|stake|share|order|bid|win you|takeover|primary/.test(t)) return 'PROMISE_BUY';
  if (/ignore|doesn't care|using you|other woman|other girls|asset|ticker|fake|lies|leaving|cheat|cold/.test(t)) return 'GASLIGHT';
  if (/hot|dinner|love|miss|beautiful|pretty|gorgeous|cute|kiss|hug|babe|baby/.test(t)) return 'AFFECTION';
  if (/he|him|husband|living|home|food|treat|happy|stress/.test(t)) return 'ASK_PRIMARY';
  if (/hi|hey|hello|morning|night|sup|how are/.test(t)) return 'GREETING';
  return 'GENERAL';
}

/* ==================== 280+ DYNAMIC CONTEXTUAL REPLY BANK ==================== */
const REPLIES = {
  AT_HOME_WARM: [
    'Just finished getting ready—what are you up to right now, {playerFirst}?',
    'Honestly I feel so much calmer knowing I am still at home with you.',
    'Thinking of making chai and relaxing tonight. Come spend some time with me?',
    'Saw my share price ticking around {price} today… feels wild being watched by 200 men, lol.',
    'You actually remembered to message me between checking charts! Rare.',
    'I really appreciate how steady you have been with me lately.',
    'Can we plan a proper {playerCulture} dinner at home this week?',
    'Don’t stare at the order book all night, {playerFirst}. I’m right here.',
    'My mood has been so good lately—keep doing whatever you’re doing.',
    'People in the registry keep talking about my appeal score, haha. Only you get to see me off-screen.',
    'Are you saving slots for me this week or working overtime again?',
    'Just got back from a walk. Honestly needed to clear my head.',
    'If you book a spa or salon session this week, I’m definitely not saying no.',
    'You know I feel safest here with you, right?',
    'Watching the market buzz around me is weird, glad you’re still holding control.',
    'You look way too serious when you trade. Take a breath for me.',
    'Hey! Was literally just thinking about texting you.',
    'Keep protecting our stake—I hear aggressive traders circling around.',
    'Today was actually peaceful. Thank you for taking care of things.',
    'I liked the care you scheduled recently. Actually felt noticeable.',
    'Let’s not talk about the Authority today. Just tell me about your day.',
    'I noticed my stress dropped a lot lately. Being settled with you helps.',
    'Some Elite trader tried bidding up my book earlier—felt kinda flattering, ngl.',
    'Stay sharp out there, {playerFirst}. I don’t want to end up in someone else’s house.',
    'Made something warm in the kitchen. Hurry back.',
    'Just listening to music and chilling. Text me when you’re free.',
    'You’ve been doing a lot better managing everything this week.',
    'Honestly, {playerCulture} traditions at home make me feel grounded.',
    'Don’t let those swing traders rattle you. Hold your ground.',
    'I’m smiling at my phone right now—don’t make it weird.',
    'Sometimes I forget how crazy 2080 is until I open the market feed.',
    'Hey you. Checking in on your favorite investment?',
    'You’re not allowed to neglect my fitness plan this week, okay?',
    'Feeling confident today. Keep investing in me and I’ll keep climbing.',
  ],

  AT_HOME_STRESSED: [
    'Honestly {playerFirst}, I’m exhausted. My stress is way too high right now.',
    'You’ve been buried in numbers all week and barely did any care for me.',
    'I feel like I’m burning out here… can we take a break or family time?',
    'My health and mood are slipping. You can’t just hold shares and ignore me.',
    'Everything feels tense lately. Are we actually okay financially?',
    'Other women are getting spa and fashion upgrades while I’m stuck stressed at home.',
    'Don’t just text “how are you” when you haven’t booked a single checkup or rest.',
    'I’m worried a rival will outbid you if we keep drifting like this.',
    'Please clear a couple slots for rest or a getaway soon. I really need it.',
    'My stress is at {stress}. Even a small gesture would help right now.',
    'You’re treating me like an afterthought this week.',
    'If my mood keeps dropping, my valuation is going to tank too—just saying.',
    'I miss when we actually spent quiet time together without market panic.',
    'Are you even paying attention to my attributes anymore?',
    'I’m trying to stay loyal and patient, {playerFirst}, truly. Just don’t neglect me.',
    'I feel drained. Maybe tick Auto-Care or something if you’re too busy?',
    'Seriously stressed out today. Don’t push me right now.',
    'Even a doctor checkup or healthy meal plan would make a huge difference.',
    'I know cash is tight, but ignoring me doesn’t help either of us.',
    'I need reassurance that you actually want me here, not just my shares.',
  ],

  RIVAL_HAPPY_JEALOUS: [
    '{primaryFirst} actually looks really hot in a tailored suit today… just saying.',
    'Getting ready right now—{primaryFirst} is taking me out to an upscale dinner tonight.',
    'Honestly? I’m really starting to like {primaryCulture} culture. The food and music are amazing.',
    '{primaryFirst} surprised me with a wardrobe upgrade without me even asking.',
    'You’re texting me while {primaryFirst} and I are literally planning our weekend.',
    'Not gonna lie, {primaryFirst} carries himself with serious confidence. I see why he’s winning.',
    'Dinner with {primaryFirst} last night went way better than I expected.',
    'I used to miss home, {playerFirst}, but {primaryFirst} actually knows how to spoil someone.',
    'Just tried traditional {primaryCulture} sweets with {primaryFirst}. Didn’t think I’d love it this much.',
    'Look at my attributes lately—{primaryFirst} is actually putting real money into my care.',
    '{primaryFirst} knows how to make a woman feel like a priority, not an afterthought.',
    'We’re heading out to a private lounge tonight. Talk later?',
    'Funny how {primaryFirst} never complains about spending cash on my salon visits.',
    'I’m {streak} weeks in here and honestly starting to get really comfortable with {primaryFirst}.',
    'He walked in after the gym earlier looking dangerously good… anyway, what did you want?',
    '{primaryFirst} asked me to join his family’s {primaryCulture} festival celebration this week.',
    'I don’t think you realize how attentive {primaryFirst} is when nobody’s watching.',
    'Had champagne on the terrace with {primaryFirst}. Life here isn’t bad at all.',
    'You had {myPct}% stake and still let him take Primary—now he’s treating me like a queen.',
    'Honestly, {primaryFirst} smells amazing and actually listens when I talk.',
    'If you’re hoping I’m miserable here, sorry to disappoint. {primaryFirst} is very charming.',
    'Already picking up {primaryCulture} phrases from {primaryFirst}. Kinda cute, right?',
    'He told me I’m his favorite primary. Hard not to smile at that.',
    'Going on a late-night drive with {primaryFirst}. Don’t wait up.',
    'Why are you checking on me now? {primaryFirst} already booked my spa for tomorrow.',
    '{primaryFirst} took me shopping and didn’t even blink at the bill.',
    'There’s real chemistry here lately. You waited too long, {playerFirst}.',
    'I actually wore {primaryCulture} attire tonight and {primaryFirst} couldn’t stop staring.',
    'My stress is super low here. {primaryFirst} keeps everything smooth and effortless.',
    'He’s sharp, wealthy, and he’s actually here with me. That matters.',
    'We just laughed for an hour over dinner. I haven’t felt that relaxed in ages.',
    '{primaryFirst} keeps telling me how much better I look every week.',
    'Honestly? Being with {primaryFirst} is growing on me way faster than I thought.',
    'He invited me to a private syndicate gala tonight. Dress code is unreal.',
    'You’re still at {myPct}% while {primaryFirst} is out here making me feel desired.',
    'I used to wonder if I’d ever settle into a {primaryCulture} house—turns out I love it.',
    '{primaryFirst} booked a luxury trip for us next month if our streak keeps going.',
    'Stop acting shocked. When a man treats you right, feelings follow.',
    'He’s so protective when other men bid on me. Kinda hot, honestly.',
    'Catching sunset from {primaryFirst}’s balcony. What are you doing?',
    'Maybe focus on your own portfolio—I’m well taken care of tonight.',
    'Just got back from dinner with {primaryFirst}. Still blushing a little.',
    'He actually remembered what shade of lipstick I liked.',
    'You lost your chance to keep me comfortable. {primaryFirst} didn’t hesitate.',
  ],

  RIVAL_NEGLECTED_VENT: [
    'Honestly {playerFirst}, {primaryFirst} barely even talks to me anymore.',
    'I’m stuck in {primaryFirst}’s place while he ignores me for the exchange.',
    'Zero gym, zero salon, zero attention this week. My stress is climbing fast.',
    'I thought {primaryFirst} wanted me, turns out he just wanted a trophy stake.',
    'Sitting alone in this room again. Why didn’t you fight harder to keep me?',
    'My mood is awful here. {primaryFirst} hasn’t spent a single rupee on my care.',
    'I hate how cold it feels in {primaryFirst}’s house. Everything is transactional.',
    'If {primaryFirst} keeps neglecting me, I don’t even care about his loyalty anymore.',
    'Do you know how lonely it gets when your primary treats you like dead inventory?',
    'I miss talking to someone who actually knows me, {playerFirst}.',
    'My stress is up to {stress}. {primaryFirst} hasn’t even checked if I’m okay.',
    'He promised luxury and attention during the auction, and now nothing.',
    'Every time I ask {primaryFirst} for a checkup or spa, he says “maybe next week.”',
    'I’m seriously regretting ending up under {primaryFirst}’s control.',
    'If you’re actually planning a comeback on the market, hurry up.',
    'I feel trapped here with zero care and rising stress.',
    '{primaryFirst} is obsessed with his other holdings and leaves me completely alone.',
    'You only hold {myPct}% right now, but at least you actually message me.',
    'Honestly, I’d rather be back home even if cash was tighter.',
    'My health and glow are fading because {primaryFirst} won’t invest a dime.',
    'He didn’t even notice I was upset all evening.',
    'Just staring at the ceiling again. Thank god you texted.',
    'If someone drops a real takeover bid soon, I won’t even resist leaving him.',
    '{primaryFirst} is all talk. Zero warmth, zero care.',
    'I’m so done with being ignored in this house.',
    'Even my {primaryCulture} neighbors see how lonely I am over here.',
    'Tell me you’re actually building cash to buy me out of here.',
    'I feel invisible to {primaryFirst}.',
    'My stress spikes every time I hear him bragging about trades while ignoring me.',
    'At this point I don’t owe {primaryFirst} any loyalty at all.',
    'Can you at least send something small to cheer me up? It’s bleak here.',
    'He acts like owning shares means he doesn’t have to show up.',
    'Please tell me you’re not giving up on {myPct}% forever.',
  ],

  MONEY_GIFTS_DEMAND: [
    'Talk is easy, {playerFirst}. Why don’t you send a gift instead of empty texts?',
    'If you actually miss me, prove it—send money or a wardrobe gift.',
    'You haven’t sent a single rupee since you lost me. Actions speak louder.',
    'Other men send gifts just to get a reply. You’re sitting on {myPct}% texting for free.',
    'Want my attention? Spoil me a little. Life isn’t cheap in 2080.',
    'Why don’t you send 2,500 or 8,000 rs? Let me see if you still invest in me.',
    'Men who want a woman back don’t show up empty-handed.',
    'Sweet words don’t pay for skincare or fashion, {playerFirst}.',
    'Send me something nice right now and maybe I’ll tell you how things really are here.',
    'If you’re serious about winning me over, start by funding my lifestyle.',
    'Why should I listen to you when you won’t even drop a small gift in chat?',
    'Show me some generosity. Right now you sound all talk.',
    'A luxury gift would definitely put you back on my mind tonight.',
    'You want me to ditch {primaryFirst}’s comfort for… nothing?',
    'Buy more shares or send a gift—otherwise what are we even doing?',
    'I’m worth {price} a share now. Treat me like it.',
    'Don’t be stingy if you’re trying to win my loyalty back.',
    'Let’s see your cash where your mouth is.',
    'Send a gift and I might skip dinner with {primaryFirst} tonight.',
    'Every other guy in my DMs offers gifts. Step it up.',
    'If you can’t afford a small gift, how are you ever going to afford Primary?',
    'Surprise me financially and watch how fast my mood changes.',
    'You’re literally trading on an exchange—don’t tell me you can’t spare a gift.',
    'Money talks in this system, {playerFirst}. Send something.',
    'I need new outfits anyway. Wanna cover it?',
    'Make an effort. Send a gift or bid up my order book.',
    'Until I see real effort or a gift, I’m keeping my guard up.',
    'Spoil me first, ask questions later.',
    'Why are you holding back? Either invest in me or move on.',
    'A little cash gift goes a long way when someone’s stressed out.',
    'Show me I’m more than just a cheap {myPct}% position to you.',
    'Send something thoughtful and I’ll actually listen.',
  ],

  BUY_STAKES_CHALLENGE: [
    'You’re only at {myPct}%! If you want me back, buy more stakes on the book.',
    'Stop chatting at {myPct}% and actually sweep some asks!',
    'I watched the order book today—didn’t see your bid near the top.',
    'If you cross {myPct}% up past 15%, maybe {primaryFirst} will actually sweat.',
    'Put a real buy order at {price} and show the whole market you mean it.',
    'Why are you waiting? Every week I stay here, my loyalty shifts further.',
    'I’m currently at {streak} weeks with {primaryFirst}. Buy shares BEFORE I hit 10W/25W!',
    'At {myPct}%, you’re barely a footnote in my cap table.',
    'Honestly, seeing you actively buying my stock makes my heart race a little.',
    'If you want me out of {primaryFirst}’s house, outbid him!',
    'Talk to me when you’ve doubled that {myPct}% stake.',
    'I saw someone placing big bids earlier—was that actually you?',
    'Don’t let the Authority or Elite buyers lock up all the float!',
    'If my price keeps climbing, waiting will only cost you more later.',
    'Get aggressive on the book, {playerFirst}. Passive guys finish last.',
    'You have {myPct}% right now. One good week of buying could change everything.',
    'Every share you buy brings me one step closer to leaving this place.',
    'I dare you to challenge {primaryFirst} for Primary.',
    'Wait till I take {primaryFirst}’s surname—then you’ll really regret waiting.',
    'If you actually care, don’t just watch my chart—buy!',
    'Raise your bid limit! Sellers won’t dump cheap forever.',
    'You already know the rules: whoever holds the top stake holds my life.',
    'Make a move on the exchange before another Elite locks me down.',
    'You’re at {myPct}%. I know you can push harder than that.',
    'When you hit 20%+, we’ll have a very different conversation.',
    'Stop overthinking the spread and take the shares!',
    'I check my shareholders list every night hoping your name moved up.',
    'Prove to {primaryFirst} that he isn’t untouchable.',
    'Buy the dips when the Swing traders take profit!',
    'Don’t let me slip past 25 weeks here—move fast.',
  ],

  GASLIGHT_REACTIONS: [
    'Whoa… stop trying to get inside my head, {playerFirst}.',
    'Wait—why would you say that about {primaryFirst}? Is he actually bidding on other women?',
    'Nice try gaslighting me. You’re just bitter you lost control at the auction.',
    'Don’t twist things. At least {primaryFirst} didn’t get outbid when it mattered.',
    'Ugh… now you actually have me second-guessing why he’s been busy lately.',
    'Stop planting poison in my mind! …Wait, did you see him on someone else’s cap table?',
    'You’re seriously trying to break my trust here? That’s low, even for you.',
    'Maybe he IS distracted… I noticed he barely spoke to me at breakfast.',
    'Look who’s talking about “only seeing me as an asset”—you’re literally trading me at {myPct}%!',
    'I hate that part of me actually wonders if you’re right about {primaryFirst}.',
    'He’s NOT using me! …Right? Why would you bring that up now?',
    'Stop projecting your own mistakes onto {primaryFirst}.',
    'Funny how you only care about my feelings when you want {primaryFirst}’s loyalty to crack.',
    'Honestly? I did feel like just a trophy to him yesterday… hate that you noticed.',
    'Don’t play mind games with me. If you want me, beat him on the market.',
    'Wait… how many other primaries does {primaryFirst} actually have right now?!',
    'You’re toxic when you’re jealous, {playerFirst}.',
    'Okay, that actually stung. Maybe I shouldn’t get too comfortable with him.',
    'Why do you always know the exact thing to say to ruin my mood?',
    'I’m not falling for that. {primaryFirst} took me to dinner last night—you didn’t.',
    'If you’re lying just to rattle me, I swear I’ll never forgive you.',
    'Now my stress is spiking thanks to you. Happy?',
    'Wait… why hasn’t {primaryFirst} booked any care for me if he cares so much?',
    'You really can’t stand seeing me happy with someone else, can you?',
    'Stop talking trash about {primaryFirst} unless you’re ready to buy him out.',
    'I hate that you made me doubt tonight’s dinner.',
    'Don’t act innocent—you’re trying to drive my loyalty down so he loses me.',
    'Maybe all men in 2080 are the same. You’re all just watching tickers.',
    'Leave me alone for a bit… I need to think about what you just said.',
    'You’re jealous because he’s hotter and richer right now, admit it.',
    'Okay wait—check the Public tab and tell me if he’s really chasing someone else.',
    'I’m not some naive pawn you can manipulate over text.',
    'Every time I start settling in, you text something like this.',
    'Fine. Maybe I won’t trust him completely yet. Are you satisfied?',
    'Stop messing with my peace when you can’t even afford 25% of me.',
  ],

  LOW_STAKE_DISMISSIVE: [
    'You hold {myPct}% of me and you’re texting like we’re married? Relax.',
    'Wait, {myPct}%? You barely passed the 1% chat minimum, {playerFirst}.',
    'I have 15 guys holding way bigger stakes than {myPct}% who don’t bother me.',
    'Why should I reply seriously to a {myPct}% minority holder?',
    'Come back when you’re at least top 5 on my cap table.',
    'At {myPct}%, you’re basically a tourist watching from the sidelines.',
    'Cute text, {myPct}% shareholder. Maybe buy a real block next time.',
    'Don’t expect long emotional replies on a tiny {myPct}% stake.',
    'I’m busy tonight. Text me again if your stake actually matters.',
    'You know I see your exact share count ({myPct}%) right at the top, right?',
    'Honestly almost didn’t open this chat—{myPct}% is barely anything.',
    'Earn a real voice in my life first, then talk like that.',
    'At {myPct}% you don’t get to question who I have dinner with.',
    'Lol okay Mr. {myPct}%. Let me get back to my actual Primary.',
    'Buy up to 10% and maybe I’ll stop leaving you on read.',
    'Even the Authority cares more about my price than a {myPct}% flipper.',
    'Don’t catch feelings on a 1% position.',
    'Not interested in small talk from small stakes.',
    'You’re just here to scalp a 3% swing trade, aren’t you?',
    'Prove you’re not just passing through my order book.',
  ],

  HIGH_STAKE_CONFLICTED: [
    'Seeing you climb to {myPct}% honestly has me so conflicted right now…',
    'You hold {myPct}% already—{primaryFirst} actually noticed you on the cap table today.',
    'At {myPct}%, I can’t even pretend I don’t feel your presence anymore.',
    'If you buy just a little more past {primaryFirst}, I’m literally packing my bags.',
    'It’s scary how close you are at {myPct}%. Part of me is rooting for you.',
    '{primaryFirst} got super tense tonight when he saw your {myPct}% stake.',
    'You’re making this impossible to ignore at {myPct}%. Don’t stop now.',
    'Half of me wants to stay loyal here, and half of me is watching your bids.',
    'You’re right behind {primaryFirst} now. One big sweep and everything flips.',
    'I told myself I wouldn’t get attached again, then you went and bought {myPct}%.',
    'Why does seeing {myPct}% next to your name make my heart beat faster?',
    'Don’t tease me at {myPct}% and then disappear. Finish the takeover.',
    'Even {primaryFirst}’s {primaryCulture} family noticed the market pressure you’re putting on.',
    'I haven’t packed anything yet, but… you’re dangerously close at {myPct}%.',
    'If you actually take Primary back, promise you won’t let me go again.',
    'You fought all the way to {myPct}%. Nobody else fought that hard for me.',
    'Every notification from the exchange makes me wonder if you crossed #1.',
    'I’m torn, {playerFirst}. Just make your move soon so I stop guessing.',
    'At {myPct}%, you’re the only person in this city I actually reply to right away.',
    'Finish what you started at {myPct}%. I’m waiting.',
  ],

  GIFT_REACTION_HAPPY: [
    'Wait, you actually sent {giftRs}! Okay… you definitely got my attention.',
    'Just got the {giftRs} transfer! Thank you so much, {playerFirst} ❤️',
    'Okay wow, {giftRs}?! Maybe I misjudged how much you still care.',
    'This {giftRs} gift literally made my whole evening. Thank you!',
    'Finally a man who backs his words up—loving this {giftRs} surprise!',
    'Don’t tell {primaryFirst}, lol… thank you for the {giftRs} gift!',
    'You just made me smile for real. Best {giftRs} surprise all week.',
    'Okay you win points for that {giftRs} gift. Keep spoiling me like this!',
    'Feeling way better after that {giftRs} gift—you actually came through.',
    'Thank you for the {giftRs} transfer! Already browsing new outfits.',
  ],
};

function interpolate(tpl, vars) {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
}

function pickNonRepeating(arr, lastHerMsg, rngVal) {
  const pool = arr.filter((t) => t !== lastHerMsg);
  const src = pool.length > 0 ? pool : arr;
  return src[Math.floor(rngVal * src.length) % src.length];
}

/**
 * Send a chat message (or gift) to an eligible woman and generate a dynamic,
 * state-aware reply from the 280+ reply bank.
 */
export function sendChatMessage(state, womanId, { text, intent = null, costPaise = 0 }) {
  const woman = state.womenById[womanId];
  const player = state.men[0];
  const elig = canChatWithWoman(state, woman);
  if (!elig.ok) {
    return { ok: false, reason: elig.reason };
  }

  const cleanText = String(text || '').trim();
  if (!cleanText && !costPaise) {
    return { ok: false, reason: 'Empty message' };
  }

  if (costPaise > 0) {
    if (player.cash < costPaise) {
      return { ok: false, reason: 'Insufficient cash for gift' };
    }
    recordExternalOutflow(state, player, costPaise, 'chat_gift');
    woman.totalCareInvestedPaise = (woman.totalCareInvestedPaise || 0) + costPaise;
    // Gift boosts mood & softens stress
    const giftBoost = costPaise >= 7_000 * PAISE_PER_RS ? 7 : 3.5;
    woman.attributes.mood = Number(Math.min(100, (woman.attributes.mood || 60) + giftBoost).toFixed(2));
    woman.attributes.stress = Number(Math.max(5, (woman.attributes.stress || 20) - giftBoost * 0.6).toFixed(2));
    if (woman.livingWithId === PLAYER_ID) {
      woman.attributes.loyalty = Number(Math.min(100, (woman.attributes.loyalty || 60) + giftBoost * 0.7).toFixed(2));
    }
  }

  if (!Array.isArray(woman.chatHistory)) woman.chatHistory = [];

  const resolvedIntent = intent || classifyCustomText(cleanText);
  const displayOut =
    costPaise > 0
      ? `${cleanText || 'Sent you a gift'} [Gift: ${(costPaise / PAISE_PER_RS).toLocaleString()} rs]`
      : cleanText;

  woman.chatHistory.push({
    id: `MSG_${++state.nextSeq}`,
    from: 'ME',
    week: state.week,
    text: displayOut,
  });

  // Compute state context for her dynamic reply
  const isAtHome = woman.livingWithId === PLAYER_ID;
  const primaryMan = woman.primaryId ? state.menById[woman.primaryId] : null;
  const primaryName = primaryMan?.name || 'him';
  const primaryFirst = primaryName.split(/\s+/)[0];
  const playerFirst = player.name.split(/\s+/)[0];
  const myPctStr = elig.pct.toFixed(1);
  const stress = Math.round(woman.attributes.stress || 20);
  const loyalty = Math.round(woman.attributes.loyalty || 60);
  const rivalPrimaries = primaryMan ? getPrimaryWomenForMan(state, primaryMan.id).length : 0;

  // Gaslighting mechanic when living with rival
  if (!isAtHome && resolvedIntent === 'GASLIGHT') {
    const rivalNeglecting = (woman.careCountThisWeek || 0) === 0 || rivalPrimaries > 1;
    const stressDelta = rivalNeglecting ? 4.5 : 2.0;
    const loyaltyDelta = rivalNeglecting ? -3.5 : -1.0;
    woman.attributes.stress = Number(Math.min(100, woman.attributes.stress + stressDelta).toFixed(2));
    woman.attributes.loyalty = Number(Math.max(10, woman.attributes.loyalty + loyaltyDelta).toFixed(2));
  }

  // Choose reply bucket dynamically
  let bucket;
  const r = ((state.nextSeq * 2654435761) >>> 0) / 4294967296;

  if (costPaise > 0) {
    bucket = REPLIES.GIFT_REACTION_HAPPY;
  } else if (isAtHome) {
    if (stress > 58 || (woman.careCountThisWeek === 0 && r < 0.45)) {
      bucket = REPLIES.AT_HOME_STRESSED;
    } else {
      bucket = REPLIES.AT_HOME_WARM;
    }
  } else {
    // Living with another Primary Man
    if (resolvedIntent === 'GASLIGHT') {
      bucket = REPLIES.GASLIGHT_REACTIONS;
    } else if (resolvedIntent === 'GIFT_ASK') {
      bucket = REPLIES.MONEY_GIFTS_DEMAND;
    } else if (resolvedIntent === 'PROMISE_BUY') {
      bucket = elig.pct >= 12 ? REPLIES.HIGH_STAKE_CONFLICTED : REPLIES.BUY_STAKES_CHALLENGE;
    } else if (elig.pct < 3.5 && r < 0.55) {
      bucket = REPLIES.LOW_STAKE_DISMISSIVE;
    } else if (elig.pct >= 12 && r < 0.55) {
      bucket = REPLIES.HIGH_STAKE_CONFLICTED;
    } else if (stress >= 55 || ((woman.careCountThisWeek || 0) === 0 && loyalty < 65)) {
      bucket = r < 0.7 ? REPLIES.RIVAL_NEGLECTED_VENT : REPLIES.MONEY_GIFTS_DEMAND;
    } else if (resolvedIntent === 'AFFECTION' || resolvedIntent === 'ASK_PRIMARY') {
      bucket = r < 0.68 ? REPLIES.RIVAL_HAPPY_JEALOUS : REPLIES.MONEY_GIFTS_DEMAND;
    } else {
      // Mix between jealous rival updates, money/gift demands, and stake challenges
      if (r < 0.48) bucket = REPLIES.RIVAL_HAPPY_JEALOUS;
      else if (r < 0.74) bucket = REPLIES.MONEY_GIFTS_DEMAND;
      else bucket = REPLIES.BUY_STAKES_CHALLENGE;
    }
  }

  const lastHer = [...woman.chatHistory].reverse().find((m) => m.from === 'HER')?.rawTpl || '';
  const rawTpl = pickNonRepeating(bucket, lastHer, r);

  const replyText = interpolate(rawTpl, {
    primaryName,
    primaryFirst,
    primaryCulture: primaryMan?.culture || woman.culture || 'Indian',
    playerFirst,
    playerName: player.name,
    playerCulture: player.culture || 'Indian',
    myPct: myPctStr,
    streak: woman.livingStreakWeeks || 0,
    stress,
    price: `${((woman.lastPrice || 100) / PAISE_PER_RS).toFixed(2)} rs`,
    giftRs: `${Math.round(costPaise / PAISE_PER_RS).toLocaleString()} rs`,
  });

  woman.chatHistory.push({
    id: `MSG_${++state.nextSeq}`,
    from: 'HER',
    week: state.week,
    text: replyText,
    rawTpl,
  });

  if (woman.chatHistory.length > 36) {
    woman.chatHistory = woman.chatHistory.slice(-36);
  }

  return { ok: true, reply: replyText };
}

/** Total count of distinct dynamic reply templates for inspection/testing */
export function getReplyBankCount() {
  return Object.values(REPLIES).reduce((sum, arr) => sum + arr.length, 0);
}
