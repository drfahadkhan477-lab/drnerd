/* Offline review ledger. Only explicit confirmations or matching CSVs can add rows. */
'use strict';
function check(condition) {
  if (!condition) throw new Error('Invalid or conflicting citation');
}
function quote(value) {
  return /[",]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
}
function parseRow(line) {
  const cells = [], token = /(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/y;
  for (;;) {
    const match = token.exec(line);
    check(match);
    cells.push(match[1] == null ? match[2] : match[1].replace(/""/g, '"'));
    if (!match[3]) return cells;
  }
}
function valid(fields) {
  check(fields.length === 7);
  fields.forEach((v,i) => {
    check(typeof v === 'string' && v === v.trim() && (v || i >= 5));
    check(!/^[=+@-]|[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(v));
  });
  check(/^[1-9][0-9]{0,8}(\.e[1-9][0-9]{0,2})?$/.test(fields[3]));
  check(['text','table','figure'].includes(fields[4]));
  check((!fields[5] || fields[4] === 'table') && (!fields[6] || fields[4] === 'figure'));
}
function ledger(spec) {
  const rows = new Map(), groups = new Map(spec.groups.map(g => [g[0],g]));
  function confirm(position, ids, fields, checked) {
    check(checked === true && ids.length && new Set(ids).size === ids.length);
    valid(fields);
    for (const id of ids) check(groups.has(id) && groups.get(id)[2] === position && !rows.has(id));
    ids.forEach(id => rows.set(id, fields.slice()));
  }
  function csv() {
    check(rows.size);
    const lines = [spec.columns.join(',')];
    for (const [a,b] of spec.groups) {
      if (rows.has(a)) lines.push([spec.digest,a,b].concat(rows.get(a).map(quote)).join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }
  function merge(text) {
    const lines = text.replace(/^\uFEFF/,'').replace(/\r?\n$/,'').split(/\r?\n/);
    check(lines.shift() === spec.columns.join(',') && lines.length);
    const staged = new Map();
    for (const line of lines) {
      const [digest,first,last,...fields] = parseRow(line);
      const id = Number(first), group = groups.get(id);
      check(digest === spec.digest && group && first === String(group[0]) && last === String(group[1]));
      valid(fields);
      check(!staged.has(id) && (!rows.has(id) || rows.get(id).every((v,i) => v === fields[i])));
      staged.set(id,fields);
    }
    staged.forEach((fields,id) => rows.set(id,fields));
  }
  return {rows, confirm, csv, merge, remove: id => rows.delete(id)};
}
if (typeof module !== 'undefined') module.exports = {ledger};

function worksheet() {
  const el = id => document.getElementById(id);
  const spec = JSON.parse(el('data').textContent), book = ledger(spec);
  const pages = new Map(), selected = new Set(), key = 'apex.review.' + spec.digest;
  for (const group of spec.groups) {
    if (!pages.has(group[2])) pages.set(group[2], []);
    pages.get(group[2]).push(group);
  }
  const positions = Array.from(pages.keys()).sort((a,b) => a-b);
  const fmt = n => n.toLocaleString('en-US');
  const sum = groups => groups.reduce((n,g) => n + g[4], 0);
  const open = pos => pages.get(pos).filter(g => !book.rows.has(g[0]));
  function priority() {
    // Prefer the page that covers the most remaining ranges, then fewer groups.
    let best, weight = 0, count;
    for (const pos of positions) {
      const pending = open(pos), n = sum(pending);
      if (n > weight || (n && n === weight && pending.length < count)) {
        best = pos;
        weight = n;
        count = pending.length;
      }
    }
    return best;
  }
  function status(text, warning) {
    el('status').textContent = text;
    el('status').className = warning ? 'warn' : '';
  }
  let previous = null, storage = true;
  function memoryOnly() {
    storage = false;
    el('storage').textContent = 'Browser storage unavailable or changed. Export now to keep your work.';
  }
  try {
    previous = localStorage.getItem(key);
    if (previous != null) book.merge(previous);
    el('storage').textContent = 'Confirmed groups are saved in this browser only.';
  } catch (_) { memoryOnly(); }
  function persist() {
    if (!storage) return;
    try {
      if (localStorage.getItem(key) !== previous) return memoryOnly();
      const next = book.rows.size ? book.csv() : null;
      if (next === null) localStorage.removeItem(key);
      else localStorage.setItem(key, next);
      previous = next;
    } catch (_) { memoryOnly(); }
  }
  let position = priority() || positions[0];
  function update() {
    el('selected').textContent = selected.size + ' selected';
    el('all').textContent = selected.size ? 'Clear selection' : 'Select all';
    el('save').disabled = !selected.size || !el('checked').checked;
  }
  function draw(pos) {
    position = pos;
    selected.clear();
    const groups = pages.get(pos), index = positions.indexOf(pos), remaining = open(pos);
    const labels = new Set(groups.map(g => g[3]));
    el('position').value = pos;
    el('hint').textContent = labels.size === 1 && groups[0][3] ? 'Unverified label ' + groups[0][3] : 'No reliable label';
    el('order').textContent = fmt(index+1) + ' of ' + fmt(positions.length) + ' positions';
    el('back').disabled = !index;
    el('next').disabled = index === positions.length-1;
    el('all').disabled = !remaining.length;
    el('pending').disabled = book.rows.size === spec.groups.length;
    el('summary').textContent = remaining.length + ' unverified · ' + sum(remaining) + ' ranges';
    el('total').textContent = fmt(book.rows.size) + ' of ' + fmt(spec.groups.length) + ' groups confirmed';
    el('progress').style.width = (book.rows.size / spec.groups.length * 100) + '%';
    el('export').disabled = !book.rows.size;
    const container = el('groups');
    container.textContent = '';
    for (const [a,b,,,n] of groups) {
      const fields = book.rows.get(a), title = a === b ? fmt(a) : fmt(a) + '–' + fmt(b);
      const row = document.createElement(fields ? 'div' : 'label');
      row.className = 'choice';
      const text = document.createElement('strong');
      text.textContent = title;
      const info = document.createElement('span');
      if (fields) {
        const meta = document.createElement('div');
        info.className = 'meta';
        info.textContent = [fields[0],'Ch. '+fields[1],fields[2],'p. '+fields[3],fields[4],fields[5] || fields[6]].filter(Boolean).join(' · ');
        meta.append(text,document.createElement('br'),info);
        const remove = document.createElement('button');
        remove.textContent = 'Reopen';
        remove.onclick = () => {
          if (!window.confirm('Remove this confirmation for lines ' + title + '?')) return;
          book.remove(a);
          persist();
          draw(pos);
          status('Group reopened. Export again after correcting the citation.');
        };
        row.append(meta,remove);
      } else {
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.onchange = () => {
          if (box.checked) selected.add(a);
          else selected.delete(a);
          row.classList.toggle('on',box.checked);
          el('checked').checked = false;
          update();
        };
        info.textContent = n + (n === 1 ? ' range' : ' ranges');
        row.append(box,text,info);
      }
      container.appendChild(row);
    }
    container.scrollTop = 0;
    const source = el('source').value;
    el('entry').reset();
    el('source').value = source;
    el('idbox').hidden = true;
    status('');
    update();
  }
  el('all').onclick = () => {
    const select = !selected.size;
    document.querySelectorAll('#groups input').forEach(box => {
      box.checked = select;
      box.onchange();
    });
  };
  el('jump').onsubmit = e => {
    e.preventDefault();
    const value = el('position').value.trim();
    if (/^[1-9][0-9]*$/.test(value) && pages.has(Number(value))) draw(Number(value));
    else {
      el('position').value = position;
      status('No candidate groups at that PDF position.',true);
    }
  };
  el('position').oninput = () => { el('checked').checked = false; update(); };
  el('back').onclick = () => draw(positions[positions.indexOf(position)-1]);
  el('next').onclick = () => draw(positions[positions.indexOf(position)+1]);
  el('pending').onclick = () => {
    const i = positions.indexOf(position);
    const next = positions.slice(i+1).concat(positions.slice(0,i)).find(pos => open(pos).length);
    if (next) draw(next);
    else status('The remaining groups are on this page.');
  };
  el('kind').onchange = () => {
    el('identifier').value = '';
    el('idbox').hidden = !['figure','table'].includes(el('kind').value);
    el('checked').checked = false;
    update();
  };
  el('entry').oninput = e => {
    if (e.target !== el('checked')) el('checked').checked = false;
    update();
  };
  el('checked').onchange = update;
  el('entry').onsubmit = e => {
    e.preventDefault();
    if (el('position').value !== String(position)) return status('Use Go to load that position before confirming.',true);
    const ids = Array.from(selected), label = el('identifier').value.trim();
    const fields = ['source','chapter','section','page','kind'].map(id => el(id).value.trim());
    fields.push(fields[4] === 'table' ? label : '',fields[4] === 'figure' ? label : '');
    try { book.confirm(position, ids, fields, el('checked').checked); }
    catch (_) { return status('Check the selected groups and citation fields.',true); }
    persist();
    draw(open(position).length ? position : priority() || position);
    status('Confirmed ' + ids.length + (ids.length === 1 ? ' group.' : ' groups.') + (storage ? '' : ' Export now to save.'));
  };
  el('export').onclick = () => {
    const url = URL.createObjectURL(new Blob([book.csv()], {type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.download = 'verified.csv';
    link.href = url;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url),60000);
    status('Check Downloads for verified.csv before leaving.');
  };
  el('import').onchange = e => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    const reader = new FileReader();
    reader.onerror = () => status('Unable to read the CSV.',true);
    reader.onload = () => {
      try { book.merge(reader.result); }
      catch (_) { return status('Import stopped. Check the edition, line ranges and conflicting entries.',true); }
      persist();
      if (!el('source').value) el('source').value = book.rows.values().next().value[0];
      draw(priority() || position);
      status('Imported verified groups.');
    };
    reader.readAsText(file);
  };
  if (book.rows.size) el('source').value = book.rows.values().next().value[0];
  draw(position);
}
if (typeof document !== 'undefined') worksheet();
