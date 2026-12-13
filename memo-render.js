(function(root) {
  'use strict';
  const escapes = {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => escapes[char]);
  const grammarClasses = {s:'main-part', p:'predicate', e:'wrong', g:'changed-good', a:'memo-attribute'};

  function markup(text) {
    return esc(text).replace(/\[([spega])\](.*?)\[\/\1\]/g,
      (_, role, phrase) => `<span class="${grammarClasses[role]}">${phrase}</span>`);
  }

  function highlight(text, items) {
    const ranges = [];
    for (const [term, cls] of items) {
      if (!term) continue;
      for (let start = text.indexOf(term); start !== -1; start = text.indexOf(term, start + 1)) {
        const end = start + term.length;
        if (/[\p{L}\p{N}]/u.test(text[start - 1] ?? '') && /^[\p{L}\p{N}]/u.test(term)) continue;
        if (/[\p{L}\p{N}]/u.test(text[end] ?? '') && /[\p{L}\p{N}]$/u.test(term)) continue;
        if (ranges.some(range => start < range.end && end > range.start)) continue;
        ranges.push({start, end, cls});
        break;
      }
    }
    ranges.sort((a, b) => a.start - b.start);
    let result = '';
    let position = 0;
    for (const {start, end, cls} of ranges) {
      result += esc(text.slice(position, start)) + `<span class="${cls}">${esc(text.slice(start, end))}</span>`;
      position = end;
    }
    return result + esc(text.slice(position));
  }


  function outline(rules, parent = null, count) {
    const children = rules.filter(rule => rule.parent === parent);
    if (!children.length) return '';
    return '<ol class="rule-tree">' + children.map(rule => `<li>
      <a href="#rule-${rule.id}"><span>${esc(rule.title)}</span><small>${count(rule.id)} пар</small></a>
      ${outline(rules, rule.id, count)}
    </li>`).join('') + '</ol>';
  }

  function render(id, bank = root.QUICK_BANK, open = false) {
    const rule = bank.rules.find(item => item.id === id);
    if (!rule) return '';
    const standalone = document.body.classList.contains('single-memo');
    const path = standalone ? '../index.html' : '';
    const children = bank.rules.filter(item => item.parent === id);
    const hasCards = bank.cards.some(card => root.QuickCore.eligible(card) && root.QuickCore.inTopic(card,id));
    const examples = (root.QUICK_MEMOS[id] || []).map(example => {
      const source = example.source;
      const cite = [source.author, source.year, source.variant,
        source.printed_page ? 'с. ' + source.printed_page : ''].filter(Boolean).join(' · ');
      return `<div class="memo-grid">
        <div class="memo-box bad"><p><strong>Ошибка</strong></p><p>${esc(example.bad)}</p></div>
        <div class="memo-box good"><p><strong>Исправление</strong></p><p>${esc(example.good)}</p></div>
      </div><p>${esc(example.why)}</p><p class="memo-source">${esc(cite)}</p>`;
    }).join('');
    const picture = id === 'h11' ? `<a class="memo-picture" href="${standalone ? '../' : ''}prof.jpg"
      target="_blank" rel="noopener" aria-label="Открыть памятку о профессиях">
      <img src="${standalone ? '../' : ''}prof.jpg" width="1820" height="1580" loading="lazy"
      alt="Памятка о согласовании при названии профессии с женским именем"></a>` : '';
    return `<details class="rule-card" id="rule-${id}" data-rule="${id}" ${open ? 'open' : ''}>
      <summary><span>${esc(rule.title)}</span></summary>
      <div class="rule-body">
        <p><strong>${esc(rule.section)}.</strong> ${esc(rule.text)}</p>
        <p>${esc(rule.note)}</p>
        ${examples}
        ${picture}
        <p class="memo-source"><a href="${esc(rule.reference)}" target="_blank" rel="noopener">РЕШУ ЕГЭ, § 8.3</a></p>
        <a class="standalone-link" href="${path}#teacher-${id}">Все предложения с источниками</a>
        ${hasCards ? `<a class="primary memo-examples" href="${path}#examples-${id}">Примеры</a>` : ''}
        ${children.length ? `<div class="rule-children">${children.map(child => render(child.id,bank)).join('')}</div>` : ''}
      </div>
    </details>`;
  }
  root.QuickMemo = {render, outline, esc, highlight};
})(window);
