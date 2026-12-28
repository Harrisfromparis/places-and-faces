// Faces and Places — the whole visit as one guide to listen to, read or print.
// Pure functions: no DOM. Built from the same steps and "what to expect" lines the planner shows,
// so the spoken guide can never say something different from the screen.
import {buildSteps, expectations, duration, durationWords, nodeMap, place, venueName, floorName} from './plan-guide.mjs';

const lowerFirst = s => s ? s.charAt(0).toLowerCase() + s.slice(1) : s;
const tidy = s => String(s || '').replace(/\s+/g, ' ').replace(/\s+([.,;:])/g, '$1').trim();
/** Speech engines read a long dash as a pause at best and as "dash" at worst; a comma is safer. */
export const forSpeech = s => tidy(String(s || '').replace(/\s[—–-]\s/g, ', ').replace(/(\d+)\s?m\b/g, '$1 metres').replace(/(\d+)%/g, '$1 percent'));

/**
 * @returns {{title:string, venue:string, destination:string, sections:{id:string, heading:string, text:string, stepIndex?:number}[]}}
 */
export function buildScript(b, r, {steps, pace = 'walk', now = Date.now(), needs = []} = {}) {
  const ns = nodeMap(b), dest = ns.get(r.path.at(-1)), venue = venueName(b);
  const list = steps || buildSteps(b, r, {now});
  const d = duration(r, pace), follow = list.length - 1;
  // venueName() tidies the title, so the sample warning is said in full here: a saved or printed guide has no on-screen banner.
  const sample = /illustrative|not surveyed/i.test(b.name);
  const sections = [];
  sections.push({
    id: 'intro', heading: 'Your route',
    text: tidy(`This is your route to ${place(dest)} at ${venue}. It is about ${Math.round(r.metres)} metres and takes ${durationWords(d.seconds)} at a ${pace === 'walk' ? 'walking' : 'steadier'} pace. There ${follow === 1 ? 'is 1 step' : `are ${follow} steps`} to follow.${sample ? ' Please note: this is a sample venue for illustration. It is not a real building and has not been surveyed.' : ''}${needs.length ? ` This route was chosen for: ${needs.map(lowerFirst).join(', ')}.` : ''}`)
  });
  const exp = expectations(b, r, now).map(x => x.text);
  if (exp.length) sections.push({id: 'expect', heading: 'What to expect', text: tidy(exp.join(' '))});
  list.forEach((st, i) => {
    if (i === 0) sections.push({id: 'start', heading: 'Where you start', text: tidy(`${st.title}. ${st.detail}`), stepIndex: 0});
    else sections.push({id: 'step' + i, heading: `Step ${i} of ${follow}`, text: tidy(`${st.title} ${st.detail}`), stepIndex: i});
  });
  sections.push({id: 'end', heading: 'When you arrive', text: tidy(`That is the whole route. You can listen again, go one step at a time, or ask the staff at ${venue} for help at any point.`)});
  return {title: `Route guide: ${venue}, to ${place(dest)}${sample ? ' (sample venue)' : ''}`, sample, venue, destination: place(dest), floor: floorName(b, dest.floor), sections};
}

/** Plain text for saving, printing or pasting into a message. */
export function scriptToText(script, {footer = 'Made with Faces and Places. Conditions are observations and can change; check with the venue on the day.'} = {}) {
  const rule = '='.repeat(Math.min(60, script.title.length));
  return [script.title, rule, '', ...script.sections.flatMap(s => [s.heading, s.text, '']), footer, ''].join('\n');
}

/** What to hand a speech engine, one short utterance per section so nothing is cut off mid-sentence. */
export function scriptToUtterances(script) {
  return script.sections.map(s => ({id: s.id, stepIndex: s.stepIndex, text: forSpeech(`${s.heading}. ${s.text}`)}));
}

/** A rough listening time in seconds at a calm speaking rate (about 150 words a minute). */
export function listeningSeconds(script) {
  const words = script.sections.reduce((n, s) => n + (s.heading + ' ' + s.text).split(/\s+/).length, 0);
  return Math.round(words / 150 * 60);
}

/**
 * Choose the best installed voice for a language tag, for example "en-IE" or "ga".
 * Exact tag first, then the same language in another region, then nothing (the browser default is used).
 */
export function pickVoice(voices, lang = 'en-IE', prefer = ['en-IE', 'en-GB']) {
  const vs = [...(voices || [])], norm = t => String(t || '').replace('_', '-').toLowerCase();
  const want = norm(lang), base = want.split('-')[0];
  return vs.find(v => norm(v.lang) === want)
    || (base === 'en' && prefer.map(norm).map(p => vs.find(v => norm(v.lang) === p)).find(Boolean))
    || vs.find(v => norm(v.lang).split('-')[0] === base) || null;
}
