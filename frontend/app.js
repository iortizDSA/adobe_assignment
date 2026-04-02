const tablesEl = document.getElementById('tables');
const logListEl = document.getElementById('logList');
const refreshBtn = document.getElementById('refreshBtn');
const processBtn = document.getElementById('processBtn');

function computeRowClass(needUntil) {
  if (!needUntil) return 'active';

  if (String(needUntil).toLowerCase() === 'permanent') {
    return 'permanent';
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const dueDate = new Date(`${needUntil}T00:00:00`);
  const diffDays = Math.floor((dueDate - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return 'expired';
  if (diffDays <= 2) return 'due-soon';
  return 'active';
}

function renderTables(licensesByProduct) {
  tablesEl.innerHTML = '';

  Object.entries(licensesByProduct).forEach(([product, rows]) => {
    const card = document.createElement('section');
    card.className = 'product-block';

    const title = document.createElement('h2');
    title.className = 'product-title';
    title.textContent = product;
    card.appendChild(title);

    const table = document.createElement('table');
    table.innerHTML = `
      <thead>
        <tr>
          <th>License Name</th>
          <th>User</th>
          <th>Need Until</th>
          <th>Notes</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;

    const tbody = table.querySelector('tbody');

    rows.forEach((item) => {
      const tr = document.createElement('tr');
      tr.className = computeRowClass(item.needUntil);

      tr.innerHTML = `
        <td>${item.licenseName}</td>
        <td>${item.user}</td>
        <td>${item.needUntil}</td>
        <td>${item.notes || ''}</td>
      `;
      tbody.appendChild(tr);
    });

    card.appendChild(table);
    tablesEl.appendChild(card);
  });
}

function renderLog(logs) {
  logListEl.innerHTML = '';
  if (!logs || logs.length === 0) {
    const li = document.createElement('li');
    li.textContent = 'No automation events yet.';
    logListEl.appendChild(li);
    return;
  }

  logs.forEach((entry) => {
    const li = document.createElement('li');
    li.textContent = entry;
    logListEl.appendChild(li);
  });
}

async function loadLicenses() {
  const response = await fetch('/api/licenses');
  const data = await response.json();
  renderTables(data.licenses);
  renderLog(data.activityLog);
}

async function processNextTicket() {
  processBtn.disabled = true;
  processBtn.textContent = 'Processing...';

  try {
    const response = await fetch('/api/process-next-ticket', { method: 'POST' });
    const data = await response.json();

    if (!response.ok) {
      alert(data.message || 'Unable to process ticket.');
      return;
    }

    renderTables(data.licenses);
    renderLog(data.activityLog);
  } catch (error) {
    console.error(error);
    alert('Network error while processing ticket.');
  } finally {
    processBtn.disabled = false;
    processBtn.textContent = 'Process Next ServiceDesk Ticket';
  }
}

refreshBtn.addEventListener('click', loadLicenses);
processBtn.addEventListener('click', processNextTicket);

// Initial load
loadLicenses();
