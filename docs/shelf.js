const shelf = document.getElementById('prints');
const count = document.getElementById('shelf-count');
const statusNote = document.getElementById('shelf-status');
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const numberFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
const versionOrder = new Intl.Collator('en', { numeric: true });

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function showNote(title, description) {
  document.getElementById('note-heading').textContent = title;
  document.getElementById('note-copy').textContent = description;
  statusNote.hidden = false;
}

function assetUrl(id, path, extensions) {
  const [folder, printId, name, extra] = path.split('/');
  const extension = name?.split('.').pop().toLowerCase();
  if (folder !== 'prints' || printId !== id || extra !== undefined
      || !/^[\w-][\w .-]*$/.test(name ?? '') || !extensions.includes(extension)) {
    throw new Error('Invalid print asset path');
  }
  return `prints/${id}/${encodeURIComponent(name)}`;
}

function sizeLabel(bytes) {
  if (bytes >= 1_000_000) return `${numberFormat.format(bytes / 1_000_000)} MB`;
  if (bytes >= 1_000) return `${numberFormat.format(bytes / 1_000)} KB`;
  return `${bytes} B`;
}

function designsFor(prints) {
  const byDesign = new Map();
  const releaseIds = new Set();
  for (const print of prints) {
    const { id, designId, version } = print;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(designId) || !/^v[0-9]{2,}$/.test(version)
        || id !== `${designId}-${version}` || releaseIds.has(id) || !print.files.length) {
      throw new Error('Invalid print entry');
    }
    releaseIds.add(id);

    const release = {
      ...print,
      renderUrl: assetUrl(id, print.render.path, ['png', 'jpg', 'jpeg', 'webp']),
      files: print.files.map(file => ({ ...file, href: assetUrl(id, file.path, ['stl']) })),
    };
    const design = byDesign.get(designId) ?? { id: designId, releases: [], lastConfirmed: '' };
    design.releases.push(release);
    if (release.confirmedOn > design.lastConfirmed) design.lastConfirmed = release.confirmedOn;
    byDesign.set(designId, design);
  }

  const designs = Array.from(byDesign.values());
  for (const design of designs) {
    design.releases.sort((left, right) => versionOrder.compare(right.version, left.version));
  }
  return designs.sort((left, right) => right.lastConfirmed.localeCompare(left.lastConfirmed)
    || left.releases[0].title.localeCompare(right.releases[0].title));
}

function specsFor(print) {
  const specs = element('dl', 'print-specs');
  const dimensions = print.dimensionsMm;
  const date = element('time', '', dateFormat.format(new Date(print.confirmedOn)));
  date.dateTime = print.confirmedOn;

  const rows = [['Confirmed working', date]];
  if (dimensions) rows.push(['Dimensions', `${dimensions.join(' × ')} mm`]);
  if (print.material) rows.push(['Material', print.material]);

  for (const [key, value] of rows) {
    const row = element('div');
    const description = element('dd');
    description.append(value);
    row.append(element('dt', '', key), description);
    specs.append(row);
  }
  return specs;
}

function externalLink(label, href) {
  const url = new URL(href);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Invalid original model or license URL');
  }
  const link = element('a', '', label);
  link.href = url.href;
  return link;
}

function sourcesFor(sources) {
  const details = element('details', 'print-sources');
  const list = element('ul');
  for (const source of sources) {
    const item = element('li');
    const credit = element('div', 'print-source-credit');
    const license = source.licenseUrl ? externalLink(source.license, source.licenseUrl) : source.license;
    credit.append(externalLink(source.credit, source.url), ' · ', license);
    item.append(credit, element('p', 'print-source-edits', source.edits));
    list.append(item);
  }
  details.append(element('summary', '', 'Original models and edits'), list);
  return details;
}

function downloadsFor(print) {
  const downloads = element('ul', 'downloads');
  downloads.setAttribute('aria-label', 'Printable files');
  for (const file of print.files) {
    const item = element('li');
    const link = element('a', 'download-link');
    link.href = file.href;
    link.download = '';
    link.append(
      element('span', 'download-name', `Download ${file.label}`),
      element('span', 'download-size', `STL · ${sizeLabel(file.bytes)}`),
    );
    item.append(link);
    downloads.append(item);
  }
  return downloads;
}

function cardFor(design, selectVersion) {
  const [latest] = design.releases;
  const card = element('article', 'print-card');
  card.id = design.id;
  const image = element('img', 'print-render');
  image.loading = 'lazy';
  image.decoding = 'async';

  const heading = element('h3');
  const permalink = element('a', '', latest.title);
  permalink.href = `#${design.id}`;
  heading.append(permalink);

  const control = element('label', 'version-control', 'Version');
  const picker = element('select');
  for (const release of design.releases) {
    const option = element('option', '', release.version);
    option.value = release.id;
    picker.append(option);
  }
  picker.disabled = design.releases.length === 1;
  picker.addEventListener('change', () => selectVersion(picker.value));
  control.append(picker);

  const header = element('div', 'print-header');
  const details = element('div', 'print-release');
  const copy = element('div', 'print-copy');
  header.append(heading, control);
  copy.append(header, details);
  card.append(image, copy);

  let displayed;
  function showRelease(release) {
    if (release === displayed) return;
    picker.value = release.id;
    image.src = release.renderUrl;
    image.alt = release.render.alt;
    details.replaceChildren(
      element('p', 'print-description', release.description),
      specsFor(release),
    );
    if (release.sources?.length) details.append(sourcesFor(release.sources));
    details.append(downloadsFor(release));
    displayed = release;
  }
  return { card, showRelease };
}

function showDesigns(designs) {
  const links = new Map();

  function selectVersion(releaseId) {
    const hash = `#${releaseId}`;
    if (location.hash === hash) return;
    history.pushState(null, '', hash);
    followFragment();
  }

  const cards = designs.map(design => {
    const view = cardFor(design, selectVersion);
    const [latest] = design.releases;
    links.set(design.id, { view, release: latest });
    for (const release of design.releases) links.set(release.id, { view, release });
    return { view, latest };
  });

  function followFragment(scroll = false) {
    const target = links.get(location.hash.slice(1));
    for (const { view, latest } of cards) {
      const active = view === target?.view;
      view.showRelease(active ? target.release : latest);
      view.card.classList.toggle('is-target', active);
    }
    if (scroll) target?.view.card.scrollIntoView();
  }

  shelf.replaceChildren(...cards.map(({ view }) => view.card));
  followFragment();
  requestAnimationFrame(() => followFragment(true));
  window.addEventListener('hashchange', () => followFragment(true));
}

async function showShelf() {
  showNote('Loading the shelf', 'Fetching the print catalog.');
  try {
    const response = await fetch('catalog.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
    const { prints } = await response.json();
    if (!prints.length) {
      showNote('The shelf is empty', 'Renders and STL downloads will appear here as designs are printed and confirmed to work.');
      return;
    }

    const designs = designsFor(prints);
    showDesigns(designs);
    statusNote.hidden = true;
    count.textContent = `${designs.length} ${designs.length === 1 ? 'design' : 'designs'}`;
    count.hidden = false;
  } catch (error) {
    console.error(error);
    showNote('Prints are temporarily unavailable', 'Reload the page or browse the GitHub repository for the files.');
  }
}

showShelf();
