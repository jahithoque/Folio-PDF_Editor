import './styles.css';
import { icon } from './icons.js';
import { openPdf, makeBlank, makeSample, exportPdf, normalizeRotation } from './pdf.js';
import { drawOverlay, pointInView } from './overlay.js';

const $ = (id) => document.getElementById(id);
const overlay = $('page-overlay');
const surface = $('work-surface');
const canvas = $('page-canvas');
const toolInfo = {
  select: ['Select', 'Click an edit to select it. Drag it to move it, or change its properties here.'],
  text: ['Add text', 'Click anywhere on the page to place text.'],
  highlight: ['Highlight', 'Drag over the area you want to highlight.'],
  whiteout: ['Whiteout', 'Drag over an area to cover it. The original content remains in the PDF and may still be selectable.'],
  pen: ['Draw', 'Drag on the page to draw a freehand line.'],
  image: ['Add image', 'Choose a PNG or JPEG, then click on the page to place it.'],
};
const defaults = {
  text: { text: 'New text', color: '#242033', size: 18 },
  highlight: { color: '#ffd84a' },
  whiteout: { color: '#ffffff' },
  pen: { color: '#7049c6', size: 3 },
};

let state = { pages: [], pageId: null };
const undoStack = [];
const redoStack = [];
let tool = 'select';
let selectedId = null;
let zoom = 1;
let image = null;
let blankSource;
let loading = false;
let exporting = false;
let editorView = null;
let renderVersion = 0;
let renderTask;
let previewKey = '';
let gesture = null;
let noticeTimer;
let draggedPageId = null;
let dragDepth = 0;
let nextId = 0;
const id = () => String(++nextId);
const currentPage = () => state.pages.find((page) => page.id === state.pageId);

for (const element of document.querySelectorAll('[data-icon]')) element.innerHTML = icon(element.dataset.icon);
for (const [key, [label]] of Object.entries(toolInfo)) {
  const button = iconButton(key, label, () => chooseTool(key));
  button.classList.add('tool');
  button.dataset.tool = key;
  $('tools').append(button);
}

function iconButton(symbol, label, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-button small';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = icon(symbol);
  button.addEventListener('click', action);
  return button;
}

function notify(message) {
  const element = $('notice');
  clearTimeout(noticeTimer);
  element.textContent = message;
  element.hidden = false;
  noticeTimer = setTimeout(() => { element.hidden = true; }, 6500);
}

function commit(pages, pageId = state.pageId, keepProperties = false) {
  undoStack.push(state);
  redoStack.length = 0;
  state = { pages, pageId };
  refresh(keepProperties);
}

function restore(from, to) {
  if (!from.length) return;
  to.push(state);
  state = from.pop();
  selectedId = null;
  refresh();
}

function updatePage(pageId, update, keepProperties = false) {
  commit(state.pages.map((page) => page.id === pageId ? update(page) : page), state.pageId, keepProperties);
}

function selectPage(pageId) {
  if (state.pageId === pageId) return;
  state = { ...state, pageId };
  selectedId = null;
  refresh();
}

function navigate(delta) {
  const index = state.pages.findIndex((page) => page.id === state.pageId);
  const page = state.pages[index + delta];
  if (page) selectPage(page.id);
}

function movePage(pageId, targetIndex) {
  const pages = [...state.pages];
  const index = pages.findIndex((page) => page.id === pageId);
  if (index === targetIndex || index < 0 || targetIndex < 0 || targetIndex >= pages.length) return;
  const [page] = pages.splice(index, 1);
  pages.splice(targetIndex, 0, page);
  commit(pages, pageId);
}

function removePage(index) {
  const pages = state.pages.filter((_, location) => location !== index);
  selectedId = null;
  commit(pages, pages[Math.min(index, pages.length - 1)]?.id ?? null);
}

function duplicatePage(page, index) {
  const pages = [...state.pages];
  const duplicate = { ...page, id: id(), marks: page.marks.map((mark) => ({ ...mark, id: id() })) };
  pages.splice(index + 1, 0, duplicate);
  selectedId = null;
  commit(pages, duplicate.id);
}

function entry(source, index, name) {
  return { source, index, name, id: id(), rotation: 0, marks: [] };
}

async function importFiles(files) {
  if (!files.length || loading) return;
  loading = true;
  refreshControls();
  const added = [];
  const failures = [];
  try {
    for (const file of files) {
      if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
        failures.push(`${file.name}: choose a PDF file.`);
        continue;
      }
      try {
        const source = await openPdf(new Uint8Array(await file.arrayBuffer()));
        for (let index = 0; index < source.preview.numPages; index++) {
          added.push(entry(source, index, file.name));
        }
      } catch (error) {
        const reason = /encrypt|password/i.test(error.message)
          ? 'Password-protected PDFs are not supported.'
          : 'This PDF could not be opened.';
        failures.push(`${file.name}: ${reason}`);
      }
    }
    if (added.length) {
      if (!state.pages.length && $('document-name').value === 'Untitled document') {
        $('document-name').value = added[0].name.replace(/\.pdf$/i, '');
      }
      selectedId = null;
      commit([...state.pages, ...added], added[0].id);
    }
    if (failures.length) notify(failures.join(' '));
  } finally {
    loading = false;
    refreshControls();
  }
}

async function addBlank() {
  if (loading) return;
  loading = true;
  refreshControls();
  try {
    blankSource ??= await openPdf(await makeBlank());
    const page = entry(blankSource, 0, 'Blank page');
    const pages = [...state.pages];
    const index = pages.findIndex(({ id }) => id === state.pageId);
    pages.splice(index + 1, 0, page);
    selectedId = null;
    commit(pages, page.id);
  } catch {
    notify('Could not create a blank page.');
  } finally {
    loading = false;
    refreshControls();
  }
}

async function trySample() {
  if (loading || state.pages.length) return;
  loading = true;
  refreshControls();
  try {
    const source = await openPdf(await makeSample());
    const pages = Array.from({ length: source.preview.numPages }, (_, index) => entry(source, index, 'Folio sample.pdf'));
    if ($('document-name').value === 'Untitled document') $('document-name').value = 'Folio sample';
    commit(pages, pages[0].id);
  } catch {
    notify('Could not open the sample PDF.');
  } finally {
    loading = false;
    refreshControls();
  }
}

async function download() {
  if (!state.pages.length || exporting || loading) return;
  exporting = true;
  refreshControls();
  try {
    const name = $('document-name').value.trim().replace(/\.pdf$/i, '').trim() || 'Edited document';
    const bytes = await exportPdf(state.pages, name);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    notify('Your edited PDF is ready.');
  } catch (error) {
    notify(`Export failed: ${error.message}`);
  } finally {
    exporting = false;
    refreshControls();
  }
}

const thumbnails = new IntersectionObserver((items) => {
  for (const { target, isIntersecting } of items) {
    if (!isIntersecting) continue;
    thumbnails.unobserve(target);
    void renderThumbnail(target);
  }
}, { root: $('page-list'), rootMargin: '100px' });

async function renderThumbnail(tile) {
  const page = state.pages.find(({ id }) => id === tile.dataset.pageId);
  if (!page) return;
  try {
    const pdfPage = await page.source.preview.getPage(page.index + 1);
    if (!tile.isConnected) return;
    const rotation = normalizeRotation(pdfPage.rotate + page.rotation);
    const base = pdfPage.getViewport({ scale: 1, rotation });
    const scale = Math.min(83 / base.width, 96 / base.height);
    const viewport = pdfPage.getViewport({ scale, rotation });
    const paper = tile.querySelector('.thumbnail-paper');
    paper.style.width = `${viewport.width}px`;
    paper.style.height = `${viewport.height}px`;
    const thumb = paper.querySelector('canvas');
    const resolution = Math.min(devicePixelRatio || 1, 2);
    thumb.width = Math.ceil(viewport.width * resolution);
    thumb.height = Math.ceil(viewport.height * resolution);
    if (page.marks.length) drawOverlay(paper.querySelector('svg'), pdfPage, base, page.marks);
    await pdfPage.render({ canvas: thumb, viewport, transform: [resolution, 0, 0, resolution, 0, 0] }).promise;
  } catch {
    // The main preview reports rendering errors when this page is opened.
  }
}

function renderPages() {
  const list = $('page-list');
  const scroll = list.scrollTop;
  const focused = document.activeElement?.closest('.page-tile');
  const focusedAction = focused && document.activeElement.getAttribute('aria-label');
  thumbnails.disconnect();
  list.replaceChildren();
  if (!state.pages.length) {
    list.innerHTML = `<div class="empty-pages"><span class="empty-icon">${icon('files')}</span>
      <strong>No pages yet</strong><p>Imported pages will appear here.</p></div>`;
    return;
  }

  for (const [index, page] of state.pages.entries()) {
    const tile = document.createElement('div');
    tile.className = 'page-tile';
    tile.dataset.pageId = page.id;
    tile.draggable = true;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'page-select';
    button.setAttribute('aria-label', `Page ${index + 1}: ${page.name}`);
    button.setAttribute('aria-current', page.id === state.pageId ? 'page' : 'false');
    button.title = `${page.name} — source page ${page.index + 1}`;
    button.innerHTML = `<span class="thumbnail" aria-hidden="true"><span class="thumbnail-paper"><canvas></canvas>
      <svg class="page-overlay" xmlns="http://www.w3.org/2000/svg"></svg></span></span><span class="tile-label">Page ${index + 1}</span>`;
    button.addEventListener('click', () => selectPage(page.id));
    const actions = document.createElement('div');
    actions.className = 'tile-actions';
    const up = iconButton('up', 'Move page up', () => movePage(page.id, index - 1));
    const down = iconButton('down', 'Move page down', () => movePage(page.id, index + 1));
    up.disabled = index === 0;
    down.disabled = index === state.pages.length - 1;
    const rotate = iconButton('rotate', 'Rotate page clockwise', () => {
      updatePage(page.id, (entry) => ({ ...entry, rotation: normalizeRotation(entry.rotation + 90) }));
    });
    const duplicate = iconButton('files', 'Duplicate page', () => duplicatePage(page, index));
    const remove = iconButton('trash', 'Remove page', () => removePage(index));
    remove.classList.add('danger');
    actions.append(up, down, rotate, duplicate, remove);
    tile.append(button, actions);
    list.append(tile);
    thumbnails.observe(tile);

    if (focused?.dataset.pageId === page.id) {
      const replacement = [...actions.children].find((action) => action.getAttribute('aria-label') === focusedAction);
      (replacement && !replacement.disabled ? replacement : button).focus({ preventScroll: true });
    }

    tile.addEventListener('dragstart', (event) => {
      draggedPageId = page.id;
      event.dataTransfer.setData('text/plain', page.id);
      event.dataTransfer.effectAllowed = 'move';
    });
    tile.addEventListener('dragend', () => {
      draggedPageId = null;
      clearDropMarkers();
    });
    tile.addEventListener('dragover', (event) => {
      if (!draggedPageId || draggedPageId === page.id) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      clearDropMarkers();
      tile.classList.add(afterTile(event, tile) ? 'drop-after' : 'drop-before');
    });
    tile.addEventListener('dragleave', (event) => {
      if (!tile.contains(event.relatedTarget)) tile.classList.remove('drop-after', 'drop-before');
    });
    tile.addEventListener('drop', (event) => {
      if (!draggedPageId) return;
      event.preventDefault();
      const from = state.pages.findIndex(({ id }) => id === draggedPageId);
      const destination = index + Number(afterTile(event, tile)) - Number(from < index);
      if (draggedPageId !== page.id) movePage(draggedPageId, destination);
      draggedPageId = null;
      clearDropMarkers();
    });
  }
  list.scrollTop = scroll;
  const active = list.querySelector('[aria-current="page"]')?.closest('.page-tile');
  if (active) {
    const listBounds = list.getBoundingClientRect();
    const bounds = active.getBoundingClientRect();
    if (bounds.top < listBounds.top || bounds.bottom > listBounds.bottom) {
      active.scrollIntoView({ block: 'nearest' });
    }
  }
}

function afterTile(event, tile) {
  const { top, height } = tile.getBoundingClientRect();
  return event.clientY > top + height / 2;
}

function clearDropMarkers() {
  for (const tile of $('page-list').querySelectorAll('.drop-before, .drop-after')) {
    tile.classList.remove('drop-before', 'drop-after');
  }
}

function refreshControls() {
  const { pages, pageId } = state;
  const index = pages.findIndex((page) => page.id === pageId);
  $('page-count').textContent = pages.length;
  $('page-position').textContent = index < 0 ? 'No pages' : `${index + 1} / ${pages.length}`;
  $('previous-page').disabled = index <= 0;
  $('next-page').disabled = index < 0 || index >= pages.length - 1;
  $('undo').disabled = !undoStack.length;
  $('redo').disabled = !redoStack.length;
  $('export-button').disabled = !pages.length || loading || exporting;
  $('export-button').lastElementChild.textContent = exporting ? 'Exporting…' : 'Export PDF';
  $('import-button').lastElementChild.textContent = loading ? 'Loading…' : 'Import PDF';
  for (const key of ['import-button', 'add-pdf', 'choose-files', 'add-page', 'sample', 'start-blank']) $(key).disabled = loading;
  for (const key of ['zoom-out', 'zoom-value', 'zoom-in', 'fit-page']) $(key).disabled = !pages.length;
  $('zoom-value').textContent = `${Math.round(zoom * 100)}%`;
  for (const button of $('tools').children) {
    button.disabled = !pages.length;
    button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
  }
  overlay.dataset.tool = tool;
}

function refresh(keepProperties = false) {
  if (gesture && gesture.pageId !== state.pageId) gesture = null;
  refreshControls();
  renderPages();
  if (!keepProperties) renderProperties();
  void renderEditor();
}

async function renderEditor() {
  const page = currentPage();
  $('welcome').hidden = Boolean(page);
  $('paper-stage').hidden = !page;
  const version = ++renderVersion;
  if (!page) {
    editorView = null;
    previewKey = '';
    renderTask?.cancel();
    return;
  }

  const rotationChanged = editorView?.pageId !== page.id || editorView?.rotation !== page.rotation;
  if (rotationChanged) {
    editorView = null;
    overlay.replaceChildren();
    canvas.style.visibility = 'hidden';
  }

  try {
    const pdfPage = await page.source.preview.getPage(page.index + 1);
    if (version !== renderVersion) return;
    const rotation = normalizeRotation(pdfPage.rotate + page.rotation);
    const viewport = pdfPage.getViewport({ scale: 1, rotation });
    const padding = matchMedia('(max-width: 730px)').matches ? 24 : 48;
    const fit = Math.min(
      Math.max(1, surface.clientWidth - padding) / viewport.width,
      Math.max(1, surface.clientHeight - padding) / viewport.height,
    );
    const scale = fit * zoom;
    const width = viewport.width * scale;
    const height = viewport.height * scale;
    $('paper').style.width = `${width}px`;
    $('paper').style.height = `${height}px`;
    editorView = { pdfPage, viewport, pageId: page.id, rotation: page.rotation };
    if (rotationChanged) surface.scrollTo(0, 0);
    paintEdits();

    const key = `${page.id}:${rotation}:${width}:${height}`;
    if (key === previewKey) {
      canvas.style.visibility = 'visible';
      return;
    }
    renderTask?.cancel();
    const resolution = Math.min(devicePixelRatio || 1, 2, 4096 / Math.max(width, height));
    canvas.width = Math.max(1, Math.ceil(width * resolution));
    canvas.height = Math.max(1, Math.ceil(height * resolution));
    const task = pdfPage.render({
      canvas, viewport: pdfPage.getViewport({ scale, rotation }),
      transform: [resolution, 0, 0, resolution, 0, 0],
    });
    renderTask = task;
    previewKey = key;
    await task.promise;
    if (renderTask === task) canvas.style.visibility = 'visible';
  } catch (error) {
    if (error.name !== 'RenderingCancelledException' && version === renderVersion) {
      previewKey = '';
      notify('This page could not be rendered.');
    }
  }
}

function paintEdits() {
  const page = currentPage();
  if (!page || !editorView || editorView.pageId !== page.id) return;
  const { pdfPage, viewport } = editorView;
  let marks = page.marks;
  const textInput = $('properties').querySelector('textarea[data-mark-id]');
  if (textInput?.dataset.markId === selectedId) {
    marks = marks.map((mark) => mark.id === selectedId ? { ...mark, text: textInput.value } : mark);
  }
  if (gesture?.draft) {
    const draft = gesture.draft;
    marks = gesture.original
      ? marks.map((mark) => mark.id === draft.id ? draft : mark)
      : [...marks, draft];
  }
  drawOverlay(overlay, pdfPage, viewport, marks, tool === 'select' ? selectedId : null);
}

function chooseTool(next) {
  gesture = null;
  selectedId = null;
  tool = next;
  if (tool === 'image' && !image) $('image-input').click();
  refreshControls();
  renderProperties();
  paintEdits();
}

function selectedMark() {
  return currentPage()?.marks.find(({ id }) => id === selectedId);
}

function renderProperties() {
  const panel = $('properties');
  const mark = tool === 'select' ? selectedMark() : null;
  const type = mark?.type ?? tool;
  const hasPage = Boolean(currentPage());
  const [label, hint] = toolInfo[type];
  const title = type === 'select' ? 'Edit your document' : mark ? `${label === 'Add text' ? 'Text' : label === 'Add image' ? 'Image' : label} properties` : label;
  const description = !hasPage ? 'Open a PDF or add a blank page to reveal editing options.' : hint;
  panel.innerHTML = `<div class="properties-intro"><span class="properties-icon">${icon(type === 'select' ? 'sliders' : type)}</span>
    <h3>${title}</h3><p>${description}</p></div>`;
  if (!hasPage) {
    panel.insertAdjacentHTML('beforeend', `<div class="quick-guide">
      <div><span data-icon="files">${icon('files')}</span>Organize pages</div>
      <div><span data-icon="text">${icon('text')}</span>Add text and images</div>
      <div><span data-icon="highlight">${icon('highlight')}</span>Mark up your PDF</div>
    </div>`);
    return;
  }
  if (type === 'select') return;
  const values = mark ?? defaults[type];
  if (type === 'text') {
    const input = appendField(panel, 'Text', 'textarea', values.text, (text) => setProperty(type, mark, 'text', text));
    if (mark) {
      input.dataset.markId = mark.id;
      input.addEventListener('input', paintEdits);
    }
  }
  const row = document.createElement('div');
  row.className = 'property-row';
  if (values?.color && type !== 'whiteout') {
    appendField(row, 'Color', 'color', values.color, (color) => setProperty(type, mark, 'color', color));
  }
  if (values?.size) addNumberField(row, type === 'pen' ? 'Stroke (pt)' : 'Size (pt)', values.size, 1, 250, (size) => setProperty(type, mark, 'size', size));
  if (mark?.type === 'image') {
    addNumberField(row, 'Width (pt)', Math.round(mark.w), 1, 5000, (width) => {
      changeMark(mark.id, { w: width, h: width * mark.h / mark.w });
    });
  }
  if (row.childElementCount) panel.append(row);
  if (mark) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button danger';
    remove.innerHTML = `${icon('trash')} Remove edit`;
    remove.addEventListener('click', removeMark);
    panel.append(remove);
  } else if (type === 'image') {
    const choose = document.createElement('button');
    choose.type = 'button';
    choose.className = 'button';
    choose.textContent = image ? 'Choose another image' : 'Choose image';
    choose.addEventListener('click', () => $('image-input').click());
    panel.append(choose);
    if (image) {
      const filename = document.createElement('p');
      filename.className = 'tool-hint';
      filename.textContent = `Ready to place: ${image.name}`;
      panel.append(filename);
    }
  }
}

function appendField(parent, label, type, value, update) {
  const field = document.createElement('label');
  field.className = 'property-field';
  field.textContent = label;
  const input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
  if (type !== 'textarea') input.type = type;
  input.value = value;
  input.addEventListener('change', () => update(input.value));
  field.append(input);
  parent.append(field);
  return input;
}

function addNumberField(parent, label, value, min, max, update) {
  const input = appendField(parent, label, 'number', value, (value) => {
    const number = Number(value);
    if (value !== '' && Number.isFinite(number)) {
      const clamped = Math.min(max, Math.max(min, number));
      input.value = clamped;
      update(clamped);
      input.defaultValue = clamped;
    } else {
      input.value = input.defaultValue;
    }
  });
  input.defaultValue = value;
  input.min = min;
  input.max = max;
}

function setProperty(type, mark, key, value) {
  if (mark) changeMark(mark.id, { [key]: value });
  else defaults[type][key] = value;
}

function changeMark(markId, changes) {
  const page = currentPage();
  if (!page?.marks.some((mark) => mark.id === markId)) return;
  updatePage(page.id, (entry) => ({
    ...entry,
    marks: entry.marks.map((mark) => mark.id === markId ? { ...mark, ...changes } : mark),
  }), true);
}

function addMark(mark, focusText = false) {
  const page = currentPage();
  selectedId = mark.id;
  if (focusText) tool = 'select';
  updatePage(page.id, (entry) => ({ ...entry, marks: [...entry.marks, mark] }));
  if (focusText) {
    const input = $('properties').querySelector('textarea');
    input.focus();
    input.select();
  }
}

function removeMark() {
  const page = currentPage();
  if (!page || !selectedMark()) return;
  const markId = selectedId;
  selectedId = null;
  updatePage(page.id, (entry) => ({ ...entry, marks: entry.marks.filter(({ id }) => id !== markId) }));
}

function pointerPoint(event, allowOutside = false) {
  const bounds = overlay.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width;
  const y = (event.clientY - bounds.top) / bounds.height;
  const clamp = (value) => allowOutside ? value : Math.max(0, Math.min(1, value));
  return [clamp(x) * editorView.viewport.width, clamp(y) * editorView.viewport.height];
}

overlay.addEventListener('pointerdown', (event) => {
  if (!editorView || !event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  // Commit any pending property change before starting a canvas gesture.
  if ($('properties').contains(document.activeElement)) document.activeElement.blur();
  const [x, y] = pointerPoint(event);
  const { viewport, pdfPage, pageId } = editorView;
  const rotation = normalizeRotation(pdfPage.rotate + editorView.rotation);
  if (tool === 'select') {
    selectedId = event.target.closest('[data-mark]')?.dataset.mark ?? null;
    const original = selectedMark();
    if (original) gesture = { original, start: [x, y], pointerId: event.pointerId, pageId };
    renderProperties();
    paintEdits();
  } else {
    const mark = { id: id(), type: tool, x, y, rotation, ...defaults[tool] };
    if (tool === 'text') {
      addMark(mark, true);
    } else if (tool === 'image') {
      if (!image) {
        $('image-input').click();
        return;
      }
      const scale = Math.min(1, viewport.width * .4 / image.width, viewport.height * .4 / image.height);
      const w = image.width * scale;
      const h = image.height * scale;
      tool = 'select';
      addMark({ ...mark, x: Math.min(x, viewport.width - w), y: Math.min(y, viewport.height - h), w, h, image });
    } else {
      const draft = tool === 'pen' ? { ...mark, points: [[x, y]] } : { ...mark, w: 0, h: 0 };
      gesture = { draft, start: [x, y], pointerId: event.pointerId, pageId };
    }
  }
  if (gesture) overlay.setPointerCapture(event.pointerId);
});

function drawPointer(event) {
  if (gesture?.pointerId !== event.pointerId || gesture.pageId !== editorView?.pageId) return;
  const point = pointerPoint(event, Boolean(gesture.original));
  const [x, y] = point;
  const [startX, startY] = gesture.start;
  const original = gesture.original;
  if (original) {
    if (!gesture.draft && Math.hypot(x - startX, y - startY) < 2) return;
    const { viewport, pdfPage } = editorView;
    const authored = pdfPage.getViewport({ scale: 1, rotation: original.rotation });
    const [fromX, fromY] = pointInView(gesture.start, viewport, authored);
    const [toX, toY] = pointInView(point, viewport, authored);
    const dx = toX - fromX;
    const dy = toY - fromY;
    gesture.draft = original.type === 'pen'
      ? { ...original, points: original.points.map(([x, y]) => [x + dx, y + dy]) }
      : { ...original, x: original.x + dx, y: original.y + dy };
  } else if (gesture.draft.type === 'pen') {
    const [lastX, lastY] = gesture.draft.points.at(-1);
    if (Math.hypot(x - lastX, y - lastY) < 1) return;
    gesture.draft.points.push(point);
  } else {
    Object.assign(gesture.draft, {
      x: Math.min(x, startX), y: Math.min(y, startY),
      w: Math.abs(x - startX), h: Math.abs(y - startY),
    });
  }
  paintEdits();
}

overlay.addEventListener('pointermove', drawPointer);
overlay.addEventListener('pointerup', (event) => {
  if (gesture?.pointerId !== event.pointerId) return;
  drawPointer(event);
  const { original, draft, pageId } = gesture;
  gesture = null;
  if (pageId !== currentPage()?.id || !draft) return;
  if (original) changeMark(original.id, draft);
  else if (draft.type === 'pen' ? draft.points.length > 1 : draft.w > 1 && draft.h > 1) addMark(draft);
  else paintEdits();
});
overlay.addEventListener('lostpointercapture', () => {
  if (!gesture) return;
  gesture = null;
  paintEdits();
});

function setZoom(value) {
  zoom = Math.max(.5, Math.min(4, value));
  refreshControls();
  void renderEditor();
}

async function loadImage(file) {
  if (!file) return;
  let url;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const png = [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
    const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    if (!png && !jpeg) throw new Error('Unsupported image');
    const type = png ? 'image/png' : 'image/jpeg';
    url = URL.createObjectURL(new Blob([bytes], { type }));
    const preview = new Image();
    preview.src = url;
    await preview.decode();
    image = { name: file.name, url, type, bytes, width: preview.naturalWidth, height: preview.naturalHeight };
    renderProperties();
  } catch {
    if (url) URL.revokeObjectURL(url);
    notify('Choose a valid PNG or JPEG image.');
  }
}

const bindings = {
  'import-button': () => $('pdf-input').click(),
  'choose-files': () => $('pdf-input').click(),
  'add-pdf': () => $('pdf-input').click(),
  'add-page': addBlank,
  'start-blank': addBlank,
  'sample': trySample,
  'export-button': download,
  'undo': () => restore(undoStack, redoStack),
  'redo': () => restore(redoStack, undoStack),
  'previous-page': () => navigate(-1),
  'next-page': () => navigate(1),
  'zoom-out': () => setZoom(zoom / 1.2),
  'zoom-in': () => setZoom(zoom * 1.2),
  'zoom-value': () => setZoom(1),
  'fit-page': () => setZoom(1),
};
for (const [key, action] of Object.entries(bindings)) $(key).addEventListener('click', action);

$('pdf-input').addEventListener('change', (event) => {
  void importFiles([...event.target.files]);
  event.target.value = '';
});
$('image-input').addEventListener('change', (event) => {
  void loadImage(event.target.files[0]);
  event.target.value = '';
});

document.addEventListener('dragenter', (event) => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  dragDepth++;
  surface.classList.add('is-dragging');
  $('drop-screen').hidden = !state.pages.length;
});
document.addEventListener('dragover', (event) => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = loading ? 'none' : 'copy';
});
document.addEventListener('dragleave', (event) => {
  if (!event.dataTransfer.types.includes('Files')) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) clearFileDrop();
});
document.addEventListener('drop', (event) => {
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  clearFileDrop();
  void importFiles([...event.dataTransfer.files]);
});

function clearFileDrop() {
  dragDepth = 0;
  surface.classList.remove('is-dragging');
  $('drop-screen').hidden = true;
}

document.addEventListener('keydown', (event) => {
  if (event.target.matches('input, textarea, [contenteditable="true"]')) return;
  if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) restore(redoStack, undoStack);
    else restore(undoStack, redoStack);
  } else if (event.key === 'Delete' && tool === 'select') {
    removeMark();
  } else if (event.key === 'Escape' && currentPage()) {
    chooseTool('select');
  }
});

new ResizeObserver(() => { if (currentPage()) void renderEditor(); }).observe(surface);
refresh();
