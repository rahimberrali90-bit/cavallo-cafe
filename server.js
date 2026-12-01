const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(__dirname));

const DB_FILE = path.join(__dirname, 'database.json');

const CAFE = {
  name: process.env.CAFE_NAME || 'CAVALLO CAFE',
  location: process.env.CAFE_LOCATION || 'أمام الجامعة',
  stampsRequired: Number(process.env.STAMPS_REQUIRED) || 6,
  reward: process.env.CAFE_REWARD || 'قهوة أو مشروب مجاني',
  latitude: Number(process.env.CAFE_LAT) || 36.804671,
  longitude: Number(process.env.CAFE_LNG) || 5.768015,
  geofenceRadius: Number(process.env.GEOFENCE_METERS) || 150,
  geofenceMessage:
    process.env.PROXIMITY_PHRASE ||
    'واش حبيبي اك رايح للكور !؟\nجووز ادي قهوتك ☕️\nوالمرة الجاية خليها علينا 😉'
};

const DEFAULT_LOOPY_CARD_URL = 'https://loyalty.is/f2hklw';
const LOOPY_CARD_URL = process.env.LOOPY_CARD_URL || DEFAULT_LOOPY_CARD_URL;
const LOOPY_CARD_ID = process.env.LOOPY_CARD_ID || 'f2hklw';

function loadPasses() {
  const map = new Map();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const list = JSON.parse(raw || '[]');
      for (const item of list) {
        if (item && item.id) {
          map.set(String(item.id).toUpperCase(), {
            ...item,
            id: String(item.id).toUpperCase(),
            stamps: Number(item.stamps) || 0,
            stampsRequired: Number(item.stampsRequired) || CAFE.stampsRequired,
            rewardReady: Boolean(item.rewardReady)
          });
        }
      }
    } catch (e) {
      console.error('Error reading database.json:', e.message);
    }
  }

  if (!map.has('CAV-1048')) {
    map.set('CAV-1048', {
      id: 'CAV-1048',
      customerName: 'زبون الجامعة',
      phone: '',
      stamps: 0,
      stampsRequired: CAFE.stampsRequired,
      rewardReady: false
    });
    savePasses(map);
  }

  return map;
}

function savePasses(map) {
  const list = Array.from(map.values());
  fs.writeFileSync(DB_FILE, JSON.stringify(list, null, 2), 'utf8');
}

function generateUniquePassId(map) {
  let id;
  do {
    id = `CAV-${Math.floor(1000 + Math.random() * 9000)}`;
  } while (map.has(id));
  return id;
}

function buildWalletPassUrl(baseUrl, pass) {
  const cleanUrl = (baseUrl || DEFAULT_LOOPY_CARD_URL).trim();
  const sep = cleanUrl.includes('?') ? '&' : '?';
  return `${cleanUrl}${sep}passId=${encodeURIComponent(pass.id)}&stamps=${encodeURIComponent(pass.stamps)}`;
}

const passes = loadPasses();

app.get('/api/pass/:id', (req, res) => {
  const pass = passes.get(String(req.params.id || '').toUpperCase());
  if (!pass) return res.status(404).json({ error: 'البطاقة غير موجودة' });
  res.json({ cafe: CAFE, pass });
});

app.post('/api/pass/join', (req, res) => {
  const { existingId, customerName } = req.body || {};
  const normalizedExisting = existingId ? String(existingId).trim().toUpperCase() : '';
  if (normalizedExisting && passes.has(normalizedExisting)) {
    return res.json({ cafe: CAFE, pass: passes.get(normalizedExisting) });
  }

  const id = generateUniquePassId(passes);
  const newPass = {
    id,
    customerName: (customerName && String(customerName).trim()) || 'زبون CAVALLO',
    phone: '',
    stamps: 0,
    stampsRequired: CAFE.stampsRequired,
    rewardReady: false
  };
  passes.set(id, newPass);
  savePasses(passes);
  res.status(201).json({ cafe: CAFE, pass: newPass });
});

app.post('/api/pass/create', (req, res) => {
  const { customerName, phone } = req.body || {};
  const id = generateUniquePassId(passes);
  const newPass = {
    id,
    customerName: (customerName && String(customerName).trim()) || 'زبون جديد',
    phone: (phone && String(phone).trim()) || '',
    stamps: 0,
    stampsRequired: CAFE.stampsRequired,
    rewardReady: false
  };
  passes.set(id, newPass);
  savePasses(passes);
  res.status(201).json({ cafe: CAFE, pass: newPass });
});

app.post('/api/pass/:id/name', (req, res) => {
  const pass = passes.get(String(req.params.id || '').toUpperCase());
  if (!pass) return res.status(404).json({ error: 'البطاقة غير موجودة' });

  const { customerName } = req.body || {};
  if (customerName && String(customerName).trim()) {
    pass.customerName = String(customerName).trim();
    savePasses(passes);
  }
  res.json({ cafe: CAFE, pass });
});

app.post('/api/pass/:id/stamp', (req, res) => {
  const pass = passes.get(String(req.params.id || '').toUpperCase());
  if (!pass) return res.status(404).json({ error: 'البطاقة غير موجودة' });
  if (pass.rewardReady) {
    return res.status(400).json({ error: 'المكافأة جاهزة للاستبدال، اضغط استبدال أولاً.' });
  }

  pass.stamps += 1;
  if (pass.stamps >= CAFE.stampsRequired) {
    pass.stamps = CAFE.stampsRequired;
    pass.rewardReady = true;
  }
  savePasses(passes);
  res.json({ cafe: CAFE, pass });
});

app.post('/api/pass/:id/redeem', (req, res) => {
  const pass = passes.get(String(req.params.id || '').toUpperCase());
  if (!pass) return res.status(404).json({ error: 'البطاقة غير موجودة' });
  if (!pass.rewardReady) {
    return res.status(400).json({ error: 'لم تكتمل 6 أختام بعد.' });
  }

  pass.stamps = 0;
  pass.rewardReady = false;
  savePasses(passes);
  res.json({ cafe: CAFE, pass });
});

async function handleWalletRequest(req, res, platform) {
  const pass = passes.get(String(req.params.id || '').toUpperCase());
  if (!pass) return res.status(404).json({ error: 'البطاقة غير موجودة' });

  const configuredBaseUrl =
    platform === 'apple'
      ? process.env.LOOPY_APPLE_PASS_URL || LOOPY_CARD_URL
      : process.env.LOOPY_GOOGLE_PASS_URL || LOOPY_CARD_URL;

  const passUrl = buildWalletPassUrl(configuredBaseUrl, pass);
  const geofence = {
    latitude: CAFE.latitude,
    longitude: CAFE.longitude,
    radiusMeters: CAFE.geofenceRadius,
    relevantText: CAFE.geofenceMessage
  };

  if (req.query.redirect === '1' || req.query.redirect === 'true') {
    return res.redirect(302, passUrl);
  }

  const apiUrl = process.env.WALLET_PROVIDER_API_URL;
  const apiKey = process.env.WALLET_PROVIDER_API_KEY;

  if (apiUrl && apiKey) {
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          platform,
          provider: 'loopy-loyalty',
          cardId: LOOPY_CARD_ID,
          passUrl,
          cafe: CAFE,
          pass,
          geofence
        })
      });
      const data = await response.json().catch(() => ({}));
      return res.status(response.ok ? 200 : response.status).json({
        wallet: platform,
        provider: 'loopy-loyalty',
        cardId: LOOPY_CARD_ID,
        configured: true,
        passUrl,
        providerResponse: data,
        pass,
        geofence
      });
    } catch (err) {
      return res.json({
        wallet: platform,
        provider: 'loopy-loyalty',
        cardId: LOOPY_CARD_ID,
        configured: true,
        passUrl,
        warning: 'تعذر الاتصال بواجهة API الخارجية حالياً، تم إرجاع رابط البطاقة المباشر.',
        details: err.message,
        pass,
        geofence
      });
    }
  }

  return res.json({
    wallet: platform,
    provider: 'loopy-loyalty',
    cardId: LOOPY_CARD_ID,
    configured: Boolean(configuredBaseUrl),
    passUrl,
    pass,
    geofence
  });
}

app.get('/api/wallet/apple/:id', (req, res) => handleWalletRequest(req, res, 'apple'));
app.get('/api/wallet/google/:id', (req, res) => handleWalletRequest(req, res, 'google'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`CAVALLO CAFE server running on port ${PORT}`);
});