import { DEFAULT_SETTINGS, scoreIdea, videoReference } from './utils.js';

const pipelineSeed = [
  ['Why Do We Say OK? It Started as a Joke', 'OK began as a joke abbreviation for “oll korrect” in 1839.', 'approval'],
  ['Why Is the Sky Blue?', 'Sunlight is white. So why is the sky blue?', 'idea'],
  ['Why Do We Dream?', 'You dream every night, even when you remember nothing.', 'idea'],
  ['Why Did the Titanic Really Sink?', 'The iceberg was only part of the story.', 'idea'],
  ["Why Can't Penguins Fly?", 'Penguins traded the sky for the sea.', 'idea'],
  ['Why Do We Get Goosebumps?', 'Your body still reacts like it has fur.', 'idea'],
  ['Why Is the Great Wall So Long?', 'The Great Wall is not one wall at all.', 'idea'],
  ['Sharks vs Dinosaurs: Who Came First?', 'Sharks are older than dinosaurs, and trees.', 'idea'],
  ['The Sun vs Every Planet Combined', 'About 1.3 million Earths could fit inside the Sun.', 'idea'],
  ['Hot Water vs Cold Water: Which Freezes Faster?', 'Hot water can sometimes freeze first. Why is still debated.', 'idea'],
  ['Ancient Rome vs Today: Who Had Better Concrete?', 'Some Roman concrete has survived for about 2,000 years.', 'idea'],
  ['Your Brain vs a Supercomputer', 'Your brain runs on about 20 watts.', 'idea'],
  ['Cleopatra vs the Moon Landing', 'Cleopatra lived closer to the Moon landing than to the Great Pyramid.', 'idea'],
  ['Lightning vs a Power Plant', 'A lightning bolt is powerful, but only for an instant.', 'idea'],
  ['What Happened to the Lost Colony of Roanoke?', 'More than 100 colonists vanished. One word remained: CROATOAN.', 'idea'],
  ['Why Did Roman Roads Last So Long?', 'Some Roman roads are still used about 2,000 years later.', 'idea'],
  ['The Man Who Survived Two Atomic Bombs', 'He survived Hiroshima, then travelled to Nagasaki.', 'idea'],
  ['Why Do We Have Leap Years?', 'A year is not exactly 365 days.', 'idea'],
  ['The Library That Burned Twice', "Alexandria's great library did not vanish in one fire.", 'idea'],
  ['Why Is There a Hole in the Ozone Layer?', 'We damaged the ozone layer, then began repairing it.', 'idea'],
  ['Why the Moon Landing Almost Failed', 'Alarms, low fuel, and only seconds to decide.', 'idea'],
  ['Why Does Toast Land Butter-Side Down?', 'It is not just bad luck. It is physics.', 'idea'],
  ['Why Do Onions Make You Cry?', 'Cutting an onion releases a tear-making gas.', 'idea'],
  ['The Shortest War in History Lasted 38 Minutes', 'The shortest recorded war lasted about 38 minutes.', 'idea'],
  ['Why Is Gold So Valuable?', 'Gold is rare, but rarity is not the whole story.', 'idea'],
  ['Why Do We Yawn When Others Yawn?', 'This video might make you yawn.', 'idea'],
  ['How Long Did the First Photograph Take?', 'The first surviving photograph took hours, maybe longer.', 'idea'],
  ['Why Is the Ocean Salty?', "The ocean's salt begins with rocks on land.", 'idea'],
  ['The City That Sank in One Night', 'Port Royal sank in 1692, but it was never lost.', 'idea'],
  ['The Real Story of the Bermuda Triangle', 'What really happens inside the Bermuda Triangle?', 'idea']
];

function inferCategory(title) {
  const text = title.toLowerCase();
  if (/sun|moon|ozone|space/.test(text)) return 'Space';
  if (/brain|dream|goosebumps|yawn|onion/.test(text)) return 'Human Body';
  if (/sky|ocean|earth|lightning|water|toast/.test(text)) return 'Earth';
  if (/photograph|concrete|roads|gold|library/.test(text)) return 'Inventions';
  if (/roanoke|bermuda|lost|vanished/.test(text)) return 'Mysteries';
  if (/penguin|shark|wall|titanic|roman|cleopatra|war|colony|port royal/.test(text)) return 'History';
  return 'Science';
}

// Seed data is clearly demo data until a real upload is verified.
export function seedData() {
  const dayOne = {
    id: 'day-1',
    fileName: 'day1-ok-visuals-fixed.mp4',
    filePath: '',
    title: 'Why Do We Say OK? It Started as a Joke',
    description: 'OK began as a joke abbreviation for “oll korrect” in 1839 — then it took over the world.\n\nNew History and Science Facts Shorts every day.\n#Shorts #HistoryFacts #ScienceFacts',
    tags: ['history facts', 'science facts', 'why do we say ok', 'shorts'],
    privacy: 'private',
    publishAt: null,
    status: 'draft', // Demo draft only. It is not approved or uploaded.
    youtubeId: null,
    youtubeUrl: null,
    error: null,
    views: null,
    category: 'History', format: 'Why?', thumbnailText: 'A JOKE BECAME OK',
    script: '', source1: '', source2: '', factCheckStatus: 'two_sources',
    scores: scoreIdea({ title: 'Why Do We Say OK? It Started as a Joke', hook: 'OK began as a joke abbreviation for oll korrect in 1839.' }),
    checklist: { script: true, sources: true, visuals: true, voice: true, captions: true, selfCheck: true },
    notes: 'Demo seed draft for the first private test upload after approval.',
    createdAt: new Date().toISOString(),
    approvedAt: null,
    uploadedAt: null
  };
  dayOne.reference = videoReference(dayOne);

  return {
    settings: { id: 'settings', ...DEFAULT_SETTINGS },
    youtubeConnection: null,
    appSecrets: {},
    videos: [dayOne],
    pipeline: pipelineSeed.map(([title, hook, stage], index) => {
      const category = inferCategory(title);
      const format = title.includes(' vs ') ? 'X vs Y' : title.startsWith('Why') ? 'Why?' : /\d/.test(title) ? 'Number shock' : 'What happened?';
      return {
        id: `pipeline-${index + 1}`, dayNumber: index + 1, title, hook, stage, origin: 'starter', hidden: false,
        category, format, script: '', source1: '', source2: '',
        factCheckStatus: index === 0 ? 'two_sources' : 'not_started',
        visualNotes: '10-12 different scenes. No repeated visual. Hook in the first second.',
        thumbnailText: title.replace(/[^A-Za-z0-9 ]/g, '').split(' ').slice(0, 4).join(' ').toUpperCase(),
        targetSeconds: 26, scores: scoreIdea({ title, hook }),
        checklist: index === 0
          ? { script: true, sources: true, visuals: true, voice: true, captions: true, selfCheck: true }
          : { script: false, sources: false, visuals: false, voice: false, captions: false, selfCheck: false },
        notes: index === 0 ? 'Demo seed item linked to the Day 1 draft.' : 'Fact-check in two reliable sources before scripting.',
        videoId: index === 0 ? 'day-1' : null, updatedAt: new Date().toISOString()
      };
    }),
    events: [{
      id: 'event-seed',
      videoId: 'day-1',
      event: 'draft_created',
      detail: 'Demo seed draft created. Nothing has been uploaded.',
      createdAt: new Date().toISOString()
    }]
  };
}
