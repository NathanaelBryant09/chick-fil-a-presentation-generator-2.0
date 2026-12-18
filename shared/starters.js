// Starter decks for template mode (no API key). Each is a complete, on-brand outline whose structure,
// headlines and phrasing are written in the restaurant's voice; only the facts a restaurant must supply
// are left in [brackets]. They are also the writing standard the brand check is tested against.
//
// `p` is how essential a slide is (1 = keep first) when a smaller deck is requested; the title and closing
// are always kept. `agenda` slides get their bullets from the `topic` of the slides that are kept.

const blank = o => ({
  layout: 'bullets', title: '', subtitle: '', bullets: [], details: [], leftHeading: '', leftBullets: [], rightHeading: '', rightBullets: [],
  stat: '', statLabel: '', quote: '', attribution: '', notes: '', showLogo: true, ...o,
});
const agenda = (p, title = "Here's what we'll cover in [__] minutes") => blank({ layout: 'agenda', p, agenda: true, title, notes: 'Walk through the plan so nobody wonders what comes next. Replace [__] with how long you expect to take.' });

const STARTERS = {
  'Team Member training': [
    blank({ layout: 'title', title: '[Skill]: how we serve every Guest well', subtitle: 'Team Member training · [date]', notes: 'Welcome everyone. Say which skill you are teaching today and how long it will take.' }),
    agenda(6),
    blank({ layout: 'bullets', p: 1, topic: 'Why it matters', title: '[Skill] is how a Guest knows we care',
      bullets: ['Guests feel it from the first moment', 'It makes the whole shift run smoother', 'It is one way we show we are here to serve'],
      notes: "Ask the group for a time a restaurant made them feel cared for. Keep it short, then connect it to today's skill." }),
    blank({ layout: 'cards', p: 3, topic: 'What great looks like', title: 'Three marks of [skill] done well',
      bullets: ['Welcoming', 'Accurate', 'Unhurried'],
      details: ['The Guest feels noticed and welcome.', 'The details are right the first time.', 'Every Guest gets our full attention.'],
      notes: 'Describe what each one looks and sounds like on the floor. Use a real example from your restaurant if you have one.' }),
    blank({ layout: 'steps', p: 1, topic: 'How to do it', title: "Here's how, one step at a time",
      bullets: ['[First step]', '[Second step]', '[Third step]'],
      details: ['[One short sentence on how to do it.]', '[One short sentence on how to do it.]', '[One short sentence on how to do it.]'],
      notes: 'Demonstrate each step once at a natural pace. Then ask: what would you do if a Guest changed their mind halfway through? Confirm the exact steps with your Operator before you present.' }),
    blank({ layout: 'twoColumn', p: 2, topic: 'Do and avoid', title: 'What great looks like, and what to avoid',
      leftHeading: 'Do', leftBullets: ['[Do this]', '[Do this]', '[Do this]'],
      rightHeading: 'Avoid', rightBullets: ['[Not this]', '[Not this]', '[Not this]'],
      notes: 'Keep this friendly. Mistakes are how we learn, so ask what the group has seen.' }),
    blank({ layout: 'bullets', p: 4, topic: 'Questions Guests ask', title: 'Be ready for the questions Guests ask',
      bullets: ['[Question one]', '[Question two]', '[Question three]'],
      notes: "Give the group a moment to share what they hear most. If a question is about allergens or ingredients, point to the restaurant's official materials and ask the Operator." }),
    blank({ layout: 'bullets', p: 2, topic: 'Practice', title: "Now it's your turn to practice",
      bullets: ['Pair up with a teammate', 'Take turns playing the Guest', 'Share one thing that went well'],
      notes: 'Walk around and listen in. Celebrate what you hear going well.' }),
    blank({ layout: 'cards', p: 5, topic: 'Who to ask', title: 'Who to ask when you need help',
      bullets: ['Your trainer', 'Your shift leader', 'Your Operator'],
      details: ['[Name] is your first stop.', '[Name] can help during the shift.', '[Name] is glad to hear your questions.'],
      notes: 'Make it easy to ask. Say out loud that questions are welcome.' }),
    blank({ layout: 'closing', title: 'Practice [skill] on your next shift', subtitle: '[Trainer name] will check in with you before the shift ends.', notes: 'State the next step plainly, then take questions.' }),
  ],

  'New hire orientation': [
    blank({ layout: 'title', title: 'Welcome to the team', subtitle: 'New Team Member orientation · [date]', notes: 'Smile, say your name, and tell everyone how glad you are that they are here.' }),
    agenda(7, "Here's what we'll cover today"),
    blank({ layout: 'bullets', p: 1, topic: 'Welcome', title: "We're glad you're here",
      bullets: ['You joined a team that looks out for each other', 'Everyone here started somewhere, too', "Ask questions anytime. That's how we learn"],
      notes: 'Keep it personal. If you remember your own first day, share a sentence about it.' }),
    blank({ layout: 'quote', p: 4, topic: 'Why we serve', quote: "We're here to serve.", attribution: 'One of our core values',
      notes: 'Share in a sentence or two what this means to you. There is no need to recite the other values.' }),
    blank({ layout: 'cards', p: 2, topic: 'What we care about', title: 'What we care about',
      bullets: ['Guests', 'Each other', 'Our neighbors'],
      details: ['Every Guest should feel welcome and cared for.', 'We do our best work together.', 'We are part of this community, and we act like it.'],
      notes: 'Keep this to a minute. The goal is that new Team Members hear it from you, not that they memorize it.' }),
    blank({ layout: 'steps', p: 3, topic: 'A warm welcome', title: 'A warm welcome in three steps',
      bullets: ['Look up and smile', 'Say hello', 'Offer to help'],
      details: ['Make eye contact as soon as a Guest walks in.', 'Use a warm, natural greeting.', 'Ask how you can serve before the Guest has to ask.'],
      notes: 'Practice this one out loud with a partner. It is a simple habit that makes a big difference. Ask the group what would make them feel welcome.' }),
    blank({ layout: 'steps', p: 2, topic: 'Your first week', title: 'Your first week at a glance',
      bullets: ['Meet the team', 'Learn alongside a trainer', 'Start serving with support'],
      details: ['[Who you will meet and where.]', '[What you will learn first.]', '[When you will take on your own station.]'],
      notes: 'Replace the brackets with your real schedule. Reassure new Team Members that nobody expects them to know everything on day one.' }),
    blank({ layout: 'cards', p: 3, topic: 'Who to ask', title: 'Who to ask for help',
      bullets: ['Your trainer', 'Your shift leader', 'Your Operator'],
      details: ['[Name] will show you the ropes.', '[Name] keeps the shift running smoothly.', '[Name] is glad to hear your questions.'],
      notes: 'Introduce each person if they are here today.' }),
    blank({ layout: 'twoColumn', p: 5, topic: 'What to expect', title: 'What you can expect, and what we ask',
      leftHeading: 'From us', leftBullets: ['[Training and support]', '[Respect and fairness]', '[Schedule details]'],
      rightHeading: 'From you', rightBullets: ['[Show up ready]', '[Care for Guests]', '[Ask when unsure]'],
      notes: "Share your restaurant's real expectations. Keep the tone friendly and clear. Confirm pay and benefits details with your Operator." }),
    blank({ layout: 'closing', title: 'Shadow a trainer on your next shift', subtitle: '[Name] will meet you at [place] at [time].', notes: 'End on a friendly note and invite questions.' }),
  ],

  'Shift huddle': [
    blank({ layout: 'title', title: "[Day]'s shift huddle", subtitle: '[Shift] · [time]', notes: 'Keep the whole huddle to a few minutes. Stand together and start on time.' }),
    blank({ layout: 'bullets', p: 1, topic: "Today's focus", title: 'Today we focus on [one thing]',
      bullets: ['[Why it matters to our Guests]', '[What it looks like when we get it right]', "[How we'll know we did it]"],
      notes: 'Say it simply, then ask someone to say it back in their own words.' }),
    blank({ layout: 'bullets', p: 2, topic: 'Goals', title: 'Our goals for this shift',
      bullets: ['[Goal one]', '[Goal two]', '[Goal three]'], notes: 'Keep to three goals at most so everyone can remember them.' }),
    blank({ layout: 'stat', p: 3, topic: "Yesterday's win", title: 'A win from yesterday', stat: '[#]', statLabel: '[What went well, and who made it happen]',
      notes: 'Only share a number you have checked. A specific thank you works just as well.' }),
    blank({ layout: 'cards', p: 4, topic: 'Shout-outs', title: 'Shout-outs',
      bullets: ['[Name]', '[Name]'], details: ['[What they did that made a difference.]', '[What they did that made a difference.]'],
      notes: 'Be specific about what you saw. It makes the thanks mean more.' }),
    blank({ layout: 'closing', title: 'Start strong with [one action]', subtitle: '[Shift leader] will check in at [time].', notes: 'Close with one action and a smile.' }),
  ],

  'Leadership update': [
    blank({ layout: 'title', title: '[Topic]: where we are and what we propose', subtitle: 'Leadership update · [date]', notes: 'Say in one sentence what you want from this group by the end of the meeting.' }),
    agenda(7, "Here's the path through this update"),
    blank({ layout: 'stat', p: 2, topic: 'Where we are', title: 'Where we are today', stat: '[#]', statLabel: '[What it measures, and where the number came from]',
      notes: 'Only use a number you have checked. Say where it came from and what it is compared with.' }),
    blank({ layout: 'bullets', p: 1, topic: 'The challenge', title: '[The challenge] in plain words',
      bullets: ['[What is happening]', '[Who it affects]', '[Why it matters now]'], notes: 'Describe it the way you would to a colleague. Be honest about what is not working.' }),
    blank({ layout: 'twoColumn', p: 4, topic: 'What we learned', title: 'What we tried, and what we learned',
      leftHeading: 'What we tried', leftBullets: ['[Approach one]', '[Approach two]'],
      rightHeading: 'What we learned', rightBullets: ['[Lesson one]', '[Lesson two]'], notes: 'Credit the people who tried things, including what did not work.' }),
    blank({ layout: 'cards', p: 2, topic: 'What we propose', title: 'What we propose',
      bullets: ['The change', 'The effort', 'The result'],
      details: ['[What would be different.]', '[What it would take from the team.]', '[What we expect to see, and how we will measure it.]'],
      notes: 'Keep the proposal to one idea. Add detail only if someone asks.' }),
    blank({ layout: 'steps', p: 3, topic: 'The rollout', title: 'How we would roll it out',
      bullets: ['Start small', 'Learn and adjust', 'Expand'],
      details: ['[Where and when we begin.]', '[How we will gather feedback.]', '[When we widen it.]'], notes: 'Show that it is easy to try and easy to adjust.' }),
    blank({ layout: 'bullets', p: 5, topic: 'What we need', title: 'What we need from this group',
      bullets: ['[Decision]', '[Support]', '[Timing]'], notes: 'Be specific. A clear ask gets a clear answer.' }),
    blank({ layout: 'closing', title: 'Approve [the proposal] by [date]', subtitle: '[Owner-Operator] decides · [how to share feedback]', notes: 'Say who decides and when, then ask for questions.' }),
  ],

  'Catering pitch': [
    blank({ layout: 'title', title: '[Organization], let us take care of the food', subtitle: 'Catering from [restaurant name] · [date]', notes: "Thank them for the chance to talk. Say you are here to make their event easy." }),
    blank({ layout: 'bullets', p: 1, topic: 'Your event', title: 'Your event should feel effortless',
      bullets: ['[What your event needs, in your words]', '[How many people, and when]', '[Anything special we should know]'],
      notes: 'Ask questions first, then fill these in with what you heard. Their needs come before our menu.' }),
    blank({ layout: 'cards', p: 2, topic: 'How we help', title: 'How we help',
      bullets: ['Ready when you are', 'Easy to serve', 'Made with care'],
      details: ['[Pickup or delivery details.]', '[How the food arrives and how to set it up.]', '[What we prepare for your group.]'],
      notes: 'Keep it about them. Use your restaurant\'s real catering details and nothing you have not confirmed.' }),
    blank({ layout: 'steps', p: 3, topic: 'How ordering works', title: 'Ordering is simple',
      bullets: ['Tell us about your event', 'Choose what fits', 'We get it ready'],
      details: ['[How to reach us.]', '[How to choose and confirm.]', '[When we deliver, or when to pick up.]'],
      notes: 'Walk through it once and invite questions.' }),
    blank({ layout: 'twoColumn', p: 4, topic: 'Options', title: 'Options that fit your group',
      leftHeading: '[Option A]', leftBullets: ["[What's included]", '[Who it suits]'],
      rightHeading: '[Option B]', rightBullets: ["[What's included]", '[Who it suits]'],
      notes: 'Use your restaurant\'s real catering menu and prices. Do not quote anything you have not confirmed.' }),
    blank({ layout: 'bullets', p: 5, topic: 'Good to know', title: 'Good to know before you order',
      bullets: ["We are closed on Sundays, so we'll plan around another day", '[How much notice we need]', "[Allergen and dietary questions: we're glad to help]"],
      notes: 'Be upfront about timing. For allergen questions, point to the restaurant\'s official materials and your Operator.' }),
    blank({ layout: 'closing', title: "Let's plan your event", subtitle: '[Name] · [phone or email] · [best time to reach us]', notes: 'Leave them with one clear way to reach you.' }),
  ],

  'Community event': [
    blank({ layout: 'title', title: '[Event or partnership name]', subtitle: '[Partner name] · [date]', notes: 'Thank your partner by name before you begin.' }),
    blank({ layout: 'bullets', p: 1, topic: "Why we're here", title: "We're glad to be part of this neighborhood",
      bullets: ['[Why this event or partnership matters]', '[Who we are serving together]', '[What we hope people take away]'],
      notes: 'Keep it humble. This is about the community, not the restaurant.' }),
    blank({ layout: 'cards', p: 2, topic: 'Together', title: "What we're doing together",
      bullets: ['[Activity one]', '[Activity two]', '[Activity three]'],
      details: ['[One sentence about it.]', '[One sentence about it.]', '[One sentence about it.]'], notes: 'Only list what is confirmed.' }),
    blank({ layout: 'steps', p: 3, topic: 'Take part', title: 'How you can take part',
      bullets: ['Sign up', 'Show up', 'Share'],
      details: ['[How to register.]', '[Where and when to arrive.]', '[How to invite a friend.]'], notes: 'Make it easy to say yes.' }),
    blank({ layout: 'stat', p: 4, topic: 'So far', title: 'Together so far', stat: '[#]', statLabel: "[What we've done together, only if you have the number]",
      notes: 'Skip this slide if you do not have a number you have checked.' }),
    blank({ layout: 'quote', p: 5, topic: 'In their words', quote: '[Words from a partner, only with their permission]', attribution: '',
      notes: 'Use real words from a real person, with their permission. Otherwise remove this slide.' }),
    blank({ layout: 'closing', title: 'Join us on [day]', subtitle: '[Where and when] · [who to contact]', notes: 'Our restaurants are closed on Sundays, so choose another day for events.' }),
  ],

  'Grand opening': [
    blank({ layout: 'title', title: 'A new chapter in [neighborhood]', subtitle: '[Restaurant name] · Grand opening [date]', notes: 'Begin with a smile and a thank you.' }),
    blank({ layout: 'bullets', p: 1, topic: 'Thank you', title: 'Thank you for welcoming us',
      bullets: ['[Who helped make this possible]', '[What this opening means to our team]', '[What we hope to be for this community]'],
      notes: 'Name the people who helped. Gratitude first.' }),
    blank({ layout: 'cards', p: 2, topic: 'Our team', title: 'Meet the team',
      bullets: ['[Name]', '[Name]', '[Name]'],
      details: ['[Role, and something they love about serving Guests.]', '[Role, and something they love about serving Guests.]', '[Role, and something they love about serving Guests.]'],
      notes: 'Invite each person to wave or stand.' }),
    blank({ layout: 'steps', p: 3, topic: 'Opening week', title: 'Opening week at a glance',
      bullets: ['[Day one]', '[Midweek]', '[The weekend]'],
      details: ["[What's happening.]", "[What's happening.]", "[What's happening.]"], notes: 'Use only dates and offers you have confirmed. Restaurants are closed on Sundays.' }),
    blank({ layout: 'cards', p: 4, topic: 'How we serve', title: "How we'll serve you",
      bullets: ['A warm welcome', "Food we're proud of", 'A good neighbor'],
      details: ['[What Guests can expect when they walk in.]', '[Something about the food you want Guests to know.]', '[How we plan to give back.]'], notes: 'Keep each one to a sentence.' }),
    blank({ layout: 'closing', title: 'Come say hello on [day]', subtitle: "[Address] · [hours]. We're closed on Sundays.", notes: 'Invite everyone warmly and thank them again.' }),
  ],

  'Quarterly review': [
    blank({ layout: 'title', title: "[Quarter]: what we did and what's next", subtitle: 'Quarterly review · [date]', notes: 'Set the tone: honest, grateful and forward-looking.' }),
    agenda(7, "Here's how we'll look at the quarter"),
    blank({ layout: 'bullets', p: 1, topic: 'The quarter', title: 'The quarter in one sentence',
      bullets: ['[One honest sentence about how it went]', '[The biggest thing we learned]', "[What we're proud of]"], notes: 'Say it plainly. People trust honest summaries.' }),
    blank({ layout: 'stat', p: 2, topic: 'The headline number', title: 'Our headline number', stat: '[#]', statLabel: '[What it measures, compared with last quarter]',
      notes: 'Only use a number you have checked, and say what it is compared with.' }),
    blank({ layout: 'cards', p: 3, topic: 'Wins', title: 'Three wins to celebrate',
      bullets: ['[Win one]', '[Win two]', '[Win three]'],
      details: ['[Who made it happen, and why it mattered.]', '[Who made it happen, and why it mattered.]', '[Who made it happen, and why it mattered.]'], notes: 'Thank people by name.' }),
    blank({ layout: 'twoColumn', p: 4, topic: 'The numbers', title: 'What the numbers show',
      leftHeading: 'Moving up', leftBullets: ['[Measure]', '[Measure]'],
      rightHeading: 'Needs attention', rightBullets: ['[Measure]', '[Measure]'], notes: 'Be balanced. Name what needs attention without blame.' }),
    blank({ layout: 'cards', p: 5, topic: 'What we learned', title: 'What we learned, and what we will do',
      bullets: ['Keep doing', 'Adjust', 'Try next'], details: ['[What is working.]', '[What we will change.]', '[What we want to test.]'], notes: 'Keep each one to a sentence.' }),
    blank({ layout: 'bullets', p: 6, topic: 'Priorities', title: 'Our priorities next quarter',
      bullets: ['[Priority one]', '[Priority two]', '[Priority three]'], notes: 'Three priorities at most.' }),
    blank({ layout: 'closing', title: 'Start [priority] by [date]', subtitle: '[Owner] leads · [check-in date]', notes: 'Name who leads and when you will check in.' }),
  ],

  'Recognition / awards': [
    blank({ layout: 'title', title: 'Thank you, [Name]', subtitle: '[Award or occasion] · [date]', notes: 'Begin with a smile. Say why you are all here.' }),
    blank({ layout: 'bullets', p: 1, topic: 'Why we celebrate', title: 'Great service is made of small things done with care',
      bullets: ['[What this person does that others notice]', '[How it shows up for Guests]', '[How it helps teammates]'], notes: 'Be specific. Specific thanks mean the most.' }),
    blank({ layout: 'cards', p: 2, topic: "What we've seen", title: "What we've seen",
      bullets: ['[Moment one]', '[Moment two]', '[Moment three]'],
      details: ['[A specific moment, in one sentence.]', '[A specific moment, in one sentence.]', '[A specific moment, in one sentence.]'], notes: 'Tell it as a short story, not a list.' }),
    blank({ layout: 'quote', p: 3, topic: 'In their words', quote: '[Words someone actually said about this person]', attribution: '[Who said it, with their permission]',
      notes: 'Use real words from a real person, with their permission. Otherwise remove this slide.' }),
    blank({ layout: 'stat', p: 4, topic: 'The difference', title: 'The difference it makes', stat: '[#]', statLabel: '[Something countable, only if it is true]', notes: 'Skip this slide if you do not have a number you have checked.' }),
    blank({ layout: 'closing', title: 'Join us in saying thank you', subtitle: "[Where and when we'll celebrate]", notes: 'Invite everyone to applaud, then thank the honoree one more time.' }),
  ],

  Custom: [
    blank({ layout: 'title', title: '[Presentation title]', subtitle: '[Audience] · [date]', notes: 'Welcome everyone and say what this is for.' }),
    agenda(6),
    blank({ layout: 'bullets', p: 1, topic: 'Where we are', title: '[Where we are today]',
      bullets: ['[Context]', '[Context]', '[Context]'], notes: 'Set the scene in a minute or less.' }),
    blank({ layout: 'bullets', p: 2, topic: 'The challenge', title: '[The challenge or opportunity]',
      bullets: ['[What is happening]', '[Who it affects]', '[Why it matters]'], notes: 'Say it plainly, the way you would to a colleague.' }),
    blank({ layout: 'cards', p: 3, topic: 'The idea', title: '[Our idea]',
      bullets: ['[Point one]', '[Point two]', '[Point three]'], details: ['[One short sentence.]', '[One short sentence.]', '[One short sentence.]'], notes: 'Keep each point to a sentence.' }),
    blank({ layout: 'steps', p: 4, topic: 'The plan', title: '[The plan]',
      bullets: ['[First step]', '[Second step]', '[Third step]'], details: ['[One short sentence.]', '[One short sentence.]', '[One short sentence.]'], notes: 'Show what happens first.' }),
    blank({ layout: 'closing', title: '[The one action you want people to take]', subtitle: '[Who does it, and by when]', notes: 'State the next step plainly, then take questions.' }),
  ],
};

// Returns the slides for `count` slides: always the title and closing, then the most essential slides in story order.
function buildStarterSlides(situation, count, { title = '', audience = '' } = {}) {
  const set = STARTERS[situation] ?? STARTERS.Custom;
  const all = set.map((slide, order) => ({ ...slide, order }));
  const ends = all.filter(s => s.layout === 'title' || s.layout === 'closing');
  const body = all.filter(s => !ends.includes(s));
  const wantAgenda = count >= 8;
  const content = body.filter(s => !s.agenda).sort((a, b) => a.p - b.p || a.order - b.order);
  const room = Math.max(0, count - ends.length - (wantAgenda && body.some(s => s.agenda) ? 1 : 0));
  const keep = content.slice(0, room);
  const agendaSlide = wantAgenda ? body.find(s => s.agenda) : null;
  const chosen = [...ends, ...keep, ...(agendaSlide ? [agendaSlide] : [])].sort((a, b) => a.order - b.order);
  const topics = keep.sort((a, b) => a.order - b.order).map(s => s.topic).filter(Boolean).slice(0, 5);
  return chosen.map(({ p, order, topic, agenda: isAgenda, ...slide }) => {
    const copy = structuredClone(slide);
    if (isAgenda) copy.bullets = topics.length >= 3 ? topics : ['[Topic]', '[Topic]', '[Topic]'];
    if (copy.layout === 'title') {
      if (title) copy.title = title;
      if (audience) copy.subtitle = audience;
    }
    return copy;
  });
}

export { STARTERS, buildStarterSlides };
