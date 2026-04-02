const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// -------------------------
// Mock "database" for licenses
// -------------------------
// Keep dates in YYYY-MM-DD for easy comparison.
const licenses = {
  Illustrator: [
    { licenseName: 'License 1', user: 'justin@example.com', needUntil: '2026-04-01', notes: 'Ticket #1234' },
    { licenseName: 'License 2', user: 'andrew@example.com', needUntil: '2026-04-08', notes: '' },
    { licenseName: 'License 3', user: 'coco@example.com', needUntil: 'permanent', notes: 'Design lead' }
  ],
  InDesign: [
    { licenseName: 'License 1', user: 'joy@example.com', needUntil: '2026-04-03', notes: '' },
    { licenseName: 'License 2', user: 'prateek@example.com', needUntil: '2026-05-01', notes: '' },
    { licenseName: 'License 3', user: 'raj@example.com', needUntil: 'permanent', notes: '' }
  ],
  Photoshop: [
    { licenseName: 'License 1', user: 'alison@example.com', needUntil: '2026-03-31', notes: '' },
    { licenseName: 'License 2', user: 'emily@example.com', needUntil: '2026-04-04', notes: '' },
    { licenseName: 'License 3', user: 'silas@example.com', needUntil: 'permanent', notes: '' }
  ],
  'Adobe CC': [
    { licenseName: 'License 1', user: 'ana@example.com', needUntil: 'permanent', notes: 'Promo' },
    { licenseName: 'License 2', user: 'khesiya@example.com', needUntil: '2026-04-02', notes: '' },
    { licenseName: 'License 3', user: 'tristan@example.com', needUntil: '2026-04-10', notes: '' }
  ],
  Acrobat: [
    { licenseName: 'License 1', user: 'vacant', needUntil: '2026-04-05', notes: 'Unassigned license' }
  ]
};

// -------------------------
// Mock ServiceDeskPlus API response
// -------------------------
const serviceDeskTickets = [
  {
    id: 9001,
    subject: 'Need Photoshop license for campaign edits',
    requester: { email_id: 'new.user1@example.com' },
    custom_fields: {
      adobe_product: 'Photoshop',
      need_until: '2026-04-21'
    }
  },
  {
    id: 9002,
    subject: 'Request Illustrator access',
    requester: { email_id: 'new.user2@example.com' },
    custom_fields: {
      adobe_product: 'Illustrator',
      need_until: '2026-04-18'
    }
  },
  {
    id: 9003,
    subject: 'Need Adobe CC for video team',
    requester: { email_id: 'new.user3@example.com' },
    custom_fields: {
      adobe_product: 'Adobe CC',
      need_until: '2026-04-30'
    }
  }
];

const activityLog = [];

/**
 * Simulates pulling open requests from ServiceDeskPlus.
 * Returns only the fields needed for license automation logic.
 */
function fetchTickets() {
  return serviceDeskTickets.map((ticket) => ({
    ticketId: ticket.id,
    requesterEmail: ticket.requester.email_id,
    requestedProduct: ticket.custom_fields.adobe_product,
    needUntil: ticket.custom_fields.need_until
  }));
}

/**
 * Mock Adobe Admin API call to remove a license from a user.
 */
async function removeLicense(userEmail, product) {
  const message = `Removed ${product} license from ${userEmail}`;
  return { success: true, message };
}

/**
 * Mock Adobe Admin API call to assign a license to a user.
 */
async function assignLicense(userEmail, product) {
  const message = `Assigned ${product} license to ${userEmail}`;
  return { success: true, message };
}

function isPermanent(needUntil) {
  return typeof needUntil === 'string' && needUntil.toLowerCase() === 'permanent';
}

function getOldestReassignableLicense(product) {
  const pool = licenses[product] || [];
  const reassignable = pool.filter((license) => !isPermanent(license.needUntil));

  if (!reassignable.length) return null;

  // Earliest date = oldest need-until date => first candidate to reassign.
  reassignable.sort((a, b) => new Date(a.needUntil) - new Date(b.needUntil));
  return reassignable[0];
}

/**
 * Executes the reassignment algorithm:
 * 1) Filter by requested product
 * 2) Find oldest non-permanent assignment
 * 3) Remove old owner and assign new requester
 */
async function reassignLicenseFromTicket(ticket) {
  const { requesterEmail, requestedProduct, needUntil, ticketId } = ticket;
  const oldestLicense = getOldestReassignableLicense(requestedProduct);

  if (!oldestLicense) {
    const noLicenseMessage = `No reassignable ${requestedProduct} license found for ${requesterEmail}`;
    activityLog.unshift(noLicenseMessage);
    return { success: false, message: noLicenseMessage };
  }

  const previousUser = oldestLicense.user;

  await removeLicense(previousUser, requestedProduct);
  await assignLicense(requesterEmail, requestedProduct);

  oldestLicense.user = requesterEmail;
  oldestLicense.needUntil = needUntil;
  oldestLicense.notes = `Reassigned via ticket #${ticketId}`;

  const message = `License reassigned from ${previousUser} to ${requesterEmail} (${requestedProduct})`;
  activityLog.unshift(message);

  return {
    success: true,
    message,
    reassigned: {
      product: requestedProduct,
      from: previousUser,
      to: requesterEmail,
      updatedLicense: oldestLicense
    }
  };
}

// -------- REST APIs --------
app.get('/api/licenses', (req, res) => {
  res.json({ licenses, activityLog });
});

// Returns extracted fields from raw tickets for visibility/testing.
app.get('/api/tickets', (req, res) => {
  res.json({
    rawExample: serviceDeskTickets,
    extracted: fetchTickets()
  });
});

// Processes the next available ticket (FIFO) and updates license assignments.
app.post('/api/process-next-ticket', async (req, res) => {
  const queue = fetchTickets();
  const nextTicket = queue[0];

  if (!nextTicket) {
    return res.status(404).json({ success: false, message: 'No pending tickets to process.' });
  }

  // remove from mock queue to simulate ticket consumed
  serviceDeskTickets.shift();

  const result = await reassignLicenseFromTicket(nextTicket);
  return res.json({ ...result, licenses, activityLog });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Adobe license simulator running on http://localhost:${PORT}`);
});
