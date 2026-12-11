import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const baseUrlArg = args.find((a) => a.startsWith('--base-url='));
const BASE_URL = (baseUrlArg ? baseUrlArg.split('=')[1] : 'https://food2work.github.io/Food2Work').replace(/\/+$/, '');
const ROOT_DIR = path.resolve(process.cwd());

const NAV_ITEMS = [
  { id: 'home', label: 'Home', rootHref: './index.html', docsHref: '../index.html' },
  { id: 'about', label: 'About', rootHref: './docs/about.html', docsHref: './about.html' },
  { id: 'mission', label: 'Our Mission', rootHref: './docs/mission.html', docsHref: './mission.html' },
  { id: 'food', label: 'Food Assistance', rootHref: './docs/food-assistance.html', docsHref: './food-assistance.html' },
  { id: 'employment', label: 'Employment', rootHref: './docs/employment.html', docsHref: './employment.html' },
  { id: 'workers', label: 'For Workers', rootHref: './docs/workers.html', docsHref: './workers.html' },
  { id: 'employers', label: 'For Employers', rootHref: './docs/employers.html', docsHref: './employers.html' },
  { id: 'ngos', label: 'NGO Partners', rootHref: './docs/ngos.html', docsHref: './ngos.html' },
  { id: 'donors', label: 'Donations', rootHref: './docs/donors.html', docsHref: './donors.html' },
  { id: 'volunteers', label: 'Volunteer', rootHref: './docs/volunteers.html', docsHref: './volunteers.html' },
  { id: 'contact', label: 'Contact', rootHref: './docs/contact.html', docsHref: './contact.html' },
  { id: 'signin', label: 'Sign In', rootHref: './app/index.html', docsHref: '../app/index.html', isCta: true }
];

function renderPage({
  relPath,
  navId,
  title,
  description,
  eyebrow,
  heroTitle,
  heroLead,
  heroActionsHtml,
  heroPanelHtml,
  mainHtml,
  isRoot = false,
  noIndex = false
}) {
  const prefix = isRoot ? './' : '../';
  const canonicalUrl = relPath === 'index.html' ? `${BASE_URL}/` : `${BASE_URL}/${relPath}`;
  const ogImage = `${BASE_URL}/assets/images/icon-512.png`;

  const navLinks = NAV_ITEMS.map((item) => {
    const href = isRoot ? item.rootHref : item.docsHref;
    const currentAttr = item.id === navId ? ' aria-current="page"' : '';
    const clsAttr = item.isCta ? ' class="nav-cta"' : '';
    return `          <li><a href="${href}"${clsAttr}${currentAttr}>${item.label}</a></li>`;
  }).join('\n');

  const schemaJson = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Food2Work',
    alternateName: 'Food2Work — Work. Dignity. Opportunity.',
    url: `${BASE_URL}/`,
    description: description,
    creator: {
      '@type': 'Person',
      name: 'A. Sairam Kumar Patro',
      url: 'https://www.itsairamkumar.com/'
    }
  });

  const heroSection = heroPanelHtml
    ? `<section class="hero">
      <div class="container hero-grid">
        <div>
          <span class="eyebrow">${eyebrow}</span>
          <h1 id="main-heading" tabindex="-1">${heroTitle}</h1>
          <p class="lead">${heroLead}</p>
          <div class="hero-actions">${heroActionsHtml}</div>
        </div>
        <aside class="hero-panel" aria-label="Core platform commitments">
          ${heroPanelHtml}
        </aside>
      </div>
    </section>`
    : `<section class="hero hero-compact">
      <div class="container">
        <span class="eyebrow">${eyebrow}</span>
        <h1 id="main-heading" tabindex="-1">${heroTitle}</h1>
        <p class="lead">${heroLead}</p>
        ${heroActionsHtml ? `<div class="hero-actions">${heroActionsHtml}</div>` : ''}
      </div>
    </section>`;

  return `<!DOCTYPE html>
<html lang="en-IN" data-root-prefix="${prefix}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <meta name="author" content="A. Sairam Kumar Patro">
  ${noIndex ? '<meta name="robots" content="noindex, follow">' : '<meta name="robots" content="index, follow">'}
  <meta name="theme-color" content="#0F172A">
  <link rel="canonical" href="${canonicalUrl}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Food2Work">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${canonicalUrl}">
  <meta property="og:image" content="${ogImage}">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${ogImage}">
  <link rel="icon" type="image/png" href="${prefix}assets/images/favicon.png">
  <link rel="apple-touch-icon" href="${prefix}assets/images/apple-touch-icon.png">
  <link rel="manifest" href="${prefix}manifest.webmanifest">
  <link rel="stylesheet" href="${prefix}assets/css/styles.css">
  <script type="application/ld+json">${schemaJson}</script>
  <script src="${prefix}assets/js/main.js" defer></script>
</head>
<body>
  <a href="#main-heading" class="skip-link visually-hidden">Skip to main content</a>

  <div class="status-strip">
    <div class="container">
      <span>India-First Pilot &bull; Work. Dignity. Opportunity.</span>
      <span id="network-status-text" role="status" aria-live="polite">Online — Static public resources ready</span>
    </div>
  </div>

  <header class="site-header">
    <div class="container header-inner">
      <a class="site-logo" href="${prefix}index.html">
        <img src="${prefix}assets/images/logo.svg" alt="" width="34" height="34">
        <span>Food2Work</span>
      </a>
      <nav class="site-nav" aria-label="Primary">
        <button class="menu-button" type="button" popovertarget="site-menu" popovertargetaction="toggle" aria-controls="site-menu">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
          <span>Menu</span>
        </button>
        <ul id="site-menu" class="site-menu" popover="auto">
${navLinks}
        </ul>
      </nav>
    </div>
  </header>

  <main>
    ${heroSection}
${mainHtml}
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <h2>Food2Work</h2>
          <p>Work. Dignity. Opportunity.</p>
          <p>A lightweight, hybrid serverless social impact platform built for India-first community food security and dignified voluntary employment.</p>
        </div>
        <div>
          <h3>Programs</h3>
          <ul class="footer-links">
            <li><a href="${prefix}docs/food-assistance.html">Food Assistance</a></li>
            <li><a href="${prefix}docs/employment.html">Employment &amp; Manpower</a></li>
            <li><a href="${prefix}docs/how-it-works.html">How It Works</a></li>
            <li><a href="${prefix}docs/donors.html">Donations &amp; Transparency</a></li>
            <li><a href="${prefix}docs/volunteers.html">Volunteer Coordination</a></li>
          </ul>
        </div>
        <div>
          <h3>Ecosystem</h3>
          <ul class="footer-links">
            <li><a href="${prefix}docs/workers.html">For Workers</a></li>
            <li><a href="${prefix}docs/employers.html">For Employers</a></li>
            <li><a href="${prefix}docs/ngos.html">NGO Partners</a></li>
            <li><a href="${prefix}app/index.html">Application Portal</a></li>
            <li><a href="${prefix}docs/documentation.html">Technical Docs</a></li>
          </ul>
        </div>
        <div>
          <h3>Governance &amp; Creator</h3>
          <ul class="footer-links">
            <li><a href="${prefix}docs/about.html">About &amp; Attribution</a></li>
            <li><a href="${prefix}docs/privacy.html">Privacy Policy</a></li>
            <li><a href="${prefix}docs/terms.html">Terms &amp; Conditions</a></li>
            <li><a href="${prefix}docs/contact.html">Contact &amp; Support</a></li>
            <li><a href="https://www.itsairamkumar.com/" target="_blank" rel="noopener noreferrer">A. Sairam Kumar Patro</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <span>&copy; 2026 Food2Work. An Original Social Impact Initiative by A. Sairam Kumar Patro.</span>
        <span>Creator website: <a href="https://www.itsairamkumar.com/" target="_blank" rel="noopener noreferrer">itsairamkumar.com</a></span>
      </div>
    </div>
  </footer>
</body>
</html>
`;
}

const PAGES = [
  {
    relPath: 'index.html',
    isRoot: true,
    navId: 'home',
    title: 'Food2Work — Work. Dignity. Opportunity. | Social Impact Platform',
    description: 'Food2Work connects non-conditional food assistance, voluntary dignified employment, businesses, NGOs, donors, and volunteers in a hybrid serverless ecosystem.',
    eyebrow: 'India-First Social Impact Pilot',
    heroTitle: 'Work. Dignity. Opportunity.',
    heroLead: 'Connecting accessible, non-conditional food assistance and voluntary, transparently paid employment with verified NGOs, businesses, donors, and volunteers.',
    heroActionsHtml: `<a class="btn btn-light" href="./app/index.html#register">Open Application Portal</a>
          <a class="btn btn-outline-light" href="./docs/how-it-works.html">How It Works</a>`,
    heroPanelHtml: `<h2>Non-Negotiable Dignity Principles</h2>
          <ul class="hero-list">
            <li><strong>Human dignity first:</strong> Every beneficiary, worker, and partner is treated with respect.</li>
            <li><strong>Strict separation:</strong> Food assistance is never conditional on performing work.</li>
            <li><strong>Voluntary work only:</strong> Adults freely choose jobs with clear pay and safety terms upfront.</li>
            <li><strong>Server-enforced security:</strong> Role-based access and append-only financial audit trails.</li>
          </ul>`,
    mainHtml: `
    <section class="section">
      <div class="container">
        <div class="section-header">
          <h2>Two Independent Pillars, One Accountable Ecosystem</h2>
          <p>Food2Work separates food security from employment so vulnerable households receive immediate nourishment without coercion while adults seeking income access fair work opportunities.</p>
        </div>
        <div class="card-grid">
          <article class="card">
            <span class="badge badge-success">Module 1 &bull; Independent</span>
            <h3>Food Assistance</h3>
            <p>Beneficiaries register simply, submit food assistance requests, and receive verified distributions from partner NGOs with inventory tracking and duplicate-request protection.</p>
            <div class="card-action"><a class="btn btn-outline" href="./docs/food-assistance.html">Explore Food Assistance</a></div>
          </article>
          <article class="card">
            <span class="badge">Module 2 &bull; Voluntary</span>
            <h3>Employment &amp; Manpower</h3>
            <p>Employers submit verified manpower requests and publish clear job terms. Workers apply voluntarily, log attendance, and view transparent payout breakdowns before accepting.</p>
            <div class="card-action"><a class="btn btn-outline" href="./docs/employment.html">Explore Employment</a></div>
          </article>
        </div>
      </div>
    </section>

    <section class="section section-surface">
      <div class="container">
        <div class="section-header">
          <h2>Role-Specific Portals</h2>
          <p>Every participant enters through a dedicated workflow enforced server-side by our Google Apps Script RBAC engine.</p>
        </div>
        <div class="card-grid">
          <article class="card">
            <h3>For Beneficiaries</h3>
            <p>Request food assistance independently with minimal personal data and real-time status tracking.</p>
            <div class="card-action"><a href="./app/index.html#register-beneficiary">Request Assistance &rarr;</a></div>
          </article>
          <article class="card">
            <h3>For Workers</h3>
            <p>Create a profile, browse open local shifts, apply, record attendance, and track verified wages.</p>
            <div class="card-action"><a href="./docs/workers.html">Worker Guide &rarr;</a></div>
          </article>
          <article class="card">
            <h3>For Employers</h3>
            <p>Raise manpower requests, select applicants, verify completed work, and track payment obligations.</p>
            <div class="card-action"><a href="./docs/employers.html">Employer Guide &rarr;</a></div>
          </article>
          <article class="card">
            <h3>For NGO Partners</h3>
            <p>Coordinate regional distributions, manage food inventory, verify records, and organize volunteers.</p>
            <div class="card-action"><a href="./docs/ngos.html">NGO Partnership &rarr;</a></div>
          </article>
          <article class="card">
            <h3>For Donors</h3>
            <p>Submit verifiable donation records and access transparent, NGO-level funding summaries.</p>
            <div class="card-action"><a href="./docs/donors.html">Support &amp; Transparency &rarr;</a></div>
          </article>
          <article class="card">
            <h3>For Volunteers</h3>
            <p>Discover community activities across pilot cities and maintain a verified participation log.</p>
            <div class="card-action"><a href="./docs/volunteers.html">Join as Volunteer &rarr;</a></div>
          </article>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="callout">
          <h3>Transparent Pilot Architecture</h3>
          <p>Food2Work uses a lightweight hybrid serverless stack: static public pages and a Progressive Web App on GitHub Pages communicating securely over HTTPS with a 4-file Google Apps Script backend and an automatically initialized 28-table Google Sheets database. <a href="./docs/documentation.html">Read the technical documentation</a>.</p>
        </div>
      </div>
    </section>`
  },
  {
    relPath: 'docs/index.html',
    navId: 'home',
    title: 'Public Information Directory | Food2Work',
    description: 'Browse all Food2Work public program pages, onboarding guides, policies, and technical documentation.',
    eyebrow: 'Directory',
    heroTitle: 'Food2Work Public Information Hub',
    heroLead: 'Access guides for beneficiaries, workers, employers, NGOs, donors, and volunteers, or launch the authenticated application portal.',
    heroActionsHtml: `<a class="btn btn-light" href="../app/index.html">Launch Application Portal</a>`,
    mainHtml: `
    <section class="section">
      <div class="container card-grid">
        <article class="card"><h3>About &amp; Mission</h3><p>Learn about the social vision, principles, and creator attribution.</p><div class="card-action"><a href="./about.html">About Food2Work &rarr;</a></div></article>
        <article class="card"><h3>Food Assistance</h3><p>Understand non-conditional food support and distribution workflows.</p><div class="card-action"><a href="./food-assistance.html">Food Assistance &rarr;</a></div></article>
        <article class="card"><h3>Employment &amp; Wages</h3><p>See voluntary job creation and transparent pilot payment splits.</p><div class="card-action"><a href="./employment.html">Employment &rarr;</a></div></article>
        <article class="card"><h3>Technical Documentation</h3><p>Review the hybrid serverless architecture, 4-file GAS backend, and deployment guide.</p><div class="card-action"><a href="./documentation.html">Documentation &rarr;</a></div></article>
      </div>
    </section>`
  },
  {
    relPath: 'docs/about.html',
    navId: 'about',
    title: 'About Food2Work — Initiative by A. Sairam Kumar Patro',
    description: 'About Food2Work: an original social impact initiative by A. Sairam Kumar Patro addressing food insecurity and dignified employment.',
    eyebrow: 'About the Initiative',
    heroTitle: 'Built for Dignity, Transparency, and Grassroots Reach',
    heroLead: 'Food2Work is an original social impact initiative by A. Sairam Kumar Patro designed for an India-first pilot using low-bandwidth, accessible web technology.',
    heroActionsHtml: `<a class="btn btn-light" href="https://www.itsairamkumar.com/" target="_blank" rel="noopener noreferrer">Visit Creator Website</a>
          <a class="btn btn-outline-light" href="./mission.html">Read Our Mission</a>`,
    mainHtml: `
    <section class="section">
      <div class="container card-grid">
        <article class="card">
          <h3>Initiative Origin &amp; Attribution</h3>
          <p><strong>Food2Work — An Original Social Impact Initiative by A. Sairam Kumar Patro.</strong></p>
          <p>Food2Work was conceived to bridge two urgent community needs without compromising human dignity: reliable access to food assistance and pathways to fair, voluntary daily work.</p>
          <p>Creator website: <a href="https://www.itsairamkumar.com/" target="_blank" rel="noopener noreferrer">https://www.itsairamkumar.com/</a></p>
        </article>
        <article class="card">
          <h3>Why Hybrid Serverless?</h3>
          <p>Grassroots pilots fail when hosting costs or complex infrastructure block NGOs from operating. By pairing GitHub Pages with Google Apps Script and Google Sheets, communities gain a zero-cost, auditable, mobile-first system that initializes its own database automatically.</p>
        </article>
        <article class="card">
          <h3>Honest Pilot Commitment</h3>
          <p>Food2Work publishes only genuine operational metrics from verified records. We make no fabricated claims of unverified partnerships, registrations, or automated payouts during the pilot phase.</p>
        </article>
      </div>
    </section>`
  },
  {
    relPath: 'docs/mission.html',
    navId: 'mission',
    title: 'Our Mission & Core Principles | Food2Work',
    description: 'Explore Food2Work core principles: Work. Dignity. Opportunity., non-conditional food assistance, voluntary work, and transparent financial ledgers.',
    eyebrow: 'Mission & Ethics',
    heroTitle: 'Work. Dignity. Opportunity.',
    heroLead: 'Our mission is to build a structured, accountable digital bridge between vulnerability and self-reliance—without ever conditioning food on labor.',
    heroActionsHtml: `<a class="btn btn-light" href="../app/index.html#register">Participate in Pilot</a>`,
    mainHtml: `
    <section class="section">
      <div class="container">
        <div class="section-header">
          <h2>Eight Fundamental Principles</h2>
          <p>Every technical and operational rule in Food2Work enforces these ethical commitments.</p>
        </div>
        <div class="card-grid">
          <article class="card"><h3>1. Human Dignity First</h3><p>Minimal data collection, respectful interfaces, and protected personal records.</p></article>
          <article class="card"><h3>2. Non-Conditional Food</h3><p>Food assistance is completely independent of worker registration or job acceptance.</p></article>
          <article class="card"><h3>3. Voluntary Employment</h3><p>Adults legally permitted to work freely choose opportunities without coercion.</p></article>
          <article class="card"><h3>4. Transparent Payments</h3><p>Workers see wages, hours, and conditions clearly prior to accepting any assignment.</p></article>
          <article class="card"><h3>5. Clear Manpower Requests</h3><p>Employers follow structured verification and work-completion sign-off workflows.</p></article>
          <article class="card"><h3>6. NGO Visibility</h3><p>Partner NGOs manage regional inventory, allocations, distributions, and volunteers.</p></article>
          <article class="card"><h3>7. Transparent Donations</h3><p>Every donation is tracked with purpose, reference, and verification status.</p></article>
          <article class="card"><h3>8. Audited Privilege</h3><p>All administrative and financial actions require server-side RBAC and audit logging.</p></article>
        </div>
      </div>
    </section>`
  },
  {
    relPath: 'docs/how-it-works.html',
    navId: 'mission',
    title: 'How Food2Work Works — End-to-End Workflows | Food2Work',
    description: 'See how Food2Work coordinates food assistance, voluntary employment, payment verification, and hybrid serverless APIs.',
    eyebrow: 'Operational Workflows',
    heroTitle: 'How the Food2Work Ecosystem Operates',
    heroLead: 'Structured, auditable workflows keep food assistance and employment independent while uniting regional oversight.',
    heroActionsHtml: `<a class="btn btn-light" href="../app/index.html">Open App Portal</a>`,
    mainHtml: `
    <section class="section">
      <div class="container">
        <div class="section-header"><h2>Food Assistance Workflow</h2></div>
        <ol class="steps-list">
          <li><h3>Beneficiary Registers</h3><p>Creates an account with basic household and city information.</p></li>
          <li><h3>Submits Food Request</h3><p>Selects assistance type and urgency with duplicate prevention.</p></li>
          <li><h3>NGO Verification</h3><p>NGO staff verify eligibility and regional NGO Admin approves.</p></li>
          <li><h3>Distribution &amp; Inventory</h3><p>Food allocation deducts inventory atomically and logs completion.</p></li>
        </ol>
      </div>
    </section>
    <section class="section section-surface">
      <div class="container">
        <div class="section-header"><h2>Employment &amp; Payment Workflow</h2></div>
        <ol class="steps-list">
          <li><h3>Manpower Request</h3><p>Verified employer specifies role, location, hours, and transparent wages.</p></li>
          <li><h3>Voluntary Application</h3><p>Adult workers review terms and apply for open shifts.</p></li>
          <li><h3>Assignment &amp; Attendance</h3><p>Selected workers perform work and submit daily shift attendance.</p></li>
          <li><h3>Completion &amp; Ledger</h3><p>Employer verifies completion; immutable PaymentLedger tracks settlement.</p></li>
        </ol>
      </div>
    </section>`
  },
  {
    relPath: 'docs/food-assistance.html',
    navId: 'food',
    title: 'Food Assistance — Non-Conditional Support | Food2Work',
    description: 'Access or coordinate Food2Work non-conditional food assistance requests, NGO inventory tracking, and distribution confirmation.',
    eyebrow: 'Module 1 &bull; Independent',
    heroTitle: 'Accessible, Non-Conditional Food Assistance',
    heroLead: 'Individuals and households can request food assistance without registering as workers or accepting employment.',
    heroActionsHtml: `<a class="btn btn-light" href="../app/index.html#register-beneficiary">Register for Food Assistance</a>
          <a class="btn btn-outline-light" href="../app/index.html#sign-in">Sign In to Track Request</a>`,
    mainHtml: `
    <section class="section">
      <div class="container">
        <div class="callout" style="margin-block-end: 2rem;">
          <h3>Strict Non-Conditionality Guarantee</h3>
          <p>Receiving food assistance through Food2Work never requires work, labor commitments, or job registration. Food Assistance and Employment are separated at both the policy and database-module levels.</p>
        </div>
        <div class="card-grid">
          <article class="card"><h3>Minimal Personal Data</h3><p>Only essential contact, locality, household size, and dietary notes are collected, restricted strictly to authorized regional and NGO personnel.</p></article>
          <article class="card"><h3>Duplicate Prevention</h3><p>Server-side duplicate detection prevents accidental repeat open requests while ensuring urgent needs are surfaced promptly.</p></article>
          <article class="card"><h3>Inventory-Linked Distribution</h3><p>Partner NGOs record distributions directly against verified food inventory batches under concurrent lock protection.</p></article>
        </div>
      </div>
    </section>`
  },
  {
    relPath: 'docs/employment.html',
    navId: 'employment',
    title: 'Employment & Transparent Pilot Wage Model | Food2Work',
    description: 'Learn how Food2Work structures voluntary adult employment, manpower requests, and transparent pilot payment allocations.',
    eyebrow: 'Module 2 &bull; Voluntary',
    heroTitle: 'Dignified, Voluntary Employment Opportunities',
    heroLead: 'Connecting verified businesses with willing adult workers through clear job terms, attendance logs, and an append-only payment ledger.',
    heroActionsHtml: `<a class="btn btn-light" href="../app/index.html#register-worker">Register as Worker</a>
          <a class="btn btn-outline-light" href="../app/index.html#register-employer">Register as Employer</a>`,
    mainHtml: `
    <section class="section">
      <div class="container">
        <div class="section-header">
          <h2>Illustrative Pilot Payment Structure</h2>
          <p>The breakdown below illustrates the proposed pilot allocation per standard shift. Actual rates are transparently published on each job posting before a worker applies.</p>
        </div>
        <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="pilot-pay-caption">
          <table>
            <caption id="pilot-pay-caption">Proposed India-First Pilot Allocation Example (Per Shift)</caption>
            <thead>
              <tr>
                <th scope="col">Allocation Component</th>
                <th scope="col">Illustrative Amount</th>
                <th scope="col">Purpose</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Client manpower payment</td>
                <td>&#8377;550</td>
                <td>Total shift obligation paid by the verified employer/client</td>
              </tr>
              <tr>
                <td>Worker payment</td>
                <td>&#8377;400</td>
                <td>Direct transparent wage earned by the assigned worker</td>
              </tr>
              <tr>
                <td>NGO / platform allocation</td>
                <td>&#8377;150</td>
                <td>Supports local NGO coordination, verification, and social impact operations</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p style="margin-top: 1rem; color: var(--text-secondary); font-size: 0.9rem;">Note: The figures above are an illustrative proposed allocation for the pilot, not a universal mandatory charge. During the pilot phase, payments are tracked via authorized manual verification with append-only <code>PaymentLedger</code> entries.</p>
      </div>
    </section>`
  },
  {
    relPath: 'docs/workers.html',
    navId: 'workers',
    title: 'For Workers — Find Voluntary Shifts & Fair Pay | Food2Work',
    description: 'Register as a Food2Work worker, browse open jobs, submit attendance, and track verified payment status transparently.',
    eyebrow: 'Worker Guide',
    heroTitle: 'Voluntary Work With Transparent Terms',
    heroLead: 'Know the exact wage, location, working hours, and safety conditions before you apply for any opportunity.',
    heroActionsHtml: `<a class="btn btn-light" href="../app/index.html#register-worker">Create Worker Account</a>`,
    mainHtml: `
    <section class="section">
      <div class="container card-grid">
        <article class="card"><h3>Adult &amp; Voluntary Eligibility</h3><p>Only adults legally permitted to work may register. Every application and assignment is strictly voluntary.</p></article>
        <article class="card"><h3>Clear Wage Visibility</h3><p>Every published shift displays the exact worker wage, working hours, and duration before you apply.</p></article>
        <article class="card"><h3>Attendance &amp; Payout Tracking</h3><p>Submit shift attendance directly from your mobile dashboard and monitor verification from Pending to Paid.</p></article>
      </div>
    </section>`
  },
  {
    relPath: 'docs/employers.html',
    navId: 'employers',
    title: 'For Employers & Businesses — Manpower Requests | Food2Work',
    description: 'Submit verified business manpower requests, publish shifts, select workers, and verify completion on Food2Work.',
    eyebrow: 'Employer Portal',
    heroTitle: 'Structured, Ethical Manpower Coordination',
    heroLead: 'Businesses submit clear manpower requirements, select eligible applicants, verify work completion, and maintain transparent payment records.',
    heroActionsHtml: `<a class="btn btn-light" href="../app/index.html#register-employer">Register Your Business</a>`,
    mainHtml: `
    <section class="section">
      <div class="container card-grid">
        <article class="card"><h3>Manpower Requests</h3><p>Specify role title, worker count, site location, working hours, duration, and proposed shift rates.</p></article>
        <article class="card"><h3>Applicant Selection</h3><p>Review applications submitted to your postings and issue clear assignments with documented start dates.</p></article>
        <article class="card"><h3>Completion Verification</h3><p>Verify shift attendance and work completion to generate an auditable payment obligation.</p></article>
      </div>
    </section>`
  },
  {
    relPath: 'docs/ngos.html',
    navId: 'ngos',
    title: 'NGO Partners — Regional & Community Operations | Food2Work',
    description: 'Partner with Food2Work to manage beneficiary food requests, inventory, distributions, staff, and volunteers.',
    eyebrow: 'NGO Operations',
    heroTitle: 'Operational Visibility for Partner NGOs',
    heroLead: 'NGO Administrators and Staff receive scoped dashboards to coordinate food distributions, track inventory, verify donations, and organize volunteers.',
    heroActionsHtml: `<a class="btn btn-light" href="../app/index.html#sign-in">NGO Staff Sign In</a>
          <a class="btn btn-outline-light" href="./contact.html">Request NGO Onboarding</a>`,
    mainHtml: `
    <section class="section">
      <div class="container card-grid">
        <article class="card"><h3>Scoped Data Isolation</h3><p>Server-side RBAC ensures each NGO accesses only its assigned NGO and regional records.</p></article>
        <article class="card"><h3>Inventory &amp; Distribution</h3><p>Track dry rations and meal stock levels with automatic low-stock indicators when distributions occur.</p></article>
        <article class="card"><h3>Staff &amp; Volunteer Teams</h3><p>NGO Administrators can onboard NGO Staff and publish volunteer activities for community participation.</p></article>
      </div>
    </section>`
  },
  {
    relPath: 'docs/donors.html',
    navId: 'donors',
    title: 'Donations & Financial Transparency | Food2Work',
    description: 'Record donations, track verification status, and view transparent public summaries on Food2Work.',
    eyebrow: 'Donor Transparency',
    heroTitle: 'Accountable Giving With Verified Records',
    heroLead: 'Donors can register contributions with payment references and verify approval status through auditable, NGO-level reporting.',
    heroActionsHtml: `<a class="btn btn-light" href="../app/index.html#register-donor">Register as Donor</a>`,
    mainHtml: `
    <section class="section">
      <div class="container card-grid">
        <article class="card"><h3>No Stored Sensitive Credentials</h3><p>Food2Work never collects or stores UPI PINs, banking passwords, or card CVV/security codes.</p></article>
        <article class="card"><h3>Authorized Verification</h3><p>Only authorized Regional, NGO, or Super Administrators can mark submitted donation references as Verified.</p></article>
        <article class="card"><h3>Append-Only Auditability</h3><p>Every financial status change is recorded with actor, timestamp, and reference for reconciliation.</p></article>
      </div>
    </section>`
  },
  {
    relPath: 'docs/volunteers.html',
    navId: 'volunteers',
    title: 'Volunteer With Food2Work | Community Coordination',
    description: 'Sign up as a Food2Work volunteer, discover authorized regional activities, and track your community service participation.',
    eyebrow: 'Community Action',
    heroTitle: 'Lend Your Time to Strengthen Communities',
    heroLead: 'Volunteers support local food distribution drives, worker orientation, and NGO coordination across pilot cities.',
    heroActionsHtml: `<a class="btn btn-light" href="../app/index.html#register-volunteer">Register as Volunteer</a>`,
    mainHtml: `
    <section class="section">
      <div class="container card-grid">
        <article class="card"><h3>Skill-Matched Profiles</h3><p>Share your city, availability, and skills such as logistics, field coordination, or digital literacy.</p></article>
        <article class="card"><h3>Authorized Activities</h3><p>Browse open activities published by verified NGOs and join with one click inside the app.</p></article>
        <article class="card"><h3>Participation History</h3><p>Track registered activities and verified volunteer hours in your personal dashboard.</p></article>
      </div>
    </section>`
  },
  {
    relPath: 'docs/contact.html',
    navId: 'contact',
    title: 'Contact & Support | Food2Work',
    description: 'Contact Food2Work, raise support tickets inside the application portal, or connect with the initiative creator.',
    eyebrow: 'Support & Inquiries',
    heroTitle: 'Contact & Community Support',
    heroLead: 'Registered users can submit tracked support tickets directly in the portal; prospective NGOs and pilot partners can reach out via the creator website.',
    heroActionsHtml: `<a class="btn btn-light" href="../app/index.html#sign-in">Submit a Support Ticket</a>`,
    mainHtml: `
    <section class="section">
      <div class="container card-grid">
        <article class="card">
          <h3>In-App Support Tickets</h3>
          <p>Beneficiaries, workers, employers, donors, and volunteers can raise tracked complaints or support requests inside the <a href="../app/index.html">Application Portal</a>.</p>
        </article>
        <article class="card">
          <h3>Initiative Leadership</h3>
          <p><strong>A. Sairam Kumar Patro</strong><br>Creator, Food2Work Social Impact Initiative</p>
          <p><a href="https://www.itsairamkumar.com/" target="_blank" rel="noopener noreferrer">https://www.itsairamkumar.com/</a></p>
        </article>
        <article class="card">
          <h3>FAQ</h3>
          <details>
            <summary>Is food assistance tied to accepting work?</summary>
            <p>Never. Food assistance and employment are completely independent modules.</p>
          </details>
          <details>
            <summary>How is the pilot database hosted?</summary>
            <p>Behind a 4-file Google Apps Script backend using an automatically initialized Google Sheets database. Public pages never access the sheet directly.</p>
          </details>
        </article>
      </div>
    </section>`
  },
  {
    relPath: 'docs/privacy.html',
    navId: 'about',
    title: 'Privacy Policy & Data Protection | Food2Work',
    description: 'Food2Work privacy policy covering data minimization, beneficiary protection, password hashing, and session security.',
    eyebrow: 'Governance',
    heroTitle: 'Privacy Policy',
    heroLead: 'How Food2Work minimizes personal data collection and protects beneficiary, worker, and partner records.',
    mainHtml: `
    <section class="section">
      <div class="container">
        <div class="card">
          <h3>1. Data Minimization</h3>
          <p>Food2Work collects only the minimum fields required to coordinate food assistance, voluntary employment, donations, and volunteering.</p>
          <h3>2. Access Control &amp; Isolation</h3>
          <p>All protected data resides in an access-restricted Google Sheets database mediated exclusively by the Google Apps Script backend. Public HTML pages and Service Workers never store private user data or authentication tokens.</p>
          <h3>3. Authentication &amp; Financial Security</h3>
          <p>Passwords are never stored in plaintext; salted iterated cryptographic hashes are used alongside revocable hashed session tokens. Food2Work never collects UPI PINs, banking passwords, or card CVVs.</p>
          <h3>4. Account Status &amp; Deactivation</h3>
          <p>Administrators can suspend or deactivate accounts and immediately revoke active sessions upon request or policy violation.</p>
        </div>
      </div>
    </section>`
  },
  {
    relPath: 'docs/terms.html',
    navId: 'about',
    title: 'Terms & Conditions | Food2Work',
    description: 'Terms and conditions for using the Food2Work platform, voluntary employment rules, and non-conditional food assistance policy.',
    eyebrow: 'Governance',
    heroTitle: 'Terms & Conditions',
    heroLead: 'Operational rules and ethical standards governing all participants in the Food2Work India-first pilot.',
    mainHtml: `
    <section class="section">
      <div class="container">
        <div class="card">
          <h3>1. Non-Conditional Food Assistance</h3>
          <p>Food assistance requests are evaluated strictly on need and regional availability. No beneficiary may be compelled to perform work to receive food support.</p>
          <h3>2. Voluntary Adult Employment</h3>
          <p>Workers must confirm they are adults legally permitted to work. All shifts are voluntary, and wages and conditions are disclosed before assignment acceptance.</p>
          <h3>3. Payment Verification Scope</h3>
          <p>During the pilot, financial settlements are recorded through authorized manual verification in an append-only ledger. A status update reflects verified administrative recording, not an automated bank transfer API unless explicitly integrated in future phases.</p>
          <h3>4. Attribution</h3>
          <p>Food2Work is an original social impact initiative by A. Sairam Kumar Patro (<a href="https://www.itsairamkumar.com/" target="_blank" rel="noopener noreferrer">itsairamkumar.com</a>).</p>
        </div>
      </div>
    </section>`
  },
  {
    relPath: 'docs/documentation.html',
    navId: 'about',
    title: 'Technical & Deployment Documentation | Food2Work',
    description: 'Complete hybrid serverless architecture guide: GitHub Pages frontend, 4-file Google Apps Script backend, and 28-worksheet auto-initialized Google Sheets database.',
    eyebrow: 'Architecture & Deployment',
    heroTitle: 'Technical & Deployment Documentation',
    heroLead: 'Architecture overview, cross-origin CORS transport design, 4-file Apps Script structure, and pilot deployment checklist.',
    heroActionsHtml: `<a class="btn btn-light" href="../app/index.html">Open App Portal</a>`,
    mainHtml: `
    <section class="section">
      <div class="container card-grid">
        <article class="card">
          <h3>Hybrid Serverless Flow</h3>
          <p>GitHub Pages hosts the public SEO website and separate <code>/app/</code> PWA. Browser requests communicate over HTTPS with the Google Apps Script Web App <code>/exec</code> endpoint, which exclusively reads and writes the Google Sheets database.</p>
        </article>
        <article class="card">
          <h3>Strict 4-File Apps Script Backend</h3>
          <p>The backend consists solely of <code>Code.gs</code>, <code>index.html</code>, <code>css.html</code>, and <code>appscript.html</code>. On first initialization, <code>Code.gs</code> creates the spreadsheet, saves its ID in Script Properties, and builds all 28 worksheets idempotently.</p>
        </article>
        <article class="card">
          <h3>Cross-Origin Transport</h3>
          <p>To prevent Google Apps Script <code>OPTIONS</code> preflight rejections in browsers, the frontend sends JSON payloads using <code>Content-Type: text/plain;charset=utf-8</code> with <code>redirect: "follow"</code> and passes session tokens in the request body.</p>
        </article>
      </div>
    </section>`
  }
];

for (const page of PAGES) {
  const outPath = path.join(ROOT_DIR, page.relPath);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, renderPage(page), 'utf8');
}

// 404.html
const page404 = renderPage({
  relPath: '404.html',
  isRoot: true,
  noIndex: true,
  navId: '',
  title: 'Page Not Found (404) | Food2Work',
  description: 'The requested Food2Work page could not be found.',
  eyebrow: '404 Error',
  heroTitle: 'Page Not Found',
  heroLead: 'The page you requested could not be found. Return to the Food2Work homepage or open the application portal.',
  heroActionsHtml: `<a class="btn btn-light" href="./index.html">Return Home</a>
          <a class="btn btn-outline-light" href="./app/index.html">Open App Portal</a>`,
  mainHtml: ''
});
fs.writeFileSync(path.join(ROOT_DIR, '404.html'), page404, 'utf8');

// robots.txt (allows public site, blocks private /app/ dashboards from indexing)
const robotsTxt = `User-agent: *
Allow: /
Disallow: /app/
Disallow: /apps-script/

Sitemap: ${BASE_URL}/sitemap.xml
`;
fs.writeFileSync(path.join(ROOT_DIR, 'robots.txt'), robotsTxt, 'utf8');

// sitemap.xml (ONLY public indexable pages; excludes /app/ and 404)
const today = new Date().toISOString().slice(0, 10);
const sitemapUrls = PAGES.map((p) => {
  const loc = p.relPath === 'index.html' ? `${BASE_URL}/` : `${BASE_URL}/${p.relPath}`;
  const priority = p.relPath === 'index.html' ? '1.0' : '0.8';
  return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>${priority}</priority>\n  </url>`;
}).join('\n');

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls}
</urlset>
`;
fs.writeFileSync(path.join(ROOT_DIR, 'sitemap.xml'), sitemapXml, 'utf8');

console.log(`Generated ${PAGES.length} public pages, 404.html, robots.txt, and sitemap.xml for ${BASE_URL}`);
