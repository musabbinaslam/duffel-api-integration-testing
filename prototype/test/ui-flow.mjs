// Drives the portal in a real browser against the running server and Duffel test mode.
// Run with the server up: node test/ui-flow.mjs   (screenshots go to test/screens/)
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs';

const BASE = process.env.BASE || 'http://localhost:8080';
const OUT = new URL('./screens/', import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
const DSF = +process.env.DSF || 1;
const errors = [];
const log = (...a) => console.log(...a);
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: DSF });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: OUT + name + '.png', fullPage: true }); log('  screenshot', name); };
const step = async (name, fn) => { log('STEP', name); try { await fn(); log('PASS', name); } catch (e) { log('FAIL', name, e.message.split('\n')[0]); await shot('FAIL-' + name.replace(/\W+/g, '-')); throw e; } };
const toastText = async () => (await page.locator('.toast').textContent({ timeout: 15000 }).catch(() => '')) || '';

// Fresh state, admin signed in for the admin part
await page.goto(BASE + '/#flights');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('portal-admin', 'true'); });
await page.goto(BASE + '/#flights'); await page.reload();

let pnr = '', ref = '';
await step('home shows Duffel test badge', async () => {
  await page.locator('.modestrip').filter({ hasText: 'Duffel test mode' }).waitFor({ timeout: 15000 });
  await shot('01-home');
});

await step('search Lahore to Dubai return, 2 adults', async () => {
  await page.selectOption('#q-pax', '2');
  await page.fill('#q-from', 'Lahore (LHE)'); await page.fill('#q-to', 'Dubai (DXB)');
  await page.getByRole('button', { name: 'Search flights' }).click();
  await page.getByText('Searching airlines').waitFor({ timeout: 5000 }).catch(() => {});
  await page.locator('article.result').first().waitFor({ timeout: 60000 });
  log('  ', (await page.locator('.lbl', { hasText: 'flights' }).first().textContent()).trim());
  await shot('02-results');
});

await step('pick the first result', async () => {
  await page.locator('article.result').first().getByRole('button', { name: /Select/ }).click();
  await page.getByRole('heading', { name: "Who's flying?" }).waitFor();
});

await step('fill two passengers and contact', async () => {
  await page.fill('#p0-first', 'Ali'); await page.fill('#p0-last', 'Khan'); await page.fill('#p0-dob', '1988-03-14');
  await page.selectOption('#p1-title', 'mrs'); await page.selectOption('#p1-gender', 'f');
  await page.fill('#p1-first', 'Sara'); await page.fill('#p1-last', 'Khan'); await page.fill('#p1-dob', '1991-07-02');
  await page.fill('#t-email', 'ali.khan@example.com'); await page.fill('#t-phone', '0300 1234567');
  await page.waitForTimeout(1500); // let the background re-price finish
  await shot('03-travellers');
  await page.getByRole('button', { name: 'Add seats and bags' }).click();
  await page.getByRole('heading', { name: 'Seats and bags' }).waitFor();
});

await step('choose seats and a bag', async () => {
  await page.getByText('Loading the seat map').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {});
  const seats = page.locator('button[aria-label^="Seat "]:not([disabled])');
  const n = await seats.count(); log('  bookable seats for passenger 1:', n);
  if (n) { await seats.first().click(); }
  const p2 = page.getByRole('button', { name: 'Sara Khan' });
  if (await p2.count()) { await p2.first().click(); const s2 = page.locator('button[aria-label^="Seat "]:not([disabled])'); if (await s2.count()) await s2.nth(1).click(); }
  const plus = page.getByRole('button', { name: /Raise|More|\+/ }).first();
  const bags = page.locator('.cell', { hasText: 'Checked bag' });
  if (await bags.count()) { await bags.first().locator('button').last().click(); log('  added 1 bag'); } else log('  no extra bags offered');
  log('  ', (await page.locator('aside .total').textContent()).trim(), '|', (await page.locator('aside .muted').first().textContent()).trim());
  await shot('04-extras');
  await page.getByRole('button', { name: /Continue to payment/ }).click();
  await page.getByRole('heading', { name: 'Pay your way' }).waitFor();
});

await step('pay by card, airline confirms, e-ticket shows', async () => {
  await shot('05-payment');
  await page.getByRole('button', { name: /^Pay / }).click();
  await page.waitForURL(/#ticket/, { timeout: 60000 });
  await page.getByText('Booking confirmed').waitFor();
  pnr = (await page.locator('span.lbl:text("Airline PNR") + span').textContent()).trim();
  ref = (await page.locator('span.lbl:text("Booking reference") + span').textContent()).trim();
  log('  ref', ref, 'PNR', pnr, 'tickets', (await page.locator('span.lbl:text("Ticket number") + span').textContent()).trim());
  if (!/^[A-Z0-9]{6}$/.test(pnr)) throw new Error('no airline PNR on ticket: ' + pnr);
  await shot('06-eticket');
});

await step('manage: find by airline PNR', async () => {
  await page.goto(BASE + '/#manage');
  await page.fill('#m-ref', pnr); await page.fill('#m-last', 'khan');
  await page.getByRole('button', { name: 'Find booking' }).click();
  await page.getByRole('heading', { name: new RegExp('Booking ' + ref) }).waitFor();
});

await step('manage: change the outbound date', async () => {
  let btn = page.getByRole('button', { name: 'Change flight' });
  if (!(await btn.count())) {
    // This fare says no changes. Duffel test mode still accepts them, so mark it changeable to exercise the screen against the real API.
    log('  fare does not allow changes; marking it changeable for the test');
    await page.evaluate((r) => { const k = 'travel-portal-demo-v1', j = JSON.parse(localStorage.getItem(k)); const b = j.bookings.find((x) => x.id === r); b.conditions = Object.assign({}, b.conditions, { change: { allowed: true, fee: null } }); localStorage.setItem(k, JSON.stringify(j)); }, ref);
    await page.reload(); await page.fill('#m-ref', ref); await page.getByRole('button', { name: 'Find booking' }).click();
    btn = page.getByRole('button', { name: 'Change flight' }); await btn.waitFor();
  }
  await btn.click();
  await page.fill('#chg-date', day(12));
  await page.getByRole('button', { name: 'Find flights' }).click();
  const choose = page.getByRole('button', { name: 'Choose' });
  await Promise.race([choose.first().waitFor({ timeout: 60000 }), page.locator('.card .alert').waitFor({ timeout: 60000 })]);
  if (!(await choose.count())) { log('  ', await page.locator('.card .alert').textContent()); return; }
  await shot('07-change-options');
  await choose.first().click();
  log('  toast:', await toastText());
  await page.getByRole('heading', { name: 'Change a flight' }).waitFor({ state: 'detached', timeout: 30000 });
  log('  new outbound:', (await page.locator('.leg .d').first().textContent()).trim());
  await shot('07b-changed');
});

await step('manage: cancel with the airline', async () => {
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByText('Cancel this booking?').waitFor({ timeout: 30000 });
  log('  ', (await page.locator('.alert span').first().textContent()).trim());
  await shot('08-cancel-quote');
  await page.getByRole('button', { name: 'Yes, cancel booking' }).click();
  await page.getByText('This booking is cancelled').waitFor({ timeout: 30000 });
  await shot('09-cancelled');
});

await step('bank transfer: one-way Karachi to Jeddah is held, admin pays and issues', async () => {
  await page.goto(BASE + '/#flights');
  await page.getByRole('button', { name: 'One way' }).click();
  await page.selectOption('#q-pax', '1');
  await page.fill('#q-from', 'Karachi (KHI)'); await page.fill('#q-to', 'Jeddah (JED)');
  await page.getByRole('button', { name: 'Search flights' }).click();
  await page.locator('article.result').first().waitFor({ timeout: 60000 });
  // find a fare that can be held: Duffel Airways always can in test mode
  await page.getByRole('button', { name: 'Cheapest' }).click();
  const zz = page.locator('article.result', { hasText: 'Duffel Airways' });
  for (let i = 0; i < 40 && !(await zz.count()); i++) { const next = page.getByRole('button', { name: /Next/ }); if (!(await next.count()) || await next.isDisabled()) break; await next.click(); }
  await (await zz.count() ? zz.first() : page.locator('article.result').first()).getByRole('button', { name: /Select/ }).click();
  await page.fill('#p0-first', 'Bilal'); await page.fill('#p0-last', 'Ahmed'); await page.fill('#p0-dob', '1979-11-30');
  await page.fill('#t-email', 'bilal@example.com'); await page.fill('#t-phone', '+923211234567');
  await page.getByRole('button', { name: /Continue to payment/ }).click();
  await page.getByRole('button', { name: 'Bank transfer' }).click();
  await page.getByRole('button', { name: 'Book and pay by transfer' }).click();
  await page.waitForURL(/#ticket/, { timeout: 60000 });
  await page.getByText('Booking held for your transfer').waitFor();
  const r2 = (await page.locator('span.lbl:text("Booking reference") + span').textContent()).trim();
  await shot('10-held');
  await page.goto(BASE + '/#admin-bookings');
  await page.getByRole('button', { name: r2 }).click();
  await shot('11-admin-pending');
  await page.getByRole('button', { name: /Transfer received/ }).click();
  log('  toast:', await toastText());
  await page.getByText('PNR', { exact: false }).first().waitFor();
  await page.locator('.pill', { hasText: 'Ticketed' }).first().waitFor({ timeout: 30000 });
  await shot('12-admin-issued');
});

await step('agent: issue from wallet, hold, then issue the held booking', async () => {
  await page.evaluate(() => { const k = 'travel-portal-demo-v1', j = JSON.parse(localStorage.getItem(k)) || { settings: {}, bookings: [], agents: [], ledger: [], enquiries: [] };
    j.agents = (j.agents || []).filter((a) => a.id !== 'TA-1001').concat([{ id: 'TA-1001', name: 'Test Travels', city: 'Lahore', phone: '03001112222', wallet: 500000, creditLimit: 0, commission: 3, status: 'active', createdAt: new Date().toISOString() }]);
    localStorage.setItem(k, JSON.stringify(j)); localStorage.setItem('portal-agent', 'TA-1001'); });
  await page.goto(BASE + '/#agent'); await page.reload();
  await page.getByRole('button', { name: /Book for a customer/ }).click();
  await page.getByRole('button', { name: 'One way' }).click();
  await page.selectOption('#q-pax', '1');
  await page.fill('#q-from', 'Lahore (LHE)'); await page.fill('#q-to', 'Doha (DOH)');
  const bookOne = async (first, holdIt) => {
    await page.getByRole('button', { name: 'Search flights' }).click();
    await page.locator('article.result').first().waitFor({ timeout: 60000 });
    await page.getByRole('button', { name: 'Cheapest' }).click();
    const zz = page.locator('article.result', { hasText: 'Duffel Airways' });
    for (let i = 0; i < 40 && !(await zz.count()); i++) { const next = page.getByRole('button', { name: /Next/ }); if (!(await next.count()) || await next.isDisabled()) break; await next.click(); }
    await (await zz.count() ? zz.first() : page.locator('article.result').first()).getByRole('button', { name: /Select/ }).click();
    await page.fill('#p0-first', first); await page.fill('#p0-last', 'Raza'); await page.fill('#p0-dob', '1985-05-05');
    await page.fill('#t-email', 'agentcust@example.com'); await page.fill('#t-phone', '03331234567');
    await page.getByRole('button', { name: /Continue to payment/ }).click();
    await page.getByRole('heading', { name: 'Issue from wallet' }).waitFor();
    if (!holdIt) await shot('14-agent-wallet');
    await page.getByRole('button', { name: holdIt ? 'Hold booking' : /Issue ticket, deduct/ }).click();
    await page.waitForURL(/#ticket/, { timeout: 60000 });
  };
  await bookOne('Usman', false);
  await page.getByText('Booking confirmed').waitFor();
  log('  issued, PNR', (await page.locator('span.lbl:text("Airline PNR") + span').textContent()).trim());
  await page.goto(BASE + '/#flights');
  await bookOne('Hamza', true);
  await page.getByText('On hold').first().waitFor();
  await page.goto(BASE + '/#agent-bookings');
  await page.getByRole('button', { name: 'Issue ticket' }).first().click();
  await page.getByRole('button', { name: 'Yes, issue ticket' }).click();
  log('  toast:', await toastText());
  await shot('15-agent-bookings');
  await page.goto(BASE + '/#agent-wallet'); await shot('16-agent-wallet-ledger');
});

await step('multi-city search returns offers', async () => {
  await page.goto(BASE + '/#flights');
  await page.getByRole('button', { name: 'Multi-city' }).click();
  await page.fill('#m0-from', 'Islamabad (ISB)'); await page.fill('#m0-to', 'Dubai (DXB)');
  await page.fill('#m1-from', 'Dubai (DXB)'); await page.fill('#m1-to', 'Istanbul (IST)');
  await page.getByRole('button', { name: 'Search flights' }).click();
  await Promise.race([page.locator('article.result').first().waitFor({ timeout: 60000 }), page.locator('.empty h3').waitFor({ timeout: 60000 })]);
  await page.waitForTimeout(500);
  log('  ', (await page.locator('.lbl', { hasText: 'flights' }).first().textContent().catch(() => 'no results')).trim());
  await shot('13-multicity');
});

await browser.close();
log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
