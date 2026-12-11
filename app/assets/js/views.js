/**
 * Food2Work Role-Based Dashboard Views
 * Zero fabricated statistics: all KPIs and tables load live from Apps Script API.
 */
(function (global) {
  'use strict';

  const {
    el, showToast, formatCurrency, formatDate, statusBadge,
    emptyState, renderTable, openModal, closeModal, confirmDialog, downloadCsv
  } = global.F2W_UI;

  const ROLES = {
    SUPER_ADMIN: 'Super Administrator',
    REGIONAL_ADMIN: 'Regional Administrator',
    NGO_ADMIN: 'NGO Administrator',
    NGO_STAFF: 'NGO Staff',
    EMPLOYER: 'Employer / Business',
    WORKER: 'Worker',
    BENEFICIARY: 'Beneficiary',
    DONOR: 'Donor',
    VOLUNTEER: 'Volunteer'
  };

  function makeFormModal(title, fields, submitLabel, onSubmit) {
    const form = el('form', { className: 'stack-sm' });
    fields.forEach((f) => {
      if (f.type === 'info') {
        form.appendChild(el('p', { className: 'hint', text: f.text }));
        return;
      }
      let input;
      if (f.type === 'select') {
        input = el('select', { id: `fld-${f.name}`, name: f.name, required: f.required },
          (f.options || []).map((o) => {
            const val = typeof o === 'object' ? o.value : o;
            const lbl = typeof o === 'object' ? o.label : o;
            return el('option', { value: val, text: lbl, selected: val === f.value });
          })
        );
      } else if (f.type === 'textarea') {
        input = el('textarea', {
          id: `fld-${f.name}`, name: f.name, required: f.required,
          placeholder: f.placeholder || '', text: f.value || ''
        });
      } else {
        input = el('input', {
          type: f.type || 'text',
          id: `fld-${f.name}`,
          name: f.name,
          value: f.value !== undefined ? f.value : '',
          placeholder: f.placeholder || '',
          required: f.required,
          min: f.min,
          max: f.max,
          step: f.step
        });
      }
      form.appendChild(el('div', { className: 'field' }, [
        el('label', { for: `fld-${f.name}`, text: f.label + (f.required ? ' *' : '') }),
        f.hint ? el('span', { className: 'hint', text: f.hint }) : null,
        input
      ]));
    });

    const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary', text: submitLabel });
    form.appendChild(el('div', { className: 'dialog-actions' }, [
      el('button', { type: 'button', className: 'btn btn-outline', text: 'Cancel', onClick: closeModal }),
      submitBtn
    ]));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      submitBtn.disabled = true;
      try {
        const data = Object.fromEntries(new FormData(form).entries());
        await onSubmit(data);
        closeModal();
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        submitBtn.disabled = false;
      }
    });

    openModal(title, form);
  }

  function renderKpis(items) {
    return el('div', { className: 'kpi-grid' }, items.map((k) =>
      el('article', { className: 'kpi-card' }, [
        el('div', { className: 'kpi-label', text: k.label }),
        el('div', { className: 'kpi-value', text: String(k.value) })
      ])
    ));
  }

  // ==========================================================================
  // 1. OVERVIEW DASHBOARD
  // ==========================================================================
  async function renderOverview(root, user, navigate) {
    const res = await global.F2W_API.call('reports.dashboard');
    const m = res.data.metrics || {};
    const role = user.role;

    root.appendChild(el('div', { className: 'alert' }, [
      el('strong', { text: `${role} Workspace` }),
      document.createTextNode(` — Signed in as ${user.fullName} (${user.email}). Food assistance and voluntary employment remain strictly independent.`)
    ]));

    let kpis = [];
    if (role === ROLES.WORKER) {
      kpis = [
        { label: 'Open Jobs', value: m.openJobs ?? 0 },
        { label: 'My Applications', value: m.myApplications ?? 0 },
        { label: 'Active Assignments', value: m.activeAssignments ?? 0 },
        { label: 'Completed Shifts', value: m.completedAssignments ?? 0 },
        { label: 'Verified Paid Earnings', value: formatCurrency(m.paidAmount || 0) }
      ];
    } else if (role === ROLES.BENEFICIARY) {
      kpis = [
        { label: 'Total Food Requests', value: m.totalRequests ?? 0 },
        { label: 'Active / Pending', value: m.pendingRequests ?? 0 },
        { label: 'Completed Distributions', value: m.completedDistributions ?? 0 }
      ];
    } else if (role === ROLES.EMPLOYER) {
      kpis = [
        { label: 'Manpower Requests', value: m.manpowerRequests ?? 0 },
        { label: 'Open Jobs', value: m.openJobs ?? 0 },
        { label: 'Applicants', value: m.applicants ?? 0 },
        { label: 'Active Assignments', value: m.activeAssignments ?? 0 },
        { label: 'Pending Payments', value: m.pendingPayments ?? 0 }
      ];
    } else if (role === ROLES.DONOR) {
      kpis = [
        { label: 'My Donations', value: m.myDonationsCount ?? 0 },
        { label: 'My Verified Total', value: formatCurrency(m.myVerifiedAmount || 0) },
        { label: 'Platform Verified Total', value: formatCurrency(m.platformVerifiedDonations || 0) }
      ];
    } else if (role === ROLES.VOLUNTEER) {
      kpis = [
        { label: 'Open Activities', value: m.availableActivities ?? 0 },
        { label: 'My Participations', value: m.myParticipations ?? 0 }
      ];
    } else {
      kpis = [
        { label: 'Registered Users', value: m.registeredUsers ?? 0 },
        { label: 'Active Workers', value: m.activeWorkers ?? 0 },
        { label: 'Employers', value: m.registeredEmployers ?? 0 },
        { label: 'Partner NGOs', value: m.partnerNgos ?? 0 },
        { label: 'Food Requests', value: m.foodRequests ?? 0 },
        { label: 'Distributions', value: m.completedDistributions ?? 0 },
        { label: 'Open Jobs', value: m.openJobs ?? 0 },
        { label: 'Pending Payments', value: m.pendingPayments ?? 0 },
        { label: 'Verified Donations', value: formatCurrency(m.verifiedDonationsAmount || 0) }
      ];
    }

    root.appendChild(renderKpis(kpis));

    const quickCard = el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [el('h2', { text: 'Quick Navigation' })]),
      el('div', { className: 'toolbar-actions' }, [
        [ROLES.BENEFICIARY, ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(role)
          ? el('button', { type: 'button', className: 'btn btn-primary', text: 'Food Assistance', onClick: () => navigate('food') }) : null,
        [ROLES.WORKER, ROLES.EMPLOYER, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(role)
          ? el('button', { type: 'button', className: 'btn btn-primary', text: 'Employment & Manpower', onClick: () => navigate('employment') }) : null,
        [ROLES.WORKER, ROLES.EMPLOYER, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(role)
          ? el('button', { type: 'button', className: 'btn btn-outline', text: 'Payments & Ledger', onClick: () => navigate('payments') }) : null,
        [ROLES.DONOR, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(role)
          ? el('button', { type: 'button', className: 'btn btn-outline', text: 'Donations', onClick: () => navigate('donations') }) : null,
        [ROLES.VOLUNTEER, ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(role)
          ? el('button', { type: 'button', className: 'btn btn-outline', text: 'Volunteer Activities', onClick: () => navigate('volunteers') }) : null,
        el('button', { type: 'button', className: 'btn btn-outline', text: 'Support Tickets', onClick: () => navigate('support') })
      ])
    ]);
    root.appendChild(quickCard);
  }

  // ==========================================================================
  // 2. FOOD ASSISTANCE MODULE
  // ==========================================================================
  async function renderFood(root, user, rerender) {
    const isStaffOrAdmin = [ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(user.role);
    const canApprove = [ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(user.role);

    root.appendChild(el('div', { className: 'alert' }, [
      el('strong', { text: 'Independent Food Assistance Module: ' }),
      document.createTextNode('Eligibility and distributions are never conditioned on employment.')
    ]));

    const reqPromise = global.F2W_API.call('food.request.list', { pageSize: 50 });
    const distPromise = global.F2W_API.call('food.distribution.list', { pageSize: 50 });
    const invPromise = isStaffOrAdmin ? global.F2W_API.call('food.inventory.list', { pageSize: 50 }) : Promise.resolve(null);

    const [reqRes, distRes, invRes] = await Promise.all([reqPromise, distPromise, invPromise]);
    const requests = reqRes.data.items || [];
    const distributions = distRes.data.items || [];
    const inventory = invRes ? (invRes.data.items || []) : [];

    // Food Requests Card
    const openCreateRequest = () => {
      const fields = [];
      if (user.role !== ROLES.BENEFICIARY) {
        fields.push({ name: 'beneficiaryId', label: 'Beneficiary ID', required: true, placeholder: 'BEN-...' });
      }
      fields.push(
        { name: 'assistanceType', label: 'Assistance Type', type: 'select', required: true, options: ['Dry Ration Kit', 'Cooked Meals', 'Family Grocery Pack', 'Emergency Nutrition'] },
        { name: 'householdSize', label: 'Household Size', type: 'number', min: '1', max: '25', value: '1', required: true },
        { name: 'urgency', label: 'Urgency', type: 'select', required: true, options: ['Standard', 'Urgent', 'Emergency'] },
        { name: 'notes', label: 'Notes / Dietary Needs', type: 'textarea', placeholder: 'Optional details' }
      );
      makeFormModal('Submit Food Assistance Request', fields, 'Submit Request', async (data) => {
        await global.F2W_API.call('food.request.create', data);
        showToast('Food assistance request submitted.', 'success');
        rerender();
      });
    };

    const reqColumns = [
      { label: 'Request ID', key: 'requestId' },
      { label: 'Beneficiary', key: 'beneficiaryId' },
      { label: 'Type', key: 'assistanceType' },
      { label: 'Household', key: 'householdSize' },
      { label: 'Urgency', key: 'urgency' },
      { label: 'Status', render: (r) => statusBadge(r.status) },
      { label: 'Created', render: (r) => formatDate(r.createdAt) }
    ];

    if (isStaffOrAdmin) {
      reqColumns.push({
        label: 'Actions',
        render: (r) => {
          const wrap = el('div', { className: 'toolbar-actions' });
          if (r.status === 'Submitted' || r.status === 'Under Review') {
            wrap.appendChild(el('button', {
              type: 'button', className: 'btn btn-outline btn-sm', text: 'Verify',
              onClick: async () => {
                await global.F2W_API.call('food.request.updateStatus', { requestId: r.requestId, status: 'Verified' });
                showToast('Request verified.', 'success');
                rerender();
              }
            }));
          }
          if (canApprove && ['Submitted', 'Under Review', 'Verified'].includes(r.status)) {
            wrap.appendChild(el('button', {
              type: 'button', className: 'btn btn-primary btn-sm', text: 'Approve',
              onClick: async () => {
                await global.F2W_API.call('food.request.updateStatus', { requestId: r.requestId, status: 'Approved' });
                showToast('Request approved.', 'success');
                rerender();
              }
            }));
            wrap.appendChild(el('button', {
              type: 'button', className: 'btn btn-danger btn-sm', text: 'Reject',
              onClick: () => makeFormModal('Reject Request', [
                { name: 'rejectionReason', label: 'Reason for rejection', type: 'textarea', required: true }
              ], 'Reject Request', async (data) => {
                await global.F2W_API.call('food.request.updateStatus', { requestId: r.requestId, status: 'Rejected', rejectionReason: data.rejectionReason });
                showToast('Request rejected.', 'info');
                rerender();
              })
            }));
          }
          if (['Approved', 'Allocated'].includes(r.status)) {
            wrap.appendChild(el('button', {
              type: 'button', className: 'btn btn-primary btn-sm', text: 'Distribute',
              onClick: () => {
                const invOptions = [{ value: '', label: 'None / Direct Ration' }].concat(
                  inventory.map((i) => ({ value: i.inventoryId, label: `${i.itemName} (${i.quantityAvailable} ${i.unit})` }))
                );
                makeFormModal(`Record Distribution (${r.requestId})`, [
                  { name: 'inventoryId', label: 'Deduct From Inventory (Optional)', type: 'select', options: invOptions },
                  { name: 'itemSummary', label: 'Items Distributed', required: true, value: r.assistanceType },
                  { name: 'quantityDistributed', label: 'Quantity', type: 'number', min: '1', step: '0.5', value: '1', required: true },
                  { name: 'unit', label: 'Unit', required: true, value: 'kits' },
                  { name: 'notes', label: 'Distribution Notes', type: 'textarea' }
                ], 'Confirm Distribution', async (data) => {
                  await global.F2W_API.call('food.distribution.record', {
                    requestId: r.requestId,
                    inventoryId: data.inventoryId,
                    itemSummary: data.itemSummary,
                    quantityDistributed: Number(data.quantityDistributed),
                    unit: data.unit,
                    recipientConfirmed: true,
                    notes: data.notes
                  });
                  showToast('Food distribution recorded.', 'success');
                  rerender();
                });
              }
            }));
          }
          return wrap.childNodes.length ? wrap : '—';
        }
      });
    }

    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [
        el('h2', { text: 'Food Assistance Requests' }),
        el('button', { type: 'button', className: 'btn btn-primary btn-sm', text: 'New Food Request', onClick: openCreateRequest })
      ]),
      renderTable({
        caption: 'Food assistance requests',
        columns: reqColumns,
        rows: requests,
        emptyTitle: 'No food assistance requests',
        emptyMessage: 'Submit a new food request to begin the verification and distribution workflow.'
      })
    ]));

    // Distributions History Card
    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [el('h2', { text: 'Distribution Records' })]),
      renderTable({
        caption: 'Completed food distributions',
        columns: [
          { label: 'Distribution ID', key: 'distributionId' },
          { label: 'Request ID', key: 'requestId' },
          { label: 'Items', key: 'itemSummary' },
          { label: 'Quantity', render: (d) => `${d.quantityDistributed} ${d.unit}` },
          { label: 'Confirmed', render: (d) => statusBadge(d.recipientConfirmed === 'true' ? 'Verified' : d.recipientConfirmed) },
          { label: 'Date', render: (d) => formatDate(d.distributedAt) }
        ],
        rows: distributions,
        emptyTitle: 'No distributions recorded yet',
        emptyMessage: 'Approved food requests distributed by NGOs appear here.'
      })
    ]));

    // Inventory Management (NGO / Admin)
    if (isStaffOrAdmin) {
      root.appendChild(el('section', { className: 'panel-card' }, [
        el('div', { className: 'panel-head' }, [
          el('h2', { text: 'Food & Resource Inventory' }),
          el('button', {
            type: 'button', className: 'btn btn-outline btn-sm', text: 'Add Inventory Stock',
            onClick: () => makeFormModal('Add Food Inventory Item', [
              user.ngoId ? { type: 'info', text: `Adding stock for NGO: ${user.ngoId}` } : { name: 'ngoId', label: 'NGO ID', required: true, placeholder: 'NGO-...' },
              { name: 'itemName', label: 'Item Name', required: true, placeholder: 'Rice / Dal / Meal Kits' },
              { name: 'category', label: 'Category', type: 'select', options: ['Dry Rations', 'Cooked Meals', 'Nutrition Kits', 'Water & Essentials'] },
              { name: 'quantityAvailable', label: 'Initial Quantity', type: 'number', min: '0', step: '0.5', required: true },
              { name: 'unit', label: 'Unit', required: true, value: 'kg' },
              { name: 'reorderThreshold', label: 'Low-Stock Threshold', type: 'number', min: '0', value: '10' }
            ], 'Save Inventory', async (data) => {
              await global.F2W_API.call('food.inventory.add', data);
              showToast('Inventory item added.', 'success');
              rerender();
            })
          })
        ]),
        renderTable({
          caption: 'NGO food inventory',
          columns: [
            { label: 'Inventory ID', key: 'inventoryId' },
            { label: 'Item', key: 'itemName' },
            { label: 'Category', key: 'category' },
            { label: 'Available', render: (i) => `${i.quantityAvailable} ${i.unit}` },
            { label: 'Status', render: (i) => statusBadge(i.status) }
          ],
          rows: inventory,
          emptyTitle: 'No inventory batches recorded',
          emptyMessage: 'Add food ration batches to track stock levels during distributions.'
        })
      ]));
    }
  }

  // ==========================================================================
  // 3. EMPLOYMENT & MANPOWER MODULE
  // ==========================================================================
  async function renderEmployment(root, user, rerender) {
    const isEmployerOrAdmin = [ROLES.EMPLOYER, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(user.role);
    const isWorker = user.role === ROLES.WORKER;
    const rates = global.F2W_CONFIG.PILOT_ILLUSTRATIVE_RATES;

    root.appendChild(el('div', { className: 'alert' }, [
      el('strong', { text: 'Voluntary Adult Employment: ' }),
      document.createTextNode(`Illustrative pilot shift split: ${formatCurrency(rates.clientAmount)} client rate (${formatCurrency(rates.workerAmount)} worker wage + ${formatCurrency(rates.ngoAllocationAmount)} NGO/platform allocation).`)
    ]));

    const jobsPromise = global.F2W_API.call('jobs.list', { pageSize: 50 });
    const appsPromise = global.F2W_API.call('applications.list', { pageSize: 50 });
    const asgPromise = global.F2W_API.call('assignments.list', { pageSize: 50 });
    const mprPromise = isEmployerOrAdmin ? global.F2W_API.call('manpower.list', { pageSize: 50 }) : Promise.resolve(null);

    const [jobsRes, appsRes, asgRes, mprRes] = await Promise.all([jobsPromise, appsPromise, asgPromise, mprPromise]);
    const jobs = jobsRes.data.items || [];
    const apps = appsRes.data.items || [];
    const assignments = asgRes.data.items || [];
    const manpower = mprRes ? (mprRes.data.items || []) : [];

    // Employer Manpower Requests
    if (isEmployerOrAdmin) {
      root.appendChild(el('section', { className: 'panel-card' }, [
        el('div', { className: 'panel-head' }, [
          el('h2', { text: 'Manpower Requests' }),
          el('div', { className: 'toolbar-actions' }, [
            el('button', {
              type: 'button', className: 'btn btn-outline btn-sm', text: 'New Manpower Request',
              onClick: () => makeFormModal('Submit Manpower Request', [
                user.role !== ROLES.EMPLOYER ? { name: 'employerId', label: 'Employer ID', required: true, placeholder: 'EMP-...' } : { type: 'info', text: 'Submitting under your Employer profile.' },
                { name: 'roleTitle', label: 'Role Title', required: true, placeholder: 'e.g., Warehouse Assistant' },
                { name: 'description', label: 'Work Responsibilities', type: 'textarea', required: true },
                { name: 'workersRequested', label: 'Workers Needed', type: 'number', min: '1', value: '2', required: true },
                { name: 'workLocation', label: 'Work Location', required: true },
                { name: 'workingHours', label: 'Working Hours', required: true, value: '9:00 AM - 5:00 PM' },
                { name: 'durationDays', label: 'Duration (Days)', type: 'number', min: '1', value: '1', required: true },
                { name: 'proposedWorkerWage', label: 'Worker Wage (INR/shift)', type: 'number', min: '1', value: String(rates.workerAmount), required: true },
                { name: 'proposedNgoAllocation', label: 'NGO Allocation (INR/shift)', type: 'number', min: '0', value: String(rates.ngoAllocationAmount), required: true },
                { name: 'proposedClientRate', label: 'Total Client Payment (INR/shift)', type: 'number', min: '1', value: String(rates.clientAmount), required: true }
              ], 'Submit Request', async (data) => {
                await global.F2W_API.call('manpower.create', data);
                showToast('Manpower request submitted.', 'success');
                rerender();
              })
            }),
            el('button', {
              type: 'button', className: 'btn btn-primary btn-sm', text: 'Publish Job Opportunity',
              onClick: () => makeFormModal('Publish Employment Opportunity', [
                user.role !== ROLES.EMPLOYER ? { name: 'employerId', label: 'Employer ID', required: true, placeholder: 'EMP-...' } : { type: 'info', text: 'Publishing directly to open worker job board.' },
                { name: 'manpowerRequestId', label: 'Linked Manpower Request ID (Optional)', placeholder: 'MPR-...' },
                { name: 'title', label: 'Job Title', required: true },
                { name: 'description', label: 'Duties & Conditions', type: 'textarea', required: true },
                { name: 'workLocation', label: 'Work Location', required: true },
                { name: 'workingHours', label: 'Working Hours', required: true, value: '9:00 AM - 5:00 PM' },
                { name: 'durationDays', label: 'Duration (Days)', type: 'number', min: '1', value: '1', required: true },
                { name: 'workersNeeded', label: 'Workers Needed', type: 'number', min: '1', value: '1', required: true },
                { name: 'workerWage', label: 'Transparent Worker Wage (INR)', type: 'number', min: '1', value: String(rates.workerAmount), required: true },
                { name: 'ngoAllocation', label: 'NGO Allocation (INR)', type: 'number', min: '0', value: String(rates.ngoAllocationAmount), required: true },
                { name: 'clientRate', label: 'Client Rate (INR)', type: 'number', min: '1', value: String(rates.clientAmount), required: true },
                { name: 'safetyConditions', label: 'Workplace & Safety Terms', type: 'textarea', value: 'Voluntary adult work, safe conditions, transparent daily shift payout.' }
              ], 'Publish Job', async (data) => {
                await global.F2W_API.call('jobs.publish', data);
                showToast('Job opportunity published.', 'success');
                rerender();
              })
            })
          ])
        ]),
        renderTable({
          caption: 'Employer manpower requests',
          columns: [
            { label: 'ID', key: 'manpowerRequestId' },
            { label: 'Role', key: 'roleTitle' },
            { label: 'Workers', key: 'workersRequested' },
            { label: 'Location', key: 'workLocation' },
            { label: 'Worker Wage', render: (m) => formatCurrency(m.proposedWorkerWage) },
            { label: 'Status', render: (m) => statusBadge(m.status) }
          ],
          rows: manpower,
          emptyTitle: 'No manpower requests yet',
          emptyMessage: 'Businesses can submit structured manpower requirements here.'
        })
      ]));
    }

    // Jobs Board
    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [el('h2', { text: 'Employment Opportunities' })]),
      renderTable({
        caption: 'Employment opportunities',
        columns: [
          { label: 'Job ID', key: 'jobId' },
          { label: 'Title', key: 'title' },
          { label: 'Location', key: 'workLocation' },
          { label: 'Hours / Duration', render: (j) => `${j.workingHours} (${j.durationDays}d)` },
          { label: 'Worker Wage', render: (j) => formatCurrency(j.workerWage, j.currency) },
          { label: 'Slots', render: (j) => `${j.workersAssigned}/${j.workersNeeded}` },
          { label: 'Status', render: (j) => statusBadge(j.status) },
          {
            label: 'Action',
            render: (j) => {
              if (!isWorker || j.status !== 'Open') return '—';
              return el('button', {
                type: 'button', className: 'btn btn-primary btn-sm', text: 'Apply',
                onClick: () => makeFormModal(`Apply for ${j.title}`, [
                  { type: 'info', text: `Transparent wage: ${formatCurrency(j.workerWage, j.currency)} per shift. Conditions: ${j.safetyConditions}` },
                  { name: 'coverNote', label: 'Availability & Experience Note', type: 'textarea', placeholder: 'Confirm your availability for these shift hours' }
                ], 'Submit Voluntary Application', async (data) => {
                  await global.F2W_API.call('jobs.apply', { jobId: j.jobId, coverNote: data.coverNote });
                  showToast('Application submitted.', 'success');
                  rerender();
                })
              });
            }
          }
        ],
        rows: jobs,
        emptyTitle: 'No employment opportunities posted yet',
        emptyMessage: 'Published employer jobs with transparent wage terms will appear here.'
      })
    ]));

    // Applications Table
    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [el('h2', { text: 'Applications' })]),
      renderTable({
        caption: 'Job applications',
        columns: [
          { label: 'Application ID', key: 'applicationId' },
          { label: 'Job ID', key: 'jobId' },
          { label: 'Worker ID', key: 'workerId' },
          { label: 'Note', key: 'coverNote' },
          { label: 'Status', render: (a) => statusBadge(a.status) },
          {
            label: 'Action',
            render: (a) => {
              if (!isEmployerOrAdmin || a.status !== 'Applied') return '—';
              return el('button', {
                type: 'button', className: 'btn btn-primary btn-sm', text: 'Select & Assign',
                onClick: async () => {
                  const ok = await confirmDialog('Assign Worker', `Assign worker ${a.workerId} to job ${a.jobId}?`, 'Assign Worker');
                  if (!ok) return;
                  await global.F2W_API.call('assignments.create', { applicationId: a.applicationId });
                  showToast('Worker assigned.', 'success');
                  rerender();
                }
              });
            }
          }
        ],
        rows: apps,
        emptyTitle: 'No applications yet',
        emptyMessage: 'Worker applications to published jobs appear here.'
      })
    ]));

    // Assignments & Attendance / Completion
    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [el('h2', { text: 'Assignments & Work Verification' })]),
      renderTable({
        caption: 'Worker assignments',
        columns: [
          { label: 'Assignment ID', key: 'assignmentId' },
          { label: 'Job ID', key: 'jobId' },
          { label: 'Worker ID', key: 'workerId' },
          { label: 'Agreed Wage', render: (a) => formatCurrency(a.agreedWorkerWage) },
          { label: 'Status', render: (a) => statusBadge(a.status) },
          {
            label: 'Actions',
            render: (a) => {
              const wrap = el('div', { className: 'toolbar-actions' });
              if (isWorker && a.status === 'Assigned') {
                wrap.appendChild(el('button', {
                  type: 'button', className: 'btn btn-outline btn-sm', text: 'Log Attendance',
                  onClick: () => makeFormModal('Submit Shift Attendance', [
                    { name: 'workDate', label: 'Work Date', type: 'date', value: new Date().toISOString().slice(0, 10), required: true },
                    { name: 'hoursWorked', label: 'Hours Worked', type: 'number', min: '0.5', max: '16', step: '0.5', value: '8', required: true },
                    { name: 'workerNotes', label: 'Shift Notes', type: 'textarea' }
                  ], 'Submit Attendance', async (data) => {
                    await global.F2W_API.call('attendance.log', { assignmentId: a.assignmentId, ...data });
                    showToast('Attendance logged.', 'success');
                    rerender();
                  })
                }));
              }
              if (isEmployerOrAdmin && a.status === 'Assigned') {
                wrap.appendChild(el('button', {
                  type: 'button', className: 'btn btn-primary btn-sm', text: 'Verify Completion',
                  onClick: () => makeFormModal('Verify Work Completion & Create Payment', [
                    { type: 'info', text: `Verifying completion creates a payment obligation of ${formatCurrency(a.agreedClientRate)} (${formatCurrency(a.agreedWorkerWage)} worker + ${formatCurrency(a.agreedNgoAllocation)} NGO allocation).` },
                    { name: 'transactionReference', label: 'Initial Reference (Optional)', placeholder: 'UTR / Receipt ID if already initiated' },
                    { name: 'notes', label: 'Verification Notes', type: 'textarea', value: 'Work shift completed satisfactorily.' }
                  ], 'Verify & Record Obligation', async (data) => {
                    await global.F2W_API.call('payment.verifyCompletion', { assignmentId: a.assignmentId, ...data });
                    showToast('Completion verified and payment obligation recorded.', 'success');
                    rerender();
                  })
                }));
              }
              return wrap.childNodes.length ? wrap : '—';
            }
          }
        ],
        rows: assignments,
        emptyTitle: 'No assignments yet',
        emptyMessage: 'Selected applicants become active work assignments here.'
      })
    ]));
  }

  // ==========================================================================
  // 4. FINANCIAL & APPEND-ONLY PAYMENT LEDGER MODULE
  // ==========================================================================
  async function renderPayments(root, user, rerender) {
    const canVerify = [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN].includes(user.role);
    const payRes = await global.F2W_API.call('payments.list', { pageSize: 50 });
    const payments = payRes.data.items || [];

    let ledgerEntries = [];
    if (canVerify) {
      const ledRes = await global.F2W_API.call('payment.ledger', { pageSize: 50 });
      ledgerEntries = ledRes.data.items || [];
    }

    root.appendChild(el('div', { className: 'alert' }, [
      el('strong', { text: 'Pilot Payment Governance: ' }),
      document.createTextNode('Payment records use authorized manual verification and an append-only PaymentLedger. Updating a record logs verified settlement rather than claiming an automated bank transfer occurred.')
    ]));

    const payColumns = [
      { label: 'Payment ID', key: 'paymentId' },
      { label: 'Assignment', key: 'assignmentId' },
      { label: 'Client Amt', render: (p) => formatCurrency(p.clientAmount, p.currency) },
      { label: 'Worker Amt', render: (p) => formatCurrency(p.workerAmount, p.currency) },
      { label: 'NGO Alloc', render: (p) => formatCurrency(p.ngoAllocationAmount, p.currency) },
      { label: 'Reference', key: 'transactionReference' },
      { label: 'Status', render: (p) => statusBadge(p.status) }
    ];

    if (canVerify) {
      payColumns.push({
        label: 'Verify',
        render: (p) => el('button', {
          type: 'button', className: 'btn btn-outline btn-sm', text: 'Update Status',
          onClick: () => makeFormModal(`Verify Payment ${p.paymentId}`, [
            {
              name: 'status', label: 'New Payment Status', type: 'select', required: true, value: p.status,
              options: ['Pending', 'Awaiting Verification', 'Approved', 'Processing', 'Paid', 'Failed', 'Refunded', 'Disputed']
            },
            { name: 'transactionReference', label: 'Transaction Reference (Required for Paid)', value: p.transactionReference || '', placeholder: 'Bank / UPI Ref ID' },
            { name: 'notes', label: 'Audit Notes', type: 'textarea', required: true, value: 'Verified manually by authorized coordinator.' }
          ], 'Record Ledger Entry', async (data) => {
            await global.F2W_API.call('payment.updateStatus', { paymentId: p.paymentId, ...data });
            showToast('Payment status updated and appended to ledger.', 'success');
            rerender();
          })
        })
      });
    }

    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [
        el('h2', { text: 'Payment Obligations & Statements' }),
        el('button', {
          type: 'button', className: 'btn btn-outline btn-sm', text: 'Export CSV Reconciliation',
          onClick: () => downloadCsv('food2work-payments.csv', [
            { label: 'Payment ID', key: 'paymentId' },
            { label: 'Assignment ID', key: 'assignmentId' },
            { label: 'Worker ID', key: 'workerId' },
            { label: 'Client Amount', key: 'clientAmount' },
            { label: 'Worker Amount', key: 'workerAmount' },
            { label: 'NGO Allocation', key: 'ngoAllocationAmount' },
            { label: 'Status', key: 'status' },
            { label: 'Reference', key: 'transactionReference' },
            { label: 'Created At', key: 'createdAt' }
          ], payments)
        })
      ]),
      renderTable({
        caption: 'Payment obligations',
        columns: payColumns,
        rows: payments,
        emptyTitle: 'No payment obligations yet',
        emptyMessage: 'Verified work completions generate payment obligations here.'
      })
    ]));

    if (canVerify) {
      root.appendChild(el('section', { className: 'panel-card' }, [
        el('div', { className: 'panel-head' }, [el('h2', { text: 'Immutable Append-Only PaymentLedger' })]),
        renderTable({
          caption: 'Append-only payment ledger',
          columns: [
            { label: 'Ledger ID', key: 'ledgerId' },
            { label: 'Payment ID', key: 'paymentId' },
            { label: 'Entry Type', key: 'entryType' },
            { label: 'Transition', render: (l) => `${l.previousStatus} -> ${l.newStatus}` },
            { label: 'Worker Amt', render: (l) => formatCurrency(l.workerAmount, l.currency) },
            { label: 'Reference', key: 'transactionReference' },
            { label: 'Actor', key: 'actorUserId' },
            { label: 'Timestamp', render: (l) => formatDate(l.createdAt) }
          ],
          rows: ledgerEntries,
          emptyTitle: 'No ledger entries yet',
          emptyMessage: 'Every financial event appends a permanent audit entry here.'
        })
      ]));
    }
  }

  // ==========================================================================
  // 5. DONATIONS & VOLUNTEERS
  // ==========================================================================
  async function renderDonations(root, user, rerender) {
    const canVerify = [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN].includes(user.role);
    const [donRes, pubRes] = await Promise.all([
      global.F2W_API.call('donations.list', { pageSize: 50 }),
      global.F2W_API.call('donations.publicSummary', {}, { skipAuth: true })
    ]);
    const donations = donRes.data.items || [];
    const pub = pubRes.data || {};

    root.appendChild(renderKpis([
      { label: 'Platform Verified Donations', value: pub.verifiedCount ?? 0 },
      { label: 'Platform Verified Amount', value: formatCurrency(pub.totalVerifiedAmount || 0) }
    ]));

    const cols = [
      { label: 'Donation ID', key: 'donationId' },
      { label: 'Donor', key: 'donorName' },
      { label: 'Purpose', key: 'purpose' },
      { label: 'Amount', render: (d) => formatCurrency(d.amount, d.currency) },
      { label: 'Reference', key: 'paymentReference' },
      { label: 'Status', render: (d) => statusBadge(d.verificationStatus) },
      { label: 'Date', render: (d) => formatDate(d.createdAt) }
    ];

    if (canVerify) {
      cols.push({
        label: 'Verify',
        render: (d) => d.verificationStatus === 'Pending Verification'
          ? el('div', { className: 'toolbar-actions' }, [
              el('button', {
                type: 'button', className: 'btn btn-primary btn-sm', text: 'Verify',
                onClick: async () => {
                  await global.F2W_API.call('donation.verify', { donationId: d.donationId, verificationStatus: 'Verified' });
                  showToast('Donation verified.', 'success');
                  rerender();
                }
              }),
              el('button', {
                type: 'button', className: 'btn btn-danger btn-sm', text: 'Reject',
                onClick: async () => {
                  await global.F2W_API.call('donation.verify', { donationId: d.donationId, verificationStatus: 'Rejected' });
                  showToast('Donation marked rejected.', 'info');
                  rerender();
                }
              })
            ])
          : '—'
      });
    }

    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [
        el('h2', { text: 'Donation Records' }),
        el('button', {
          type: 'button', className: 'btn btn-primary btn-sm', text: 'Record Donation',
          onClick: () => makeFormModal('Submit Donation Record', [
            { type: 'info', text: 'Never enter UPI PINs, banking passwords, or card CVVs. Provide only your transfer reference ID.' },
            { name: 'donorName', label: 'Donor Name', value: user.fullName, required: true },
            { name: 'regionId', label: 'Region ID', value: user.regionId || 'REG-OD', required: true },
            { name: 'purpose', label: 'Donation Purpose', required: true, placeholder: 'Food Assistance / Worker Welfare / General Pilot' },
            { name: 'amount', label: 'Amount (INR)', type: 'number', min: '1', step: '1', required: true },
            { name: 'paymentReference', label: 'Transaction / Receipt Reference', required: true },
            { name: 'notes', label: 'Notes', type: 'textarea' }
          ], 'Submit Donation Record', async (data) => {
            await global.F2W_API.call('donation.create', data);
            showToast('Donation record submitted for verification.', 'success');
            rerender();
          })
        })
      ]),
      renderTable({
        caption: 'Donations',
        columns: cols,
        rows: donations,
        emptyTitle: 'No donations recorded yet',
        emptyMessage: 'Submitted donation records and their verification states appear here.'
      })
    ]));
  }

  async function renderVolunteers(root, user, rerender) {
    const canCreate = [ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(user.role);
    const res = await global.F2W_API.call('volunteer.activity.list', { pageSize: 50 });
    const acts = res.data.items || [];

    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [
        el('h2', { text: 'Volunteer Activities & Participation' }),
        canCreate ? el('button', {
          type: 'button', className: 'btn btn-primary btn-sm', text: 'Create Activity',
          onClick: () => makeFormModal('Create Volunteer Activity', [
            user.ngoId ? { type: 'info', text: `NGO Scope: ${user.ngoId}` } : { name: 'ngoId', label: 'NGO ID', required: true, placeholder: 'NGO-...' },
            { name: 'title', label: 'Activity Title', required: true },
            { name: 'description', label: 'Description', type: 'textarea', required: true },
            { name: 'activityDate', label: 'Date', type: 'date', required: true },
            { name: 'hoursPlanned', label: 'Planned Hours', type: 'number', min: '1', value: '4', required: true }
          ], 'Publish Activity', async (data) => {
            await global.F2W_API.call('volunteer.activity.create', data);
            showToast('Volunteer activity created.', 'success');
            rerender();
          })
        }) : null
      ]),
      renderTable({
        caption: 'Volunteer activities',
        columns: [
          { label: 'Activity ID', key: 'activityId' },
          { label: 'Title', key: 'title' },
          { label: 'NGO', key: 'ngoId' },
          { label: 'Date', key: 'activityDate' },
          { label: 'Hours', key: 'hoursPlanned' },
          { label: 'Status', render: (a) => statusBadge(a.participationStatus) },
          {
            label: 'Action',
            render: (a) => {
              if (user.role === ROLES.VOLUNTEER && a.participationStatus === 'Open') {
                return el('button', {
                  type: 'button', className: 'btn btn-primary btn-sm', text: 'Join',
                  onClick: async () => {
                    await global.F2W_API.call('volunteer.activity.join', { activityId: a.activityId });
                    showToast('Joined volunteer activity!', 'success');
                    rerender();
                  }
                });
              }
              return '—';
            }
          }
        ],
        rows: acts,
        emptyTitle: 'No volunteer activities yet',
        emptyMessage: 'Partner NGOs can publish community support activities here.'
      })
    ]));
  }

  // ==========================================================================
  // 6. NOTIFICATIONS & SUPPORT TICKETS
  // ==========================================================================
  async function renderNotifications(root, user, rerender) {
    const res = await global.F2W_API.call('notifications.list', { pageSize: 50 });
    const items = res.data.items || [];
    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [el('h2', { text: 'Notifications' })]),
      renderTable({
        caption: 'User notifications',
        columns: [
          { label: 'Title', key: 'title' },
          { label: 'Message', key: 'message' },
          { label: 'Category', key: 'category' },
          { label: 'Status', render: (n) => statusBadge(n.isRead === 'true' ? 'Read' : 'Unread') },
          { label: 'Date', render: (n) => formatDate(n.createdAt) },
          {
            label: 'Action',
            render: (n) => n.isRead === 'true' ? '—' : el('button', {
              type: 'button', className: 'btn btn-outline btn-sm', text: 'Mark Read',
              onClick: async () => {
                await global.F2W_API.call('notifications.markRead', { notificationId: n.notificationId });
                rerender();
              }
            })
          }
        ],
        rows: items,
        emptyTitle: 'No notifications',
        emptyMessage: 'Updates on your requests, assignments, and verifications appear here.'
      })
    ]));
  }

  async function renderSupport(root, user, rerender) {
    const canResolve = [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN].includes(user.role);
    const res = await global.F2W_API.call('tickets.list', { pageSize: 50 });
    const tickets = res.data.items || [];

    const cols = [
      { label: 'Ticket ID', key: 'ticketId' },
      { label: 'Category', key: 'category' },
      { label: 'Subject', key: 'subject' },
      { label: 'Priority', key: 'priority' },
      { label: 'Status', render: (t) => statusBadge(t.status) },
      { label: 'Resolution', key: 'resolutionNotes' }
    ];

    if (canResolve) {
      cols.push({
        label: 'Action',
        render: (t) => t.status === 'Closed' ? '—' : el('button', {
          type: 'button', className: 'btn btn-outline btn-sm', text: 'Resolve',
          onClick: () => makeFormModal(`Resolve Ticket ${t.ticketId}`, [
            { name: 'status', label: 'Status', type: 'select', options: ['In Progress', 'Resolved', 'Closed'], value: 'Resolved' },
            { name: 'resolutionNotes', label: 'Resolution Notes', type: 'textarea', required: true }
          ], 'Update Ticket', async (data) => {
            await global.F2W_API.call('tickets.resolve', { ticketId: t.ticketId, ...data });
            showToast('Support ticket updated.', 'success');
            rerender();
          })
        })
      });
    }

    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [
        el('h2', { text: 'Support & Grievance Tickets' }),
        el('button', {
          type: 'button', className: 'btn btn-primary btn-sm', text: 'Raise Support Ticket',
          onClick: () => makeFormModal('Raise Support Ticket', [
            { name: 'category', label: 'Category', type: 'select', options: ['Food Assistance', 'Employment / Wages', 'Account Access', 'Safety / Grievance', 'Other'] },
            { name: 'priority', label: 'Priority', type: 'select', options: ['Normal', 'High', 'Urgent', 'Low'] },
            { name: 'subject', label: 'Subject', required: true },
            { name: 'description', label: 'Description', type: 'textarea', required: true }
          ], 'Submit Ticket', async (data) => {
            await global.F2W_API.call('tickets.create', data);
            showToast('Support ticket created.', 'success');
            rerender();
          })
        })
      ]),
      renderTable({
        caption: 'Support tickets',
        columns: cols,
        rows: tickets,
        emptyTitle: 'No support tickets',
        emptyMessage: 'Use "Raise Support Ticket" to report any issue or request assistance.'
      })
    ]));
  }

  // ==========================================================================
  // 7. ADMINISTRATION (USERS, NGOs, AUDIT LOGS & CONFIG)
  // ==========================================================================
  async function renderAdmin(root, user, rerender) {
    const isSuper = user.role === ROLES.SUPER_ADMIN;
    const canCreateNgo = [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN].includes(user.role);
    const canCreateUser = [ROLES.SUPER_ADMIN, ROLES.NGO_ADMIN].includes(user.role);

    const [usersRes, ngosRes, auditRes, cfgRes] = await Promise.all([
      global.F2W_API.call('users.list', { pageSize: 50 }),
      global.F2W_API.call('ngos.list', { pageSize: 50 }),
      global.F2W_API.call('audit.list', { pageSize: 50 }),
      isSuper ? global.F2W_API.call('config.get') : Promise.resolve(null)
    ]);

    const users = usersRes.data.items || [];
    const ngos = ngosRes.data.items || [];
    const audits = auditRes.data.items || [];
    const configs = cfgRes ? (cfgRes.data.items || []) : [];

    // Users Panel
    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [
        el('h2', { text: 'Scoped User Management' }),
        canCreateUser ? el('button', {
          type: 'button', className: 'btn btn-primary btn-sm', text: 'Create Staff / Admin User',
          onClick: () => {
            const roleOpts = isSuper
              ? [ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN, ROLES.NGO_STAFF, ROLES.SUPER_ADMIN]
              : [ROLES.NGO_STAFF];
            makeFormModal('Create Authorized Account', [
              { name: 'fullName', label: 'Full Name', required: true },
              { name: 'email', label: 'Email', type: 'email', required: true },
              { name: 'phone', label: 'Phone', type: 'tel' },
              { name: 'role', label: 'Role', type: 'select', options: roleOpts, required: true },
              { name: 'regionId', label: 'Region ID', value: user.regionId || 'REG-OD', required: true },
              { name: 'ngoId', label: 'NGO ID (Required for NGO roles)', value: user.ngoId || '' },
              { name: 'password', label: 'Temporary Password (8+ chars, upper/lower/digit)', type: 'password', required: true }
            ], 'Create Account', async (data) => {
              await global.F2W_API.call('users.createPrivileged', data);
              showToast('Authorized user created.', 'success');
              rerender();
            });
          }
        }) : null
      ]),
      renderTable({
        caption: 'Users',
        columns: [
          { label: 'User ID', key: 'userId' },
          { label: 'Name', key: 'fullName' },
          { label: 'Email', key: 'email' },
          { label: 'Role', key: 'role' },
          { label: 'Region', key: 'regionId' },
          { label: 'Status', render: (u) => statusBadge(u.status) },
          {
            label: 'Action',
            render: (u) => {
              if (u.userId === user.userId) return 'Current';
              const nextStatus = u.status === 'Active' ? 'Suspended' : 'Active';
              return el('button', {
                type: 'button', className: 'btn btn-outline btn-sm',
                text: u.status === 'Active' ? 'Suspend' : 'Activate',
                onClick: async () => {
                  const ok = await confirmDialog('Update Account Status', `Change ${u.fullName} status to ${nextStatus}?`, 'Confirm', nextStatus !== 'Active');
                  if (!ok) return;
                  await global.F2W_API.call('users.updateStatus', { userId: u.userId, status: nextStatus });
                  showToast('User status updated.', 'success');
                  rerender();
                }
              });
            }
          }
        ],
        rows: users,
        emptyTitle: 'No users in scope',
        emptyMessage: 'Users in your authorized scope appear here.'
      })
    ]));

    // Partner NGOs Panel
    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [
        el('h2', { text: 'Partner NGOs' }),
        canCreateNgo ? el('button', {
          type: 'button', className: 'btn btn-outline btn-sm', text: 'Register Partner NGO',
          onClick: () => makeFormModal('Add Partner NGO', [
            { name: 'name', label: 'NGO Name', required: true },
            { name: 'regionId', label: 'Region ID', value: user.regionId || 'REG-OD', required: true },
            { name: 'cityId', label: 'City ID', value: user.cityId || 'CTY-BBI', required: true },
            { name: 'contactName', label: 'Primary Contact Name', required: true },
            { name: 'contactEmail', label: 'Contact Email', type: 'email', required: true },
            { name: 'contactPhone', label: 'Contact Phone', type: 'tel', required: true },
            { name: 'focusAreas', label: 'Focus Areas', value: 'Food Assistance, Livelihood Support' }
          ], 'Create NGO', async (data) => {
            await global.F2W_API.call('ngos.create', data);
            showToast('Partner NGO created.', 'success');
            rerender();
          })
        }) : null
      ]),
      renderTable({
        caption: 'Partner NGOs',
        columns: [
          { label: 'NGO ID', key: 'ngoId' },
          { label: 'Name', key: 'name' },
          { label: 'Region', key: 'regionId' },
          { label: 'Contact', key: 'contactName' },
          { label: 'Status', render: (n) => statusBadge(n.status) }
        ],
        rows: ngos,
        emptyTitle: 'No partner NGOs yet',
        emptyMessage: 'Authorized administrators can onboard partner NGOs here.'
      })
    ]));

    // Audit Logs
    root.appendChild(el('section', { className: 'panel-card' }, [
      el('div', { className: 'panel-head' }, [el('h2', { text: 'Security & Operations Audit Logs' })]),
      renderTable({
        caption: 'Audit logs',
        columns: [
          { label: 'Time', render: (a) => formatDate(a.createdAt) },
          { label: 'Actor', render: (a) => `${a.actorUserId} (${a.actorRole})` },
          { label: 'Action', key: 'action' },
          { label: 'Resource', render: (a) => `${a.resourceType} ${a.resourceId}` },
          { label: 'Outcome', render: (a) => statusBadge(a.outcome) },
          { label: 'Details', key: 'details' }
        ],
        rows: audits,
        emptyTitle: 'No audit logs yet',
        emptyMessage: 'All privileged and security events are recorded here.'
      })
    ]));

    // Super Admin Config & DB Health
    if (isSuper) {
      root.appendChild(el('section', { className: 'panel-card' }, [
        el('div', { className: 'panel-head' }, [
          el('h2', { text: 'Platform Configuration & Schema Health' }),
          el('button', {
            type: 'button', className: 'btn btn-outline btn-sm', text: 'Verify / Repair DB Schema',
            onClick: async () => {
              const res = await global.F2W_API.call('system.init');
              showToast(`Database schema verified (${res.data.totalWorksheets} worksheets).`, 'success');
            }
          })
        ]),
        renderTable({
          caption: 'AppConfig settings',
          columns: [
            { label: 'Key', key: 'configKey' },
            { label: 'Value', key: 'configValue' },
            { label: 'Category', key: 'category' },
            { label: 'Description', key: 'description' },
            {
              label: 'Edit',
              render: (c) => el('button', {
                type: 'button', className: 'btn btn-outline btn-sm', text: 'Update',
                onClick: () => makeFormModal(`Update ${c.configKey}`, [
                  { type: 'info', text: c.description },
                  { name: 'configValue', label: 'Value', value: c.configValue, required: true }
                ], 'Save Config', async (data) => {
                  await global.F2W_API.call('config.update', { configKey: c.configKey, configValue: data.configValue });
                  showToast('Configuration updated.', 'success');
                  rerender();
                })
              })
            }
          ],
          rows: configs
        })
      ]));
    }
  }

  global.F2W_VIEWS = {
    ROLES,
    renderOverview,
    renderFood,
    renderEmployment,
    renderPayments,
    renderDonations,
    renderVolunteers,
    renderNotifications,
    renderSupport,
    renderAdmin
  };
})(window);
