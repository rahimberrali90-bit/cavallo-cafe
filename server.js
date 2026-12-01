const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(__dirname));

const DB_FILE = path.join(__dirname, 'database.json');

const CAFE = {
  name: 'CAVALLO CAFE',
  location: 'أمام الجامعة',
  stampsRequired: 6,
  reward: 'قهوة أو مشروب مجاني',
  geofenceRadius: 150,
  geofenceMessage: 'واش حبيبي اك رايح للكور !؟\nجووز ادي قهوتك ☕️\nوالمرة الجاية خليها علينا 😉'
};

function loadPasses() {
  const map = new Map();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const list = JSON.parse(raw || '[]');
      for (const item of list) {
        map.set(item.id, item);
      }
    } catch (e) {}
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

const passes = loadPasses();

app.get('/api/pass/:id', (req, res) => {
  const pass = passes.get(req.params.id.toUpperCase());
  if (!pass) return res.status(404).json({ error: 'البطاقة غير موجودة' });
  res.json({ cafe: CAFE, pass });
});

app.post('/api/pass/join', (req, res) => {
  const { existingId, customerName } = req.body || {};
  if (existingId && passes.has(existingId.toUpperCase())) {
    return res.json({ cafe: CAFE, pass: passes.get(existingId.toUpperCase()) });
  }
  let id;
  do {
    id = `CAV-${Math.floor(1000 + Math.random() * 9000)}`;
  } while (passes.has(id));

  const newPass = {
    id,
    customerName: (customerName && customerName.trim()) || 'زبون CAVALLO',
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
  let id;
  do {
    id = `CAV-${Math.floor(1000 + Math.random() * 9000)}`;
  } while (passes.has(id));

  const newPass = {
    id,
    customerName: (customerName && customerName.trim()) || 'زبون جديد',
    phone: (phone && phone.trim()) || '',
    stamps: 0,
    stampsRequired: CAFE.stampsRequired,
    rewardReady: false
  };
  passes.set(id, newPass);
  savePasses(passes);
  res.status(201).json({ cafe: CAFE, pass: newPass });
});

app.post('/api/pass/:id/name', (req, res) => {
  const pass = passes.get(req.params.id.toUpperCase());
  if (!pass) return res.status(404).json({ error: 'البطاقة غير موجودة' });
  const { customerName } = req.body || {};
  if (customerName && customerName.trim()) {
    pass.customerName = customerName.trim();
    savePasses(passes);
  }
  res.json({ cafe: CAFE, pass });
});

app.post('/api/pass/:id/stamp', (req, res) => {
  const pass = passes.get(req.params.id.toUpperCase());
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
  const pass = passes.get(req.params.id.toUpperCase());
  if (!pass) return res.status(404).json({ error: 'البطاقة غير موجودة' });
  if (!pass.rewardReady) {
    return res.status(400).json({ error: 'لم تكتمل 6 أختام بعد.' });
  }
  pass.stamps = 0;
  pass.rewardReady = false;
  savePasses(passes);
  res.json({ cafe: CAFE, pass });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`CAVALLO CAFE server running on port ${PORT}`);
});