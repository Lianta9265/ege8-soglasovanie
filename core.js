(function(root){'use strict';
const clone=v=>JSON.parse(JSON.stringify(v));
const norm=v=>String(v??'').normalize('NFC').toLowerCase().replace(/ё/g,'е').replace(/[«»"“”.,!?():—–-]/g,' ').replace(/\s+/g,' ').trim();
function signature(c){let h=2166136261;for(const ch of JSON.stringify([c.text,c.normative,c.legacy_rule||c.progress_rule||c.rule,c.status,c.enabled,c.pair_review?.status]))h=Math.imul(h^ch.charCodeAt(0),16777619);return (h>>>0).toString(16)}
function eligible(c){return c.rule!=='reserve'&&c.training_scope!=='reserve'&&c.status==='A'&&c.enabled&&['checked','teacher'].includes(c.pair_review?.status)&&(!c.publication_only||(c.source_confirmed&&c.origin!=='author'&&!c.source_text_edited))}
function inTopic(card, topic) {
  if (topic === 'all') return card.training_scope !== 'topic';
  return card.rule === topic || card.topic_ids?.includes(topic) === true;
}
function random(){if(root.crypto?.getRandomValues){const v=new Uint32Array(1);root.crypto.getRandomValues(v);return v[0]/4294967296}return Math.random()}
function shuffle(a,rng=random){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function makeRound(groups, filter, extra, rng) {
  const queue = groups.flatMap(({cards, correct}) => {
    const standard = cards.filter(card => !card.shared_normative_with);
    const editions = shuffle(standard.map((_, i) => i < correct ? 'norm' : 'error'), rng);
    let nextEdition = 0;
    return cards.map(card => ({
      id:card.id, edition:card.shared_normative_with ? 'error' : editions[nextEdition++],
      signature:signature(card)
    }));
  });
  return {mode:'normal', filter, queue:shuffle(queue,rng), index:0, answers:{}, drafts:{},
    created:new Date().toISOString(), ...extra};
}
function groupCards(cards) {
  const groups = new Map();
  for (const card of cards.filter(eligible)) {
    if (!groups.has(card.rule)) groups.set(card.rule, []);
    groups.get(card.rule).push(card);
  }
  return groups;
}
function round(cards, filter='all', rng=random) {
  const groups = [...groupCards(cards.filter(c => inTopic(c,filter)))];
  const odd = shuffle(groups.filter(([,items]) => items.length % 2).map(([rule]) => rule), rng);
  const extra = new Set(odd.slice(0, Math.floor(odd.length / 2) + (odd.length % 2 && rng() < .5 ? 1 : 0)));
  return makeRound(groups.map(([rule,items]) => ({
    cards:items, correct:Math.floor(items.length / 2) + Number(extra.has(rule))
  })), filter, {}, rng);
}
function canBalance(cards, rules) {
  const groups = groupCards(cards);
  return rules.length === 16 && rules.every(rule => (groups.get(rule.id)?.length ?? 0) >= 5);
}
function balancedRound(cards, rules, previous, rng=random) {
  if (!canBalance(cards, rules)) throw Error('Для быстрого круга нужно по пять пар в каждом правиле.');
  const groups = groupCards(cards);
  const previousIds = new Set(previous?.ids);
  const previousMajority = new Set(previous?.normMajority);
  const ids = rules.map(rule => rule.id);
  const normMajority = previousMajority.size === 8
    ? ids.filter(id => !previousMajority.has(id))
    : shuffle(ids,rng).slice(0,8);
  const selections = ids.map(id => {
    const items = shuffle(groups.get(id),rng);
    const selected = [...items.filter(c => !previousIds.has(c.id)), ...items.filter(c => previousIds.has(c.id))].slice(0,5);
    return {cards:selected, correct:normMajority.includes(id) ? 3 : 2};
  });
  return makeRound(selections,'all',{
    mode:'balanced',
    rotation:{ids:selections.flatMap(group => group.cards.map(card => card.id)), normMajority}
  },rng);
}
function approvedFromReserve(card, local) {
  return card.approved_from_reserve && local.status === 'B' && !local.enabled &&
    local.pair_review?.status === 'reserve' && !local.revision_history?.length &&
    local.text === card.text && local.normative === card.normative &&
    JSON.stringify(local.sources) === JSON.stringify(card.sources);
}
function upgradeBank(saved, base) {
  if (base.classification && saved?.classification === base.classification &&
      saved.revision !== base.revision && Array.isArray(saved.cards)) {
    const release = base.migration_banks.find(entry => entry.revision === saved.revision);
    const localCards = new Map(saved.cards.map(card => [card.id, card]));
    if (!release || release.ids.length !== saved.cards.length ||
        localCards.size !== release.ids.length || !release.ids.every(id => localCards.has(id))) return saved;

    return {...base, cards:base.cards.map(card => {
      const local = localCards.get(card.id);
      if (!local || approvedFromReserve(card,local)) return card;
      return {...local, rule:card.rule, topic_ids:card.topic_ids, related_rules:card.related_rules,
        training_scope:card.training_scope, progress_rule:card.progress_rule,
        ...(card.training_scope ? {editorial_status:card.editorial_status} : {}),
        classification_reason:card.classification_reason, catalog_sources:card.catalog_sources,
        ...(card.source_audit_reclassified ? {origin:card.origin, sources:card.sources,
          editorial_status:card.editorial_status, normative_origin:card.normative_origin,
          use_source_explanation:card.use_source_explanation} : {}),
        enabled:card.enabled && local.enabled};
    })};
  }
  if (base.classification && saved?.revision !== base.revision && Array.isArray(saved?.cards)) {
    // Run the previous publication migration with the previous outline and card scopes.
    const previous = {...base, classification:null, revision:base.prior_published_revision,
      rules:base.legacy_rules, cards:base.cards.filter(card => card.legacy_rule).map(card => ({
        ...card, rule:card.legacy_rule, enabled:card.legacy_enabled, related_rules:card.legacy_related_rules,
        ...(card.source_audit_reclassified ? {origin:'published',sources:card.origin_sources} : {}),
      }))};
    const old = upgradeBank(saved, previous);
    if (old.revision !== previous.revision || validate(old, previous).length) return saved;
    const localCards = new Map(old.cards.map(card => [card.id,card]));
    return {...base, cards:base.cards.map(card => {
      const local = localCards.get(card.id);
      if (!local || approvedFromReserve(card,local)) return card;
      return {...card, ...local, rule:card.rule, topic_ids:card.topic_ids, related_rules:card.related_rules,
        training_scope:card.training_scope, progress_rule:card.progress_rule,
        legacy_rule:card.legacy_rule, legacy_enabled:card.legacy_enabled,
        classification_reason:card.classification_reason, catalog_sources:card.catalog_sources,
        ...(card.source_audit_reclassified ? {origin:card.origin, sources:card.sources,
          normative_origin:card.normative_origin, use_source_explanation:card.use_source_explanation} : {}),
        editorial_status:card.training_scope || card.classification_reason || card.source_audit_reclassified
          ? card.editorial_status : local.editorial_status,
        enabled: card.enabled && local.enabled};
    })};
  }
  if (base.publication_only && Array.isArray(saved?.cards)) {
    const savedIds = new Set(saved.cards.map(card => card.id));
    const accepted = [base, ...base.migration_banks.map(entry => ({cards:entry.ids.map(id => ({id}))}))];
    if (!accepted.some(entry => entry.cards.length === saved.cards.length &&
        savedIds.size === saved.cards.length && entry.cards.every(card => savedIds.has(card.id)))) return saved;
    const compatibilityBase = {...base, publication_only:false, revision:'2026-11-25.teacher',
      prior_revision:'2026-11-25',
      prior_card_ids:base.migration_banks.find(entry => entry.ids.length === 166)?.ids};
    const upgraded = saved.revision === base.revision ||
      saved.revision === base.prior_published_revision || saved.cards.length === 296
      ? saved : upgradeBank(saved, compatibilityBase);
    const byId = new Map(upgraded.cards.map(card => [card.id,card]));
    const cards = base.cards.map(card => {
      const local = byId.get(card.id);
      if (!local) return card;
      const changedText = local.text !== card.text || local.normative !== card.normative;
      const sourceIdentity = sources => JSON.stringify(sources.map(source =>
        ['source_id','author','book','year','filename','variant','task','sentence','letter','key','url']
          .map(key => source[key] ?? null)));
      const changedSources = sourceIdentity(local.sources) !== sourceIdentity(card.sources);
      const baseline = base.publication_baselines[card.id];
      const originalSources = baseline && sourceIdentity(local.sources) === sourceIdentity(baseline.sources);
      const result = {...card, ...local, publication_only:true,
        ...(base.classification ? {rule:card.rule, topic_ids:card.topic_ids,
          legacy_rule:card.legacy_rule, classification_reason:card.classification_reason} : {}),
        source_confirmed:card.source_confirmed, source_status:card.source_status,
        catalog_group:card.catalog_group, editorial_status:card.editorial_status,
        catalog_sources:card.catalog_sources, related_rules:card.related_rules,
        secondary_models:card.secondary_models};
      if (!changedSources || originalSources) result.sources = card.sources;
      if (changedText || (changedSources && !originalSources)) {
        result.source_text_edited = true;
        result.source_status = 'Источник требует проверки · локальная правка';
        result.catalog_group = 'pending';
        result.enabled = false;
      }
      if (card.origin === 'author' || !card.source_confirmed || !card.enabled) result.enabled = false;
      return result;
    });
    return {...base, cards};
  }
  if (base.prior_revision && saved?.revision === base.prior_revision &&
      saved.rules?.length === base.rules.length &&
      saved.rules.every((rule, index) => rule.id === base.rules[index].id) &&
      Array.isArray(saved.cards)) {
    const previous = new Map(saved.cards.map(card => [card.id, card]));
    if (previous.size !== base.prior_card_ids.length ||
        saved.cards.length !== previous.size ||
        base.prior_card_ids.some(id => !previous.has(id))) return saved;
    const cards = base.cards.map(card => {
      const local = previous.get(card.id);
      if (!local) return card;
      if (card.completion_baseline && local.pair_review?.status !== 'teacher') return card;
      return {...local, catalog_sources: card.catalog_sources};
    });
    return {...base, cards};
  }
  if (base.revision && saved?.rules?.length === 16 && saved.revision !== base.revision &&
      Array.isArray(saved.cards) && saved.rules.every((rule, i) => rule.id === base.rules[i]?.id)) {
    const byId = new Map(saved.cards.map(card => [card.id, card]));
    const prior = base.cards.filter(card => !card.added_in_revision);
    if (prior.length !== saved.cards.length || prior.some(card => !byId.has(card.id))) return saved;
    const cards = base.cards.map(card => {
      const local = byId.get(card.id);
      if (!local) return card;
      const previous = card.revision_history?.find(entry => entry.release_baseline)?.release_baseline;
      if (previous && JSON.stringify(previous) === JSON.stringify(local)) return card;
      if (!card.additional_sources?.length) return card.catalog_sources ? {...local,catalog_sources:card.catalog_sources} : local;
      const sources = local.sources.slice();
      for (const source of card.additional_sources) {
        if (!sources.some(item => JSON.stringify(item) === JSON.stringify(source))) sources.push(source);
      }
      return {...local, sources};
    });
    return {...base, cards};
  }
  if (base.rules.length !== 16 || saved?.rules?.length !== 15 || saved?.cards?.length !== 89) return saved;
  if (saved.rules.some((rule,i) => rule.id !== base.rules[i].id)) return saved;
  const old = new Map(saved.cards.map(card => [card.id,card]));
  const legacy = base.cards.filter(card => !card.id.startsWith('author-') && !card.added_in_revision);
  if (legacy.length !== old.size || legacy.some(card => !old.has(card.id))) return saved;
  const cards = base.cards.map(card => {
    const local = old.get(card.id);
    if (!local) return card;
    if (card.previous_review && local.status === 'B' && !local.enabled &&
        local.pair_review?.status === 'reserve' && !local.revision_history?.length &&
        local.text === card.text && local.normative === card.normative &&
        local.rule === card.rule &&
        JSON.stringify(local.origin_sources) === JSON.stringify(card.origin_sources)) return card;
    return card.catalog_sources ? {...local,catalog_sources:card.catalog_sources} : local;
  });
  return {...base, cards};
}
function score(c,entry,choice){if(typeof choice!=='boolean')return {valid:false,correct:false};const expected=entry.edition==='norm';return {valid:true,correct:choice===expected,expected,rule:c.rule}}
function reconcile(session,cards){if(!session)return null;const b=new Map(cards.map(c=>[c.id,c])),old=session.queue||[],current=old[session.index]?.id,seen=new Set();session.queue=old.filter(e=>{const c=b.get(e.id);if(!c||!eligible(c)||seen.has(e.id)||!['norm','error'].includes(e.edition)||(session.mode!=='review'&&!inTopic(c,session.filter)))return false;seen.add(e.id);return true});session.answers??={};session.drafts??={};for(const e of session.queue){const sig=signature(b.get(e.id));if(e.signature!==sig){delete session.answers[e.id];delete session.drafts[e.id];e.signature=sig}}session.index=current?Math.max(0,session.queue.findIndex(e=>e.id===current)):Math.min(Number(session.index)||0,session.queue.length);return session}
function errors(state,cards){return cards.filter(c=>eligible(c)&&state.records[c.id]?.signature===signature(c)&&state.records[c.id].correct===false)}
function review(state,cards,ids){const selected=new Set(ids||errors(state,cards).map(c=>c.id));return {mode:'review',filter:'all',queue:shuffle(cards.filter(c=>eligible(c)&&selected.has(c.id)).map(c=>({id:c.id,edition:state.records[c.id]?.edition||'error',signature:signature(c)}))),index:0,answers:{},drafts:{},created:new Date().toISOString()}}
function duplicateEdition(previous, card, edition) {
  if (!previous) return false;
  if (edition !== 'normative' || previous.edition !== 'normative') return true;
  const other = previous.card;
  return card.rule !== other.rule ||
    (card.shared_normative_with !== other.id && other.shared_normative_with !== card.id);
}
function validate(b,base){const err=[],ids=new Set(),texts=new Map(),rs=new Set(b?.rules?.map(r=>r.id));if(!Array.isArray(b?.cards)||!Array.isArray(b?.rules))return ['Ожидаются rules и cards'];if(base&&JSON.stringify(b.rules)!==JSON.stringify(base.rules))err.push('Состав и номера категорий должны сохраняться');for(const c of b.cards){const bad=m=>err.push((c.id||'?')+': '+m);if(!c.id||ids.has(c.id))bad('повторный или пустой ID');ids.add(c.id);if(c.pair_id!==c.id)bad('pair_id должен совпадать с исходным ID');if(!rs.has(c.rule)&&!(b.classification&&c.rule==='reserve'&&!c.enabled))bad('неизвестное правило');if(!['A','B','V'].includes(c.status))bad('неизвестный статус');if(typeof c.enabled!=='boolean')bad('enabled должен быть логическим');if(c.enabled&&!eligible(c))bad('включение требует статуса А и проверки пары');if(!c.text?.trim()||!c.normative?.trim()||norm(c.text)===norm(c.normative))bad('нужны разные ошибочная и нормативная редакции');for(const edition of ['text','normative']){
  const normalized=norm(c[edition]);
  const previous=texts.get(normalized);
  if(duplicateEdition(previous,c,edition))bad('дубль редакции');
  if(!previous || !c.shared_normative_with)texts.set(normalized,{card:c,edition});
}if(!c.explanation?.trim())bad('нет объяснения');if(!c.sources?.length)bad('нет источника');else for(const s of c.sources){if(c.origin==='guide'){if(!s.variant||!(s.url||(s.book&&s.year&&s.printed_page)))bad('неполные сведения об учебном примере');continue}if(s.origin==='author'){if(!s.author||!s.book||!s.year)bad('неполные сведения об авторском примере');continue}if(s.origin==='exercise'){if(!s.book||!s.year||!s.variant||!s.sentence||!s.key||!s.pdf_page)bad('неполный источник упражнения');continue}if(s.origin==='open'){if(!s.book||!s.url||s.task!==8||!['А','Б','В','Г','Д'].includes(s.letter)||!/^[1-9]{5}$/.test(s.key)||!Number.isInteger(s.sentence)||s.key['АБВГД'.indexOf(s.letter)]!==String(s.sentence))bad('неполная ссылка на открытое задание или неверный ключ');continue}if(!s.author||!s.filename||!s.book||!s.year||!s.variant||s.task!==8||!Number.isInteger(s.sentence)||!/^[1-9]{5}$/.test(s.key)||!['А','Б','В','Г','Д'].includes(s.letter)||s.key['АБВГД'.indexOf(s.letter)]!==String(s.sentence)||(!s.pdf_page&&!s.xml_block))bad('неполный источник или неверное соответствие ключа')}
if(base){const o=base.cards.find(x=>x.id===c.id);if(!o)bad('новый ID не разрешён в этой версии');else{if(c.original_text!==o.original_text)bad('исходный текст нельзя перезаписывать');if(c.shared_normative_with!==o.shared_normative_with)bad('связь между редакциями должна сохраняться');if(JSON.stringify(c.origin_sources)!==JSON.stringify(o.origin_sources))bad('первичное происхождение нельзя перезаписывать');if(o.status!=='A'&&c.enabled&&c.pair_review?.status!=='teacher')bad('резерв требует преподавательского решения')}}}
if(base&&(b.cards.length!==base.cards.length||base.cards.some(c=>!ids.has(c.id))))err.push('Должны сохраняться все исходные пары, включая резерв');return err}
const api={clone,norm,signature,eligible,inTopic,shuffle,round,canBalance,balancedRound,upgradeBank,score,reconcile,errors,review,validate};root.QuickCore=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
