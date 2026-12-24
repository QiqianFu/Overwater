// Checks src/game/story/zh.json: ids, references, who stands where, and whether every line can be reached and the story can be finished.
//   node tools/check_story.mjs          the check; exit code 1 if something is wrong
//   node tools/check_story.mjs --md     prints the script of all steps as Markdown (sections 5 of docs/story.md is made from it)
import { readFileSync } from 'node:fs';

const file = new URL('../src/game/story/zh.json', import.meta.url);
const story = JSON.parse(readFileSync(file, 'utf8'));
const TIMES = ['noon', 'sunset', 'dusk', 'night'];
/** Objects that the player does not press E for: they happen. */
const AUTO = new Set(['o_chest', 'o_bottle', 'o_enter316', 'o_guard1', 'o_guard2', 'o_swim', 'o_deck404']);
const errors = [], warn = [];
const err = (m) => errors.push(m);

// ---------------------------------------------------------------- ids
const ids = new Map();
const add = (kind, o) => { if (!o.id) err(`${kind} without id`); else if (ids.has(o.id)) err(`id twice: ${o.id} (${kind} and ${ids.get(o.id)})`); else ids.set(o.id, kind); };
const persons = new Map(story.persons.map((p) => [p.id, p])), places = new Map(story.places.map((p) => [p.id, p]));
const steps = new Map(story.steps.map((s) => [s.id, s])), papers = new Map(story.papers.map((p) => [p.id, p]));
for (const p of story.persons) add('person', p);
for (const p of story.places) add('place', p);
for (const p of story.papers) add('paper', p);
for (const o of story.objects) add('object', o);

/** All dialogue nodes, flat, with parent, root and depth. */
const nodes = [];
const walk = (n, parent, root) => { n.parent = parent; n.root = root ?? n; add('line', n); nodes.push(n); for (const c of n.options ?? []) walk(c, n, n.root); };
for (const d of story.dialogues) walk(d, null, null);
// a step is a flag of the same name, so its id may coincide with nothing else
for (const s of story.steps) { if (ids.has(s.id)) err(`step id used elsewhere: ${s.id}`); }

// ---------------------------------------------------------------- references
const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const setters = new Map();
for (const o of [...story.objects, ...nodes]) for (const f of o.sets ?? []) { if (!setters.has(f)) setters.set(f, []); setters.get(f).push(o); }
const usesFlag = (where, when) => { for (const w of when ?? []) { const f = w.replace(/^!/, ''); if (!setters.has(f)) err(`${where}: condition "${w}" is never set`); } };
const placesOf = (p) => { const out = new Set(); for (const a of [p.at, ...(p.after ?? []).map((x) => x.at)]) for (const t of TIMES) if (a[t]) out.add(`${t}:${a[t]}`); return out; };

for (const p of story.persons) {
  for (const a of [p.at, ...(p.after ?? []).map((x) => x.at)]) for (const t of TIMES) { if (!(t in a)) err(`person ${p.id}: no place for ${t}`); else if (a[t] !== null && !places.has(a[t])) err(`person ${p.id}: unknown place ${a[t]}`); }
  for (const x of p.after ?? []) usesFlag(`person ${p.id}`, x.when);
}
for (const s of story.steps) {
  for (const b of s.before) if (!steps.has(b)) err(`step ${s.id}: unknown step ${b}`);
  if (!places.has(s.place)) err(`step ${s.id}: unknown place ${s.place}`);
  for (const t of s.times) if (!TIMES.includes(t)) err(`step ${s.id}: unknown time ${t}`);
  const by = setters.get(s.id);
  if (!by) err(`step ${s.id}: nothing completes it`); else for (const o of by) if ((o.root ?? o).step !== s.id) err(`step ${s.id}: completed by ${o.id}, which belongs to ${(o.root ?? o).step}`);
  if (s !== story.steps.at(-1)) {
    if (!s.hint1?.lines?.length || !persons.has(s.hint1.by)) err(`step ${s.id}: first hint missing or by nobody`);
    if (!s.hint2?.text) err(`step ${s.id}: second hint missing`);
    if (!(s.hint1?.delay > 0) || !(s.hint2?.delay > s.hint1?.delay)) err(`step ${s.id}: hint delays`);
  }
  if (!s.note?.length) err(`step ${s.id}: no note`);
}
for (const p of story.papers) {
  if (!steps.has(p.step)) err(`paper ${p.id}: unknown step ${p.step}`);
  if (!p.pages?.length || p.pages.some((g) => !g.length)) err(`paper ${p.id}: empty page`);
  if (p.max) { const n = p.pages.flat().join('').replace(/\s/g, '').length; if (n > p.max) err(`paper ${p.id}: ${n} characters, at most ${p.max}`); }
}
const given = new Set();
for (const o of story.objects) {
  if (!steps.has(o.step)) err(`object ${o.id}: unknown step ${o.step}`);
  if (!places.has(o.place)) err(`object ${o.id}: unknown place ${o.place}`);
  if (o.gives) { if (!papers.has(o.gives)) err(`object ${o.id}: unknown paper ${o.gives}`); given.add(o.gives); } else if (!o.text?.length) err(`object ${o.id}: neither text nor paper`);
  usesFlag(`object ${o.id}`, o.when);
}
const speaker = (line, n) => { const m = /^@(\w+) /.exec(line); if (m && !persons.has(m[1])) err(`line ${n.id}: unknown speaker ${m[1]}`); };
for (const n of nodes) {
  const r = n.root;
  if (n === r) {
    if (!steps.has(n.step)) err(`dialogue ${n.id}: unknown step ${n.step}`);
    const p = persons.get(n.person); if (!p) { err(`dialogue ${n.id}: unknown person ${n.person}`); continue; }
    const where = placesOf(p);
    for (const pl of list(n.place)) {
      if (!places.has(pl)) err(`dialogue ${n.id}: unknown place ${pl}`);
      if (!(n.times ?? TIMES).some((t) => where.has(`${t}:${pl}`))) err(`dialogue ${n.id}: ${p.id} is never at ${pl} at ${(n.times ?? TIMES).join('/')}`);
    }
    if (!list(n.place).length) err(`dialogue ${n.id}: no place`);
  } else if (!n.option) err(`line ${n.id}: an inner line needs an option`);
  if (!n.lines?.length) err(`line ${n.id}: says nothing`);
  for (const l of n.lines ?? []) speaker(l, n);
  if (n.gives) { if (!papers.has(n.gives)) err(`line ${n.id}: unknown paper ${n.gives}`); given.add(n.gives); }
  usesFlag(`line ${n.id}`, n.when);
}
for (const p of story.papers) if (!given.has(p.id)) err(`paper ${p.id}: nothing hands it out`);
for (const o of story.objects) if (!story.ui[`use.${o.id}`] && o.when.length + (o.gives ? 1 : 0) && !AUTO.has(o.id)) err(`object ${o.id}: no prompt ui.use.${o.id}`);
for (const n of nodes) for (const k of Object.keys(n.cues ?? {})) if (!(Number(k) < n.lines.length)) err(`line ${n.id}: cue ${k} beyond the last line`);
for (const e of [...story.endings, ...story.lasting]) usesFlag(`ending/lasting ${e.id}`, e.when);

// ---------------------------------------------------------------- can it be played to the end?
// Flags only ever get set, so the story is played in rounds: everything that is open at the start of a round is done, then its
// flags are set. Of the lines that exclude each other (same `choice`) one is taken per run.
const groups = new Map();
for (const n of nodes) if (n.choice) { if (!groups.has(n.choice)) groups.set(n.choice, []); groups.get(n.choice).push(n); }
const runs = [[]];
for (const g of groups.values()) { const next = []; for (const r of runs) for (const n of g) next.push([...r, n]); runs.splice(0, runs.length, ...next); }
const reached = new Set(), last = story.steps.at(-1).id;
for (const chosen of runs) {
  const flags = new Set(), seen = new Set(), round = new Map(); let k = 0;
  const open = (o) => (o.when ?? []).every((w) => (w[0] === '!' ? !flags.has(w.slice(1)) : flags.has(w)));
  for (let changed = true; changed; k++) {
    changed = false; const now = [];
    for (const o of story.objects) if (!seen.has(o) && open(o)) now.push(o);
    for (const n of nodes) if (!seen.has(n) && open(n) && (!n.parent || seen.has(n.parent)) && (!n.choice || chosen.includes(n))) now.push(n);
    for (const o of now) { seen.add(o); reached.add(o); changed = true; }
    for (const o of now) for (const f of o.sets ?? []) if (!flags.has(f)) { flags.add(f); round.set(f, k); }
  }
  const name = chosen.map((n) => n.id).join('+') || 'only run';
  for (const s of story.steps) {
    if (!flags.has(s.id)) { err(`run ${name}: step ${s.id} cannot be completed (dead end)`); continue; }
    for (const b of s.before) if (!(round.get(b) < round.get(s.id))) err(`run ${name}: step ${s.id} can be completed before ${b}`);
  }
  if (!flags.has(last)) err(`run ${name}: the story does not end`);
  if (!story.endings.some((e) => e.when.every((w) => flags.has(w)))) err(`run ${name}: no ending applies`);
  // a line that sets nothing, has no inner lines and is the only way on would be a dead end: every open inner list must lead on
  for (const n of seen) if (n.options?.length && !n.options.some((c) => seen.has(c))) err(`run ${name}: none of the options below ${n.id} can be chosen`);
}
for (const o of [...story.objects, ...nodes]) if (!reached.has(o)) err(`${o.id}: can never be reached`);
for (const e of story.endings) if (!runs.some((r) => r.some((n) => (n.sets ?? []).some((f) => e.when.includes(f))))) err(`ending ${e.id}: no choice leads to it`);

// ---------------------------------------------------------------- other languages
// en.json holds only texts, with the ids of zh.json. The code counts pages, rows and sentences in places, and reads marks
// at the start of a sentence: all of that must be the same in both.
const other = JSON.parse(readFileSync(new URL('../src/game/story/en.json', import.meta.url), 'utf8'));
const table = (d) => {
  const t = new Map(), put = (k, v) => { if (v === undefined) return; if (t.has(k)) err(`text id twice: ${k}`); t.set(k, Array.isArray(v) ? v : [v]); };
  for (const [k, v] of Object.entries(d.ui)) put(`ui.${k}`, v);
  for (const p of d.places) put(`${p.id}.name`, p.name);
  for (const p of d.persons) { put(`${p.id}.name`, p.name); put(`${p.id}.idle`, p.idle); }
  for (const s of d.steps) { put(`${s.id}.title`, s.title); put(`${s.id}.note`, s.note); put(`${s.id}.hint1`, s.hint1?.lines); put(`${s.id}.hint2`, s.hint2?.text); }
  for (const p of d.papers) { put(`${p.id}.title`, p.title); put(`${p.id}.pages`, p.pages.map(() => '-')); p.pages.forEach((g, i) => put(`${p.id}.${i}`, g)); }
  for (const o of d.objects) { put(`${o.id}.name`, o.name); put(`${o.id}.lines`, o.text); put(`${o.id}.after`, o.after); }
  const walk = (n, path) => { if (n.option) put(`${n.id}.option`, n.option); put(`${n.id}.lines`, n.lines); put(`${n.id}.under`, path); n.options?.forEach((c) => walk(c, `${path}/${n.id}`)); };
  d.dialogues.forEach((n) => walk(n, ''));
  return t;
};
const a = table(story), b = table(other);
const mark = (l) => /^(~|@\w+ |)/.exec(l)[1], gaps = (l) => (l.match(/\{\w+\}/g) ?? []).sort().join();
for (const k of b.keys()) if (!a.has(k)) err(`en: ${k} is not in zh.json`);
for (const [k, v] of a) {
  const w = b.get(k);
  if (!w) { if (v.join('')) err(`en: ${k} is missing`); continue; }
  if (k.endsWith('.under')) { if (w[0] !== v[0]) err(`en: ${k.slice(0, -6)} hangs somewhere else`); continue; }
  if (w.length !== v.length) { err(`en: ${k} has ${w.length} sentences, zh has ${v.length}`); continue; }
  v.forEach((l, i) => {
    if (!l !== !w[i]) err(`en: ${k}[${i}] is empty in one language only`);
    if (mark(l) !== mark(w[i])) err(`en: ${k}[${i}] starts with "${mark(w[i])}", zh with "${mark(l)}"`);
    if (gaps(l) !== gaps(w[i])) err(`en: ${k}[${i}] has other gaps`);
    if ((l.trim() === story.ui.seal) !== (w[i].trim() === other.ui.seal)) err(`en: ${k}[${i}]: the seal is not where it is in zh`);
    if (/[\u3001-\u303f\u3400-\u9fff\uff00-\uffef]/.test(w[i])) err(`en: ${k}[${i}] has Chinese characters or punctuation`);
  });
}

// ---------------------------------------------------------------- Markdown
if (process.argv.includes('--md')) {
  const out = [], name = { noon: '正午', sunset: '日落', dusk: '黄昏', night: '夜晚' };
  const cond = (w) => (w?.length ? `（条件：${w.join('，')}）` : '');
  const say = (l, who) => { if (l === '') return '>'; if (l[0] === '~') return `> \`${l.slice(1)}\``; const m = /^@(\w+) (.*)$/.exec(l); return m ? `> ${persons.get(m[1]).name}：“${m[2]}”` : who ? `> ${who}：“${l}”` : `> ${l}`; };
  const paper = (id) => { const p = papers.get(id); out.push(`**纸：${p.title}**（\`${p.id}\`${p.pages.length > 1 ? `，${p.pages.length} 页` : ''}）`, ''); p.pages.forEach((g, i) => { if (p.pages.length > 1) out.push(`> 〔第 ${i + 1} 页〕`); for (const l of g) out.push(l ? `> ${l}` : '>'); out.push(''); }); };
  const tree = (n, depth) => {
    const who = persons.get(n.root.person).name, pad = '　'.repeat(depth);
    out.push(`${pad}${n.option ? `▸ **${n.option}**` : '（自动开始）'}　\`${n.id}\`${cond(n.when)}${n.choice ? '（二选一）' : ''}${n.rotate ? '（每晚一句，轮换）' : ''}${n.sets?.length ? `　→ ${n.sets.join('，')}` : ''}`, '');
    for (const l of n.lines) out.push(say(l, who)); out.push('');
    if (n.stage) out.push(`*（${n.stage}）*`, '');
    if (n.gives) paper(n.gives);
    for (const c of n.options ?? []) tree(c, depth + 1);
  };
  story.steps.forEach((s, i) => {
    out.push(`### 第 ${i + 1} 步　\`${s.id}\`　${s.title}`, '');
    out.push(`- **前置**：${s.before.join('，') || '无'}`, `- **地点、时段**：${places.get(s.place).name}（\`${places.get(s.place).layout}\`）；${s.times.map((t) => name[t]).join('、')}`, `- **出现**：${s.appears}`, `- **玩家做**：${s.does}`, `- **解锁**：${s.unlocks}`, `- **顺序错／来早了**：${s.wrong}`, `- **制作**：${s.needs}`, '');
    for (const o of story.objects.filter((o) => o.step === s.id)) {
      out.push(`**物件：${o.name}**（\`${o.id}\`，${places.get(o.place).name}${o.times ? '，' + o.times.map((t) => name[t]).join('、') : ''}）${cond(o.when)}${o.sets?.length ? `　→ ${o.sets.join('，')}` : ''}`, '');
      for (const l of o.text) out.push(say(l)); if (o.text.length) out.push('');
      if (o.gives) paper(o.gives);
      if (o.after) { for (const l of o.after) out.push(say(l)); out.push(''); }
    }
    for (const d of story.dialogues.filter((d) => d.step === s.id)) {
      const p = persons.get(d.person);
      out.push(`**对话：${p.name}**，${list(d.place).map((x) => places.get(x).name).join('或')}${d.times ? '，' + d.times.map((t) => name[t]).join('、') : ''}`, '');
      tree(d, 0);
    }
    out.push('**我的笔记**（完成这一步时添上）', ''); for (const l of s.note) out.push(`> ${l}`); out.push('');
    if (s.hint1?.lines?.length) out.push(`- **含糊的提示**：${s.vague}`, `- **第一级**（${persons.get(s.hint1.by).name}，${s.hint1.delay / 60} 分钟后）：“${s.hint1.lines.join('')}”`, `- **第二级**（笔记，${s.hint2.delay / 60} 分钟后）：\`${s.hint2.text}\``, '');
    out.push('---', '');
  });
  console.log(out.join('\n'));
} else {
  for (const m of warn) console.log('note: ' + m);
  for (const m of errors) console.log('ERROR ' + m);
  const lines = nodes.reduce((a, n) => a + n.lines.length, 0);
  console.log(`${story.steps.length} steps, ${story.persons.length} persons, ${nodes.length} dialogue nodes with ${lines} lines, ${story.papers.length} papers, ${story.objects.length} objects, ${runs.length} runs: ${errors.length ? errors.length + ' errors' : 'ok'}`);
  process.exit(errors.length ? 1 : 0);
}
