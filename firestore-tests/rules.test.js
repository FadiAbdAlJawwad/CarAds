import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query,
  serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';

const CUSTOMER = 'customer';
const SHOWROOM = 'showroom';
const OTHER = 'other';
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

let env;
const as = (uid) =>
  env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();
const guest = () => env.unauthenticatedContext().firestore();
const seed = (write) =>
  env.withSecurityRulesDisabled((ctx) => write(ctx.firestore()));

// ---------- Fixtures: same shape as the maps written in lib/ ----------

const user = (uid, extra = {}) => ({
  name: uid,
  email: `${uid}@example.com`,
  uid,
  phone: '+970590000000',
  role: 'user',
  ...extra,
});

const showroomUser = (uid) => user(uid, {
  role: 'showroom',
  showroomName: uid,
  commercialRegister: '123',
  licenseImageUrl: 'https://example.com/licence.png',
  address: 'Gaza',
});

const car = (id, extra = {}) => ({
  carName: 'Toyota', carModel: 'Corolla', year: '2020', mileage: '10',
  condition: 'Used', tankSize: 'Petrol', gearType: 'Automatic',
  description: 'Clean', price: '27', contactName: 'Owner',
  contactPhone: '+970590000000', adType: 'Commercial',
  carImage: 'https://example.com/car.png', fuel: 'Petrol', seats: '5',
  doors: '4', showroomID: SHOWROOM, status: 'available', purpose: 'rent',
  startDate: '2026-12-01', startTime: '9:0', endDate: '2027-12-01',
  endTime: '18:0', showroomName: SHOWROOM, carID: id,
  createdAt: serverTimestamp(),
  ...extra,
});

const start = Timestamp.fromDate(new Date('2027-01-01T09:00:00Z'));
const end = Timestamp.fromDate(new Date('2027-01-03T09:00:00Z'));

const order = (extra = {}) => ({
  license_number: '12345', id_number: '1234567', phone_number: '+970590000000',
  nationalId: '1234567', driverLicenseNo: '12345', phoneNumber: '+970590000000',
  rental_start: start, rental_end: end, total_payment: 56000,
  payment_currency: 'AED', created_at: serverTimestamp(), shipping_cost: 1000,
  tax_cost: 1000, car_name: 'Toyota', carID: 'car1',
  car_image: 'https://example.com/car.png', car_price: 27000,
  user_email: 'customer@example.com', userId: CUSTOMER, location: 'Gaza',
  showroomID: SHOWROOM, purpose: 'rent', payment_status: 'pending',
  ...extra,
});

const request = (extra = {}) => ({
  requestId: 'order1', carId: 'car1', carName: 'Toyota', price: '56000',
  showroomId: SHOWROOM, userId: CUSTOMER, customerName: 'Customer',
  status: 'pending', createdAt: serverTimestamp(),
  carImage: 'https://example.com/car.png', nationalId: '1234567',
  driverLicenseNo: '12345', phoneNumber: '+970590000000', purpose: 'rent',
  rental_end: end,
  ...extra,
});

const notification = (userId, data = {}, extra = {}) => ({
  userId, title: 'Title', body: 'Body', time: serverTimestamp(), isRead: false,
  data,
  ...extra,
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-car-ads',
    firestore: { rules: read('../firestore.rules') },
  });
});

after(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await seed(async (db) => {
    await setDoc(doc(db, 'users', CUSTOMER), user(CUSTOMER));
    await setDoc(doc(db, 'users', SHOWROOM), showroomUser(SHOWROOM));
    await setDoc(doc(db, 'cars', 'car1'), car('car1'));
    await setDoc(doc(db, 'checkout', 'order1'), order());
    await setDoc(doc(db, 'rent_requests', 'req1'), request());
    await setDoc(doc(db, 'notifications', 'n1'), notification(CUSTOMER));
  });
});

test('fees in the rules match AppConstants', () => {
  const constants = read('../lib/core/constant/app_constants.dart');
  const value = (name) =>
    Number(constants.match(new RegExp(`int ${name} = (\\d+);`))[1]);
  const rules = read('../firestore.rules');
  assert.ok(rules.includes(`data.shipping_cost == ${value('shippingCost')}`));
  assert.ok(rules.includes(`data.tax_cost == ${value('taxCost')}`));
  assert.ok(rules.includes(
    `carPrice * days + ${value('shippingCost') + value('taxCost')}`));
});

describe('unauthenticated', () => {
  for (const name of
    ['users', 'cars', 'checkout', 'rent_requests', 'notifications']) {
    test(`cannot read or write ${name}`, async () => {
      await assertFails(getDocs(collection(guest(), name)));
      await assertFails(setDoc(doc(guest(), name, 'x'), { a: 1 }));
    });
  }
});

test('unknown collections are denied', async () => {
  await assertFails(getDoc(doc(as(CUSTOMER), 'admin', 'x')));
  await assertFails(setDoc(doc(as(CUSTOMER), 'admin', 'x'), { a: 1 }));
});

describe('users', () => {
  const signUp = (uid, data) => setDoc(doc(as(uid), 'users', uid), data);

  test('sign-up works for both roles', async () => {
    await assertSucceeds(signUp('u1', user('u1')));
    await assertSucceeds(signUp('s1', showroomUser('s1')));
  });

  test('sign-up accepts the e-mail as typed', () =>
    assertSucceeds(signUp('u1', user('u1', { email: 'U1@Example.com' }))));

  test('sign-up rejects forged data', async () => {
    await assertFails(signUp('u1', user('u1', { role: 'admin' })));
    await assertFails(signUp('u1', user('u1', { email: 'x@example.com' })));
    await assertFails(signUp('u1', user('u1', { uid: OTHER })));
    await assertFails(signUp('u1', user('u1', { showroomRating: 5 })));
    await assertFails(setDoc(doc(as(OTHER), 'users', 'u1'), user('u1')));
  });

  test('owner updates profile fields', async () => {
    const ref = doc(as(CUSTOMER), 'users', CUSTOMER);
    await assertSucceeds(updateDoc(ref, { name: 'New', address: 'Rafah' }));
    await assertSucceeds(updateDoc(ref, { fcmToken: 'token' }));
    await assertSucceeds(updateDoc(ref, { email: 'new@example.com' }));
  });

  test('role, uid and rating are immutable', async () => {
    const ref = doc(as(CUSTOMER), 'users', CUSTOMER);
    await assertFails(updateDoc(ref, { role: 'showroom' }));
    await assertFails(updateDoc(ref, { uid: OTHER }));
    await assertFails(updateDoc(ref, { showroomRating: 5 }));
  });

  test('nobody updates another profile or deletes any', async () => {
    await assertFails(
      updateDoc(doc(as(OTHER), 'users', CUSTOMER), { name: 'x' }));
    await assertFails(deleteDoc(doc(as(CUSTOMER), 'users', CUSTOMER)));
  });

  test('customer profiles are private, showroom profiles are not', async () => {
    await assertSucceeds(getDoc(doc(as(CUSTOMER), 'users', CUSTOMER)));
    await assertSucceeds(getDoc(doc(as(CUSTOMER), 'users', SHOWROOM)));
    await assertFails(getDoc(doc(as(SHOWROOM), 'users', CUSTOMER)));
  });

  test('only the showroom directory can be listed', async () => {
    const users = collection(as(CUSTOMER), 'users');
    const list = await assertSucceeds(
      getDocs(query(users, where('role', '==', 'showroom'))));
    assert.equal(list.size, 1);
    await assertFails(getDocs(users));
    await assertFails(getDocs(query(users, where('role', '==', 'user'))));
  });
});

describe('cars', () => {
  const available = (db) => query(collection(db, 'cars'),
    where('status', '==', 'available'), orderBy('createdAt', 'desc'));

  test('signed-in users browse listings', () =>
    assertSucceeds(getDocs(available(as(OTHER)))));

  test('showrooms and individuals post ads as themselves', async () => {
    await assertSucceeds(
      setDoc(doc(as(SHOWROOM), 'cars', 'c2'), car('c2')));
    await assertSucceeds(setDoc(doc(as(CUSTOMER), 'cars', 'c3'),
      car('c3', { showroomID: CUSTOMER, purpose: 'sale' })));
  });

  test('invalid ads are rejected', async () => {
    const post = (extra, uid = SHOWROOM) =>
      setDoc(doc(as(uid), 'cars', 'c2'), car('c2', extra));
    await assertFails(post({}, OTHER));
    await assertFails(post({ carID: 'car1' }));
    await assertFails(post({ price: '27.5' }));
    await assertFails(post({ price: '-1' }));
    await assertFails(post({ price: '0' }));
    await assertFails(post({ purpose: 'free' }));
    await assertFails(post({ verified: true }));
    await assertFails(post({ createdAt: start }));
  });

  test('every form field must be a string', async () => {
    const { carID, createdAt, ...form } = car('car1');
    const ref = doc(as(SHOWROOM), 'cars', 'car1');
    for (const field of Object.keys(form)) {
      await assertFails(updateDoc(ref, { [field]: 1 }));
      await assertFails(
        setDoc(doc(as(SHOWROOM), 'cars', 'c2'), car('c2', { [field]: 1 })));
    }
  });

  test('only the owner edits, and ownership cannot move', async () => {
    const edit = (uid, data) => updateDoc(doc(as(uid), 'cars', 'car1'), data);
    const { carID, createdAt, ...form } = car('car1', { price: '30' });
    await assertSucceeds(edit(SHOWROOM, form));
    await assertFails(edit(OTHER, { price: '1' }));
    await assertFails(edit(OTHER, { showroomID: OTHER }));
    await assertFails(edit(SHOWROOM, { showroomID: OTHER }));
    await assertFails(edit(SHOWROOM, { carID: 'x' }));
  });

  test('only the owner deletes', async () => {
    await assertFails(deleteDoc(doc(as(OTHER), 'cars', 'car1')));
    await assertSucceeds(deleteDoc(doc(as(SHOWROOM), 'cars', 'car1')));
  });
});

describe('checkout', () => {
  const place = (extra, uid = CUSTOMER) =>
    addDoc(collection(as(uid), 'checkout'), order(extra));

  test('customer places an order priced from the listing', () =>
    assertSucceeds(place()));

  test('amounts cannot be tampered with', async () => {
    await assertFails(place({ total_payment: 1 }));
    await assertFails(place({ car_price: 1, total_payment: 2001 }));
    await assertFails(place({ shipping_cost: 0, total_payment: 55000 }));
    await assertFails(place({ total_payment: 29000 }));
    await assertFails(place({ payment_currency: 'IDR' }));
  });

  test('rent is charged per started day, with one hour of grace', async () => {
    const after = (hours) =>
      Timestamp.fromMillis(start.toMillis() + hours * 3600000);
    const cases = { 0: 1, 5: 1, 24: 1, 25: 1, 26: 2, 48: 2, 49: 2, 50: 3 };
    for (const [hours, days] of Object.entries(cases)) {
      const extra = { rental_end: after(Number(hours)) };
      const total = 27000 * days + 2000;
      await assertSucceeds(place({ ...extra, total_payment: total }));
      await assertFails(place({ ...extra, total_payment: total + 27000 }));
    }
  });

  test('a sale is charged once', async () => {
    await seed((db) => setDoc(doc(db, 'cars', 'sale'),
      car('sale', { purpose: 'sale' })));
    const sale = { carID: 'sale', purpose: 'sale' };
    await assertSucceeds(place({ ...sale, total_payment: 29000 }));
    await assertFails(place({ ...sale, total_payment: 56000 }));
  });

  test('forged orders are rejected', async () => {
    await assertFails(place({}, OTHER));
    await assertFails(place({ showroomID: OTHER }));
    await assertFails(place({ carID: 'missing' }));
    await assertFails(place({ purpose: 'sale' }));
    await assertFails(place({ status: 'active' }));
    await assertFails(place({ payment_status: 'paid' }));
    await assertFails(place({ rental_start: end, rental_end: start }));
    await assertFails(place({ created_at: start }));
  });

  test('only the two parties read an order', async () => {
    for (const uid of [CUSTOMER, SHOWROOM]) {
      await assertSucceeds(getDoc(doc(as(uid), 'checkout', 'order1')));
    }
    await assertFails(getDoc(doc(as(OTHER), 'checkout', 'order1')));
  });

  test('history and revenue queries are allowed', async () => {
    await assertSucceeds(getDocs(query(collection(as(CUSTOMER), 'checkout'),
      where('userId', '==', CUSTOMER), orderBy('created_at', 'desc'))));
    await assertSucceeds(getDocs(query(collection(as(SHOWROOM), 'checkout'),
      where('showroomID', '==', SHOWROOM),
      where('status', 'in', ['accepted', 'active', 'complete']))));
    await assertFails(getDocs(query(collection(as(OTHER), 'checkout'),
      where('userId', '==', CUSTOMER))));
  });

  test('customer hides an order but cannot change or delete it', async () => {
    const ref = doc(as(CUSTOMER), 'checkout', 'order1');
    await assertFails(updateDoc(ref, { status: 'active' }));
    await assertFails(updateDoc(ref, { total_payment: 1 }));
    await assertFails(updateDoc(ref, { payment_status: 'paid' }));
    await assertFails(deleteDoc(ref));
    await assertSucceeds(updateDoc(ref, { hiddenForCustomer: true }));
  });

  test('seller changes nothing but the status', async () => {
    const ref = doc(as(SHOWROOM), 'checkout', 'order1');
    await assertFails(updateDoc(ref, { total_payment: 1 }));
    await assertFails(updateDoc(ref, { payment_status: 'paid' }));
    await assertFails(updateDoc(ref, { status: 'active', userId: OTHER }));
    await assertFails(updateDoc(ref, { hiddenForCustomer: true }));
    await assertFails(deleteDoc(ref));
  });
});

describe('rent_requests', () => {
  test('clients cannot create requests: only the server does', async () => {
    for (const uid of [CUSTOMER, SHOWROOM, OTHER]) {
      await assertFails(
        setDoc(doc(as(uid), 'rent_requests', 'order1'), request()));
    }
  });

  test('dashboard query is limited to the seller', async () => {
    const dashboard = (uid) => getDocs(query(
      collection(as(uid), 'rent_requests'), where('showroomId', '==', SHOWROOM),
      orderBy('createdAt', 'desc'), limit(5)));
    await assertSucceeds(dashboard(SHOWROOM));
    await assertFails(dashboard(OTHER));
  });

  test('lookup by order id needs the seller filter', async () => {
    const requests = collection(as(SHOWROOM), 'rent_requests');
    const byOrder = where('requestId', '==', 'order1');
    await assertFails(getDocs(query(requests, byOrder, limit(1))));
    const found = await assertSucceeds(getDocs(query(
      requests, byOrder, where('showroomId', '==', SHOWROOM), limit(1))));
    assert.equal(found.size, 1);
  });

  const setStatus = (uid, status) => {
    const db = as(uid);
    const batch = writeBatch(db);
    batch.update(doc(db, 'rent_requests', 'req1'), { status });
    batch.update(doc(db, 'checkout', 'order1'), { status });
    return batch.commit();
  };

  test('seller accepts, then completes', async () => {
    await assertSucceeds(setStatus(SHOWROOM, 'active'));
    await assertFails(setStatus(SHOWROOM, 'pending'));
    await assertFails(setStatus(SHOWROOM, 'rejected'));
    await assertSucceeds(setStatus(SHOWROOM, 'complete'));
    await assertFails(setStatus(SHOWROOM, 'active'));
  });

  test('a rejected request stays rejected', async () => {
    await assertSucceeds(setStatus(SHOWROOM, 'rejected'));
    await assertFails(setStatus(SHOWROOM, 'active'));
  });

  test('customers and strangers cannot change the status', async () => {
    await assertFails(setStatus(CUSTOMER, 'active'));
    await assertFails(setStatus(OTHER, 'active'));
  });

  test('requests are never deleted', async () => {
    for (const uid of [CUSTOMER, SHOWROOM]) {
      await assertFails(deleteDoc(doc(as(uid), 'rent_requests', 'req1')));
    }
  });
});

describe('notifications', () => {
  const notify = (from, to, data, extra) => addDoc(
    collection(as(from), 'notifications'), notification(to, data, extra));
  const booking = { bookingId: 'order1', type: 'receipt' };

  test('users notify themselves', () =>
    assertSucceeds(notify(CUSTOMER, CUSTOMER)));

  test('order parties notify each other', async () => {
    await assertSucceeds(notify(CUSTOMER, SHOWROOM, booking));
    await assertSucceeds(notify(SHOWROOM, CUSTOMER, booking));
  });

  test('strangers cannot write to an inbox', async () => {
    await assertFails(notify(OTHER, CUSTOMER));
    await assertFails(notify(OTHER, CUSTOMER, booking));
    await assertFails(notify(CUSTOMER, OTHER, booking));
    await assertFails(notify(CUSTOMER, SHOWROOM, { bookingId: 'missing' }));
  });

  test('malformed notifications are rejected', async () => {
    await assertFails(notify(CUSTOMER, CUSTOMER, {}, { isRead: true }));
    await assertFails(
      notify(CUSTOMER, CUSTOMER, {}, { body: 'x'.repeat(1001) }));
    await assertFails(notify(CUSTOMER, CUSTOMER, { url: 'https://x.test' }));
  });

  test('only the recipient reads, marks and deletes', async () => {
    const inbox = (uid) => getDocs(query(collection(as(uid), 'notifications'),
      where('userId', '==', CUSTOMER), where('isRead', '==', false)));
    const ref = (uid) => doc(as(uid), 'notifications', 'n1');
    await assertSucceeds(inbox(CUSTOMER));
    await assertFails(inbox(OTHER));
    await assertFails(updateDoc(ref(OTHER), { isRead: true }));
    await assertFails(updateDoc(ref(CUSTOMER), { title: 'x' }));
    await assertSucceeds(updateDoc(ref(CUSTOMER), { isRead: true }));
    await assertFails(deleteDoc(ref(OTHER)));
    await assertSucceeds(deleteDoc(ref(CUSTOMER)));
  });
});
