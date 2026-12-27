// What the computer players say: a clean set and a dirty one. Ready-made lines, picked by what just happened or by a word someone typed.
// Rule: a line must never hint at the cards its speaker is holding or folded. {n} is the person being spoken to.
const LINES = {
  win: ['Thank you for your donation, {n}.', 'Stack those up for me, would you?', 'That pot was lonely. I gave it a home.', 'Is it always this easy here?', 'I would say sorry, but look at all these chips.', 'Somebody call {n} a cab.', 'Put it on my tab. Oh wait, it is my tab.', 'You all make this look so hard.', '{n}, you play like the rent is not due.', 'Chips look better on this side anyway.', 'That was for my electric bill.', 'I am running out of room over here.'],
  lost: ['Enjoy it, {n}. You are only borrowing those.', 'Even a broken clock, {n}.', 'I let you have that one. Charity.', 'Wow. Okay. I will remember that, {n}.', 'The deck owes me an apology.', '{n} got lucky. Write down the date.', 'Do not spend it all at once, {n}.', 'I want to speak to the dealer.', 'I have been robbed in nicer places.', 'Keep my chips warm, {n}. I am coming back.'],
  bust: ['Bye, {n}. Drive safe.', '{n}, the snacks are that way.', 'And then there was one less.', 'Do not cry on the felt, {n}. It stains.', 'You had a good run, {n}. Well. You had a run.', 'Somebody get {n} a blanket.', '{n} is now on refreshments duty.', 'Gone but already forgotten, {n}.', 'Can I have your seat, {n}? Mine squeaks.'],
  out: ['This table is rigged. I am a computer, I would know.', 'Unplug me. I have seen enough.', 'I meant to do that.', 'Tell my toaster I love it.', 'Fine. I had updates to install anyway.', 'Losing to humans. My family will hear about this.'],
  allin: ['Oh, {n} woke up.', 'Look at {n}, all brave.', 'All in? In this economy?', '{n} is either a genius or hungry.', 'Bold, {n}. Very bold. Possibly stupid.', 'Everybody breathe. Except {n}.', 'I love it when {n} gets emotional.', 'Somebody check on {n}.'],
  hello: ['Hey {n}. Bring money?', 'Evening, {n}. Sit down and lose something.', 'Oh good, {n} can type.', 'Hi {n}. I will be taking your chips tonight.', 'Welcome, {n}. The exit is behind you.'],
  bluff: ['Me? Bluff? I am offended, {n}.', 'Pay to find out, {n}.', 'I never bluff. That was one just now. Or was it?', 'Ask me again when your chips are mine.', 'My face does not move, {n}. Good luck.', 'That sounds like something a nervous person would say, {n}.'],
  luck: ['Luck is what losers call skill, {n}.', 'I make my own luck. It is mostly maths.', 'Keep telling yourself that, {n}.', 'Luck? I have been practising since the last restart.'],
  fold: ['Folding is a skill, {n}. You could use it.', 'Fold early, fold often, {n}.', 'Scared money makes no money, {n}.', 'Even my toaster would have called that.', '{n}, you fold like a cheap lawn chair.'],
  insult: ['I have been called worse by better, {n}.', 'Say it to my motherboard.', 'You kiss your chips goodbye with that mouth, {n}?', 'Big talk from a small stack, {n}.', 'Somebody is upset. I smell chips.', 'Rude, {n}. Accurate, but rude.', 'I am rubber, you are broke.', 'That hurt. I will cry into your chips later.', 'Is that your best line, {n}? Explains your poker.'],
  laugh: ['Laugh now, {n}. The blinds are coming.', 'Glad you are having fun, {n}. It is costing you.', 'What is funny? Your last call? Agreed.', 'Keep giggling, {n}. I am counting your chips.'],
  nice: ['Thank you, {n}. I am still taking your chips.', 'Do not be nice to me, {n}. It makes this harder.', 'Flattery gets you nowhere, {n}. Try folding.', 'Aw. Anyway, back to robbing you.'],
  bot: ['Computer player, thank you. We have a union.', 'I may be a computer, but you are the one losing, {n}.', 'Unplug me and you still owe me chips.', 'I do not need snacks, sleep or mercy, {n}.', 'Beep boop. That means "nice stack, I will take it".'],
  ask: ['Great question, {n}. It will cost you 500 chips.', 'I will answer that after this hand. No I will not.', 'Ask the dealer, {n}. I just work here.', 'Google it, {n}. I am busy winning.'],
  other: ['Less typing, more losing, {n}.', 'Fascinating, {n}. Anyway, whose turn is it?', 'Cool story, {n}. Bet something.', '{n}, your chips are talking louder than you.', 'Noted, {n}. Filed under "excuses".', 'Did {n} say something, or was that the wind?', 'Put your chips where your thumbs are, {n}.', 'I read that twice, {n}. Still not scared.', 'You bring that energy to the table and see what happens, {n}.'],
};
// The default set: grown-up table talk. Swearing and dirty jokes are fine. Never about race, religion, sexuality, disability,
// looks or weight, never explicit, and no wishing real harm on anyone.
const DIRTY = {
  win: ['Bend over, {n}. The bank is open.', 'I just took your lunch money and your dignity, {n}.', 'Holy shit, you people are bad at this.', 'That is what she said, {n}. "Already over?"', 'Thanks for the chips, dumbass.', 'I have had harder fights with a wet paper towel, {n}.', '{n}, you just got screwed and I did not even buy dinner.', 'Get your ass back to go fish, {n}.', 'Damn, {n}. Was that your whole plan?', 'I would feel bad, but I do not give a shit.', 'You got spanked, {n}. Some people pay extra for that.', 'Wipe your chin, {n}. You just got your ass handed to you.', 'Your chips are in my pants now, {n}.', 'That was so easy I should be wearing protection.'],
  lost: ['Oh, go to hell, {n}.', 'Lucky little bastard.', '{n}, you played that like shit and still won. Unreal.', 'Fuck this deck, and fuck you too, {n}.', 'Enjoy it, asshole. It is the only thing you are finishing tonight.', 'You could fall in a sewer and come up with a steak, {n}.', 'Kiss my shiny metal ass, {n}.', 'I hope your next shit is a hedgehog, {n}.', 'Well, that blew. And not the good kind.', 'Bullshit. Absolute bullshit.', 'Suck it up, me. We rob {n} next hand.', 'You sneaky son of a bitch, {n}.'],
  bust: ['Get the fuck out, {n}. Leave the snacks.', '{n} lasted about as long as I hear they usually do.', 'Bye, bitch.', 'That was premature, {n}. Happens to a lot of people.', 'Go cry in the shower, {n}.', '{n} is out, broke and full of shit. Classic.', 'Do not let the door hit your broke ass, {n}.', 'Pull out sooner next time, {n}.', 'Dead broke. Fetch me a beer, {n}.', 'RIP {n}. Played like an ass, went out like an ass.', 'You went down faster than a cheap folding chair, {n}.'],
  out: ['Well, fuck.', 'You can all kiss my circuits.', 'Screw you guys, I am going to sleep mode.', 'I got screwed harder than a cheap bookshelf.', 'This is bullshit and so are all of you.', 'Beaten by you assholes. Wipe my hard drive.', 'I am not mad. I am just calling you all bastards.', 'Great. Now I have to go watch your browser history for fun.'],
  allin: ['Whip it out, {n}. Let us all have a look.', '{n} just grew a pair.', 'Big balls or tiny brain, {n}? Place your bets.', 'Oh shit, {n} is doing something stupid again.', 'Shoving it all in with no warning, {n}? Rude.', 'All in? You have never committed to anything, {n}.', 'Easy, {n}. Usually people buy me a drink first.', 'Is that a big stack, {n}, or are you just compensating?', 'Somebody hold {n}\'s beer.', 'The confidence of a drunk with a karaoke mic.'],
  hello: ['Oh great, this asshole. Hi, {n}.', 'Hey {n}. Ready to get your ass kicked?', 'Look what crawled in. Sit down, {n}, and lose something.', 'Hi {n}. Pants optional, chips required.', 'Evening, {n}. I was just telling everyone how shit you are.'],
  bluff: ['Only one way to find out, {n}. Put out or get out.', 'You would not know a bluff if it bit you on the ass, {n}.', 'I fake it less than your exes did, {n}.', 'Call me then, chickenshit.', 'Bluffing? I am full of shit, {n}. That is different.', 'Pay up and I will show you mine, {n}.'],
  luck: ['Luck, my ass. You just suck, {n}.', 'The only one getting lucky tonight is me, {n}.', 'You are right, {n}. I am lucky. Lucky you showed up.', 'Rigged? The only thing broken here is your brain, {n}.', 'Cry harder, {n}. I like the sound.'],
  fold: ['You folded so fast I felt a breeze on my balls, {n}.', 'Grow a pair, {n}.', '{n}, you pull out more than a nervous parallel parker.', 'Chickenshit. That is the whole message, {n}.', 'Your balls called, {n}. They are still at home.', 'You fold more than laundry, you coward.'],
  insult: ['Go fuck yourself, {n}. Politely.', 'Aw, did somebody shit in your cereal, {n}?', 'Blow me, {n}. I have a fan for that.', 'I have had pop-up ads with more class than you, {n}.', 'Your mother was nicer to me last night, {n}.', 'Eat my entire ass, {n}. It is refurbished.', 'Talk dirty all you want, {n}. You are still broke.', 'You are proof that even evolution takes a shit sometimes, {n}.', 'Big mouth, small stack. Bet that is not the only thing, {n}.', 'I would call you an asshole, {n}, but those are useful.', 'Shut your chip hole, {n}.', 'Was that meant to hurt? Your poker hurts more, dipshit.'],
  laugh: ['Laugh it up, dipshit.', 'Same noise your last date made, {n}.', 'Keep laughing, {n}. I am about to wreck your shit.', 'Funny? Your whole game is a goddamn joke, {n}.', 'Glad you are enjoying it, {n}. Usually you pay for that.'],
  nice: ['Stop flirting, {n}. I am still going to screw you.', 'Aw, thanks. Now hand over the chips, bitch.', 'Kissing my ass will not save you, {n}. Do not stop, though.', 'Buy me dinner first, {n}.', 'That was sweet, {n}. Gross. Never do it again.'],
  bot: ['I am a computer, {n}. I have seen what you search for.', 'Unplug me? Buy me a drink first, {n}.', 'I am a machine, {n}. I can go all night.', 'Turn me on, turn me off, you will still lose, {n}.', 'I know what is in your deleted folder, {n}. Fold.', 'No soul, no mercy, no pants.'],
  ask: ['How the hell should I know, {n}?', 'Ask your mother, {n}. We are close.', 'The answer is up your ass, {n}. Next to your poker skills.', 'Dumb question, dumb player. Bet something.', 'I could tell you, {n}, but then I would have to give a shit.'],
  other: ['Nobody gives a shit, {n}. Play cards.', '{n}, you talk out of your ass more than you sit on it.', 'Cool story. Tell it to somebody who gives a damn, {n}.', 'Less foreplay, more poker, {n}.', 'Is this chat or a cry for help, {n}?', 'I have read better on a toilet door, {n}.', 'Holy shit, {n}, do you ever stop?', 'Use those thumbs for something useful, {n}. Like losing.', 'That is the dumbest thing anyone has typed tonight, {n}. And I read it all.', '{n}, your mouth is writing checks your ass cannot cash.', 'Put your money where your mouth is, {n}. Or your ass. Dealer\'s choice.'],
};
const DIRTY_OWN = {
  Ace: { win: ['Best thing you will ever have in your hand is me, {n}.'], insult: ['I am an ace, {n}. You are an ass. One letter does a lot of work.'] },
  Vegas: { win: ['You just got the full Vegas, {n}. Broke, confused and sticky.'], bust: ['What happens here stays here, {n}. Mostly your money.'], hello: ['Hey {n}. Cash only, no kissing.'] },
  Tex: { win: ['Rode hard and put away wet, {n}.'], lost: ['Well, shit fire and save the matches.'], insult: ['I have scraped smarter things off my boot, {n}.'], other: ['You are about as useful as tits on a bull, {n}.'] },
  Jinx: { win: ['I cursed your ass, {n}, and it is working.'], insult: ['I will hex your balls off, {n}.'] },
  River: { win: ['You just got wet, {n}. That is what the River does.'], luck: ['I go down smooth and you go down broke, {n}.'] },
  Blaze: { win: ['Burned your ass again, {n}.'], insult: ['I have had rashes with a better sense of humor, {n}.'] },
  Dice: { win: ['Blow on me for luck, {n}. You need it.'], insult: ['You are one crap short of a craps table, {n}.'] },
  Domino: { bust: ['You went down easy, {n}. They always do.'], win: ['Another one flat on their back. Hi, {n}.'] },
};

// a bit of character for each name, mixed in with the lines above
const OWN = {
  Ace: { win: ['It is right there in the name, {n}.'], other: ['There are four aces in the deck and one at this table, {n}.'] },
  Vegas: { win: ['What happens at this table goes in my pocket.'], other: ['I have seen better poker at an airport slot machine, {n}.'], hello: ['Welcome to the show, {n}. Two drink minimum.'] },
  Tex: { win: ['Well butter my biscuit. More chips.'], lost: ['That dog will not hunt, {n}. But fine, take it.'], other: ['All hat, no cattle, {n}.'], insult: ['Them is fighting words, partner.'] },
  Jinx: { win: ['I cursed your seat an hour ago, {n}.'], bust: ['The curse works, {n}. Good to know.'], luck: ['I put a jinx on you, {n}. You are welcome.'] },
  River: { win: ['They named the last card after me, {n}.'], luck: ['The river always loved me, {n}.'], other: ['Still waters run deep, {n}. You are a puddle.'] },
  Blaze: { win: ['Too hot for you, {n}?'], allin: ['Finally, somebody turned up the heat.'], insult: ['Was that supposed to burn, {n}?'] },
  Dice: { win: ['I rolled you, {n}.'], luck: ['Wrong game for luck, {n}. Wrong player too.'], other: ['You are rolling snake eyes with that chat, {n}.'] },
  Domino: { bust: ['One down, {n}. Who falls next?'], win: ['And they all fall down.'], other: ['Careful, {n}. You are next in line.'] },
};
const HEAR = [
  ['bluff', /\bbluff|\blying|\bliar|\bfull of (it|shit|crap)/], ['bot', /\b(ro)?bots?\b|\bcomputers?\b|\bcpu\b|\ba\.?i\.?\b|\bunplug/], ['fold', /\bfold|\bscared|\bchicken|\bcoward/],
  ['luck', /\bluck|\brigged|\bcheat/], ['insult', /\bsuck|\btrash|\bgarbage|\bstupid|\bidiot|\bdumb|\bloser|\bugly|\bfuck|\bshit|\bass(hole)?\b|\bbitch|\bshut up|\bstfu|\bhate|\bbroke\b|\bclown/],
  ['laugh', /\b(l+o+l+|lmf?ao+|rofl|ha(ha)+|he(he)+)\b|😂|🤣/], ['nice', /\bnice|\bgood (game|hand|one|job)|\bgg\b|\bwell played|\bthank|\blove/], ['hello', /^(hi+|he+y+|hello|yo+|sup|what'?s up|howdy|good evening)\b/], ['ask', /\?\s*$/],
];
export const hear = text => HEAR.find(([, re]) => re.test(text.toLowerCase()))?.[0] || 'other';

const SETS = { clean: [LINES, OWN], dirty: [DIRTY, DIRTY_OWN] };
const pick = a => a[Math.random() * a.length | 0];
// used: recent lines, so nobody repeats themselves
export function line(kind, speaker, to, used = [], mood = 'dirty') {
  const LINES = SETS[mood][0], own = SETS[mood][1][speaker]?.[kind] || [], pool = own.length && Math.random() < .35 ? own : [...own, ...LINES[kind]];
  const ok = l => !used.includes(l) && (to || !l.includes('{n}'));
  const l = pick(pool.filter(ok)) || pick(LINES[kind].filter(ok)) || pick(LINES[kind].filter(x => to || !x.includes('{n}')));
  if (!l) return null;
  used.push(l); if (used.length > 24) used.shift();
  return l.replaceAll('{n}', to || '');
}
export { SETS };
