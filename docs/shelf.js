const shelf = document.getElementById('prints');
const count = document.getElementById('shelf-count');
const statusNote = document.getElementById('shelf-status');
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const numberFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });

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

function specsFor(print) {
  const specs = element('dl', 'print-specs');
  const dimensions = print.dimensionsMm;
  const date = element('time', '', dateFormat.format(new Date(print.confirmedOn)));
  date.dateTime = print.confirmedOn;

  const rows = [['Print confirmed', date]];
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

function downloadsFor(print) {
  const downloads = element('ul', 'downloads');
  downloads.setAttribute('aria-label', 'Printable files');
  for (const file of print.files) {
    const item = element('li');
    const link = element('a', 'download-link');
    link.href = assetUrl(print.id, file.path, ['stl']);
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

function cardFor(print) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(print.id) || !print.files.length) {
    throw new Error('Invalid print entry');
  }

  const card = element('article', 'print-card');
  card.id = print.id;
  const image = element('img', 'print-render');
  image.src = assetUrl(print.id, print.render.path, ['png', 'jpg', 'jpeg', 'webp']);
  image.alt = print.render.alt;
  image.loading = 'lazy';
  image.decoding = 'async';

  const copy = element('div', 'print-copy');
  const heading = element('h3');
  const permalink = element('a', '', print.title);
  permalink.href = `#${print.id}`;
  heading.append(permalink);
  copy.append(heading, element('p', 'print-description', print.description), specsFor(print), downloadsFor(print));
  card.append(image, copy);
  return card;
}

async function showShelf() {
  showNote('Loading the shelf', 'Fetching the print catalog.');
  try {
    const response = await fetch('catalog.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
    const { prints } = await response.json();
    if (!prints.length) {
      showNote('The shelf is empty', 'Renders and STL downloads will appear here as prints are confirmed.');
      return;
    }

    prints.sort((left, right) => right.confirmedOn.localeCompare(left.confirmedOn) || left.title.localeCompare(right.title));
    shelf.replaceChildren(...prints.map(cardFor));
    statusNote.hidden = true;
    count.textContent = `${prints.length} ${prints.length === 1 ? 'print' : 'prints'}`;
    count.hidden = false;
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (error) {
    console.error(error);
    showNote('Prints are temporarily unavailable', 'Reload the page or browse the GitHub repository for the files.');
  }
}

showShelf();
