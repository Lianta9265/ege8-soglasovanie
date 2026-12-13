(()=>{'use strict';
const $=id=>document.getElementById(id),C=QuickCore,M=QuickMemo,esc=M.esc,BASE=QUICK_BANK,KEY=BASE.public_site?'ege8.agreement.pages.v1':'ege8.agreement.quick11.20261120.v1';
let bank=C.clone(BASE),state={version:1,filter:C.canBalance(BASE.cards,BASE.rules)?'balanced':'all',round:null,records:{},attempts:[]},tab='practice',editing=null;
try{const stored=JSON.parse(localStorage.getItem(KEY)||'null');if(stored?.version===1){if(stored.bank){const candidate=C.upgradeBank(stored.bank,BASE);const errors=C.validate(candidate,BASE);if(errors.length)throw Error(errors[0]);bank=candidate}if(stored.state&&stored.state.version===1&&Array.isArray(stored.state.attempts)&&stored.state.records&&typeof stored.state.records==='object')state=stored.state}}catch(e){$('storage-warning').hidden=false;$('storage-warning').textContent='Не удалось прочитать сохранение: '+e.message+'. Открыт исходный банк.'}
function startRound(filter) {
  if (filter === 'balanced' && !C.canBalance(bank.cards,bank.rules)) filter = 'all';
  state.filter = filter;
  state.round = filter === 'balanced'
    ? C.balancedRound(bank.cards,bank.rules,state.rotation)
    : C.round(bank.cards,filter);
  if (state.round.rotation) state.rotation = state.round.rotation;
}
function restoreRound() {
  state.round = C.reconcile(state.round,bank.cards);
  completeQueue(state.round);
  if (state.round.mode === 'balanced' && state.round.queue.length !== 80) {
    state.round.mode = 'normal';
    state.filter = 'all';
  }
}
function completeQueue(round) {
  if (round.mode !== 'normal' || !bank.classification) return;
  const queued = new Set(round.queue.map(entry => entry.id));
  const missing = C.shuffle(bank.cards.filter(card => !queued.has(card.id) &&
    C.eligible(card) && C.inTopic(card,round.filter)));
  let balance = round.queue.reduce((value, entry) => value + (entry.edition === 'norm' ? 1 : -1), 0);
  for (const card of missing) {
    const edition = balance >= 0 || card.shared_normative_with ? 'error' : 'norm';
    round.queue.push({id:card.id, edition, signature:C.signature(card)});
    balance += edition === 'norm' ? 1 : -1;
  }
}
function migrateOutline() {
  if (!bank.classification || state.classification === bank.classification) return;
  state.classification = bank.classification;
  const oldRounds = {...state.savedRounds};
  const oldFilter = state.filter;
  const oldRound = state.round;
  const translate = filter => {
    const topic = bank.legacy_topics[filter] || filter;
    return bank.rules.some(rule => rule.id === topic) ? topic : 'all';
  };
  function combine(preferred, other) {
    if (!other) return preferred;
    const entries = new Map(preferred.queue.map(entry => [entry.id, entry]));
    const merged = {...preferred, queue:[...preferred.queue],
      answers:{...preferred.answers}, drafts:{...preferred.drafts}};
    for (const {id, edition, signature} of other.queue) {
      const existing = entries.get(id);
      if (existing && (existing.edition !== edition || existing.signature !== signature)) continue;
      if (!existing) merged.queue.push({id, edition, signature});
      if (merged.answers[id] || merged.drafts[id]) continue;
      if (other.answers?.[id]) merged.answers[id] = other.answers[id];
      if (other.drafts?.[id]) merged.drafts[id] = other.drafts[id];
    }
    return merged;
  }
  state.savedRounds = {};
  // Keep the whole earlier record, including rounds whose topic has been retired.
  if (oldRound || Object.keys(oldRounds).length) {
    state.legacyRounds = C.clone({current:oldRound, saved:oldRounds});
  }
  for (const [filter, round] of Object.entries(oldRounds)) {
    if (bank.legacy_topics[filter] === 'reserve') continue;
    const topic = translate(filter);
    const translated = {...round, filter:topic, mode:'normal'};
    const earlier = state.savedRounds[topic];
    state.savedRounds[topic] = earlier ? combine(earlier, translated) : translated;
  }
  if (oldRound?.mode === 'review') {
    state.filter = 'all';
  } else if (oldRound) {
    const current = bank.cards.find(card => card.id === oldRound.queue[oldRound.index]?.id);
    const mapped = translate(oldFilter);
    state.filter = oldFilter === 'all' || oldFilter === 'balanced' || !current || !C.eligible(current) ||
      C.inTopic(current,mapped) ? mapped : current.rule;
    state.round = combine({...oldRound, filter:state.filter, mode:'normal'},
      state.savedRounds[state.filter]);
    delete state.savedRounds[state.filter];
  } else {
    state.filter = translate(oldFilter);
  }
  state.generalFilter = 'all';
}
function isGeneral(filter) {
  return filter === 'balanced' || filter === 'all';
}
function rememberRound() {
  if (state.round.mode !== 'review') state.savedRounds[state.filter] = state.round;
}
function resumeRound(filter) {
  if (filter === 'balanced' && !C.canBalance(bank.cards,bank.rules)) filter = 'all';
  rememberRound();
  const saved = state.savedRounds[filter];
  delete state.savedRounds[filter];
  if (saved) {
    state.filter = filter;
    state.round = saved;
  } else {
    startRound(filter);
  }
  if (isGeneral(filter)) state.generalFilter = filter;
}
function restoreSessions() {
  state.savedRounds ??= {};
  migrateOutline();
  if (state.round?.mode !== 'review' && isGeneral(state.filter)) state.generalFilter = state.filter;
  for (const [filter, round] of Object.entries(state.savedRounds)) {
    const saved = C.reconcile(round,bank.cards);
    if (saved) completeQueue(saved);
    if (!saved || (filter === 'balanced' && saved.queue.length !== 80)) delete state.savedRounds[filter];
  }
  if (state.round) restoreRound();
  else startRound(state.filter);
}
restoreSessions();
function save(){try{localStorage.setItem(KEY,JSON.stringify({version:1,bank,state}));$('storage-status').textContent='Сохранено'}catch(e){$('storage-warning').hidden=false;$('storage-warning').textContent='Браузер не сохраняет данные. Используйте экспорт банка и прогресса.'}}
function toast(t){$('toast').textContent=t}
function options(selected,all=false,counts=false){return (all?'<option value="all">'+(counts?'Полный банк · '+bank.cards.filter(c=>C.eligible(c)&&C.inTopic(c,'all')).length:'Все правила')+'</option>':'<option value="">Выберите правило</option>')+bank.rules.map(r=>`<option value="${r.id}" ${selected===r.id?'selected':''}>${r.parent ? " ↳ " : ""}${esc(r.title)}${counts?' · '+bank.cards.filter(c=>C.eligible(c)&&C.inTopic(c,r.id)).length:''}</option>`).join('')}
function current(){const e=state.round.queue[state.round.index];return e?{entry:e,card:bank.cards.find(c=>c.id===e.id)}:null}
function ruleErrors() {
  return C.errors(state,bank.cards).filter(card=>C.inTopic(card,state.filter));
}
function updateErrors() {
  const n = C.errors(state,bank.cards).length;
  $('error-count').textContent = n || '';
  $('repeat').disabled = isGeneral(state.filter) ? !n : !ruleErrors().length;
  $('journal-repeat').disabled = !n;
}
function switchTab(next){tab=next;document.querySelectorAll('.view').forEach(v=>v.hidden=v.id!==next);document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('selected',b.dataset.tab===next);b.setAttribute('aria-current',b.dataset.tab===next?'page':'false')});if(next==='teacher')renderTeacher();if(next==='rules')renderRules();if(next==='journal')renderJournal();if(next==='editor')renderEditorList();if(next==='practice')render();window.scrollTo(0,0)}
function render(){const r=state.round,x=current(),done=Object.keys(r.answers).filter(id=>r.queue.some(e=>e.id===id)).length;$('filter').innerHTML=(C.canBalance(bank.cards,bank.rules)?'<option value="balanced">Быстрый круг · 80 карточек</option>':'')+options(state.filter,true,true);$('filter').value=state.filter;$('return-general').hidden=isGeneral(state.filter)&&r.mode!=='review';$('position').textContent=(r.mode==='review'?'Повтор ошибок · ':'Карточка ')+(x?r.index+1:r.queue.length)+' из '+r.queue.length;$('answered-count').textContent='Отвечено: '+done+' / '+r.queue.length;$('progress').max=Math.max(1,r.queue.length);$('progress').value=done;$('exercise').hidden=!x;$('complete').hidden=!!x;$('complete-text').textContent=r.queue.length?`Проверено ${done} из ${r.queue.length}. Результаты сохранены.`:'В этом разделе пока нет активных пар. Выберите другой раздел.';$('finish-continue').hidden=done===r.queue.length;$('back').disabled=r.index===0;$('forward').disabled=r.index>=r.queue.length;
$('feedback').hidden=true;$('inline-rule').hidden=true;$('inline-rule').innerHTML='';$('analysis').hidden=true;$('analysis-toggle').setAttribute('aria-expanded','false');$('open-rule').setAttribute('aria-expanded','false');
$('return-catalog').hidden=!location.hash.startsWith('#card-')||!x; if(x) $('return-catalog').href='#teacher-'+x.card.rule;
if(x){const {entry:e,card:c}=x,d=r.drafts[c.id]||{};$('card-id').textContent=c.id;$('sentence').textContent=e.edition==='norm'?c.normative:c.text;document.querySelectorAll('[data-answer]').forEach(b=>{const chosen=typeof d.choice==='boolean'&&(b.dataset.answer==='true')===d.choice;b.classList.toggle('chosen',chosen);b.setAttribute('aria-pressed',String(chosen))});$('check').disabled=typeof d.choice!=='boolean';const rec=r.answers[c.id];if(rec&&rec.signature===C.signature(c)&&rec.choice===d.choice)showFeedback(c,e,rec)}updateErrors();save()}
function showFeedback(c,e,rec){$('feedback').hidden=false;$('result').textContent=rec.correct?'Ответ верный':'Ответ неверный';$('result').classList.toggle('bad',!rec.correct);const rule=bank.rules.find(r=>r.id===c.rule);$('feedback-rule').textContent=(e.edition==='norm'?'Правильный ответ: «Верно». Предложение нормативно. ':'Правильный ответ: «Неверно». ' + (c.feedback_issue || 'В предложении нарушено согласование.') + ' ')+`${rule.section}. ${rule.title}`;$('short-explanation').textContent=shortExplanation(c,e);$('corrected-box').hidden=e.edition==='norm';$('corrected').textContent=c.normative;$('open-rule').textContent='Правило · '+rule.section;$('source').textContent=(e.edition==='norm'?c.normative_origin:c.origin==='author'?'Авторское предложение проекта.':c.origin==='open'?'Открытый экзаменационный материал. Ключ относится к исходной редакции.':c.origin==='guide'?'Опубликованный учебный пример с исправлением.':'Ошибочный оригинал из издательского задания. Ключ относится к исходной редакции.')+'\n\n'+[...c.sources,...(window.REVIEW_CORPUS.sources[c.id] || [])].map(source => {
  const title = source.source_id === 'RESHU' ? 'РЕШУ ЕГЭ, № ' + source.task_id
    : [source.author, source.book, source.year].filter(Boolean).join(', ');
  const location = [source.variant, source.sentence && 'предложение ' + source.sentence,
    source.letter && source.letter + ' → ' + source.sentence,
    source.key && 'ключ ' + source.key,
    source.printed_page && 'с. ' + source.printed_page].filter(Boolean).join(' · ');
  return [title, location, source.url].filter(Boolean).join(' · ');
}).join('\n')}
function shortExplanation(c,e) {
  if (c.use_source_explanation) return c.explanation;
  const rule = bank.rules.find(rule => rule.id === c.rule);
  if(e.edition === 'norm') return 'Предложение нормативно. ' + rule.text;
  return rule.text + ' ' + (c.corrections || []).map(change =>
    '«' + change.original + '» → «' + change.answer + '»').join('; ');
}
document.querySelectorAll('[data-answer]').forEach(b=>b.onclick=()=>{const x=current();if(!x)return;const d=state.round.drafts[x.card.id]||{};d.choice=b.dataset.answer==='true';if(d.choice)d.rule='';state.round.drafts[x.card.id]=d;render()});
$('check').onclick=()=>{const x=current();if(!x)return;const d=state.round.drafts[x.card.id]||{},result=C.score(x.card,x.entry,d.choice);if(!result.valid)return;const rec={id:x.card.id,edition:x.entry.edition,signature:C.signature(x.card),choice:d.choice,rule:x.card.rule,correct:result.correct,date:new Date().toISOString()};state.round.answers[x.card.id]=rec;state.records[x.card.id]=rec;state.attempts.push(rec);save();render()};
function nextUnseen(){const r=state.round,n=r.queue.length;for(let i=0;i<n;i++){const k=(Math.min(r.index,n-1)+i+(r.answers[r.queue[Math.min(r.index,n-1)]?.id]?1:0))%n;if(!r.answers[r.queue[k].id]){r.index=k;render();return}}r.index=n;render()}
$('continue').onclick=nextUnseen;$('next').onclick=nextUnseen;$('finish-continue').onclick=nextUnseen;
$('back').onclick=()=>{state.round.index=Math.max(0,state.round.index-1);render()};$('forward').onclick=()=>{state.round.index=Math.min(state.round.queue.length,state.round.index+1);render()};
$('shuffle').onclick=()=>{state.round.queue=C.shuffle(state.round.queue);state.round.index=0;render()};
$('new-round').onclick=()=>{delete state.savedRounds[state.filter];startRound(state.filter);toast('Начато новое прохождение.');render()};
$('filter').onchange=()=>{resumeRound($('filter').value);render()};
$('return-general').onclick=()=>{
  resumeRound(state.generalFilter || (C.canBalance(bank.cards,bank.rules) ? 'balanced' : 'all'));
  render();
};
function repeat(ids, filter = state.filter){
  rememberRound();
  state.filter=filter;
  state.round=C.review(state,bank.cards,ids);
  switchTab('practice');
}
$('repeat').onclick=()=>repeat(isGeneral(state.filter) ? undefined : ruleErrors().map(card=>card.id));
$('journal-repeat').onclick=()=>repeat(undefined,'all');
$('jump-form').onsubmit=e=>{e.preventDefault();const id=$('jump').value.trim(),i=state.round.queue.findIndex(c=>c.id===id);if(i<0){toast('Этот ID не входит в текущую подборку. Выберите «Полный банк» или найдите пару в редакторе.');return}state.round.index=i;render()};
$('copy-id').onclick=async()=>{try{await navigator.clipboard.writeText(current().card.id);toast('ID скопирован.')}catch(e){toast('ID: '+current().card.id)}};
function analysisText(c,normative){
  const sentence=normative?c.normative:c.text;
  let corrected=c.text;
  for(const change of c.corrections || []) corrected=corrected.replace(change.original,change.answer);
  if(corrected!==c.normative)return esc(sentence);
  const forms=(c.corrections||[]).map(change=>[normative?change.answer:change.original,normative?'changed-good':'wrong']);
  return M.highlight(sentence,[...forms,[c.subject,'main-part']]);
}
$('analysis-toggle').onclick=()=>{const x=current();if(!x||$('feedback').hidden)return;const c=x.card;$('analysis').hidden=!$('analysis').hidden;$('analysis-toggle').setAttribute('aria-expanded',String(!$('analysis').hidden));$('analysis').innerHTML=`<h3>Грамматическая основа</h3><p class="grammar-line"><strong>Подлежащее:</strong> <span class="main-part">${esc(c.subject)}</span></p><p class="grammar-line"><strong>Сказуемое:</strong> <span class="predicate">${esc(x.entry.edition==='norm'&&c.normative===c.corrected ? c.normative_predicate || c.predicate : c.predicate)}</span></p><h3>Объяснение</h3><p>${esc(shortExplanation(c,x.entry))}</p><h3>Сопоставление редакций</h3><p><span class="label">Исходник</span><br>${analysisText(c,false)}</p><p><span class="label">Нормативная редакция</span><br>${analysisText(c,true)}</p>`};
$('open-rule').onclick=()=>{const x=current();if(!x||$('feedback').hidden)return;$('inline-rule').hidden=!$('inline-rule').hidden;$('open-rule').setAttribute('aria-expanded',String(!$('inline-rule').hidden));$('inline-rule').innerHTML=$('inline-rule').hidden?'':M.render(x.card.rule,bank,true).replace('id="rule-','id="inline-rule-')};
function renderRules() {
  const count = id => bank.cards.filter(card => C.eligible(card) && C.inTopic(card,id)).length;
  $('rule-index').innerHTML = M.outline(bank.rules,null,count);
  $('memo-list').innerHTML = bank.rules.filter(rule => !rule.parent).map(rule=>M.render(rule.id,bank)).join('');
}
function catalogTopic(card, rule) {
  return rule === 'all' || C.inTopic(card,rule) || (rule === 'h1' && card.training_scope === 'topic');
}
function renderTeacher(rule = $('teacher-rule').value || 'h1') {
  const catalog = window.REVIEW_CORPUS;
  $('teacher-rule').innerHTML = options(rule) + '<option value="reserve">Вне пунктов § 8.3</option>';
  $('teacher-rule').value = rule;
  const scope = $('teacher-group').value;
  const rows = [...bank.cards, ...catalog.extra]
    .filter(card => catalogTopic(card,rule) && (scope === 'all' || card.catalog_group === scope))
    .sort((a,b) => ['confirmed','pending','author'].indexOf(a.catalog_group) -
      ['confirmed','pending','author'].indexOf(b.catalog_group));
  $('teacher-count').textContent = rows.length + ' записей, из них в тренировке ' + rows.filter(card => C.eligible(card) && C.inTopic(card,rule)).length;
  $('teacher-list').innerHTML = rows.map(card => {
    const active = C.eligible(card) && C.inTopic(card,rule);
    const origin = card.id.startsWith('author-') ? 'Авторское предложение'
      : card.origin === 'open' ? 'Оригинал открытого экзаменационного задания'
      : card.origin === 'guide' ? 'Учебный пример' : 'Издательский материал';
    const sources = [...card.sources, ...(catalog.sources[card.id] || [])];
    const provenance = sources.map(source => {
      const fields = [source.confirmation,source.material_kind,source.author,source.book,source.full_title || source.bibliography,source.task_id && 'ID задания ' + source.task_id,source.year,source.variant && 'вариант / раздел ' + source.variant,source.task && 'задание ' + source.task,source.sentence && 'предложение ' + source.sentence,source.letter && 'буква ' + source.letter,source.key && 'ключ ' + source.key,source.printed_page && 'с. ' + source.printed_page,source.pdf_page && 'PDF ' + source.pdf_page,source.xml_block && 'блок XML ' + source.xml_block,source.key_printed_page && 'ключ на с. ' + source.key_printed_page,source.key_pdf_page && 'ключ в PDF на с. ' + source.key_pdf_page,source.key_xml_block && 'ключ в блоке XML ' + source.key_xml_block,source.note,source.original_text && 'Текст источника: '+source.original_text];
      const link = /^https?:\/\//.test(source.url || '') ? ' · <a target="_blank" rel="noopener" href="'+esc(source.url)+'">Первоисточник</a>' : '';
      return '<li>'+fields.filter(Boolean).map(esc).join(' · ')+link+'</li>';
    }).join('');
    const status = card.training_scope ? card.editorial_status : active ? 'В тренировке' : card.editorial_status || 'Архив · решение преподавателя';
    return `<article class="teacher-entry journal-item" id="entry-${esc(card.id)}"><strong>${origin}</strong> · ${esc(status)} · ${esc(card.id)}
      <p>${esc(card.source_status || 'Источник требует проверки')}</p>
      <p>${esc(catalog.labels[card.id] || card.model || '')}
      ${card.secondary_models?.length ? ' · ' + card.secondary_models.map(item=>esc(item.model + ' — ' + item.role)).join(' · ') : ''}
      ${card.related_rules?.length ? ' · Также правило ' + card.related_rules.map(id=>esc(id.slice(1))).join(', ') : ''}</p>
      <p><b>Исходная редакция</b><br>${esc(card.text || 'Текст по ссылке на источник')}</p>
      <p><b>Нормативная редакция</b><br>${esc(card.normative || 'Требуется сверка')}</p>
      <p>${esc(card.explanation || card.note || '')}</p>
      <p>${esc(card.classification_reason || "")}</p><ul>${provenance}</ul>
      ${rule === 'reserve' ? '' : '<a href="#rule-'+esc(rule)+'">К правилу</a>'}
      ${active?'<a href="#card-'+esc(card.id)+'">Открыть тренировочную карточку</a>':''}</article>`;
  }).join('');
}
$('teacher-rule').onchange = () => {location.hash = 'teacher-' + $('teacher-rule').value};
$('teacher-group').onchange = () => renderTeacher($('teacher-rule').value);
function resolveTopic(id) { return bank.legacy_topics[id] || id; }
function route(){
  const teacher = resolveTopic(location.hash.match(/^#teacher-(reserve|[hr]\d+)$/)?.[1]);
  if(teacher === 'reserve' || bank.rules.some(rule=>rule.id===teacher)){
    switchTab('teacher'); renderTeacher(teacher); return;
  }
  const selected = location.hash.match(/^#card-([a-z0-9-]+)$/)?.[1];
  const card = selected && bank.cards.find(c=>c.id===selected && C.eligible(c));
  if (selected && !card && bank.cards.some(c => c.id === selected && c.training_scope === 'reserve')) {
    switchTab('teacher');
    renderTeacher('h1');
    $('entry-'+selected)?.scrollIntoView({block:'start'});
    return;
  }
  if(card){
    if(state.filter!==card.rule || state.round.mode==='review') resumeRound(card.rule);
    let index=state.round.queue.findIndex(e=>e.id===card.id);
    if(index<0){startRound(card.rule);index=state.round.queue.findIndex(e=>e.id===card.id)}
    state.round.index=index;
    switchTab('practice');
    return;
  }
  const examples=resolveTopic(location.hash.match(/^#examples-([hr]\d+)$/)?.[1]);
  if (examples && bank.rules.some(rule=>rule.id===examples) &&
      bank.cards.some(card=>C.inTopic(card,examples) && C.eligible(card))) {
    history.replaceState(null,'',location.pathname+location.search);
    resumeRound(examples);
    const round = state.round;
    completeQueue(round);
    const unanswered = round.queue.findIndex(entry => !round.answers[entry.id]);
    if (unanswered < 0) startRound(examples);
    else if (!round.queue[round.index] || round.answers[round.queue[round.index].id]) {
      round.index = unanswered;
    }
    if (!Object.keys(state.round.answers).length) {
      const error = state.round.queue.findIndex(entry => entry.edition === 'error');
      if (error >= 0) state.round.index = error;
    }
    switchTab('practice');
    $('filter').focus({preventScroll:true});
    return;
  }
  const editId=location.hash.match(/^#edit-([a-z0-9-]+)$/)?.[1];
  if(editId && bank.cards.some(card => card.id === editId)){
    switchTab('editor');
    $('editor-scope').value='all';
    $('editor-filter').value=editId;
    edit(editId);
    return;
  }
  const id=resolveTopic(location.hash.match(/^#rule-([hr]\d+)$/)?.[1]);
  if (id === 'reserve') {switchTab('teacher');renderTeacher('reserve');return}
  if (id && QUICK_MEMOS[id]) {
    switchTab('rules');
    const memo = $('rule-'+id);
    for (let current = memo; current; current = current.parentElement?.closest('details.rule-card')) {
      current.open = true;
    }
    memo.scrollIntoView({block:'start'});
  }
}
window.addEventListener('hashchange',route);$('return-practice').onclick=()=>{history.replaceState(null,'',location.pathname+location.search);switchTab('practice')};document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{history.replaceState(null,'',location.pathname+location.search);switchTab(b.dataset.tab)});
function renderJournal(){const failed=state.attempts.filter(x=>!x.correct),map=new Map();for(const a of failed)map.set(a.id,a);$('journal-list').innerHTML=[...map.values()].reverse().map(a=>{const c=bank.cards.find(c=>c.id===a.id);if(!c)return '';const historical=(c.revision_history || []).find(h=>h.signature===a.signature || (h.release_baseline && C.signature(h.release_baseline)===a.signature)) || c;const resolved=state.records[c.id]?.correct===true&&state.records[c.id]?.signature===C.signature(c),outdated=a.signature!==C.signature(c);return `<article class="journal-item ${resolved?'resolved':''}"><span class="chip">${!C.eligible(c)?'Прошлая попытка':outdated?'Редакция изменена':resolved?'Исправлено':'К повторению'}</span><p class="sentence">${esc(a.edition==='norm'?historical.normative:historical.text)}</p><p>Последняя ошибочная попытка: ${esc(new Date(a.date).toLocaleString('ru-RU'))}. Показана ${a.edition==='norm'?'нормативная':'ошибочная'} редакция.</p><button data-review="${c.id}" ${C.eligible(c)?'':'disabled'}>Повторить эту пару</button></article>`}).join('')||'<div class="empty">В журнале пока нет ошибок.</div>';$('journal-list').querySelectorAll('[data-review]').forEach(b=>b.onclick=()=>repeat([b.dataset.review],'all'));updateErrors()}
function renderEditorList(){const q=C.norm($('editor-filter').value),scope=$('editor-scope').value,rule=$('editor-rule').value||'all',cards=bank.cards.filter(c=>(scope==='all'||scope==='active'&&C.eligible(c)||scope==='reserve'&&!C.eligible(c)||scope===c.status)&&catalogTopic(c,rule)&&(!q||C.norm(c.id+' '+c.text+' '+c.normative+' '+JSON.stringify(c.sources)).includes(q)));$('bank-count').textContent=bank.cards.filter(C.eligible).length+' пар в тренировке · '+bank.cards.filter(c=>!C.eligible(c)).length+' в резерве';$('editor-list').innerHTML=cards.map(c=>`<button data-edit="${c.id}" class="${editing===c.id?'selected':''}"><strong>${esc(c.id)}</strong>${esc(c.text)}<small>№ ${c.rule.slice(1)} · ${c.status} · ${C.eligible(c)?'в тренировке':'вне тренировки'}</small></button>`).join('')||'<p>Ничего не найдено.</p>';$('editor-list').querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>edit(b.dataset.edit))}
function edit(id){const c=bank.cards.find(c=>c.id===id);editing=id;$('edit-fields').hidden=!c;if(!c)return;$('editor-title').textContent='Пара '+id;$('edit-id').value=id;$('edit-text').value=c.text;$('edit-normative').value=c.normative;$('edit-rule').innerHTML=options(c.rule)+'<option value="reserve">Вне пунктов § 8.3</option>';$('edit-rule').disabled=!!bank.classification;$('edit-rule').value=c.rule;$('edit-status').value=c.status;$('edit-explanation').value=c.explanation;$('edit-sources').value=JSON.stringify(c.sources,null,2);$('edit-origin').textContent=JSON.stringify({id:c.id,original_text:c.original_text,sources:c.origin_sources,pair_review:c.pair_review,revision_history:c.revision_history||[]},null,2);$('edit-reviewed').checked=c.pair_review.status==='teacher';$('edit-enabled').checked=c.enabled;renderEditorList()}
for(const id of ['editor-filter','editor-scope','editor-rule'])$(id).addEventListener(id==='editor-filter'?'input':'change',renderEditorList);
$('card-form').onsubmit=e=>{e.preventDefault();if(!editing)return;try{const old=bank.cards.find(c=>c.id===editing),c=C.clone(old);Object.assign(c,{text:$('edit-text').value.trim(),normative:$('edit-normative').value.trim(),rule:bank.classification?old.rule:$('edit-rule').value,status:$('edit-status').value,explanation:$('edit-explanation').value.trim(),sources:JSON.parse($('edit-sources').value),enabled:$('edit-enabled').checked});const changed=['text','normative','rule','status','explanation','sources'].some(k=>JSON.stringify(c[k])!==JSON.stringify(old[k]));if($('edit-reviewed').checked)c.pair_review={status:'teacher',date:new Date().toISOString(),note:'Обе редакции и ключ проверены преподавателем в локальном редакторе.'};else if(changed)c.pair_review={status:'pending',date:new Date().toISOString(),note:'Изменённая пара требует проверки преподавателем.'};if(c.enabled&&!C.eligible(c))throw Error('Для включения изменённой пары выберите статус А и подтвердите проверку обеих редакций.');if(changed)c.revision_history=[...(old.revision_history||[]),{date:new Date().toISOString(),text:old.text,normative:old.normative,rule:old.rule,sources:old.sources,signature:C.signature(old)}];const next=C.clone(bank);next.cards=next.cards.map(x=>x.id===c.id?c:x);const errors=C.validate(next,BASE);if(errors.length)throw Error(errors.slice(0,4).join('\n'));bank=next;restoreSessions();save();edit(c.id);updateErrors();toast('Пара сохранена.')}catch(err){toast('Не сохранено: '+err.message)}};
function download(name,data){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
$('export-bank').onclick=()=>download('ege8-agreement-quick11-bank.json',{format:'ege8-agreement-quick11-bank',version:1,bank});$('export-progress').onclick=()=>download('ege8-agreement-quick11-progress.json',{format:'ege8-agreement-quick11-progress',version:1,state});
$('import-bank').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>5e6)throw Error('Файл больше 5 МБ');const d=JSON.parse(await f.text());if(d.format!=='ege8-agreement-quick11-bank'||d.version!==1)throw Error('Нужен экспорт банка быстрой версии');const candidate=C.upgradeBank(d.bank,BASE);const errs=C.validate(candidate,BASE);if(errs.length)throw Error(errs.slice(0,4).join('\n'));bank=candidate;restoreSessions();save();renderEditorList();if(editing)edit(editing);updateErrors();toast('Банк импортирован. Прогресс к изменённым парам требует новой проверки.')}catch(err){toast('Импорт не выполнен: '+err.message)}e.target.value=''};
$('import-progress').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>5e6)throw Error('Файл больше 5 МБ');const d=JSON.parse(await f.text());if(d.format!=='ege8-agreement-quick11-progress'||d.version!==1||d.state?.version!==1||!Array.isArray(d.state.attempts)||!d.state.records||typeof d.state.records!=='object'||!Array.isArray(d.state.round?.queue))throw Error('Неверный формат прогресса');state=d.state;restoreSessions();save();updateErrors();toast('Прогресс импортирован.')}catch(err){toast('Импорт не выполнен: '+err.message)}e.target.value=''};
$('reset-progress').onclick=()=>{if(!confirm('Сбросить ответы и журнал ошибок? Изменения преподавателя сохранятся.'))return;state={version:1,savedRounds:{},records:{},attempts:[]};startRound(C.canBalance(bank.cards,bank.rules)?'balanced':'all');save();updateErrors();toast('Прогресс сброшен. Банк сохранён.')};
if(BASE.public_site)document.querySelector('[data-tab="editor"]').hidden=true;
$('start-training').onclick=()=>{switchTab('practice');$('filter').focus({preventScroll:true})};
$('editor-rule').innerHTML=options('all',true)+'<option value="reserve">Вне пунктов § 8.3</option>';
render();
if (location.hash) {
  switchTab('practice');
  route();
} else {
  switchTab('start-screen');
}
window.QuickApp={get bank(){return bank},get state(){return state},key:KEY,current,render,save};
})();
