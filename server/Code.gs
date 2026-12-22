/**
 * CarAds API: the only trusted backend of the app.
 *
 * Every request is a JSON POST with an `action` and a Firebase `idToken`.
 * (Apps Script web apps cannot read the Authorization header, so the token
 * travels in the HTTPS body.) The caller is always the token's uid; the server
 * never accepts an amount, an FCM token or a file name from the client.
 *
 * Script Properties: STRIPE_SECRET_KEY, FIREBASE_WEB_API_KEY, DRIVE_FOLDER_ID.
 * Setup and deployment: server/README.md
 */

const PROJECT_ID = 'car-ads-a3d2e';
const DOCUMENTS = `projects/${PROJECT_ID}/databases/(default)/documents`;
const FIRESTORE_URL = 'https://firestore.googleapis.com/v1/';
const STRIPE_URL = 'https://api.stripe.com/v1/payment_intents';

// Mirrors AppConstants in the app and the checkout rule in firestore.rules.
const FEES_AED = 2000;
const CURRENCY = 'aed';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const ORDER_LIFETIME_MS = DAY_MS;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const ACTIONS = {
  createPayment: { run: createPayment, perHour: 20 },
  confirmPayment: { run: confirmPayment, perHour: 60 },
  notify: { run: notify, perHour: 60 },
  uploadImage: { run: uploadImage, perHour: 20 },
};

/** An error whose code is safe to return to the client. */
class ApiError extends Error {}

function doPost(e) {
  try {
    const request = parseRequest(e);
    const action = Object.prototype.hasOwnProperty.call(ACTIONS, request.action)
      ? ACTIONS[request.action]
      : null;
    if (!action) throw new ApiError('unknown_action');

    const uid = verifyIdToken(request.idToken);
    enforceRateLimit(uid, request.action, action.perHour);
    return json({ status: 'success', ...action.run(uid, request) });
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ status: 'error', message: error.message });
    }
    // Details stay in the execution log; they can contain upstream responses.
    console.error(error && error.stack ? error.stack : String(error));
    return json({ status: 'error', message: 'internal' });
  }
}

function parseRequest(e) {
  let request = null;
  try {
    request = JSON.parse(e.postData.contents);
  } catch (_) {
    throw new ApiError('bad_request');
  }
  if (!request || typeof request !== 'object') throw new ApiError('bad_request');
  return request;
}

function json(body) {
  return ContentService.createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---------- Authentication ----------

/** Lets Firebase Auth validate the token and returns the caller's uid. */
function verifyIdToken(idToken) {
  if (typeof idToken !== 'string' || !idToken || idToken.length > 4096) {
    throw new ApiError('unauthenticated');
  }
  const key = property('FIREBASE_WEB_API_KEY');
  const response = fetchJson(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${key}`,
    {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ idToken }),
    });
  if (response.code === 400) throw new ApiError('unauthenticated');
  if (response.code !== 200) throw upstreamError('Auth', response);

  const user = (response.body.users || [])[0];
  if (!user || !user.localId || user.disabled) {
    throw new ApiError('unauthenticated');
  }
  return user.localId;
}

/** Best effort: CacheService can evict, so this limits abuse, not exact use. */
function enforceRateLimit(uid, action, perHour) {
  const cache = CacheService.getScriptCache();
  const key = `rate:${action}:${uid}:${Math.floor(Date.now() / HOUR_MS)}`;
  const count = Number(cache.get(key) || 0) + 1;
  if (count > perHour) throw new ApiError('rate_limited');
  cache.put(key, String(count), HOUR_MS / 1000);
}

// ---------- Payments ----------

/** Creates (or reuses) the PaymentIntent of the caller's own unpaid order. */
function createPayment(uid, request) {
  const orderId = documentId(request.orderId);
  const order = ownOrder(uid, orderId);
  if (order.payment_status !== 'pending') throw new ApiError('not_payable');

  if (order.payment_intent_id) {
    const existing = getPaymentIntent(order.payment_intent_id);
    return { client_secret: existing.client_secret };
  }

  const amount = orderTotalAed(order) * 100;
  const intent = stripe('post', '', {
    amount: String(amount),
    currency: CURRENCY,
    'metadata[orderId]': orderId,
    'metadata[uid]': uid,
  }, `order-${orderId}`);

  commit([updateFields(`checkout/${orderId}`, {
    payment_intent_id: { stringValue: intent.id },
  })]);
  return { client_secret: intent.client_secret };
}

/** Asks Stripe, not the client, whether the order is paid. Safe to repeat. */
function confirmPayment(uid, request) {
  const orderId = documentId(request.orderId);
  const order = ownOrder(uid, orderId);
  if (order.payment_status === 'paid') return { paid: true };
  return { paid: settleOrder(orderId, order) };
}

/**
 * Amount in whole AED, from the listing as it is now. An order whose stored
 * total no longer matches (the seller changed the ad) has to be placed again.
 */
function orderTotalAed(order) {
  const car = getDocument(`cars/${documentId(order.carID)}`);
  if (!car || car.status !== 'available') throw new ApiError('car_unavailable');
  if (car.showroomID !== order.showroomID) throw new ApiError('order_changed');

  const price = String(car.price).trim();
  if (!/^[1-9][0-9]{0,5}$/.test(price)) throw new ApiError('car_unavailable');

  const days = car.purpose === 'rent'
    ? rentalDays(order.rental_start, order.rental_end)
    : 1;
  const total = Number(price) * 1000 * days + FEES_AED;
  if (total !== order.total_payment) throw new ApiError('order_changed');
  return total;
}

/** Started days, with one hour of grace. At least one day. */
function rentalDays(start, end) {
  const ms = end.getTime() - start.getTime();
  if (!(ms >= 0)) throw new ApiError('order_changed');
  return Math.max(1, Math.ceil((ms - HOUR_MS) / DAY_MS));
}

/**
 * Marks the order as paid and creates the seller's request in one commit, if
 * Stripe reports a matching successful payment. Returns whether it is paid.
 */
function settleOrder(orderId, order) {
  if (!order.payment_intent_id) return false;
  const intent = getPaymentIntent(order.payment_intent_id);
  if (intent.status === 'processing') throw new ApiError('payment_processing');
  if (intent.status !== 'succeeded') return false;
  if (intent.currency !== CURRENCY
      || intent.amount_received !== order.total_payment * 100
      || !intent.metadata
      || intent.metadata.orderId !== orderId) {
    throw new Error(`PaymentIntent ${intent.id} does not match ${orderId}`);
  }

  const customer = getDocument(`users/${documentId(order.userId)}`) || {};
  const text = (value) => ({ stringValue: String(value == null ? '' : value) });
  try {
    commit([
      updateFields(`checkout/${orderId}`, { payment_status: text('paid') }),
      {
        update: {
          name: `${DOCUMENTS}/rent_requests/${orderId}`,
          fields: {
            requestId: text(orderId),
            carId: text(order.carID),
            carName: text(order.car_name),
            price: text(order.total_payment),
            showroomId: text(order.showroomID),
            userId: text(order.userId),
            customerName: text(customer.name),
            status: text('pending'),
            carImage: text(order.car_image),
            nationalId: text(order.id_number),
            driverLicenseNo: text(order.license_number),
            phoneNumber: text(order.phone_number),
            purpose: text(order.purpose),
            rental_end: { timestampValue: order.rental_end.toISOString() },
          },
        },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        ],
        currentDocument: { exists: false },
      },
    ]);
  } catch (error) {
    // A parallel call may have settled the order first.
    const current = getDocument(`checkout/${orderId}`);
    if (!current || current.payment_status !== 'paid') throw error;
  }
  return true;
}

/**
 * Time-driven. Settles orders whose app closed between paying and confirming,
 * and expires unpaid ones after a day. Install once with installTrigger().
 */
function reconcilePayments() {
  const rows = firestore('post', `${DOCUMENTS}:runQuery`, {
    structuredQuery: {
      from: [{ collectionId: 'checkout' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'payment_status' },
          op: 'EQUAL',
          value: { stringValue: 'pending' },
        },
      },
      limit: 100,
    },
  });
  for (const row of rows) {
    if (!row.document) continue;
    const orderId = row.document.name.split('/').pop();
    try {
      reconcileOrder(orderId, decodeFields(row.document.fields));
    } catch (error) {
      console.error(`Order ${orderId}: ${error.message}`);
    }
  }
}

function reconcileOrder(orderId, order) {
  if (settleOrder(orderId, order)) return;
  if (Date.now() - order.created_at.getTime() < ORDER_LIFETIME_MS) return;
  // Cancel first: if Stripe refuses, the order must stay open.
  if (order.payment_intent_id) {
    const intent = getPaymentIntent(order.payment_intent_id);
    if (intent.status !== 'canceled') {
      stripe('post', `/${intent.id}/cancel`, {});
    }
  }
  commit([updateFields(`checkout/${orderId}`, {
    payment_status: { stringValue: 'expired' },
  })]);
}

/** Run once from the editor. */
function installTrigger() {
  ScriptApp.getProjectTriggers()
    .filter((trigger) => trigger.getHandlerFunction() === 'reconcilePayments')
    .forEach((trigger) => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger('reconcilePayments').timeBased().everyMinutes(15).create();
}

function getPaymentIntent(id) {
  return stripe('get', `/${encodeURIComponent(id)}`);
}

function stripe(method, path, payload, idempotencyKey) {
  const headers = { Authorization: `Bearer ${property('STRIPE_SECRET_KEY')}` };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const options = { method, headers };
  if (payload) options.payload = payload;
  const response = fetchJson(STRIPE_URL + path, options);
  if (response.code !== 200) throw upstreamError('Stripe', response);
  return response.body;
}

// ---------- Notifications ----------

/**
 * Sends a push to the caller, or to the other party of an order they share.
 * The recipient's FCM token never leaves the server.
 */
function notify(uid, request) {
  const recipient = documentId(request.userId);
  const title = boundedText(request.title, 200);
  const body = boundedText(request.body, 1000);
  const data = {};
  if (request.bookingId) data.bookingId = documentId(request.bookingId);
  if (request.type) data.type = boundedText(request.type, 50);

  if (recipient !== uid) {
    const order = data.bookingId && getDocument(`checkout/${data.bookingId}`);
    const parties = order ? [order.userId, order.showroomID] : [];
    if (!parties.includes(uid) || !parties.includes(recipient)) {
      throw new ApiError('forbidden');
    }
  }

  const user = getDocument(`users/${recipient}`);
  if (!user || !user.fcmToken) return { sent: false };

  const response = fetchJson(
    `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`,
    {
      method: 'post',
      contentType: 'application/json',
      headers: googleAuth(),
      payload: JSON.stringify({
        message: {
          token: user.fcmToken,
          notification: { title, body },
          data,
          android: { priority: 'high' },
          apns: { headers: { 'apns-priority': '10' } },
        },
      }),
    });
  // 404 and 400: the app was removed or the token rotated.
  if (response.code === 404 || response.code === 400) return { sent: false };
  if (response.code !== 200) throw upstreamError('FCM', response);
  return { sent: true };
}

// ---------- Images ----------

function uploadImage(uid, request) {
  if (typeof request.image !== 'string'
      || request.image.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) {
    throw new ApiError('bad_image');
  }
  let bytes = null;
  try {
    bytes = Utilities.base64Decode(request.image);
  } catch (_) {
    throw new ApiError('bad_image');
  }
  const type = imageType(bytes);
  if (!type) throw new ApiError('bad_image');

  const name = `${uid}_${Date.now()}.${type.split('/')[1]}`;
  const file = DriveApp.getFolderById(property('DRIVE_FOLDER_ID'))
    .createFile(Utilities.newBlob(bytes, type, name));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return {
    imageUrl: `https://drive.google.com/uc?export=view&id=${file.getId()}`,
  };
}

/** Detects the type from the content; the client's claim is not trusted. */
function imageType(bytes) {
  // Apps Script bytes are signed.
  const at = (offset, expected) =>
    expected.every((value, i) => (bytes[offset + i] & 0xff) === value);
  if (at(0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) {
    return 'image/webp';
  }
  return null;
}

// ---------- Firestore (REST, as the script owner: rules do not apply) ----------

function ownOrder(uid, orderId) {
  const order = getDocument(`checkout/${orderId}`);
  // Same answer for both cases, so order ids cannot be probed.
  if (!order || order.userId !== uid) throw new ApiError('order_not_found');
  return order;
}

function getDocument(path) {
  const document = firestore('get', `${DOCUMENTS}/${path}`);
  return document ? decodeFields(document.fields) : null;
}

function updateFields(path, fields) {
  return {
    update: { name: `${DOCUMENTS}/${path}`, fields },
    updateMask: { fieldPaths: Object.keys(fields) },
    currentDocument: { exists: true },
  };
}

function commit(writes) {
  firestore('post', `${DOCUMENTS}:commit`, { writes });
}

/** Returns null when a document does not exist. */
function firestore(method, path, body) {
  const options = { method, headers: googleAuth() };
  if (body) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(body);
  }
  const response = fetchJson(FIRESTORE_URL + path, options);
  if (method === 'get' && response.code === 404) return null;
  if (response.code !== 200) throw upstreamError('Firestore', response);
  return response.body;
}

function decodeFields(fields) {
  const result = {};
  for (const [key, value] of Object.entries(fields || {})) {
    result[key] = decodeValue(value);
  }
  return result;
}

/** Decodes the types that the app stores at the top level of a document. */
function decodeValue(value) {
  if ('integerValue' in value) return Number(value.integerValue);
  if ('timestampValue' in value) return new Date(value.timestampValue);
  if ('nullValue' in value) return null;
  return Object.values(value)[0];
}

// ---------- Helpers ----------

function documentId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    throw new ApiError('bad_request');
  }
  return value;
}

function boundedText(value, maxLength) {
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new ApiError('bad_request');
  }
  return value;
}

function property(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value) throw new Error(`Missing Script Property ${name}`);
  return value;
}

function googleAuth() {
  return { Authorization: `Bearer ${ScriptApp.getOAuthToken()}` };
}

function fetchJson(url, options) {
  const response = UrlFetchApp.fetch(url, {
    ...options, muteHttpExceptions: true,
  });
  let body = {};
  try {
    body = JSON.parse(response.getContentText());
  } catch (_) {
    // Keep the empty body; callers decide on the status code.
  }
  return { code: response.getResponseCode(), body };
}

function upstreamError(service, response) {
  const detail = response.body && response.body.error;
  return new Error(
    `${service} ${response.code}: ${detail ? JSON.stringify(detail) : 'no detail'}`);
}
