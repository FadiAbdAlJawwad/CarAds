// Runs server/Code.gs in Node. Firestore calls go to the real emulator;
// Firebase Auth, Stripe, FCM and Drive are faked.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const EMULATOR = `http://${process.env.FIRESTORE_EMULATOR_HOST}`;
const PROJECT = 'car-ads-a3d2e';
const ROOT = `${EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents`;
const source = readFileSync(new URL('../server/Code.gs', import.meta.url), 'utf8');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

// UrlFetchApp is synchronous, so the emulator is called through curl.
function curl(url, { method = 'get', payload, headers = {} } = {}) {
  const args = ['-s', '--noproxy', '*', '-X', method.toUpperCase(),
    '-w', '\n%{http_code}', url, '-H', 'Content-Type: application/json'];
  for (const [k, v] of Object.entries(headers)) args.push('-H', `${k}: ${v}`);
  if (payload) args.push('-d', payload);
  const out = execFileSync('curl', args, { encoding: 'utf8' });
  const split = out.lastIndexOf('\n');
  return { code: Number(out.slice(split + 1)), text: out.slice(0, split) };
}

const admin = { Authorization: 'Bearer owner' };
const encode = (value) => {
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Number.isInteger(value)) return { integerValue: String(value) };
  return { stringValue: value };
};
function put(path, data) {
  const fields = Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, encode(v)]));
  const { code, text } = curl(`${ROOT}/${path}`,
    { method: 'patch', headers: admin, payload: JSON.stringify({ fields }) });
  assert.equal(code, 200, text);
}
function read(path) {
  const { code, text } = curl(`${ROOT}/${path}`, { headers: admin });
  return code === 404 ? null : JSON.parse(text).fields;
}

let stripe;
let pushes;
let files;
let server;
let logs;

function load() {
  stripe = { intents: new Map(), created: [], canceled: [] };
  pushes = [];
  files = [];
  logs = [];
  const cache = new Map();
  const reply = (code, body) => ({
    getResponseCode: () => code,
    getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)),
  });

  const fetch = (url, options) => {
    assert.equal(options.muteHttpExceptions, true);
    if (url.startsWith('https://firestore.googleapis.com/')) {
      const { code, text } = curl(
        url.replace('https://firestore.googleapis.com', EMULATOR),
        { ...options, headers: admin });
      return reply(code, text);
    }
    if (url.startsWith('https://identitytoolkit.googleapis.com/')) {
      const { idToken } = JSON.parse(options.payload);
      return idToken.startsWith('token-')
        ? reply(200, { users: [{ localId: idToken.slice(6) }] })
        : reply(400, { error: { message: 'INVALID_ID_TOKEN' } });
    }
    if (url.startsWith('https://api.stripe.com/v1/payment_intents')) {
      assert.equal(options.headers.Authorization, 'Bearer sk_fake');
      const [, id, verb] = url.slice('https://api.stripe.com/v1/payment_intents'.length).split('/');
      if (id) {
        const intent = stripe.intents.get(id);
        if (verb === 'cancel') {
          intent.status = 'canceled';
          stripe.canceled.push(id);
        }
        return reply(200, intent);
      }
      const intent = {
        id: `pi_${stripe.created.length + 1}`,
        client_secret: `secret_${stripe.created.length + 1}`,
        status: 'requires_payment_method',
        currency: options.payload.currency,
        amount: Number(options.payload.amount),
        amount_received: 0,
        metadata: { orderId: options.payload['metadata[orderId]'] },
      };
      stripe.created.push({ ...intent, key: options.headers['Idempotency-Key'] });
      stripe.intents.set(intent.id, intent);
      return reply(200, intent);
    }
    if (url.startsWith('https://fcm.googleapis.com/')) {
      pushes.push(JSON.parse(options.payload).message);
      return reply(200, {});
    }
    throw new Error(`Unexpected URL ${url}`);
  };

  const properties = {
    STRIPE_SECRET_KEY: 'sk_fake', FIREBASE_WEB_API_KEY: 'k', DRIVE_FOLDER_ID: 'f',
  };
  server = vm.createContext({
    UrlFetchApp: { fetch },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (name) => properties[name] }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (key) => cache.get(key) ?? null,
        put: (key, value) => cache.set(key, value),
      }),
    },
    ScriptApp: { getOAuthToken: () => 'oauth' },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ text, setMimeType() { return this; } }),
    },
    Utilities: {
      // Apps Script returns signed bytes.
      base64Decode: (text) => [...new Int8Array(Buffer.from(text, 'base64'))],
      newBlob: (bytes, type, name) => ({ bytes, type, name }),
    },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 1 },
      Permission: { VIEW: 1 },
      getFolderById: () => ({
        createFile: (blob) => {
          files.push(blob);
          return { setSharing() {}, getId: () => `file${files.length}` };
        },
      }),
    },
    console: { error: (message) => logs.push(message) },
  });
  vm.runInContext(source, server);
}

const post = (body) =>
  JSON.parse(server.doPost({ postData: { contents: JSON.stringify(body) } }).text);
const call = (uid, action, body = {}) =>
  post({ idToken: `token-${uid}`, action, ...body });
const fails = (response, message) =>
  assert.deepEqual(response, { status: 'error', message });

const start = new Date('2027-01-01T09:00:00Z');
const end = new Date('2027-01-03T09:00:00Z');
const order = (extra = {}) => ({
  userId: 'customer', showroomID: 'showroom', carID: 'car1',
  car_name: 'Toyota', car_image: 'https://example.com/car.png',
  total_payment: 56000, purpose: 'rent', rental_start: start, rental_end: end,
  id_number: '1234567', license_number: '12345', phone_number: '+970590000000',
  payment_status: 'pending', created_at: new Date(),
  ...extra,
});
const pay = (id = 'pi_1') => {
  const intent = stripe.intents.get(id);
  intent.status = 'succeeded';
  intent.amount_received = intent.amount;
};

beforeEach(() => {
  curl(`${EMULATOR}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: 'delete' });
  load();
  put('users/customer', { name: 'Customer', fcmToken: 'fcm-customer' });
  put('users/showroom', { name: 'Showroom', fcmToken: 'fcm-showroom' });
  put('cars/car1', {
    showroomID: 'showroom', price: '27', purpose: 'rent', status: 'available',
  });
  put('checkout/order1', order());
});

describe('authentication', () => {
  const actions = ['createPayment', 'confirmPayment', 'notify', 'uploadImage'];
  for (const action of actions) {
    test(`${action} needs a valid ID token`, () => {
      const body = { action, orderId: 'order1', userId: 'showroom' };
      fails(post(body), 'unauthenticated');
      fails(post({ ...body, idToken: 'forged' }), 'unauthenticated');
      fails(post({ ...body, idToken: { a: 1 } }), 'unauthenticated');
      assert.equal(stripe.created.length + pushes.length + files.length, 0);
    });
  }

  test('malformed and unknown requests are rejected', () => {
    assert.equal(JSON.parse(server.doPost({}).text).message, 'bad_request');
    fails(post(null), 'bad_request');
    fails(call('customer', 'doPost'), 'unknown_action');
    fails(call('customer', 'constructor'), 'unknown_action');
  });

  test('requests are limited per user', () => {
    const upload = (uid) =>
      call(uid, 'uploadImage', { image: PNG.toString('base64') }).status;
    for (let i = 0; i < 20; i++) assert.equal(upload('customer'), 'success');
    fails(call('customer', 'uploadImage'), 'rate_limited');
    assert.equal(upload('showroom'), 'success');
  });
});

describe('createPayment', () => {
  const create = (uid = 'customer', extra = {}) =>
    call(uid, 'createPayment', { orderId: 'order1', ...extra });

  test('charges the amount computed from Firestore', () => {
    const response = create('customer', { amount: 1, currency: 'idr' });
    assert.deepEqual(response, { status: 'success', client_secret: 'secret_1' });
    assert.equal(stripe.created[0].amount, 5600000);
    assert.equal(stripe.created[0].currency, 'aed');
    assert.equal(stripe.created[0].key, 'order-order1');
    assert.equal(read('checkout/order1').payment_intent_id.stringValue, 'pi_1');
  });

  test('reuses the intent of the same order', () => {
    assert.deepEqual(create(), create());
    assert.equal(stripe.created.length, 1);
  });

  test('rejects orders of other users', () => {
    fails(create('showroom'), 'order_not_found');
    fails(create('customer', { orderId: 'missing' }), 'order_not_found');
    fails(create('customer', { orderId: '../users/x' }), 'bad_request');
  });

  test('rejects an order that no longer matches the listing', () => {
    put('cars/car1', {
      showroomID: 'showroom', price: '30', purpose: 'rent', status: 'available',
    });
    fails(create(), 'order_changed');
    assert.equal(stripe.created.length, 0);
  });

  test('rejects paid, expired and legacy orders', () => {
    for (const status of ['paid', 'expired', '']) {
      put('checkout/order1', order({ payment_status: status }));
      fails(create(), 'not_payable');
    }
  });

  test('uses the same rental days as the rules and the app', () => {
    const cases = { 0: 1, 5: 1, 24: 1, 25: 1, 26: 2, 48: 2, 49: 2, 50: 3 };
    for (const [hours, days] of Object.entries(cases)) {
      const until = new Date(start.getTime() + hours * 3600000);
      server.range = [start, until];
      assert.equal(vm.runInContext('rentalDays(...range)', server), days);
    }
  });

  test('hides upstream details', () => {
    stripe.intents.get = () => { throw new Error('sk_fake leaked'); };
    put('checkout/order1', order({ payment_intent_id: 'pi_9' }));
    fails(create(), 'internal');
    assert.equal(logs.length, 1);
  });
});

describe('confirmPayment', () => {
  const confirm = (uid = 'customer') =>
    call(uid, 'confirmPayment', { orderId: 'order1' });
  beforeEach(() => call('customer', 'createPayment', { orderId: 'order1' }));

  test('does nothing until Stripe reports success', () => {
    assert.deepEqual(confirm(), { status: 'success', paid: false });
    assert.equal(read('rent_requests/order1'), null);
    assert.equal(read('checkout/order1').payment_status.stringValue, 'pending');
  });

  test('forwards a paid order to the seller, once', () => {
    pay();
    assert.deepEqual(confirm(), { status: 'success', paid: true });
    assert.deepEqual(confirm(), { status: 'success', paid: true });
    assert.equal(read('checkout/order1').payment_status.stringValue, 'paid');

    const request = read('rent_requests/order1');
    assert.equal(request.requestId.stringValue, 'order1');
    assert.equal(request.showroomId.stringValue, 'showroom');
    assert.equal(request.customerName.stringValue, 'Customer');
    assert.equal(request.price.stringValue, '56000');
    assert.equal(request.status.stringValue, 'pending');
    assert.equal(new Date(request.rental_end.timestampValue).getTime(), end.getTime());
    assert.ok(request.createdAt.timestampValue);
  });

  test('never resets a request the seller already handled', () => {
    pay();
    const stale = order({ payment_intent_id: 'pi_1' });
    confirm();
    put('rent_requests/order1', { status: 'active' });
    server.stale = stale;
    assert.equal(vm.runInContext('settleOrder("order1", stale)', server), true);
    assert.equal(read('rent_requests/order1').status.stringValue, 'active');
  });

  test('rejects a payment that does not match the order', () => {
    pay();
    stripe.intents.get('pi_1').amount_received = 100;
    fails(confirm(), 'internal');
    stripe.intents.get('pi_1').amount_received = 5600000;
    stripe.intents.get('pi_1').metadata.orderId = 'other';
    fails(confirm(), 'internal');
    assert.equal(read('rent_requests/order1'), null);
  });

  test('reports a processing payment as undecided', () => {
    stripe.intents.get('pi_1').status = 'processing';
    fails(confirm(), 'payment_processing');
  });

  test('only the buyer can confirm', () => {
    pay();
    fails(confirm('showroom'), 'order_not_found');
  });
});

describe('reconcilePayments', () => {
  const status = (id) => read(`checkout/${id}`).payment_status.stringValue;
  const old = new Date(Date.now() - 25 * 3600000);

  test('settles paid orders and expires abandoned ones', () => {
    call('customer', 'createPayment', { orderId: 'order1' });
    pay();
    put('checkout/fresh', order());
    put('checkout/unopened', order({ created_at: old }));
    put('checkout/abandoned', order());
    call('customer', 'createPayment', { orderId: 'abandoned' });
    put('checkout/abandoned',
      order({ created_at: old, payment_intent_id: 'pi_2' }));

    server.reconcilePayments();

    assert.deepEqual(logs, []);
    assert.equal(status('order1'), 'paid');
    assert.ok(read('rent_requests/order1'));
    assert.equal(status('fresh'), 'pending');
    assert.equal(status('unopened'), 'expired');
    assert.equal(status('abandoned'), 'expired');
    assert.deepEqual(stripe.canceled, ['pi_2']);
  });
});

describe('notify', () => {
  const send = (from, to, extra = {}) =>
    call(from, 'notify', { userId: to, title: 'T', body: 'B', ...extra });

  test('order parties reach each other without seeing tokens', () => {
    const booking = { bookingId: 'order1', type: 'receipt' };
    assert.deepEqual(send('customer', 'showroom', booking),
      { status: 'success', sent: true });
    send('showroom', 'customer', booking);
    assert.deepEqual(pushes.map((p) => p.token), ['fcm-showroom', 'fcm-customer']);
    assert.deepEqual(pushes[0].data, booking);
  });

  test('users can notify themselves', () =>
    assert.equal(send('customer', 'customer').sent, true));

  test('strangers cannot send', () => {
    fails(send('other', 'customer'), 'forbidden');
    fails(send('other', 'customer', { bookingId: 'order1' }), 'forbidden');
    fails(send('customer', 'other', { bookingId: 'order1' }), 'forbidden');
    fails(send('customer', 'showroom', { bookingId: 'missing' }), 'forbidden');
    assert.equal(pushes.length, 0);
  });

  test('a user without a device is not an error', () => {
    put('users/customer', { name: 'Customer' });
    assert.deepEqual(send('customer', 'customer'),
      { status: 'success', sent: false });
  });
});

describe('uploadImage', () => {
  const upload = (image, extra) =>
    call('customer', 'uploadImage', { image, ...extra });

  test('stores images under a server-chosen name', () => {
    const response = upload(PNG.toString('base64'), { fileName: 'x.html' });
    assert.equal(response.imageUrl,
      'https://drive.google.com/uc?export=view&id=file1');
    assert.match(files[0].name, /^customer_\d+\.png$/);
    assert.equal(files[0].type, 'image/png');
  });

  test('rejects other content and oversized files', () => {
    fails(upload(Buffer.from('<html>').toString('base64')), 'bad_image');
    fails(upload(undefined), 'bad_image');
    fails(upload('A'.repeat(14 * 1024 * 1024)), 'bad_image');
    assert.equal(files.length, 0);
  });
});
